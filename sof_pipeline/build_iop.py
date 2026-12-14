"""Build pages/iop_data.json: Identification of Parts questions for the
practice written tests, worded the way the contest written tests word them.

Recent tests (2023-2026) ask ten parts questions from two or three of the
rules' diagrams, e.g. "Part 2: Demand ______ Tube" with three choices: one
word of the part's name blanked, the diagram beside it. For every part in
pages/parts_data.json this lists the words that can be blanked and, for
each, wrong answers to draw from, best first:

  - wrong answers a past written test on the site used for that same part
    and word (read from the local db.sqlite3), kept as the test had them;
  - otherwise close alternatives (Tube -> Line, Hose) followed by words that
    sit in the same place in the apparatus' other part names, the same
    diagram's first ("Demand ______ Tube": Constant, Oxygen, Bypass).

A blank marked "good" has wrong answers from a past test or the NEAR list
below; the practice test prefers those. The Identification of Parts practice pages don't use this file: they ask
for whole part names, straight from parts_data.json.

    venv/Scripts/python sof_pipeline/build_iop.py
"""
import json
import re
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
PARTS = ROOT / 'pages' / 'parts_data.json'
DB = ROOT / 'db.sqlite3'
OUT = ROOT / 'pages' / 'iop_data.json'

# Words never blanked: joining words and the rules' bookkeeping.
SKIP = {'for', 'with', 'of', 'and', 'the', 'in', 'on', 'c/a', 'complete', 'compl', 'compl.',
        'left', 'right', 'black', 'red', 'blue', 'part', 'bg', 'proair', 'mm', 'nm', 'kt', 'torx'}

# Misspelled wrong answers on past tests; not reused.
MISSPELLED = {'couling', 'cannister', 'fastner', 'presure', 'pressuretrancducer', 'talley'}

