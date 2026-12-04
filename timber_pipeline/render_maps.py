"""Render the map pages used by Timbering > Repository Practice.

pages/timbering_repository.json lists, for every archive problem that calls for
timbers, the main problem map to work on (one page; more only when
the listing holds several separate problems or mines) (doc = ProblemDocument pk,
page = 1-based PDF page). Run from the project root after editing it:

    venv/Scripts/python timber_pipeline/render_maps.py

Images go to media/training/timbering/maps/{doc}-{page}.webp (media is not in
git, so copy that folder to the server). Existing images are kept.
"""
import io
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import fitz
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'media' / 'training' / 'timbering' / 'maps'
LONG_SIDE = 1700


def render(job):
    path, doc, page = job
    target = OUT / f'{doc}-{page}.webp'
    if target.exists():
        return None
    pg = fitz.open(path)[page - 1]
    zoom = LONG_SIDE / max(pg.rect.width, pg.rect.height)
    pix = pg.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
    image = Image.frombytes('RGB', (pix.width, pix.height), pix.samples)
    image.save(target, 'WEBP', quality=60, method=5)
    return target.name


def main():
    sys.path.insert(0, str(ROOT))
    os.environ['DJANGO_SETTINGS_MODULE'] = 'config.settings'
    import django
    django.setup()
    from pages.models import ProblemDocument

    OUT.mkdir(parents=True, exist_ok=True)
    listing = json.loads((ROOT / 'pages' / 'timbering_repository.json').read_text(encoding='utf-8'))
    files = {d.pk: d.file.path for d in ProblemDocument.objects.all() if d.file}
    jobs = {(files[p['doc']], p['doc'], p['page']) for pages in listing.values() for p in pages if p['doc'] in files}
    with ProcessPoolExecutor() as pool:
        made = [name for name in pool.map(render, sorted(jobs), chunksize=4) if name]
    print(f'{len(jobs)} map pages, {len(made)} newly rendered')


if __name__ == '__main__':
    main()
