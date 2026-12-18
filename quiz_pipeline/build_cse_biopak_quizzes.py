"""Quizzes for the CSE (Brad Matheny) BioPak 240R written tests imported in
2026-12 (local_2026_ingest/ingest_cse_biopak.py): 2024, 2025 and 2026 contests.

Each test doc's answer key PDF is Brad's own key: the statement-of-fact
questions with the correct choice in red, then the parts-identification pages
(exploded diagram + parts table + A/B/C grid, correct choice in red). Both
halves are read from the key:
  * statements: extractor.extract on the key's pages BEFORE the parts pages,
    accepted only when every question has exactly one red choice;
  * parts: parts_extract on each parts page (diagram cropped and saved to
    media/quiz_images/), again exactly one red choice per question.
A test is only written out when both halves parse completely: the statements
count must match the questions printed on the test itself, and the parts must
cover every "(NN)" number in the key. Anything short is reported, not guessed.

Usage (repo root):
  PYTHONUTF8=1 venv/Scripts/python quiz_pipeline/build_cse_biopak_quizzes.py           # report only
  PYTHONUTF8=1 venv/Scripts/python quiz_pipeline/build_cse_biopak_quizzes.py --write   # JSON + images
then insert each JSON with insert_one_quiz.py.
"""
import os, re, sys, json, argparse
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE)); sys.path.insert(0, HERE)
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
import django
django.setup()
import fitz
from django.conf import settings
from django.core.files.storage import default_storage
import extractor, parts_extract
from pages.models import ProblemDocument, Quiz

OUT = os.path.join(HERE, 'cse_biopak')
IMG_DIR = os.path.join(settings.MEDIA_ROOT, 'quiz_images')
QMARK = re.compile(r'\((\d{1,2})\)')
DEBUG = '--debug' in sys.argv


def target_docs():
    have = set(Quiz.objects.values_list('source_document_id', flat=True))
    return (ProblemDocument.objects
            .filter(title='BioPak 240R Written Test',
                    problem__competition__year__in=[2024, 2025, 2026])
            .exclude(pk__in=have)
            .select_related('problem__competition').order_by('pk'))


LETTER = re.compile(r'^([A-C])\.$')
HEADNUM = re.compile(r'^(?:\((\d{1,2})\)|(\d{1,2})\.)$')


