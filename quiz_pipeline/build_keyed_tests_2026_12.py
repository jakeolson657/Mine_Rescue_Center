"""Quizzes for every written test whose key was in the archive but had no quiz
(Dec 2026 audit): the 2026 Southwest BG4 test, ten older tests with an attached
key, and nine whose key is printed or marked inside the test PDF itself.

Writes quiz_pipeline/keyed_2026_12/<source_pk>.json (load each with
insert_one_quiz.py) and renders the BG4 parts diagrams to media/quiz_images/.
Any count, letter or wording mismatch aborts; nothing is guessed.

Usage: python quiz_pipeline/build_keyed_tests_2026_12.py
"""
import json, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
import django
django.setup()
import fitz
from django.conf import settings
from pages.models import ProblemDocument

OUT = os.path.join(ROOT, 'quiz_pipeline', 'keyed_2026_12')
IMG = os.path.join(settings.MEDIA_ROOT, 'quiz_images')
os.makedirs(OUT, exist_ok=True)
os.makedirs(IMG, exist_ok=True)

Q_RE = re.compile(r'^\s*(\d{1,3})\s*\.\)?\s*(.*)$')
C_RE = re.compile(r'^\s*([A-Ea-e])\s*[.)]\s*(.*)$')
CITE = re.compile(r'\s*\(?\s*Page\s+\d+\s*,\s*Question.*$|\s*Ch\.?\s*-?\s*\d+.*$', re.S)

# Verified misspellings, corrected in the quiz text only. Each must match.
FIXES = {
    2076: [('seconday', 'secondary'), ('mine forman', 'mine foreman')],
    2020: [('metal status', 'mental status')],
    2029: [('have ben scraped', 'have been scraped'),
           ('Common examples and hydrocodone', 'Common examples are hydrocodone')],
    1109: [('poritions', 'portions'), ('classfications', 'classifications'),
           ('responsive-ness', 'responsiveness'), ('catagories', 'categories'),
           ('give to slow breaths', 'give two slow breaths')],
    134: [('effective when set up ling distances', 'effective when set up long distances')],
    137: [('p-plastics', 'plastics'), ('sealed are be severed', 'sealed area be severed'),
          ('sealed fired area', 'sealed fire area'), ('Auxillary', 'Auxiliary')],
    139: [('stopping/bulkead', 'stopping/bulkhead'),
          ('they should ?', 'they should?'),
          ('high enough to that', 'high enough so that')],
    141: [('Line brattice is use to', 'Line brattice is used to')],
}


def src(pk):
    d = ProblemDocument.objects.get(pk=pk)
    return d, fitz.open(d.file.path)


def squash(t):
    t = re.sub(r'_{2,}', '______', t.replace('\xa0', ' '))
    t = re.sub(r'\s+', ' ', t).strip()
    t = re.sub(r'(?<=[A-Za-z0-9])- (?=[A-Za-z0-9_])', '-', t)      # words split at a line end
    t = re.sub(r'(?<=[A-Za-z0-9])(?=_{6})', ' ', t)                # a blank run into its neighbours
    return re.sub(r'(?<=_{6})(?=[A-Za-z0-9])', ' ', t)


def parse(lines, skip=None):
    """[(text, tag)] -> [{n, stem, choices: [text], tags: [set]}]. A number only
    starts a question when it is the next one expected."""
    qs, cur = [], None
    for text, tag in lines:
        if not text.strip() or (skip and re.search(skip, text)):
            continue
        m, c = Q_RE.match(text), C_RE.match(text)
        n = len(qs) + 1
        if m and (int(m[1]) == n or (qs and int(m[1]) == qs[-1]['n'] + 1)
                  or (qs and int(m[1]) == qs[-1]['n'] + 2)) and (not qs or len(qs[-1]['c']) >= 2):
            cur = {'n': int(m[1]), 'q': m[2], 'c': [], 't': []}
            qs.append(cur)
        elif cur is None:
            continue
        elif c and c[1].lower() == 'abcde'[len(cur['c'])]:
            cur['c'].append(c[2]); cur['t'].append({tag})
        elif cur['c']:
            cur['c'][-1] += ' ' + text; cur['t'][-1].add(tag)
        else:
            cur['q'] += ' ' + text
    return qs


def page_lines(doc, pages=None, sort=False):
    out = []
    for i in (range(len(doc)) if pages is None else pages):
        out += [(l, None) for l in doc[i].get_text(sort=sort).split('\n')]
    return out


