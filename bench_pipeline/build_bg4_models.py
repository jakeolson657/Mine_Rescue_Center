"""Export the BG4 part models from the NIOSH BG 4 Benching Trainer (v1.0.5) as .glb files.

The NIOSH program (DHHS (NIOSH) Publication No. 2015-189, public domain) is a Unity game.
Unpack its installer with extract_niosh_bg4.py, then run, with UnityPy and numpy importable:

    python bench_pipeline/build_bg4_models.py <path to the unpacked BG4_Data folder>

Writes pages/static/pages/bench/bg4/3d/<model>.glb for each good part and
<model>-<bug id>.glb for each bug the eye can see, plus the shared textures in 3d/tex/.
Transforms are baked into the vertices and Unity's left-handed axes are mirrored into
glTF's right-handed ones, so each file is a flat list of textured triangle meshes.
"""
import io
import json
import struct
import sys
from pathlib import Path

import numpy as np
import UnityPy
from PIL import Image
from UnityPy.helpers.MeshHelper import MeshHandler

OUT = Path(__file__).resolve().parent.parent / 'pages' / 'static' / 'pages' / 'bench' / 'bg4' / '3d'
TEX_MAX = 1024
VERTEX_BUDGET = 45000   # models above this are simplified by merging nearby vertices

# trainer model name -> {bug id ('' for the good part): NIOSH root object}
MODELS = {
    'drain': {'': 'drainValve_Exploded', 'bent-spring': 'drainValve_bentSpring_Exploded',
              'broken-cap': 'drainValve_brokenCap_Exploded', 'missing-pin': 'drainValve_missingPin_Exploded'},
    'minvalve': {'': 'minimumValve_Table', 'bent-pin': 'minimumValve_bentPin_Table', 'gummed-tube': 'minimumValve_gum_Table'},
    'bag': {'': 'breathingBag_Exploded', 'tear-back': 'breathingBag_tearTop_Exploded',
            'tear-left': 'breathingBag_tearSide_Exploded', 'missing-peg': 'breathingBag_missingPeg_Exploded'},
    'spring': {'': 'springTop_Table', 'bent': 'springTop_bent_Table', 'wrong-size': 'springTop_wrongSize_Table',
               'cut-short': 'springTop_missingLoop_Table'},
    'arm': {'': 'arm_Table', 'bent': 'arm_bent_Table', 'cracked': 'arm_crackedPiece_Table', 'broken': 'arm_brokenPiece_Table'},
    'cooler': {'': 'airCooler_Exploded', 'broken-seal': 'airCooler_brokenSeal_Exploded', 'broken-tab': 'airCooler_brokenPiece_Exploded',
               'cracked-lid': 'airCooler_crackedLid_Exploded', 'missing-oring': 'airCooler_missingOring_Exploded'},
    'co2': {'': 'Co2Absorber_Exploded', 'missing-oring': 'co2Absorber_missingOring_Exploded',
            'missing-latch': 'co2Absorber_missingLatch_Exploded', 'missing-filter': 'co2Absorber_missingFilter_Exploded'},
    'relief': {'': 'reliefValve_Exploded', 'bent-spring': 'reliefValve_springBent_Exploded',
               'torn-tubing': 'reliefValve_tear_Exploded', 'missing-oring': 'reliefValve_missingOring_Exploded'},
    'clip': {'': 'clip_Table', 'broken': 'clip_brokenEnd_Table'},
    'hoses': {'': 'hose_Exploded', 'torn': 'hose_tear_Exploded', 'crushed': 'hose_crush_Exploded',
              'missing-oring': 'hose_missingORing_Exploded'},
    'cylinder': {'': 'o2Cylinder_Table', 'empty': 'o2Cylinder_empty_Table', 'missing-needle': 'o2Cylinder_missingNeedle_Table',
                 'dent': 'o2Cylinder_dent_Table'},
    'mask': {'': 'faceMask_Table', 'cracked-lens': 'faceMask_glassCrack_Table', 'missing-wiper': 'faceMask_wiperMissing_Table',
             'broken-strap': 'faceMask_brokenStrap_Table'},
}

SKIP_CHILDREN = {'Sky001'}   # a skybox sphere parented under the cylinder


def component(go, type_name):
    for c in go.m_Component:
        ptr = c[1] if isinstance(c, tuple) else getattr(c, 'component', c)
        try:
            o = ptr.deref()
        except Exception:
            continue
        if o.type.name == type_name:
            return o.read()
    return None