def cse_parts_page(page, answer_key=None):
    """Parts questions on one of Brad's parts pages. Each grid column is headed
    by its question number, either "(11)" on the row above its "A." or "11."
    inline just left of it, and a page may carry several grid blocks. Returns
    (questions, clip); clip is the exploded diagram above the parts table."""
    words = page.get_text('words')
    spans = []
    for block in page.get_text('dict')['blocks']:
        for line in block.get('lines', []):
            for s in line['spans']:
                if s['text'].strip():
                    b = s['bbox']
                    spans.append({'x0': b[0], 'y0': b[1], 'x1': b[2], 'y1': b[3], 'color': s['color']})
    letters = [w for w in words if LETTER.match(w[4])]
    table_nums = {int(m) for m in QMARK.findall(page.get_text())}
    heads = []
    for w in words:
        m = HEADNUM.match(w[4])
        if not m:
            continue
        num = int(m.group(1) or m.group(2))
        if num not in table_nums:
            continue
        if m.group(2):   # "11." inline: its A. sits just to the right on the same row
            a = [l for l in letters if l[4] == 'A.' and abs(l[1] - w[1]) < 4 and 0 <= l[0] - w[2] < 25]
        else:            # "(11)" above: its A. sits on the next row, about level with it
            a = [l for l in letters if l[4] == 'A.' and 5 < l[1] - w[1] < 25 and -30 < l[0] - w[0] < 10]
        if a:
            heads.append({'num': num, 'y': w[1], 'a': min(a, key=lambda l: abs(l[0] - w[0]))})
    if not heads:
        return [], None
    questions = []
    for h in heads:
        ax, ay = h['a'][0], h['a'][1]
        col = [h['a']] + [l for l in letters if l[4] in ('B.', 'C.') and abs(l[0] - ax) < 8 and 0 < l[1] - ay < 45]
        choices = []
        for lw in sorted(col, key=lambda l: l[1]):
            # text runs right of the letter up to the next letter / column number on that row
            stops = [w[0] for w in words if abs(w[1] - lw[1]) < 4 and w[0] > lw[2]
                     and (LETTER.match(w[4]) or HEADNUM.match(w[4]))]
            right = min(stops, default=1e9)
            texts = sorted([w for w in words if abs(w[1] - lw[1]) < 4 and lw[2] <= w[0] < right
                            and not LETTER.match(w[4])], key=lambda w: w[0])
            text = ' '.join(w[4] for w in texts).strip()
            red = any(parts_extract._red(parts_extract._color_at(spans, (w[0] + w[2]) / 2, (w[1] + w[3]) / 2))
                      for w in texts)
            if text:
                choices.append({'letter': lw[4][0], 'text': text, 'is_correct': red})
        if answer_key is not None:
            for c in choices:
                c['is_correct'] = c['letter'] == answer_key.get(h['num'])
        if len(choices) >= 2:
            questions.append({'num': h['num'], 'choices': choices})
    grid_top = min(h['y'] for h in heads)

    # Stems: the parts-table cell holding "(NN)" (above the grid), led by the
    # diagram callout number.
    stems = {}
    for w in words:
        if w[1] >= grid_top - 2:
            continue
        for m in QMARK.finditer(w[4]):
            num = int(m.group(1))
            my = (w[1] + w[3]) / 2
            row = sorted([t for t in words if abs((t[1] + t[3]) / 2 - my) < 6
                          and t[2] <= w[0] + 1 and t[4].strip()
                          and not QMARK.fullmatch(t[4])], key=lambda t: t[0])
            toks = [t[4] for t in row]
            if w[4] != m.group(0):   # marker glued to a word, e.g. "Pad_____(14)"
                toks.append(w[4].replace(m.group(0), ''))
            # the cell starts at its callout number: the last bare number before the marker
            starts = [i for i, t in enumerate(toks) if t.isdigit()]
            if not starts:
                continue
            toks = toks[starts[-1]:]
            part_no = toks.pop(0)
            txt = re.sub(r'_{2,}', ' ______ ', ' '.join(toks))
            txt = re.sub(r'\s+', ' ', txt).strip()
            if part_no and txt:
                stems[num] = f'Part {part_no}: {txt}'
    for q in questions:
        q['stem'] = stems.get(q['num'], '')

    # Diagram: ink between the page title and the parts table header.
    cons = [w[1] for w in words if w[4].strip().rstrip('.').lower() in ('cons', 'designation') and w[1] < grid_top]
    band_bot = (min(cons) - 18) if cons else grid_top - 40
    # stop at the parts table's top rule if it starts higher (wide horizontal line)
    rules = [r.y0 for dr in page.get_drawings() for it in dr['items'] if it[0] in ('l', 're')
             for r in [fitz.Rect(it[1], it[2]) if it[0] == 'l' else it[1]]
             if r.height < 2 and r.width > page.rect.width * 0.4 and 150 < r.y0 < band_bot + 18]
    if rules:
        band_bot = min(band_bot, min(rules) - 4)
    title_bottom = max((w[3] for w in words if w[1] < 90), default=60)
    band = fitz.Rect(0, title_bottom + 4, page.rect.width, band_bot)
    bbox = parts_extract._content_bbox(page, band)
    clip = band
    if bbox:
        clip = fitz.Rect(max(0, bbox.x0 - 8), max(0, bbox.y0 - 8),
                         min(page.rect.width, bbox.x1 + 8), min(page.rect.height, bbox.y1 + 8))
    return questions, clip


QLINE = re.compile(r'^(\d{1,2})\.(?:\s+(.*))?$')
CLINE = re.compile(r'^([A-C])\.\s*(.*)$')


