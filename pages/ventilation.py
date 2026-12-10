"""Ventilation practice data (Metal and Nonmetal, from IG 6 Module 3).

ventilation_data.json: the worksheet problems, built and checked by
vent_pipeline/build_worksheet.js (do not edit it by hand).
ventilation_repository.json: {CompetitionProblem pk: [{doc, page}, ...]} for
every MNM field problem with a usable map. The page images are made by
`timber_pipeline/render_maps.py ventilation`.
"""
import json
from functools import lru_cache
from pathlib import Path

HERE = Path(__file__).resolve().parent


@lru_cache(maxsize=1)
def worksheet_problems():
    return json.loads((HERE / 'ventilation_data.json').read_text(encoding='utf-8'))


@lru_cache(maxsize=1)
def repository_pages():
    data = json.loads((HERE / 'ventilation_repository.json').read_text(encoding='utf-8'))
    return {int(pk): pages for pk, pages in data.items()}
