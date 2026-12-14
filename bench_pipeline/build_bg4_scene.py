"""Export the bench scene for the BG4 benching trainer: the open case back on a table,
with every part at the place it is installed.

Same source as build_bg4_models.py (the NIOSH BG 4 Benching Trainer v1.0.5, unpacked with
extract_niosh_bg4.py), and the same requirements:

    python bench_pipeline/build_bg4_scene.py <path to the unpacked BG4_Data folder>

Writes pages/static/pages/bench/bg4/3d/scene.glb: one named mesh per object, "table",
"case" (the carrying frame with the parts that never come off it: pressure reducer,
bypass, brackets, Sentinel wiring) and one per trainer part id, each already at its
installed position. The trainer lifts a part out of its seat while it is not installed.

Where things go comes from NIOSH's install dummies (InstallDummies_7_2_13, plus
installDummies_04072014_2 for the holding clamp). NIOSH modelled every part and the
case Y-up, lying on its back, while the dummies are laid out with Z as the depth of
the case, so the meshes are turned -90 degrees about X before the dummy transform.
The scene is then turned back so the case lies on its back on the table, Y up.
"""
import sys
from pathlib import Path

import numpy as np
import UnityPy

import build_bg4_models as B

OUT = B.OUT / 'scene.glb'

# trainer part id -> (NIOSH mesh object, install dummy, vertex budget)
PARTS = {
    'drain': ('drainValve_Installed', 'drainValve', 5000),
    'minvalve': ('minimumValve_Table', 'minimumValve', 3000),
    'bag': ('breathingBag_Deflated_Installed', 'breathingBag', 9000),
    'spring1': ('springTop_Installed', 'springTop', 2500),
    'spring2': ('springBottom_Installed', 'springBottom', 2500),
    'arm': ('arm_Installed', 'arm', 2000),
    'cooler': ('airCooler_Table', 'airCooler', 5000),
    'co2': ('co2Absorber_Installed', 'co2Absorber', 5000),
    'relief': ('reliefValve_Installed', 'reliefValve', 4000),
    'clip': ('clip_Installed', 'clip', 2000),
    'hoses': ('hose_Installed', None, 9000),
    'cylinder': ('o2Cylinder_Table', None, 5000),
    'mask': ('faceMask_Table', None, 9000),
}
CASE = [('case_Installed', 18000), ('wiring_Installed', 6000)]

# Parts placed by hand, in the scene frame (Unity axes, before the export mirrors X; y up off
# the table, z toward the bottom of the unit): 'at' is where the bottom centre of the part
# goes, 'roll' turns it about z and 'turn' about y, in degrees. NIOSH turned these at run
# time by amounts its scene files don't record.
PLACED = {
    # lying across the bottom of the case, valve toward the pressure reducer, as in the
    # Dräger IFU product overview
    'cylinder': {'at': [0.0, 0.06, 0.10], 'roll': 90, 'turn': 0},
    'mask': {'at': [0.42, 0.0, -0.05], 'roll': 0, 'turn': 0},   # set aside on the table beside the case
    'hoses': {'at': [0.0, 0.0, -0.53], 'roll': 0, 'turn': 90},  # laid out on the table above the case
}
# The case sits 15 cm further toward the top of the unit than NIOSH's case dummy puts it:
# that brings the cooler and CO2 absorber inside it and leaves the bottom free for the cylinder.
CASE_SHIFT_Z = -0.12

TABLE = {'w': 1.5, 'd': 0.9, 'h': 0.04, 'color': [0.58, 0.44, 0.31, 1]}


def rx(a):
    c, s = np.cos(a), np.sin(a)
    m = np.eye(4)
    m[1, 1], m[1, 2], m[2, 1], m[2, 2] = c, -s, s, c
    return m


def rz(a):
    c, s = np.cos(a), np.sin(a)
    m = np.eye(4)
    m[0, 0], m[0, 1], m[1, 0], m[1, 1] = c, -s, s, c
    return m


def ry(a):
    c, s = np.cos(a), np.sin(a)
    m = np.eye(4)
    m[0, 0], m[0, 2], m[2, 0], m[2, 2] = c, s, -s, c
    return m


def moved(prims, m):
    out = []
    nm = np.linalg.inv(m[:3, :3]).T
    for p in prims:
        q = dict(p)
        q['v'] = (m[:3, :3] @ p['v'].T).T + m[:3, 3]
        if p['n'] is not None:
            n = (nm @ p['n'].T).T
            q['n'] = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        out.append(q)
    return out


def bounds(prims):
    v = np.concatenate([p['v'][np.unique(p['f'])] for p in prims])
    return v.min(0), v.max(0)