def cse_statements(doc, upto, answer_key=None):
    """Brad's statement questions: "N. stem" (may wrap) then "A./B./C. choice"
    lines. Correct = a red choice, or the letter in `answer_key`."""
    lines = []
    for pi in range(min(upto, len(doc))):
        for b in doc[pi].get_text('dict')['blocks']:
            for l in b.get('lines', []):
                t = ''.join(x['text'] for x in l['spans']).strip()
                if t:
                    red = any(parts_extract._red(x['color']) for x in l['spans']
                              if re.search(r'[A-Za-z0-9]', x['text']))
                    lines.append((t, red))
    qs, cur = [], None
    for t, red in lines:
        m, c = QLINE.match(t), CLINE.match(t)
        if c and cur is not None:
            cur['choices'].append({'letter': c.group(1), 'text': c.group(2).strip(), 'is_correct': red})
        elif m and int(m.group(1)) == 1:   # numbering restarts: anything before was directions
            qs, cur = [], {'num': 1, 'stem': m.group(2) or '', 'choices': []}
            qs.append(cur)
        elif m and (cur is None or cur['choices']):
            cur = {'num': int(m.group(1)), 'stem': m.group(2) or '', 'choices': []}
            qs.append(cur)
        elif cur is not None and not cur['choices']:
            cur['stem'] = (cur['stem'] + ' ' + t).strip()
    for q in qs:
        if answer_key is not None:
            for ch in q['choices']:
                ch['is_correct'] = ch['letter'] == answer_key.get(q['num'])
        stem = q['stem']
        stem = re.sub(r'\s*\(User/Benchman:[^)]*\)\s*$', '', stem).strip()   # cited manual section
        stem = re.sub(r'\s*\(#?\d+\)\s*$', '', stem).strip()   # statement no. "(#6)" / "(15)"
        stem = re.sub(r'(?<=[A-Za-z])\ufffd(?=[a-z])', '\u2019', stem)   # apostrophe the PDF lost
        q['text'] = extractor.clean_text(stem)
        for ch in q['choices']:
            ch['text'] = extractor.clean_text(ch['text'])
    return qs


def letter_key(doc):
    """{number: letter} if the doc is a plain "1. B" answer list, else None."""
    text = '\n'.join(p.get_text() for p in doc)
    pairs = re.findall(r'^\s*(\d{1,2})\.\s*([A-C])\s*$', text, re.M)
    return {int(n): l for n, l in pairs} if len(pairs) >= 10 else None


def parts_pages(doc):
    """Indexes of pages whose text carries a parts-table "(NN)" marker."""
    """(Statement pages can cite "(35)" too, so also require the parts table header.)"""
    return [i for i, p in enumerate(doc)
            if QMARK.search(p.get_text()) and re.search(r'Designation|Cons\.', p.get_text())]


def printed_numbers(path, upto):
    """Question numbers printed on the test's statement pages ("1." ... ), used
    to check the extractor found every statement question."""
    doc = fitz.open(path)
    nums = set()
    for i in range(min(upto, len(doc))):
        for w in doc[i].get_text('words'):
            m = re.fullmatch(r'(\d{1,2})\.', w[4])
            if m:
                nums.add(int(m.group(1)))
    # the run 1..N that's contiguous from 1
    n = 0
    while n + 1 in nums:
        n += 1
    return n