# Close alternatives a test writer would offer for a word.
NEAR = {
    'tube': ['Line', 'Hose', 'Pipe'], 'hose': ['Tube', 'Line', 'Pipe'], 'line': ['Tube', 'Hose'],
    'ring': ['Washer', 'Seal', 'Gasket'], 'rings': ['Washers', 'Seals', 'Bands'], 'o-ring': ['Washer', 'Gasket', 'Seal'],
    'washer': ['Ring', 'Gasket', 'Spacer'], 'gasket': ['Seal', 'Washer', 'O-Ring'], 'seal': ['Gasket', 'Washer', 'Ring'],
    'sealing': ['Locking', 'Retaining', 'Securing'], 'clamp': ['Clip', 'Bracket', 'Strap'], 'clip': ['Clamp', 'Hook', 'Latch'],
    'cap': ['Cover', 'Plug', 'Lid'], 'cover': ['Cap', 'Lid', 'Shield'], 'lid': ['Cap', 'Cover', 'Top'],
    'plug': ['Cap', 'Stopper', 'Insert'], 'spring': ['Coil', 'Washer', 'Spacer'], 'springs': ['Coils', 'Washers', 'Spacers'],
    'screw': ['Bolt', 'Fastener', 'Rivet'], 'screws': ['Bolts', 'Fasteners', 'Rivets'], 'nut': ['Bolt', 'Washer', 'Cap'],
    'strap': ['Belt', 'Band', 'Harness'], 'belt': ['Strap', 'Band', 'Harness'], 'buckle': ['Clip', 'Clasp', 'Latch'],
    'knob': ['Dial', 'Handle', 'Button'], 'button': ['Knob', 'Switch', 'Key'], 'handle': ['Grip', 'Strap', 'Knob'],
    'valve': ['Port', 'Fitting', 'Regulator'], 'fitting': ['Connector', 'Coupling', 'Adapter'],
    'connector': ['Fitting', 'Coupling', 'Adapter'], 'connection': ['Fitting', 'Coupling', 'Adapter'],
    'coupling': ['Connector', 'Fitting', 'Adapter'], 'adapter': ['Fitting', 'Connector', 'Coupling'],
    'adaptor': ['Fitting', 'Connector', 'Coupling'], 'housing': ['Shell', 'Casing', 'Body'], 'shell': ['Housing', 'Casing', 'Cover'],
    'body': ['Housing', 'Shell', 'Frame'], 'frame': ['Body', 'Housing', 'Bracket'], 'disc': ['Plate', 'Seat', 'Flap'],
    'seat': ['Disc', 'Base', 'Seal'], 'diaphragm': ['Membrane', 'Disc', 'Bellows'], 'cylinder': ['Bottle', 'Tank', 'Canister'],
    'canister': ['Cartridge', 'Container', 'Housing'], 'cartridge': ['Canister', 'Container', 'Housing'],
    'assembly': ['Unit', 'Housing', 'Set'], 'label': ['Tag', 'Decal', 'Sticker'], 'filter': ['Screen', 'Pad', 'Mesh'],
    'screen': ['Filter', 'Mesh', 'Plate'], 'sieve': ['Screen', 'Filter', 'Mesh'], 'pad': ['Cushion', 'Mat', 'Liner'],
    'mats': ['Pads', 'Screens', 'Liners'], 'mask': ['Facepiece', 'Respirator', 'Shield'], 'visor': ['Lens', 'Shield', 'Window'],
    'window': ['Lens', 'Visor', 'Screen'], 'key': ['Pin', 'Clip', 'Tag'], 'lock': ['Latch', 'Clip', 'Catch'],
    'latch': ['Lock', 'Catch', 'Clip'], 'lever': ['Handle', 'Arm', 'Switch'], 'hook': ['Clip', 'Clasp', 'Catch'],
    'bracket': ['Clamp', 'Mount', 'Holder'], 'driver': ['Wrench', 'Key', 'Socket'], 'wrench': ['Spanner', 'Driver', 'Key'],
    'spanner': ['Wrench', 'Driver', 'Key'], 'screwdriver': ['Wrench', 'Driver', 'Spanner'], 'tool': ['Pick', 'Key', 'Hook'],
    'cooler': ['Chiller', 'Canister', 'Container'], 'sensor': ['Gauge', 'Switch', 'Transducer'],
    'gauge': ['Meter', 'Sensor', 'Indicator'], 'reducer': ['Regulator', 'Valve', 'Sensor'],
    'regulator': ['Reducer', 'Valve', 'Sensor'], 'baffle': ['Plate', 'Screen', 'Divider'], 'spacer': ['Washer', 'Shim', 'Bushing'],
    'hinge': ['Pivot', 'Pin', 'Joint'], 'nozzle': ['Spout', 'Fitting', 'Tip'], 'socket': ['Fitting', 'Port', 'Coupling'],
    'flap': ['Disc', 'Cover', 'Gate'], 'door': ['Cover', 'Lid', 'Hatch'], 'plate': ['Disc', 'Base', 'Cover'],
    'pin': ['Bolt', 'Rivet', 'Key'], 'splint': ['Brace', 'Plate', 'Bar'], 'bag': ['Bladder', 'Pouch', 'Sack'],
    'inhalation': ['Exhalation', 'Intake', 'Inlet'], 'exhalation': ['Inhalation', 'Outlet', 'Exhaust'],
    'upper': ['Lower', 'Outer', 'Top'], 'lower': ['Upper', 'Inner', 'Bottom'], 'inner': ['Outer', 'Lower', 'Upper'],
    'outer': ['Inner', 'Upper', 'Lower'], 'top': ['Bottom', 'Upper', 'Front'], 'bottom': ['Top', 'Lower', 'Base'],
    'interior': ['Exterior', 'Inner', 'Internal'], 'exterior': ['Interior', 'Outer', 'External'],
    'external': ['Internal', 'Exterior', 'Outer'], 'front': ['Rear', 'Top', 'Side'], 'feed': ['Supply', 'Return', 'Line'],
    'return': ['Feed', 'Supply', 'Exhaust'], 'demand': ['Constant', 'Bypass', 'Flow'], 'constant': ['Demand', 'Bypass', 'Variable'],
    'bypass': ['Demand', 'Relief', 'Emergency'], 'relief': ['Drain', 'Bypass', 'Minimum'], 'drain': ['Relief', 'Minimum', 'Bypass'],
    'minimum': ['Maximum', 'Relief', 'Drain'], 'shoulder': ['Chest', 'Waist', 'Neck'], 'waist': ['Chest', 'Shoulder', 'Hip'],
    'chest': ['Shoulder', 'Waist', 'Neck'], 'neck': ['Head', 'Chest', 'Chin'], 'head': ['Neck', 'Chin', 'Crown'],
    'flexible': ['Pliable', 'Rubber', 'Breathing'], 'corrugated': ['Ribbed', 'Flexible', 'Breathing'],
    'toroidal': ['Circular', 'Rubber', 'Flat'], 'breathing': ['Inhalation', 'Exhalation', 'Air'],
    'wheel': ['Knob', 'Crank', 'Dial'], 'stop': ['Block', 'Pin', 'Guard'], 'bow': ['Loop', 'Arc', 'Spring'],
    'bridge': ['Bracket', 'Frame', 'Plate'], 'anchor': ['Mount', 'Clip', 'Hook'], 'loop': ['Ring', 'Strap', 'Hook'],
    'set': ['Kit', 'Case', 'Pack'], 'blade': ['Bit', 'Tip', 'Head'], 'display': ['Screen', 'Panel', 'Window'],
    'piece': ['Part', 'Fitting', 'Section'], 'carrier': ['Holder', 'Tray', 'Bracket'], 'box': ['Case', 'Housing', 'Panel'],
    'arm': ['Lever', 'Rod', 'Bar'], 'form': ['Mold', 'Frame', 'Tray'], 'exchanger': ['Cooler', 'Radiator', 'Absorber'],
    'fixture': ['Adapter', 'Gauge', 'Fitting'], 'fluid': ['Spray', 'Solution', 'Gel'], 'tubing': ['Hose', 'Line', 'Pipe'],
    'webbing': ['Strap', 'Belt', 'Band'], 'collar': ['Stem', 'Connector', 'Sleeve'], 'block': ['Body', 'Housing', 'Plate'],
    'dust': ['Dirt', 'Splash', 'Debris'], 'sinter': ['Mesh', 'Paper', 'Carbon'], 'turning': ['Rotating', 'Adjusting', 'Locking'],
    'sliding': ['Adjusting', 'Locking', 'Quick'], 'locking': ['Sealing', 'Retaining', 'Securing'],
    'retaining': ['Locking', 'Sealing', 'Securing'], 'quick': ['Snap', 'Push', 'Twist'], 'split': ['Snap', 'Lock', 'Retaining'],
    'double': ['Single', 'Twin', 'Triple'], 'flat': ['Round', 'Pan', 'Hex'], 'hex': ['Flat', 'Torx', 'Phillips'],
    'transparent': ['Clear', 'Protective', 'Plastic'], 'approval': ['Warning', 'Type', 'Rating'],
    'warning': ['Approval', 'Caution', 'Instruction'], 'carrying': ['Lifting', 'Support', 'Grab'],
    'swivel': ['Angle', 'Rotating', 'Straight'], 'angle': ['Swivel', 'Elbow', 'Straight'], 'elbow': ['Angle', 'Tee', 'Straight'],
    'wing': ['Hex', 'Lock', 'Cap'], 'reaction': ['Retaining', 'Sealing', 'Locking'], 'directional': ['Exhalation', 'Relief', 'Check'],
    'ventilation': ['Pressure', 'Breathing', 'Sealing'], 'buddy': ['Warning', 'Status', 'Signal'], 'copper': ['Rubber', 'Brass', 'Steel'],
    'bursting': ['Safety', 'Relief', 'Pressure'], 'safety': ['Locking', 'Retaining', 'Sealing'],
    'speech': ['Voice', 'Exhalation', 'Inhalation'], 'vent': ['Relief', 'Exhaust', 'Drain'], 'test': ['Leak', 'Flow', 'Pressure'],
    'leak': ['Flow', 'Pressure', 'Seal'], 'pneumatic': ['Hydraulic', 'Oxygen', 'Pressure'], 'torque': ['Hex', 'Socket', 'Precision'],
    'remote': ['Main', 'Digital', 'Bypass'], 'coolant': ['Center', 'Ice', 'Top'], 'ice': ['Coolant', 'Cold', 'Gel'],
    'green': ['Black', 'Steel', 'Yellow'], 'tally': ['Name', 'ID', 'Safety'],
    'tension': ['Coil', 'Return', 'Locking'], 'scrubber': ['Absorber', 'Filter', 'Cooling'], 'switch': ['Pressure', 'Control', 'Sensor'],
    'holding': ['Retaining', 'Locking', 'Mounting'], 'adjusting': ['Tension', 'Locking', 'Retaining'],
    'rocker': ['Lever', 'Pivot', 'Swing'], 'drainage': ['Relief', 'Exhaust', 'Overflow'], 'harness': ['Strap', 'Belt', 'Assembly'],
    'oxygen': ['Air', 'Bypass', 'Breathing'], 'pressure': ['Flow', 'Oxygen', 'Air'],
}