def trs(t):
    q = t.m_LocalRotation
    x, y, z, w = q.x, q.y, q.z, q.w
    r = np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])
    s = t.m_LocalScale
    m = np.eye(4)
    m[:3, :3] = r * np.array([s.x, s.y, s.z])
    p = t.m_LocalPosition
    m[:3, 3] = [p.x, p.y, p.z]
    return m


def find_roots(env):
    roots = {}
    for obj in env.objects:
        if obj.type.name != 'GameObject':
            continue
        go = obj.read()
        t = component(go, 'Transform')
        if t is None:
            continue
        try:
            parent = t.m_Father.read()
        except Exception:
            parent = None
        if parent is not None:
            continue
        # the stand-alone part prefabs live in resources.assets; prefer those over scene copies
        rank = 0 if 'resources' in obj.assets_file.name else 1
        if go.m_Name not in roots or rank < roots[go.m_Name][0]:
            roots[go.m_Name] = (rank, go, t)
    return {k: (v[1], v[2]) for k, v in roots.items()}


class Textures:
    def __init__(self, folder):
        self.folder = folder
        self.done = {}
        self.names = set()

    def uri(self, tex, alpha=False):
        """Save a texture once: JPEG normally, PNG when a see-through material needs its alpha."""
        name = ''.join(ch if ch.isalnum() or ch in '-_' else '_' for ch in tex.m_Name) or 'tex'
        key = (name, tex.m_Width, tex.m_Height, alpha)
        if key in self.done:
            return self.done[key]
        img = tex.image.convert('RGBA' if alpha else 'RGB')
        img.thumbnail((TEX_MAX, TEX_MAX))
        self.folder.mkdir(parents=True, exist_ok=True)
        ext = '.png' if alpha else '.jpg'
        fname = name + ext
        n = 2
        while fname in self.names:   # a different texture that shares the name
            fname = f'{name}_{n}{ext}'
            n += 1
        self.names.add(fname)
        if alpha:
            img.save(self.folder / fname, optimize=True)
        else:
            img.save(self.folder / fname, quality=85, optimize=True)
        self.done[key] = 'tex/' + fname
        return self.done[key]


def material_info(mat, textures):
    info = {'color': [1, 1, 1, 1], 'tex': None, 'blend': False, 'name': mat.m_Name}
    props = mat.m_SavedProperties
    for k, v in props.m_Colors:
        if getattr(k, 'name', k) == '_Color':
            info['color'] = [v.r, v.g, v.b, v.a]
    try:
        shader = mat.m_Shader.read().m_Name
    except Exception:
        shader = ''
    # Unity's legacy see-through shaders are "Transparent/..." and "Alpha-..."
    info['blend'] = 'Transparent' in shader or 'Alpha' in shader or info['color'][3] < 0.99
    for k, v in props.m_TexEnvs:
        if getattr(k, 'name', k) == '_MainTex':
            try:
                tex = v.m_Texture.read()
                if tex is not None:
                    info['tex'] = textures.uri(tex, alpha=info['blend'])
            except Exception:
                pass
    return info