def build(d, write):
    # No separate key (2026 Nevada): the paper carries its own "1. C" key page.
    key = fitz.open(default_storage.path((d.answer_key or d.file).name))
    letters = letter_key(key)
    if not d.answer_key and not letters:
        return None, 0, 0, ['no answer key']
    # Red-marked key: read everything from the key. Letter list: read the
    # questions from the unmarked test and mark them by letter.
    src = fitz.open(default_storage.path(d.file.name)) if letters else key
    pp = parts_pages(src)
    first_parts = pp[0] if pp else len(src)
    problems = []

    # statements
    mc = cse_statements(src, first_parts, letters)
    expected = printed_numbers(src, first_parts)
    if [q['num'] for q in mc] != list(range(1, expected + 1)):
        problems.append(f'statements: got {[q["num"] for q in mc]}, page prints 1-{expected}')
    if not letters and d.answer_key:
        # independent check: the general extractor must agree wherever it reads the key
        r = extractor.extract(None, default_storage.path(d.answer_key.name), max_pages=first_parts)
        if r['clean'] and r['questions']:
            mine = [next((c['text'] for c in q['choices'] if c['is_correct']), None) for q in mc]
            theirs = [next((c['text'] for c in q['choices'] if c['is_correct']), None) for q in r['questions']]
            if len(theirs) == len(mine) and theirs != mine:
                problems.append(f'statements disagree with extractor: {mine} vs {theirs}')

    # parts
    parts, wanted = [], set()
    base = re.sub(r'[^a-z0-9]+', '_', os.path.splitext(os.path.basename(d.file.name))[0].lower())[:60]
    ok = lambda q: sum(c['is_correct'] for c in q['choices']) == 1 and q.get('stem')
    for pi in pp:
        page = src[pi]
        wanted |= {int(m) for m in QMARK.findall(page.get_text())}
        # Brad's pages come in several grid layouts: take each question from
        # whichever parser reads it completely (one correct choice and a stem).
        qs_a, clip = cse_parts_page(page, letters)
        qs_b, _ = parts_extract.extract_parts_page(page, answer_key=letters)
        byn = {}
        for q in qs_b + qs_a:
            if ok(q):
                byn[q['num']] = q
        if DEBUG:
            for q in qs_a + qs_b:
                if not ok(q) and q['num'] not in byn:
                    print('   ', d.pk, 'p%d' % (pi + 1), q['num'], repr(q.get('stem')),
                          [(c['letter'], c['text'], c['is_correct']) for c in q['choices']])
        good = list(byn.values())
        if not good:
            continue
        rel = f'quiz_images/cse_{base}_p{pi + 1}.png'
        if write:
            os.makedirs(IMG_DIR, exist_ok=True)
            page.get_pixmap(clip=clip, dpi=150).save(os.path.join(settings.MEDIA_ROOT, rel))
        for q in sorted(good, key=lambda q: q['num']):
            parts.append({'num': q['num'], 'text': q['stem'],
                          'choices': [{'text': c['text'], 'is_correct': c['is_correct']} for c in q['choices']],
                          'image_rel': rel})
    got = {q['num'] for q in parts}
    if got != wanted:
        problems.append(f'parts: got {sorted(got)}, key has {sorted(wanted)}')
    if letters and set(letters) != {q['num'] for q in mc} | got:
        problems.append(f'letter key numbers {sorted(letters)} != questions')

    questions = [{'text': q['text'], 'choices': [{'text': c['text'], 'is_correct': c['is_correct']}
                                                 for c in q['choices']]} for q in mc]
    questions += [{k: q[k] for k in ('text', 'choices', 'image_rel')} for q in parts]
    for q in questions:
        if sum(c['is_correct'] for c in q['choices']) != 1 or len(q['choices']) < 2 or not q['text']:
            problems.append(f"bad question: {q['text'][:50]}")
    return {'source_pk': d.pk, 'title': d.title, 'questions': questions}, len(mc), len(parts), problems


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--write', action='store_true')
    ap.add_argument('--debug', action='store_true')
    ap.add_argument('pks', nargs='*', type=int)
    a = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    ok = 0
    for d in target_docs():
        if a.pks and d.pk not in a.pks:
            continue
        quiz, nmc, npt, problems = build(d, a.write)
        c = d.problem.competition
        flag = 'OK ' if not problems else 'NO '
        print(f'{flag}{d.pk} {c.year} {c.name[:40]:40} statements {nmc:2} parts {npt:2}',
              '; '.join(problems))
        if not problems:
            ok += 1
            if a.write:
                json.dump(quiz, open(os.path.join(OUT, f'{d.pk}.json'), 'w', encoding='utf-8'),
                          ensure_ascii=False, indent=1)
    print('complete:', ok)


if __name__ == '__main__':
    main()
