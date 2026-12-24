"""Timbering practice data.

timbering_data.json: the worksheet problems. Lengths are in feet and y runs down
the page. `solution` is one layout that passes, not a target to beat: patient
problems follow Figures 4 and 5 of the rulebook. `learn` names the tutorial sections
(heading ids in tutorial.html) that teach what the problem tests.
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