def box(lo, hi, mat):
    """A plain box primitive (the table top), in the scene frame."""
    x0, y0, z0 = lo
    x1, y1, z1 = hi
    faces = [  # outward normal, four corners
        ([0, 1, 0], [(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)]),
        ([0, -1, 0], [(x0, y0, z0), (x0, y0, z1), (x1, y0, z1), (x1, y0, z0)]),
        ([1, 0, 0], [(x1, y0, z0), (x1, y0, z1), (x1, y1, z1), (x1, y1, z0)]),
        ([-1, 0, 0], [(x0, y0, z0), (x0, y1, z0), (x0, y1, z1), (x0, y0, z1)]),
        ([0, 0, 1], [(x0, y0, z1), (x0, y1, z1), (x1, y1, z1), (x1, y0, z1)]),
        ([0, 0, -1], [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)]),
    ]
    v, n, f = [], [], []
    for normal, quad in faces:
        k = len(v)
        v += quad
        n += [normal] * 4
        f += [[k, k + 2, k + 1], [k, k + 3, k + 2]]   # Unity winding (clockwise), as collect() gives
    return {'v': np.array(v, float), 'n': np.array(n, float), 'uv': None, 'f': np.array(f), 'mat': mat}


def dummies(roots, parent):
    _, pt = roots[parent]
    base = B.trs(pt)
    return {ch.read().m_GameObject.read().m_Name: base @ B.trs(ch.read()) for ch in pt.m_Children}


def main():
    data = Path(sys.argv[1])
    env = UnityPy.load(str(data / 'resources.assets'))
    roots = B.find_roots(env)
    textures = B.Textures(B.OUT / 'tex')
    dm = dummies(roots, 'InstallDummies_7_2_13')
    dm['clip_InstallDummy'] = dummies(roots, 'installDummies_04072014_2')['clip_InstallDummy']

    lie = rx(-np.pi / 2)   # meshes are Y-up; the dummies use Z for depth
    # case frame, depth -> Y up, then over onto its back so the open side faces up
    to_scene = rz(np.pi) @ rx(-np.pi / 2) @ np.linalg.inv(dm['case_InstallDummy'])

    objects, mats = [], []

    def add(name, prims, local_mats, budget):
        prims = B.simplify(prims, budget)
        for p in prims:
            p['mat'] += len(mats)
        mats.extend(local_mats)
        objects.append((name, prims))

    case_prims, case_mats = [], []
    for root, budget in CASE:
        prims, pm = B.collect(roots[root][1], textures)
        m = to_scene @ dm['case_InstallDummy'] @ lie
        for p in prims:
            p['mat'] += len(case_mats)
        case_mats.extend(pm)
        case_prims += B.simplify(moved(prims, m), budget)
    lo, hi = bounds(case_prims)
    # centre the case on the table, its back resting on the table top
    shift = np.eye(4)
    shift[:3, 3] = [-(lo[0] + hi[0]) / 2, -lo[1], -(lo[2] + hi[2]) / 2]
    case_shift = np.eye(4)
    case_shift[2, 3] = CASE_SHIFT_Z
    objects.append(('case', moved(case_prims, case_shift @ shift)))
    mats.extend(case_mats)

    for pid, (root, dummy, budget) in PARTS.items():
        prims, pm = B.collect(roots[root][1], textures)
        if dummy:
            m = shift @ to_scene @ dm[dummy + '_InstallDummy'] @ lie
            prims = moved(prims, m)
        else:
            place = PLACED[pid]
            a, b = bounds(prims)
            m = np.eye(4)
            m[:3, 3] = -(a + b) / 2
            prims = moved(prims, ry(np.radians(place['turn'])) @ rz(np.radians(place['roll'])) @ m)
            a, b = bounds(prims)
            t = np.eye(4)
            t[:3, 3] = np.array(place['at']) - [(a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2]
            prims = moved(prims, t)
        add(pid, prims, pm, budget)

    mats.append({'color': TABLE['color'], 'tex': None, 'blend': False, 'name': 'table'})
    w, d, h = TABLE['w'], TABLE['d'], TABLE['h']
    objects.insert(0, ('table', [box([-w / 2, -h, -d / 2], [w / 2, 0, d / 2], len(mats) - 1)]))

    flat = [p for _, prims in objects for p in prims]
    B.write_glb(OUT, flat, mats, meshes=[(name, len(prims)) for name, prims in objects])
    for name, prims in objects:
        a, b = bounds(prims)
        print(f'{name:10} {sum(len(np.unique(p["f"])) for p in prims):6} verts  x {a[0]:+.2f}..{b[0]:+.2f}'
              f'  y {a[1]:+.2f}..{b[1]:+.2f}  z {a[2]:+.2f}..{b[2]:+.2f}')
    print(f'{OUT.name}: {OUT.stat().st_size // 1024} KB')


if __name__ == '__main__':
    main()
