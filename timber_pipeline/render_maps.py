"""Render the map pages used by Timbering and Ventilation > Past Contests.

pages/timbering_repository.json lists, for every archive problem that calls for
timbers, the main problem map to work on (one page; more only when
the listing holds several separate problems or mines) (doc = ProblemDocument pk,
page = 1-based PDF page). Run from the project root after editing it:

    venv/Scripts/python timber_pipeline/render_maps.py              # timbering
    venv/Scripts/python timber_pipeline/render_maps.py ventilation  # ventilation
    venv/Scripts/python timber_pipeline/render_maps.py ventilation_coal  # coal ventilation

Images go to media/training/{name}/maps-hd/{doc}-{page}.webp, listed by
pages/{name}_repository.json (media is not in git, so copy that folder to the
server). Existing images are kept.
"""
import io
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import fitz
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
LONG_SIDE = 3000
CLEAN = ROOT / 'timber_pipeline' / 'clean'   # hand-cleaned page images (see merge_scans.py)


# Letters used in a page's "scrub" field, and the hues (0-360) they cover.
HUES = {'r': [(345, 360), (0, 12)], 'o': [(12, 40)], 'y': [(40, 70)], 'g': [(70, 165)],
        'c': [(165, 195)], 'b': [(195, 255)], 'u': [(255, 290)], 'p': [(290, 345)]}


def map_name(entry):
    """File name of a page's image; scrubbed pages get their own name."""
    tail = f"-s{entry['scrub']}" if entry.get('scrub') else ''
    tail += '-c' if entry.get('clean') else ''
    return f"{entry['doc']}-{entry['page']}{tail}.webp"


def scrub(image, letters):
    """Paint over marks in the given colors (vent arrows, team stops, notes), keeping black ink."""
    hsv = image.convert('HSV')
    lut = [0] * 256
    for letter in letters:
        for lo, hi in HUES[letter]:
            for h in range(256):
                if lo <= h * 360 / 256 < hi:
                    lut[h] = 255
    h, s, v = hsv.split()
    hue_ok = h.point(lut)
    strong = Image.merge('RGB', (hue_ok, s.point(lambda x: 255 if x > 60 else 0), v.point(lambda x: 255 if x > 70 else 0))).convert('L').point(lambda x: 255 if x > 250 else 0)
    # Also catch the soft edges around a colored stroke, but never dark (black) pixels.
    near = strong.filter(ImageFilter.MaxFilter(5))
    soft = Image.merge('RGB', (hue_ok, s.point(lambda x: 255 if x > 28 else 0), v.point(lambda x: 255 if x > 130 else 0))).convert('L').point(lambda x: 255 if x > 250 else 0)
    from PIL import ImageChops
    mask = ImageChops.lighter(strong, ImageChops.multiply(near, soft))
    white = Image.new('RGB', image.size, 'white')
    return Image.composite(white, image, mask)


def sharpen(image):
    """Darken faint scans and thicken hairlines so labels can be read on screen."""
    hist = image.convert('L').histogram()
    total = sum(hist)
    white = max(range(160, 256), key=lambda v: hist[v])
    run, black = 0, 0
    for black, count in enumerate(hist):
        run += count
        if run > total * 0.01:
            break
    if black > 60 and white - black > 12:
        # The darkest 1% becomes black and the paper becomes white.
        top = white - max(4, (white - black) * 0.15)
        black = min(black, top - 10)
        image = image.point(lambda v: int(max(0, min(255, (v - black) * 255 / (top - black)))))
    gray = image.convert('L')
    ink = gray.point(lambda v: 255 if v > 150 else 0)
    dark = ink.histogram()[0]
    core = ink.filter(ImageFilter.MaxFilter(3)).histogram()[0]
    if dark and core / dark < 0.35:
        image = Image.blend(image, image.filter(ImageFilter.MinFilter(3)), 0.7)
    return image


def render(job):
    path, entry, out = job
    doc, page = entry['doc'], entry['page']
    target = out / map_name(entry)
    if target.exists():
        return None
    if entry.get('clean'):
        image = Image.open(CLEAN / f'{doc}-{page}.png').convert('L')
        image.thumbnail((LONG_SIDE, LONG_SIDE), Image.LANCZOS)
        image.save(target, 'WEBP', quality=55, method=5)
        return target.name
    pg = fitz.open(path)[page - 1]
    zoom = LONG_SIDE / max(pg.rect.width, pg.rect.height)
    pix = pg.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
    image = Image.frombytes('RGB', (pix.width, pix.height), pix.samples)
    if entry.get('scrub'):
        image = scrub(image, entry['scrub'])
    image = sharpen(image)
    image.save(target, 'WEBP', quality=55, method=5)
    return target.name


def main():
    sys.path.insert(0, str(ROOT))
    os.environ['DJANGO_SETTINGS_MODULE'] = 'config.settings'
    import django
    django.setup()
    from pages.models import ProblemDocument

    name = sys.argv[1] if len(sys.argv) > 1 else 'timbering'
    out = ROOT / 'media' / 'training' / name / 'maps-hd'
    out.mkdir(parents=True, exist_ok=True)
    listing = json.loads((ROOT / 'pages' / f'{name}_repository.json').read_text(encoding='utf-8'))
    files = {d.pk: d.file.path for d in ProblemDocument.objects.all() if d.file}
    jobs = {(files[p['doc']], json.dumps(p, sort_keys=True)) for pages in listing.values() for p in pages if p['doc'] in files}
    jobs = [(path, json.loads(p), out) for path, p in sorted(jobs)]
    with ProcessPoolExecutor() as pool:
        made = [name for name in pool.map(render, jobs, chunksize=4) if name]
    print(f'{len(jobs)} map pages, {len(made)} newly rendered')


if __name__ == '__main__':
    main()