def collect(root_t, textures):
    """Return (primitive list, materials) for every active mesh under the root, in root space."""
    prims = []
    mats = []
    mat_index = {}

    def walk(t, parent_m, depth):
        go = t.m_GameObject.read()
        if not go.m_IsActive or (depth and go.m_Name in SKIP_CHILDREN):
            return
        m = parent_m @ trs(t) if depth else np.eye(4)
        mf = component(go, 'MeshFilter')
        mr = component(go, 'MeshRenderer')
        if mf is not None and mr is not None and getattr(mr, 'm_Enabled', True) and mf.m_Mesh.m_PathID:
            mesh = mf.m_Mesh.read()
            h = MeshHandler(mesh)
            h.process()
            v = np.array(h.m_Vertices, dtype=np.float64).reshape(-1, 3)
            nrm = np.array(h.m_Normals, dtype=np.float64).reshape(-1, 3) if h.m_Normals else None
            uv = np.array(h.m_UV0, dtype=np.float64).reshape(-1, 2) if h.m_UV0 else None
            v = (m[:3, :3] @ v.T).T + m[:3, 3]
            if nrm is not None:
                nm = np.linalg.inv(m[:3, :3]).T
                nrm = (nm @ nrm.T).T
                nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
            flip = np.linalg.det(m[:3, :3]) < 0
            tris = h.get_triangles()
            for si, faces in enumerate(tris):
                if not faces:
                    continue
                matlist = mr.m_Materials
                mat = None
                key = '_default'
                if matlist:
                    ptr = matlist[min(si, len(matlist) - 1)]
                    try:
                        mat = ptr.read()
                        # NIOSH reused generic names ("01 - Default") for different materials: key by identity
                        key = (ptr.m_FileID, ptr.m_PathID)
                    except Exception:
                        mat = None
                if key not in mat_index:
                    mat_index[key] = len(mats)
                    mats.append(material_info(mat, textures) if mat is not None
                                else {'color': [0.7, 0.7, 0.7, 1], 'tex': None, 'blend': False, 'name': 'default'})
                f = np.array(faces, dtype=np.int64).reshape(-1, 3)
                if flip:
                    f = f[:, ::-1]
                prims.append({'v': v, 'n': nrm, 'uv': uv, 'f': f, 'mat': mat_index[key]})
        for ch in t.m_Children:
            walk(ch.read(), m, depth + 1)

    walk(root_t, np.eye(4), 0)
    return prims, mats


def cluster(p, cell):
    """Vertex-clustering simplification: merge the vertices in each grid cell, drop collapsed triangles."""
    used = np.unique(p['f'])
    v = p['v']
    keys = np.floor(v[used] / cell).astype(np.int64)
    _, inv = np.unique(keys, axis=0, return_inverse=True)
    inv = inv.reshape(-1)
    k = inv.max() + 1
    cnt = np.bincount(inv, minlength=k)[:, None]

    def avg(a):
        out = np.zeros((k, a.shape[1]))
        np.add.at(out, inv, a[used])
        return out / cnt
    nv = avg(v)
    nn = avg(p['n']) if p['n'] is not None else None
    if nn is not None:
        nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9)
    nuv = avg(p['uv']) if p['uv'] is not None else None
    remap = np.zeros(len(v), dtype=np.int64)
    remap[used] = inv
    f = remap[p['f']]
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    f = np.unique(f, axis=0)
    return {'v': nv, 'n': nn, 'uv': nuv, 'f': f, 'mat': p['mat']}


def simplify(prims, budget=VERTEX_BUDGET):
    total = sum(len(np.unique(p['f'])) for p in prims)
    if total <= budget:
        return prims
    allv = np.concatenate([p['v'] for p in prims])
    diag = np.linalg.norm(allv.max(0) - allv.min(0))
    lo, hi = diag / 2000, diag / 20
    for _ in range(18):   # binary search on cell size to land just under the budget
        mid = (lo + hi) / 2
        n = sum(len(np.unique(cluster(p, mid)['f'])) for p in prims)
        if n > budget:
            lo = mid
        else:
            hi = mid
    return [cluster(p, hi) for p in prims]


