"""Build the 24 answer keys for the site owner's round of 2026 written tests, in the
owner's key format (letter, answer, supporting reference). Run
fix_written_tests_2026.py --no-keys first, so the quizzes hold the corrected answers.

Statement of Fact answers must complete their Statement of Fact, and part names must
be on the named diagram's parts list, or nothing is written. Tests written from the
MSHA 3027 manual cite its pages. MX6 pages are those of the MX6 iBrid Operation Guide,
Revision 11 (October 30, 2014); other editions are paged differently.

Writes OUT/<name>.docx + .pdf and media/problems/<stored name>.pdf. Needs Word.
Usage: python local_2026_ingest/build_written_keys_2026.py KMI_KEY.docx OUT_DIR [--check | pk ...]
"""
import difflib, json, os, re, shutil, sys
import fitz
from build_national_coal_tests import ROOT, para, run, write_docx
sys.path.insert(0, ROOT)
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
import django
django.setup()
from pages.models import Quiz
from fix_written_tests_2026 import KEYS, SHORT, stored_name

RULES = os.path.join(ROOT, 'media/training/rules')
FACTS = {k: {s['n']: s['text'] for s in v} for k, v in json.load(
    open(os.path.join(ROOT, 'sof_pipeline/statements.json'), encoding='utf-8')).items()}

def numbered(file, heading, mark):
    """The coal and preshift statements, which are not in statements.json."""
    text = '\n'.join(p.get_text() for p in fitz.open(os.path.join(RULES, file)))
    text = text[[m.start() for m in re.finditer(heading, text)][-1]:]
    out, at, n = {}, 0, 1
    while m := re.compile(rf'^\s*{n}{mark}', re.M).search(text, at):
        if n > 1:
            out[n - 1] = ' '.join(text[at:m.start()].split())
        at, n = m.end(), n + 1
    out[n - 1] = ' '.join(text[at:at + 400].split())
    return out


FACTS['coal'] = numbered('section-1-coal-mine-rescue-rules.pdf', r'STATEMENTS OF FACT\s+MINE RESCUE', r'\)')
FACTS['preshift'] = numbered('section-7-preshift-rules.pdf', r'STATEMENTS OF FACT PRESHIFT CONTEST', r'\.\s')
assert (len(FACTS['coal']), len(FACTS['preshift'])) == (200, 100), (len(FACTS['coal']), len(FACTS['preshift']))

SOF = {  # Statement of Fact numbers, in question order
    2053: ('preshift', '84 85 92 100 43 71 77 41 37 7'), 2024: ('preshift', '11 20 30 41 51 59 64 71 77 92'),
    1902: ('first-aid', '1 87 53 43 19 9 6 25 17 37 54 62 44 46 48'),
    2020: ('first-aid', '3 11 15 20 23 26 30 32 50 54 67 73 79 85 94'),
    2027: ('coal', '1 11 3 14 26 34 36 41 43 46'), 2028: ('coal', '56 57 63 66 70 76 85 82 113 186'),
    2029: ('first-aid', '4 6 9 18 23 30 35 41 51 63 76 83 80 93 98'),
    1781: ('first-aid', '18 19 23 26 40 41 52 56 71 74 86 90 93 78 100'),
    1821: ('coal', '2 1 3 12 14 22 30 42 45 50'), 1823: ('coal', '58 62 64 66 70 76 80 83 89 196'),
    1827: ('first-aid', '17 21 27 35 43 45 49 53 57 60 61 65 70 73 84'),
    1782: ('bg4', '40 42 44 46 48 50 52 54 56 58'), 1796: ('bg4', '40 42 44 46 48 50 52 54 56 58'),
    1784: ('bg-proair', '10 11 12 13 14 15 16 17 18 19'),
    2036: ('bg4', '1 2 3 4 5 6 7 8 9 10'), 2038: ('bg4', '20 21 22 23 24 25 26 27 28 29'),
    2037: ('bg-proair', '30 21 22 23 24 25 26 27 28 29'), 2039: ('bg-proair', '60 61 62 63 64 65 66 67 68 69'),
}
REWORDED = {(2028, 9)}   # "Decreases" for the statement's "reduces": same meaning, so the answer stands
WMRA_BG4 = [('BG-4', '3')] + [('BG-4', '11'), ('BG-4', '17')] + [('FPS 7000 Mask', x) for x in ('1', '9', '15A')] \
    + [('Sentinel', x) for x in ('2', '7', '8', '13')]
