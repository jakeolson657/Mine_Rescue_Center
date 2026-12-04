"""Timbering practice data.

timbering_data.json: the worksheet problems. Lengths are in feet and y runs down
the page. `min` is the length of the stored solution, which is the fewest
timbers a long computer search could find.
timbering_repository.json: {CompetitionProblem pk: [{doc, page}, ...]} for every
archive problem that calls for timbers. The page images are made by
timber_pipeline/render_maps.py.
"""
import json
from functools import lru_cache
from pathlib import Path

HERE = Path(__file__).resolve().parent


@lru_cache(maxsize=1)
def worksheet_problems():
    return json.loads((HERE / 'timbering_data.json').read_text(encoding='utf-8'))


@lru_cache(maxsize=1)
def repository_pages():
    data = json.loads((HERE / 'timbering_repository.json').read_text(encoding='utf-8'))
    return {int(pk): pages for pk, pages in data.items()}