BLANK = re.compile(r'_{2,}(?:\s*_{2,})*')


def norm(s):
    return re.sub(r'[^a-z0-9]+', ' ', s.lower()).strip()


def bare(token):
    """The word in a token, without punctuation around it ("w/Pressure" -> "Pressure")."""
    return re.sub(r'^w/', '', token.strip(',.()'))


def blankable(name):
    """(index, word, role) for each token that can be blanked. role is
    'noun' for the last word of a phrase (before a comma, a paren, "for" or
    "with", or the end), 'first' for the name's first word, else 'mid'."""
    tokens = name.split()
    seg_end = set()
    for i, t in enumerate(tokens):
        nxt = tokens[i + 1] if i + 1 < len(tokens) else None
        if t.endswith(',') or nxt is None or nxt.startswith('(') or nxt.lower() in ('for', 'with'):
            seg_end.add(i)
    out = []
    for i, t in enumerate(tokens):
        w = bare(t)
        if (not w or w.lower() in SKIP or not re.search(r'[A-Za-z]{2}', w) or re.search(r'\d', w)
                or '/' in w or re.fullmatch(r'[A-Z]{2,4}', w)):
            continue
        out.append((i, w, 'noun' if i in seg_end else 'first' if i == 0 else 'mid'))
    return out