PARTS = {  # (diagram, part number) for the questions after the statements; WVU quizzes name them already
    1782: WMRA_BG4, 1796: WMRA_BG4,
    1784: [('BG-ProAir', x) for x in ('5', '10', '14', '16')] + [('Refill Absorber', x) for x in ('3', '6', '11-13')]
    + [('Ice Cooler, Complete', x) for x in '123'],
}
MX6 = 'MX6 Manual Rev. 11, p. '
MANUAL = {  # MSHA 3027 pages; anything longer than a page number is printed as it stands
    2034: '4-13 2-5 4-6 5-11 2-25 2-22 2-22 2-21 2-21 2-20 2-19 2-17 2-16 2-16 3-5 3-5 3-10 3-21 3-16 3-22 '
          '4-7 4-12 4-12 4-17 4-26 4-31 5-10 7-3 7-4 7-7'.split(),
    2035: '1-9 2-15 2-16 2-18 2-19 4-13 2-22 2-19 2-21 2-15 3-4 3-8 3-8 4-13 4-13 3-16 4-5 5-5 5-7 5-7 '
          '5-6 5-7 7-13 4-25 4-14 3-18 6-8 6-7 6-7 6-6'.split(),
    1825: '1-7 2-5 2-5 2-5 2-8 2-9 2-14 2-14 2-15 2-21 2-24 3-4 3-5 3-5 3-7 4-8 4-10 5-4 5-5 5-10 '
          '5-10 5-39 5-43 6-6 6-10 6-14 7-7 7-8 7-10 7-11'.split(),
    1780: '1-3 1-7 1-14 1-4 3-4 4-28 4-21 4-5 4-12 5-12 3-9 6-8 7-3 3-5 3-15 5-12 4-9 5-18 4-12 7-10 '
          '2-6 2-6 2-16 2-20 2-22 2-14 2-15 2-18 2-7 2-20'.split(),
    1785: '2-14 2-16 2-27 2-28 2-17 2-22 2-15 2-27 2-18 2-22 3-17 3-17 3-17 3-54'.split()
    + ['Technician Rules, p. 22', 'Technician Rules, p. 18', 'Technician Rules, p. 13', 'Technician Rules, p. 13', '3-10', '3-4',
       MX6 + '17', 'Technician Rules, p. 10', 'Technician Rules, p. 8', MX6 + '36', 'Technician Rules, p. 10',
       'Technician Rules, p. 10', 'Technician Rules, p. 10', 'Technician Rules, p. 10', 'Technician Rules, p. 8', 'Technician Rules, p. 9'],
    1786: ['2-27', '2-22', '4-25', '2-16', '6-11', '30 CFR 49.2(a)', '30 CFR 49.8(b)', 'MINER Act, Section 5',
           '30 U.S.C. 876(b)(2)(D)', 'GAO-08-424, p. 44', 'First Aid SOF #44', 'First Aid SOF #42', 'First Aid Rules, p. 50',
           'First Aid SOF #56', MX6 + '5', MX6 + '11', MX6 + '4', '30 CFR 49.4(c)',
           'Metal/Nonmetal Rules, p. 20', '3-10', 'Metal/Nonmetal Rules, p. 21', '2-15', '3-16', '3-22', 'Metal/Nonmetal Rules, p. 21',
           MX6 + '6', '2-20', '2-17', '2-27', '30 U.S.C. 820(a)(2)'],
}


def norm(s):
    return re.sub(r'[^a-z0-9%<>+.-]', '', s.lower().replace('’', "'")).strip('.')


def squash(doc):
    return ' '.join(' '.join(p.get_text() for p in doc).split())


def diagrams(*files):
    out = {}
    for f in files:
        for page in fitz.open(os.path.join(RULES, f)):
            t = ' '.join(page.get_text().split())
            m = re.match(r'(?:\d+ )?(.+?) 1 (?:2 )?Cons\. No', t)
            if m and len(m[1]) < 60:
                out.setdefault(m[1].replace(' (Revised Drawing)', ''), norm(t))
    return out


BG4 = diagrams('section-5-bg-4-bench-rules.pdf')
# part 11: the 2026 rules strike out "Compression" and write in "Reaction", which get_text() runs together
VALVES = BG4['Drain/Relief/Minimum Valve Assembly']
assert '11compressionreactionring' in VALVES
BG4['Drain/Relief/Minimum Valve Assembly'] = VALVES.replace('11compressionreactionring', '11reactionring')
PROAIR = diagrams('section-6-bg-proair-oxygen-dosage-bench-rules.pdf', 'past/2025-bg-proair-bench-rules.pdf')
PROAIR['Breathing Air Cooler, PCM'] = PROAIR.pop('Breathing air Cooler, PCM, Compl.')


def statement(pk, n, text, answer, bank, sof):
    fact = FACTS[bank][sof]
    blanks = re.sub(r'_{3,}(?:[ -]_{3,})*', '\0', text)
    parts = re.split(r'(?: and | / |, )', answer) if blanks.count('\0') == 2 else [answer]
    full = blanks
    for i in range(blanks.count('\0')):
        full = full.replace('\0', parts[min(i, len(parts) - 1)], 1)
    plain = re.sub(r'\s*\((?:30 CFR|MSHA).*', '', fact)
    score = difflib.SequenceMatcher(None, norm(full).replace('percent', '%'), norm(plain).replace('percent', '%'), autojunk=False).ratio()
    if score < .96:
        print(f'  {pk} q{n} {score:.2f}: {full}\n       SOF {sof}: {fact}')
    assert (pk, n) in REWORDED or all(norm(p) in norm(fact) for p in parts), (pk, n, answer, fact)
    assert score > .4, (pk, n)
    return f'SOF #{sof}'


