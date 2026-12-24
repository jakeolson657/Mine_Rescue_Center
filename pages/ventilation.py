"""Ventilation practice data: Metal and Nonmetal (IG 6 Module 3) and coal
(IG 7 Module 3).

ventilation_data.json / ventilation_coal_data.json: the worksheet problems,
built and checked by vent_pipeline/build_worksheet.js (do not edit by hand).
ventilation_repository.json / ventilation_coal_repository.json:
{CompetitionProblem pk: [{doc, page}, ...]} for every field problem of that
kind with a usable map. The page images are made by
`timber_pipeline/render_maps.py ventilation` (or `ventilation_coal`).
"""
import json
from functools import lru_cache
from pathlib import Path

HERE = Path(__file__).resolve().parent

# Per kind: data file names, media folder, page names and words.
SETS = {
    'mnm': {
        'kind': 'mnm', 'coal': False,
        'name': 'Ventilation', 'audience': 'Metal and Nonmetal', 'anchor': 'mnm-ventilation', 'rules': 'section-2-mnm',
        'data': 'ventilation_data.json', 'repository': 'ventilation_repository.json',
        'media': 'ventilation', 'key': 'ventilation-done', 'map_key': 'vent-map-',
        'urls': {'tutorial': 'ventilation_tutorial', 'worksheet': 'ventilation_worksheet',
                 'repository': 'ventilation_repository', 'map': 'ventilation_map'},
    },
    'coal': {
        'kind': 'coal', 'coal': True,
        'name': 'Coal Ventilation', 'audience': 'coal', 'anchor': 'coal-ventilation', 'rules': 'section-1-coal',
        'data': 'ventilation_coal_data.json', 'repository': 'ventilation_coal_repository.json',
        'media': 'ventilation_coal', 'key': 'coal-ventilation-done', 'map_key': 'coal-vent-map-',
        'urls': {'tutorial': 'coal_ventilation_tutorial', 'worksheet': 'coal_ventilation_worksheet',
                 'repository': 'coal_ventilation_repository', 'map': 'coal_ventilation_map'},
    },
}

# The tutorial sections worksheet problems link to: {heading id: heading}.
# Each problem's `learn` list names the sections that teach it.
_SECTIONS = {
    'overcasts': 'Overcasts and Undercasts', 'doors': 'Mine Doors and Air Locks', 'regulators': 'Regulators',
    'unexplored': 'Unexplored Areas', 'smoke': 'Clearing Smoke and Gas', 'fires': 'Fires',
}
SETS['mnm']['sections'] = {
    'bulkheads': 'Bulkheads', 'brattice': 'Line Brattice', **_SECTIONS,
    'ignition': 'Explosive Gas and Ignition Sources',
}
SETS['coal']['sections'] = {
    'stoppings': 'Stoppings', 'check': 'Check Curtains', 'linecurtain': 'Line Curtain',
    'belts': 'Box Checks and Belt Regulators', **_SECTIONS, 'ignition': 'Methane and Ignition Sources',
}


@lru_cache(maxsize=None)
def worksheet_problems(kind='mnm'):
    return json.loads((HERE / SETS[kind]['data']).read_text(encoding='utf-8'))


@lru_cache(maxsize=None)
def repository_pages(kind='mnm'):
    data = json.loads((HERE / SETS[kind]['repository']).read_text(encoding='utf-8'))
    return {int(pk): pages for pk, pages in data.items()}