def harvest(units):
    """{(unit slug, normalized part name): {answer word lower: [wrong, ...]}}"""
    if not DB.exists():
        return {}
    con = sqlite3.connect(DB)
    kinds = {'biopak-240r': ('biopak', '240'), 'bg-proair': ('proair', 'pro air'), 'bg4': ('bg4', 'bg-4', 'bg 4')}
    names = {u['slug']: {norm(p['name']) for a in u['assemblies'] for p in a['parts']} for u in units}
    found = {}
    for quiz_id, title in con.execute('select id, title from pages_quiz'):
        t = title.lower()
        slug = next((s for s, keys in kinds.items() if any(k in t for k in keys)), None)
        if slug is None:
            continue
        for qid, text in con.execute(
                "select id, text from pages_quizquestion where quiz_id=? and image != ''", (quiz_id,)):
            m = re.search(r"is the '([^']*)'", text) or re.match(r'^(?:Part\s*)?[\w.-]+[:.]\s*(.*)$', text)
            if not m or len(BLANK.findall(m.group(1))) != 1:
                continue
            template = m.group(1).strip()
            choices = con.execute('select text, is_correct from pages_quizchoice where question_id=?', (qid,)).fetchall()
            right = [c for c, ok in choices if ok]
            if len(right) != 1 or len(right[0].split()) != 1:
                continue
            filled = norm(BLANK.sub(right[0], template))
            if filled not in names[slug]:
                continue
            wrong = [c for c, ok in choices if not ok and len(c.split()) == 1
                     and norm(c) != norm(right[0]) and c.lower() not in MISSPELLED]
            if len(wrong) < 2:
                continue
            pool = found.setdefault((slug, filled), {}).setdefault(right[0].lower(), [])
            pool += [w for w in wrong if norm(w) not in {norm(x) for x in pool}]
    return found


