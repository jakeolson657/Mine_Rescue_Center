"""Benching trainer data: one JSON file per apparatus (pages/bench_trainer_<slug>.json).

Each file lists the parts in assembly order, with their inspection views,
checklist and possible flaws, and the tester sequence. The trainer page runs
entirely in the browser from this data; images live in
pages/static/<image_dir>, built by bench_pipeline/.
"""
import json
from functools import lru_cache
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent
UNITS = ('bg4',)


@lru_cache(maxsize=None)
def trainer_unit(slug):
    """The trainer data for `slug`, or None."""
    if slug not in UNITS:
        return None
    with open(DATA_DIR / f'bench_trainer_{slug}.json', encoding='utf-8') as f:
        return json.load(f)