def write_glb(path, prims, mats, meshes=None):
    """Mirror Unity's X axis into glTF space, reverse winding, and write a minimal .glb.

    meshes, if given, splits the primitives into named meshes (one node each):
    a list of (name, number of primitives), in order.
    """
    bin_parts = []
    offset = 0

    def add(data, target=None):
        nonlocal offset
        raw = data.tobytes()
        pad = (-len(raw)) % 4
        view = {'buffer': 0, 'byteOffset': offset, 'byteLength': len(raw)}
        if target:
            view['target'] = target
        bin_parts.append(raw + b'\0' * pad)
        offset += len(raw) + pad
        views.append(view)
        return len(views) - 1

    views, accessors, primitives = [], [], []
    for p in prims:
        used = np.unique(p['f'])
        remap = -np.ones(len(p['v']), dtype=np.int64)
        remap[used] = np.arange(len(used))
        v = p['v'][used].astype(np.float32)
        v[:, 0] *= -1
        attrs = {}
        bv = add(v, 34962)
        accessors.append({'bufferView': bv, 'componentType': 5126, 'count': len(v), 'type': 'VEC3',
                          'min': v.min(0).tolist(), 'max': v.max(0).tolist()})
        attrs['POSITION'] = len(accessors) - 1
        if p['n'] is not None:
            n = p['n'][used].astype(np.float32)
            n[:, 0] *= -1
            bv = add(n, 34962)
            accessors.append({'bufferView': bv, 'componentType': 5126, 'count': len(n), 'type': 'VEC3'})
            attrs['NORMAL'] = len(accessors) - 1
        if p['uv'] is not None:
            uv = p['uv'][used].astype(np.float32)
            uv[:, 1] = 1 - uv[:, 1]
            bv = add(uv, 34962)
            accessors.append({'bufferView': bv, 'componentType': 5126, 'count': len(uv), 'type': 'VEC2'})
            attrs['TEXCOORD_0'] = len(accessors) - 1
        f = remap[p['f'][:, ::-1]].reshape(-1)   # mirroring X flips handedness: reverse each triangle
        big = len(v) > 65535
        f = f.astype(np.uint32 if big else np.uint16)
        bv = add(f, 34963)
        accessors.append({'bufferView': bv, 'componentType': 5125 if big else 5123, 'count': len(f), 'type': 'SCALAR'})
        primitives.append({'attributes': attrs, 'indices': len(accessors) - 1, 'material': p['mat']})

    images, textures, materials = [], [], []
    img_index = {}
    for m in mats:
        mat = {'name': m['name'], 'pbrMetallicRoughness': {'baseColorFactor': [round(c, 4) for c in m['color']],
                                                            'metallicFactor': 0.0, 'roughnessFactor': 0.75}}
        if m['tex']:
            if m['tex'] not in img_index:
                images.append({'uri': m['tex']})
                textures.append({'source': len(images) - 1})
                img_index[m['tex']] = len(textures) - 1
            mat['pbrMetallicRoughness']['baseColorTexture'] = {'index': img_index[m['tex']]}
        if m['blend']:
            mat['alphaMode'] = 'BLEND'
            mat['doubleSided'] = True
        materials.append(mat)

    gltf = {'asset': {'version': '2.0', 'generator': 'mine-rescue-center build_bg4_models.py',
                      'copyright': 'Models from the NIOSH BG 4 Benching Trainer (DHHS (NIOSH) Pub. 2015-189), public domain'},
            'scene': 0, 'materials': materials,
            'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': offset}]}
    if meshes is None:
        meshes = [(None, len(primitives))]
    gltf['meshes'], gltf['nodes'], i = [], [], 0
    for name, count in meshes:
        gltf['meshes'].append({'primitives': primitives[i:i + count], **({'name': name} if name else {})})
        gltf['nodes'].append({'mesh': len(gltf['meshes']) - 1, **({'name': name} if name else {})})
        i += count
    gltf['scenes'] = [{'nodes': list(range(len(gltf['nodes'])))}]
    if images:
        gltf['images'] = images
        gltf['textures'] = textures
    js = json.dumps(gltf, separators=(',', ':')).encode()
    js += b' ' * ((-len(js)) % 4)
    binary = b''.join(bin_parts)
    total = 12 + 8 + len(js) + 8 + len(binary)
    with open(path, 'wb') as fh:
        fh.write(struct.pack('<4sII', b'glTF', 2, total))
        fh.write(struct.pack('<I4s', len(js), b'JSON') + js)
        fh.write(struct.pack('<I4s', len(binary), b'BIN\0') + binary)


def main():
    data = Path(sys.argv[1])
    only = set(sys.argv[2:])
    env = UnityPy.load(str(data / 'resources.assets'))
    roots = find_roots(env)
    textures = Textures(OUT / 'tex')
    OUT.mkdir(parents=True, exist_ok=True)
    if not only:   # full rebuild: start from empty folders so stale files don't linger
        for old in list(OUT.glob('*.glb')) + list((OUT / 'tex').glob('*.*')):
            old.unlink()
    for model, bugs in MODELS.items():
        if only and model not in only:
            continue
        for bug, root in bugs.items():
            if root not in roots:
                raise SystemExit(f'missing NIOSH object {root}')
            prims, mats = collect(roots[root][1], textures)
            prims = simplify(prims)
            name = model + ('-' + bug if bug else '') + '.glb'
            write_glb(OUT / name, prims, mats)
            nv = sum(len(np.unique(p['f'])) for p in prims)
            print(f'{name:32} {root:40} {len(prims):3} prims {nv:7} verts {(OUT / name).stat().st_size // 1024:6} KB')


if __name__ == '__main__':
    main()