def marked_lines(doc, pages, fill):
    """Text lines tagged True when a highlight rectangle sits behind them."""
    out = []
    for i in pages:
        rects = [g['rect'] for g in doc[i].get_drawings() if g.get('fill') == fill]
        rows = {}
        for b in doc[i].get_text('dict')['blocks']:
            for l in b.get('lines', []):
                x0, y0, x1, y1 = l['bbox']
                key = next((k for k in rows if abs(k - y1) < 3), y1)
                rows.setdefault(key, []).append((x0, ''.join(s['text'] for s in l['spans']), l['bbox']))
        for y in sorted(rows):
            parts = sorted(rows[y])
            t = ' '.join(p[1] for p in parts)
            hit = any(r.y0 < (p[2][1] + p[2][3]) / 2 < r.y1 and r.x0 < p[2][2] and r.x1 > p[2][0]
                      and p[1].strip() for p in parts for r in rects)
            out.append((t, hit))
    return out


def by_letters(qs, key):
    assert [q['n'] for q in qs] == sorted(key), ([q['n'] for q in qs], sorted(key))
    return [(q['q'], q['c'], 'ABCDE'.index(key[q['n']])) for q in qs]


def by_mark(qs):
    out = []
    for q in qs:
        hit = [i for i, t in enumerate(q['t']) if True in t]
        assert len(hit) == 1, (q['n'], q['c'], q['t'])
        out.append((q['q'], q['c'], hit[0]))
    return out


def by_words(items, key):
    """Scanned tests read by eye: the key gives the answer's wording."""
    assert len(items) == len(key)
    out = []
    for (stem, choices), ans in zip(items, key):
        hit = [i for i, c in enumerate(choices) if c.lower() == ans.lower()]
        assert len(hit) == 1, (stem, ans)
        out.append((stem, choices, hit[0]))
    return out


def letters(s):
    return dict(enumerate(s.replace(' ', ''), 1))


def key_text(pk):
    return ''.join(p.get_text() for p in fitz.open(ProblemDocument.objects.get(pk=pk).answer_key.path))


def word_key(pk, n):
    k = re.findall(r'(?m)^\s*(\d+)\.\s*(.+?)\s*\(SOF', key_text(pk))
    assert [int(a) for a, _ in k] == list(range(1, n + 1)), k
    return [b for _, b in k]