def match_case(word, like):
    if like[:1].islower():
        return word[:1].lower() + word[1:]
    return word[:1].upper() + word[1:]


def main():
    units = json.loads(PARTS.read_text(encoding='utf-8'))
    past = harvest(units)
    out, problems, stats = [], [], {}
    for unit in units:
        roles = ('noun', 'first', 'mid')
        pools = {r: [] for r in roles}
        by_assembly = {}
        for a in unit['assemblies']:
            local = {r: [] for r in roles}
            for p in a['parts']:
                for _, w, role in blankable(p['name']):
                    for bucket in (pools[role], local[role]):
                        if w.lower() not in {x.lower() for x in bucket}:
                            bucket.append(w)
            by_assembly[a['slug']] = local

        head_nouns = {w.lower() for w in pools['noun']}
        assemblies, harvested_n = [], 0
        for a in unit['assemblies']:
            parts = []
            for p in a['parts']:
                tokens = p['name'].split()
                in_name = {bare(t).lower() for t in tokens}
                real = past.get((unit['slug'], norm(p['name'])), {})
                blanks = []
                for i, w, role in blankable(p['name']):
                    good = w.lower() in real or w.lower() in NEAR
                    if w.lower() in real:
                        wrong = list(real[w.lower()])
                        harvested_n += 1
                    else:
                        # A modifier can be offered modifiers from anywhere
                        # in a name; a last word only other last words.
                        near = by_assembly[a['slug']]
                        if role == 'noun':
                            cands = NEAR.get(w.lower(), []) + near['noun'] + pools['noun']
                        else:
                            other = 'mid' if role == 'first' else 'first'
                            cands = NEAR.get(w.lower(), []) + [
                                c for c in near[role] + near[other] + pools[role] + pools[other]
                                if c.lower() not in head_nouns]
                        wrong, seen = [], {w.lower()} | in_name
                        for c in cands:
                            if c.lower() not in seen:
                                seen.add(c.lower())
                                wrong.append(c)
                        wrong = wrong[:6]
                    wrong = [match_case(x, w) for x in wrong]
                    if len(wrong) < 2:
                        continue
                    t = tokens[i]
                    start = t.index(w)
                    before = ' '.join(tokens[:i]) + (' ' if i else '') + t[:start]
                    after = t[start + len(w):] + ('' if i == len(tokens) - 1 else ' ' + ' '.join(tokens[i + 1:]))
                    blank = {'parts': [before, after], 'answer': w, 'wrong': wrong}
                    if good:
                        blank['good'] = 1
                    blanks.append(blank)
                if not blanks:
                    problems.append(f"{unit['slug']} {a['slug']} part {p['number']} {p['name']!r}: nothing to blank")
                    continue
                parts.append({'number': p['number'], 'blanks': blanks})
            assemblies.append({'slug': a['slug'], 'title': a['title'], 'image': a['image'], 'parts': parts})
        out.append({'slug': unit['slug'], 'assemblies': assemblies})
        stats[unit['slug']] = (sum(len(a['parts']) for a in assemblies), harvested_n)

    for p in problems:
        print('skipped:', p)
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    for slug, (n, h) in stats.items():
        print(f"{slug}: {n} parts, {h} blanks with a past test's wrong answers")
    print(f'wrote {OUT.relative_to(ROOT)} ({OUT.stat().st_size // 1024} KB)')


if __name__ == '__main__':
    sys.exit(main())