def part(pk, n, text, answer, spec):
    lists = PROAIR if 'ProAir' in KEYS[pk][1] else BG4
    if spec:
        name = spec[0]
        full = re.sub(r'^(?:Part )?[\dA-Z-]+[:.] ', '', text)
        full = re.sub(r'_{3,}(?:\s+_{3,})*', answer, full)
    else:
        name, full = text.split(': Part ')[0], answer
    full = full.replace('Talley', 'Tally')   # misspelled on the test
    number = spec[1] if spec else text.split(': Part ')[1]
    want = norm(full) if lists is PROAIR else norm(number + full)   # ProAir lists print the numbers separately
    assert want in lists[name], (pk, n, name, full, lists[name])
    return name


def key_rows(pk):
    rows = []
    for q in Quiz.objects.get(source_document=pk).questions.order_by('sort_order').prefetch_related('choices'):
        n = len(rows) + 1
        letter, answer = next((l, c.text) for l, c in zip('ABCDE', q.choices.order_by('sort_order')) if c.is_correct)
        if pk in MANUAL:
            r = MANUAL[pk][n - 1]
            ref = f'MSHA 3027, p. {r}' if re.fullmatch(r'\d-\d+', r) else r
        else:
            bank, nums = SOF[pk]
            nums = nums.split()
            if n <= len(nums):
                ref = statement(pk, n, q.text, answer, bank, int(nums[n - 1]))
            else:
                ref = part(pk, n, q.text, answer, PARTS[pk][n - 1 - len(nums)] if pk in PARTS else None)
        rows.append((letter, answer[0].upper() + answer[1:], ref))
    want = len(MANUAL[pk]) if pk in MANUAL else len(SOF[pk][1].split()) + (10 if SOF[pk][0] in ('bg4', 'bg-proair') else 0)
    assert len(rows) == want, (pk, len(rows), want)
    return rows


def body(pk, title, rows):
    if pk in MANUAL:
        cited = 'references supporting each answer are listed' if any(not r.startswith('MSHA 3027') for *_, r in rows) \
            else 'MSHA 3027 training manual pages supporting each answer are referenced'
        note = f'Meant to be used in conjunction with the rules document. The {cited} in parentheses.'
    else:
        extra = ' and apparatus diagrams' if SOF[pk][0] in ('bg4', 'bg-proair') else ''
        note = (f'Meant to be used in conjunction with the rules document. The Statements of Fact (SOF){extra} '
                'supporting each answer are referenced in parentheses.')
    out = [para('', run(title, 'Aptos', 24)), para('<w:spacing w:after="240"/>', run(note, 'Aptos', 16))]
    gap = 240 if len(rows) <= 20 else 30   # 30 answers still fit one page
    for row in rows:
        out.append(para('<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>'
                        f'<w:spacing w:after="{gap}"/><w:contextualSpacing w:val="0"/>', run('{}, {} ({})'.format(*row), 'Aptos', 22)))
    return ''.join(out)


def main(template, out, *only):
    keys = {pk: key_rows(pk) for pk in KEYS}   # everything is checked before anything is written
    if only == ('--check',):
        return keys
    import win32com.client
    os.makedirs(out, exist_ok=True)
    word = win32com.client.DispatchEx('Word.Application')
    try:
        for pk, rows in keys.items():
            if only and str(pk) not in only:
                continue
            contest, kind = KEYS[pk]
            title = f"2026 {contest} {re.sub('^BG', 'Draeger BG', kind)} Written Test Key"
            path = os.path.abspath(os.path.join(out, f'2026 {SHORT.get(contest, contest)} {kind} Written Test Key'))
            write_docx(template, path + '.docx', title, body(pk, title, rows), None)
            doc = word.Documents.Open(path + '.docx', ReadOnly=True, AddToRecentFiles=False)
            doc.ExportAsFixedFormat(path + '.pdf', 17)
            doc.Close(False)
            made = fitz.open(path + '.pdf')
            text = squash(made)
            for n, row in enumerate(rows, 1):
                assert ' '.join('{}. {}, {} ({})'.format(n, *row).split()) in text, (title, n, row, text)
            shutil.copyfile(path + '.pdf', os.path.join(ROOT, 'media', stored_name(pk)))
            print(pk, len(rows), 'answers,', len(made), 'page(s)', title)
    finally:
        word.Quit(False)


if __name__ == '__main__':
    main(*sys.argv[1:])