def write(pk, rows, count):
    d = ProblemDocument.objects.get(pk=pk)
    questions = []
    fixes = {f: 0 for f in FIXES.get(pk, [])}

    def tidy(t):
        t = squash(t)
        for f in fixes:
            if f[0] in t:
                t = t.replace(*f); fixes[f] += 1
        return t
    for row in rows:
        stem, choices, right = row[:3]
        stem = tidy(CITE.sub('', squash(stem)))
        choices = [tidy(c) for c in choices]
        assert stem and len(choices) >= 2 and all(choices), (pk, stem, choices)
        assert len({c.lower() for c in choices}) == len(choices), (pk, stem, choices)
        q = {'text': stem, 'choices': [{'text': c, 'is_correct': i == right} for i, c in enumerate(choices)]}
        if len(row) > 3:
            q['image_rel'] = row[3]
        questions.append(q)
    assert len(questions) == count, (pk, len(questions), count)
    assert all(fixes.values()), (pk, 'correction no longer matches', fixes)
    with open(os.path.join(OUT, f'{pk}.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump({'source_pk': pk, 'title': d.title, 'questions': questions}, f, indent=1, ensure_ascii=False)
    pos = [next(i for i, c in enumerate(q['choices']) if c['is_correct']) for q in questions]
    print(pk, d.title, len(questions), 'answers', ''.join('ABCDE'[p] for p in pos))


# --- 2026 Southwest Regional (Carlsbad) BG4 -------------------------------
def southwest_bg4():
    pk = 2192
    d, doc = src(pk)
    qs = parse(page_lines(doc, [0, 1]))
    key = re.findall(r'(?m)^\s*(\d+)\.\s*([A-C]),\s*(.+?)\s*\((?:SOF #\d+|BG-4|Harness Assembly|Breathing Hose Assembly)\)',
                     key_text(pk))
    assert [int(k[0]) for k in key] == list(range(1, 21)), key
    rows = [(q['q'], q['c']) for q in qs]
    # (page, image, crop bottom as a fraction, [(part no., designation)])
    parts = [(2, 'bg4', 0.560, [(7, '______ Valve'), (10, '______ Box'),
                                (16, '______/refillable cartridge'), (17, 'Pressure Reducer ______')]),
             (3, 'harness', 0.497, [(1, 'Shoulder ______ Assembly'), (4, 'Hose Strap ______'),
                                    (5, 'Adjusting Belt ______'), (8, '______')]),
             (4, 'breathing_hose', 0.602, [(5, '______ Hose'), (9, '______ Cap')])]
    n = 10
    for pg, name, bottom, items in parts:
        rel = f'quiz_images/2026_southwest_bg4_{name}.png'
        page = doc[pg]
        r = page.rect
        clip = fitz.Rect(r.width * .12, r.height * .085, r.width * .85, r.height * bottom)
        page.get_pixmap(clip=clip, dpi=150).save(os.path.join(settings.MEDIA_ROOT, rel))
        text = page.get_text()
        for no, label in items:
            n += 1
            m = re.search(rf'(?m)^\({n}\)\s*\na\.\s*(.+)\nb\.\s*(.+)\nc\.\s*(.+)', text)
            printed = squash(label.replace('______', f'({n}) ________'))
            assert re.search(rf'(?m)^{no}\s*\n{re.escape(printed)[:8]}', squash_lines(text)), (no, printed)
            rows.append((f'Part {no}: {label}', [m[1], m[2], m[3]], rel))
    norm = lambda s: re.sub(r'\s+', '', s.replace('–', '-')).lower()
    out = []
    for row, (num, letter, words) in zip(rows, key):
        i = 'ABC'.index(letter)
        assert norm(row[1][i]) == norm(words), (num, row[1][i], words)   # letter and wording agree
        out.append((row[0], row[1], i) + row[2:])
    write(pk, out, 20)


def squash_lines(t):
    return '\n'.join(squash(l) for l in t.split('\n'))


# --- Tests with an attached key -------------------------------------------
def wkmi_2026_first_aid():
    pk = 2020
    _, doc = src(pk)
    key = {int(a): b for a, b in re.findall(r'(?m)^\s*(\d+)\.\s*([A-C])\s*$', key_text(pk))}
    # Q5 was printed without its blank, which gives the answer away.
    rows = by_letters(parse(page_lines(doc)), key)
    q5 = rows[4]
    assert 'should be considered inadequate' in squash(q5[0]) and q5[1][q5[2]].strip() == 'considered'
    rows[4] = (squash(q5[0]).replace('be considered', 'be ______'), q5[1], q5[2])
    write(pk, rows, 15)


def loveland_2023_first_aid():
    pk = 287
    _, doc = src(pk)
    k = re.split(r'(?m)^[ ]*(\d+)\.\s', key_text(pk))[1:]
    key = {int(n): re.search(r'_+\s*([ABC])\s?_+', b)[1] for n, b in zip(k[::2], k[1::2])}
    write(pk, by_letters(parse(page_lines(doc)), key), 15)


SE24 = [
    ('Urethane foam is an effective sealant when used around the ______ of a seal.', ['Edges', 'Surface', 'Perimeter']),
    ('Rescue teams may encounter many ______ while fighting fires directly by hand.', ['Gases', 'Obstacles', 'Hazards']),
    ('If a team member must return to the fresh air base because of a ______ it is standard practice among teams for the entire team to go back with that person.', ['Malfunction', 'Problem', 'Failure']),
    ('A self-contained breathing apparatus is a completely portable unit that supplies oxygen or air ______ of the surrounding atmosphere.', ['Separately', 'Independently', 'Individually']),
    ('The IDLH of Nitrogen Dioxide is ______ ppm.', ['20', '25', '1200']),
    ('When appropriate, a fire area is not un-sealed until the oxygen content is low enough to make ______ impossible and the carbon monoxide has disappeared.', ['Fires', 'Ignitions', 'Explosions']),
    ('______ force inert gases into areas where they are trying to remove the oxygen leg of the fire triangle.', ['Firefighters', 'Ventilation', 'Rescuers']),
    ('Clean dry air at sea level is made up of ______ percent nitrogen and 21 percent oxygen.', ['72', '79', '78']),
    ('When you have located a barricade, you should try to determine whether the ______ inside are still alive and conscious.', ['Miners', 'Survivors', 'People']),
    # Printed "any carbon monoxide"; the Statement of Fact it cites says "carbon material".
    ('Carbon monoxide is a product of ______ combustion of any carbon material.', ['Incomplete', 'Complete', 'Partial']),
]
HARLAN24_1 = [
    ('Before a fresh-air base is ______, gas tests should be made in all dead ends and high places between the old and new fresh-air base.', ['built', 'used', 'advanced']),
    ('Gas ______ must be taken in the returns near the fire area to determine if the mine atmosphere is potentially explosive.', ['readings', 'test', 'checks']),
    ('The lower explosive limit for ______ is 4.0 percent.', ['nitrogen', 'hydrogen', 'sulfide']),
    ('The lower explosive limit for ______ ______ is 12.5 percent.', ['carbon dioxide', 'sulfur dioxide', 'carbon monoxide']),
    ('A team is a unit made up of ______ working toward a common goal.', ['teams', 'individuals', 'miners']),
    ('______ foam is an effective sealant when used around the perimeter of a seal.', ['Expansion', 'Free', 'Urethane']),
    ('Rescue Teams may encounter many ______ while fighting fires directly by hand.', ['hazards', 'hours', 'burns']),
    ('Overcasts are used to permit ______ air currents to cross without the intake air short circuiting to the return.', ['certain', 'all', 'two']),
    ('Before a rescue team goes ______, it will attend a briefing session.', ['outside', 'home', 'underground']),
    ('Coking or ______ streamers, if encountered, should be reported in location and size.', ['sprite', 'coke', 'pepsi']),
]
HARLAN24_2 = [
    ('A fresh-air base is established at the point where conditions no longer permit ______ exploration.', ['team', 'barefaced', 'advanced']),
    ('Small hydrogen ______, known as hydrogen "pops" are fairly common in firefighting.', ['fires', 'clusters', 'explosions']),
    ('The specific gravity of carbon monoxide is ______.', ['0.9762', '0.9672', '0.2976']),
    ('Seals should be built at locations with good ______ and even roof and ribs.', ['bottom', 'conditions', 'roof']),
    ('Once ______, survivors should never be left alone.', ['seen', 'rescued', 'observed']),
    ('The specific gravity of carbon dioxide is ______.', ['2.5911', '1.5291', '1.1925']),
    ('Breathing air containing 10 percent ______ ______ causes violent panting and can lead to death.', ['carbon dioxide', 'carbon monoxide', 'hydrogen sulfide']),
    ('The basic principle of mine ventilation is that air always moves from high to low pressure ______.', ['points', 'regions', 'bandage']),
    ('The main objective of recovery work is to put the ______ area of the mine back in operation as soon as possible.', ['fire', 'sealed', 'affected']),
    ('The IDLH for ______ ______ is 20 ppm.', ['Carbon Monoxide', 'Hydrogen Sulfide', 'Nitrogen Dioxide']),
]


def practice_2021():
    for pk in (134, 136, 137, 139, 141):
        doc = fitz.open(ProblemDocument.objects.get(pk=pk).answer_key.path)
        qs = parse(marked_lines(doc, range(len(doc)), (1.0, 1.0, 0.0)))
        if pk == 139:   # the key highlights no answer for question 10; the owner confirmed (a)
            q10 = qs[9]
            assert q10['n'] == 10 and not any(True in t for t in q10['t'])
            q10['t'][0] = {True}
        write(pk, by_mark(qs), 15)


# --- Tests whose key is inside the PDF ------------------------------------
def alabama_2026():
    d1, d2, fa = src(2027)[1], src(2028)[1], src(2029)[1]
    grab = lambda t: {int(a): b for a, b in re.findall(r'(?m)^\s*(\d+)\.\s+([A-C])\s*$', t)}
    k1, k2 = d2[3].get_text(), d2[4].get_text()   # the Day 2 file carries both days' keys
    assert 'KEY' in k1 and 'DAY 1' in k1 and 'KEY' in k2 and 'DAY 2' in k2
    write(2027, by_letters(parse(page_lines(d1, [0, 1])), grab(k1)), 10)
    write(2028, by_letters(parse(page_lines(d2, [0, 1])), grab(k2)), 10)
    assert 'KEY' in fa[3].get_text()
    write(2029, by_letters(parse(page_lines(fa, [0, 1, 2])), grab(fa[3].get_text())), 15)


def craig_2019():
    """One PDF: Day 1 marked, Day 1 blank, Day 2 marked, Day 2 blank."""
    _, doc = src(1604)
    head = r'2019 craig, co|^\s*(Name|Team)\s*_'
    rows = []
    for pages in ([0, 1], [4, 5]):
        rows += by_mark(parse(marked_lines(doc, pages, (0.0, 1.0, 0.0)), skip='(?i)' + head))
    write(1604, rows, 20)


def southern_2014_first_aid():
    _, doc = src(1109)
    key = {int(a): b for a, b in re.findall(r'(?m)^\s*(\d+)\s+([A-D])\s+\d+', doc[6].get_text(sort=True))}
    assert sorted(key) == list(range(1, 31)), key
    key.pop(4)      # question 4 is not on the printed test
    write(1109, by_letters(parse(page_lines(doc, range(6), sort=True)), key), 29)


def midwest_2014_mx6():
    _, doc = src(2072)
    key = {int(a): b for i in (6, 7, 8) for a, b in re.findall(r'(?m)^(\d+)\s*\n([A-D])\s*\n', doc[i].get_text())}
    assert sorted(key) == list(range(1, 31)), sorted(key)
    skip = (r'^\s*2014\s*$|NCD Mine Rescue|^\s*\d\s*$|^MX6 Multi-Gas Detector\s*$|^MX6 iBrid Multi-Gas Instrument'
            r'|^Instruction Manual|^Revision 6')
    write(2072, by_letters(parse(page_lines(doc, range(6)), skip=skip), key), 30)


DC1 = [     # scanned; pages 3-4 are the hand-marked master
    ('The explosive range of methane/air mixture (normally 5-15%) will change if?', ['Certain other combustible gases are present', 'Coal dust is suspended in the atmosphere', 'There is less than 12.1% oxygen in the atmosphere', 'All of the above']),
    # B is struck and A circled over it: the marker's correction. The other 2021
    # practice test (doc 136, Q3) keys the same answer.
    ('An elevated concentration of nitrogen in mine air can be harmful because?', ['It can lower the oxygen content in the air', 'It is highly explosive', 'It is toxic', 'All of the above']),
    ('Oxides of nitrogen can occur in a mine atmosphere?', ['When certain explosives are used', 'When diesel powered equipment is being used', 'When electric equipment produces arcs or sparks', 'All of the above']),
    ('Acetylene would normally be found in a mine atmosphere where?', ['Diesel equipment is used', 'Methane has burned or exploded in air with a lowered oxygen content', 'Leakage has occurred from adjacent oil or gas wells', 'Battery charging stations are located']),
    ('Two gasses that are highly soluble in water are?', ['Methane and acetylene', 'Hydrogen sulfide and hydrogen', 'Nitrogen and sulfur dioxide', 'Hydrogen sulfide and sulfur dioxide']),
    ('Feeder – Small ______ through which methane or other gas escapes from coal', ['Holes', 'Cracks', 'Seams']),
    ('Methane ______ – Sudden emission of methane from coal seam or surrounding rock', ['Outburst', 'Explosion', 'Liberation']),
    ('Area (of an airway) – Average width multiplied by average height of an airway, expressed in ______', ['Cubic Feet', 'Square Feet', 'Dimension']),
    ('Smoke Tube – Instrument used for determining direction and velocity of slow moving air (Below ______ feet per minute)', ['100', '120', '130']),
    # Printed without a blank, which gives the answer away.
    ('Debriefing – Session held when a team returns to the surface after completing an ______ to review what they saw and did', ['Mission', 'Recovery', 'Assignment']),
    ('Rock bump – Sudden, violent expulsion of coal from one or more pillars, accompanied by ______ reports and earth tremors', ['Loud', 'Quiet', 'Sudden']),
    ('Class ______ Fires – Fires that involve flammable or combustible liquids such as gasoline, diesel fuel, kerosene, and grease. They are best extinguished by excluding air or by special chemicals that affect the burning process.', ['A', 'B', 'C']),
    ('Refuge Chamber – An airtight, fire resistant room in a mine used as a method of refuge in emergencies by ______ unable to reach the surface', ['Persons', 'Individuals', 'Miners']),
    ('Rigor mortis – The progressive stiffening of the muscles that occurs several hours after death as a result of the coagulation of the ______ protein.', ['Blood', 'Tissue', 'Muscle']),
    ('Quadrant – Any of four quarters into which something is ______', ['Halved', 'Divided', 'Multiplied']),
]


def sof_practice_2014():
    """100 one-line questions, the answer letter printed after the choices; every
    answer is checked against the 2014 Statements of Fact (doc 2073)."""
    _, doc = src(2074)
    text = '\n'.join(p.get_text() for p in doc)
    _, facts = src(2073)
    ftext = '\n'.join(p.get_text() for p in facts)

    def split(t):
        out, pos = [], 0
        for n in range(1, 101):
            m = re.compile(rf'(?m)^\s*{n}(?:\.(?!\d)|\s*(?=[A-Z_“]))').search(t, pos)
            assert m, n
            out.append((m.start(), m.end())); pos = m.end()
        return [squash(t[e:(out[i + 1][0] if i < 99 else len(t))]) for i, (_, e) in enumerate(out)]
    norm = lambda s: re.sub(r'[^a-z0-9]', '', s.lower())
    rows, odd = [], []
    for n, (q, fact) in enumerate(zip(split(text), split(ftext)), 1):
        m = re.match(r'^(.*?)\s*\ba\s?\.\s*(.+?)\s*\bb\s?\.\s*(.+?)\s*\bc\s?\.\s*(.+?)(?:\s+([ABC]))?$', q)
        if not m:
            odd.append(n); continue
        ch = [m[2], m[3], m[4]]
        hit = [i for i, c in enumerate(ch) if norm(re.sub('_+', f' {c} ', m[1])) in norm(fact)]
        rows.append((n, m[1], ch, m[5], hit))
        if not m[5] or hit != ['ABC'.index(m[5])]:
            odd.append(n)
    assert odd == [6, 10, 12, 19, 35, 37, 38, 39, 43, 44, 46, 52, 54, 64, 95], odd

    out = {n: (stem, ch, 'ABC'.index(l) if l else hit[0]) for n, stem, ch, l, hit in rows}
    # 6, 19, 37 and 44 were printed without their letter: the Statement of Fact
    # settles each (one choice completes it). The rest differ from the fact only
    # in how a number is written, and were read by eye against it.
    for n in (6, 19, 37, 44):
        assert len([r for r in rows if r[0] == n][0][4]) == 1
    # Printing slips that leak the answer or garble a choice.
    out[10] = (out[10][0], ['30,000', '20,000', '40,000'], 2)
    out[12] = (out[12][0].replace('the a ______', 'the ______'), out[12][1], 2)
    out[35] = (squash('The lower explosive limit of hydrogen is ______ percent'), ['4.0', '4.3', '4.5'], 0)
    out[46] = (out[46][0], ['firedamp', 'whitedamp', 'afterdamp'], 2)
    out[51] = (out[51][0], ['test', 'analyze', 'detect', 'check'], 0)
    out[66] = (out[66][0], ['direct', 'indirect', 'safely'], 1)     # "indirect" was listed twice
    out[52] = (out[52][0], ['uses', 'absorbs', 'consumes', 'liberates'], 2)
    out[54] = (out[54][0].replace('explosive l ______', 'explosive ______'), ['amount', 'range', 'limit'], 2)
    return [out[n] for n in range(1, 101)]


def preshift_2013():
    _, doc = src(2076)
    qs = parse(page_lines(doc), skip=r'2013 Preshift Examination|Questions and Answers')
    rows = []
    for q in qs:
        hit = [i for i, c in enumerate(q['c']) if '*' in c]
        assert len(hit) == 1, q
        ch = [squash(c.replace('*', '')) for c in q['c']]
        stem, right = squash(q['q']), ch[hit[0]]
        # Three choices were printed with their number missing ("percent, 1 percent").
        ch = [c for c in ch if not c.startswith('percent')]
        # Some stems print the answer where the blank should be.
        if '___' not in stem and right not in ('True', 'False'):
            stem, n = re.subn(rf'\b{re.escape(right)}\b', '______', stem, flags=re.I)
            assert n == 1, (q['n'], stem, right)
            print('   blanked', q['n'], stem[:110])
        rows.append((stem, ch, ch.index(right)))
    return rows


if __name__ == '__main__':
    southwest_bg4()
    wkmi_2026_first_aid()
    loveland_2023_first_aid()
    write(403, by_words(SE24, word_key(403, 10)), 10)
    write(490, by_words(HARLAN24_1, word_key(490, 10)), 10)
    write(491, by_words(HARLAN24_2, word_key(491, 10)), 10)
    practice_2021()
    alabama_2026()
    craig_2019()
    southern_2014_first_aid()
    midwest_2014_mx6()
    write(143, [(q, c, 'ABCD'.index(l)) for (q, c), l in zip(DC1, 'DADBDBABBCABCCB', strict=True)], 15)
    write(2076, preshift_2013(), 100)
    write(2074, sof_practice_2014(), 100)
