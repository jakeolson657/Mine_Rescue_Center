"""Rebuild the 2026 BioPak 240R written test keys in the site owner's key format
(answer text plus the Statement of Fact or parts diagram that supports it).

The issued keys were letter lists (Post 6: the test with answers in red). The
letters are kept. Each one is checked against the issued key, the quiz and the
2026 bench rules: a statement answer must appear in its Statement of Fact, and
a completed part name must appear on its diagram's parts list. Run
fix_biopak_2026_tests.py and fix_biopak_2026_quizzes.py first: they correct the
three issued answers that disagree with the rules (Utah and Nevada question 9,
Smokeaters question 5).

Writes OUT/<name>.docx + .pdf and media/problems/<stored name>.pdf. Needs Word.
Usage: python local_2026_ingest/build_biopak_2026_keys.py KMI_KEY.docx OUT_DIR
"""
import json, os, re, shutil, sys
import fitz
import win32com.client
from build_national_coal_tests import ROOT, para, run, write_docx
sys.path.insert(0, ROOT)
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
import django
django.setup()
from pages.models import ProblemDocument, Quiz
from attach_biopak_2026_keys import CONTESTS, stored_name


def norm(s):
    return re.sub(r'[^a-z0-9]', '', s.lower())


def squash(doc):
    return ' '.join(' '.join(p.get_text() for p in doc).split())


SOF = {s['n']: s['text'] for s in json.load(open(os.path.join(
    ROOT, 'sof_pipeline/statements.json'), encoding='utf-8'))['biopak-240r']}
DIAGRAMS = {}
for page in fitz.open(os.path.join(ROOT, 'media/training/rules/section-4-bio-240r-bench-rules.pdf')):
    m = re.match(r'\d+ (.+?) 1 (?:2 )?Cons\. No\.', ' '.join(page.get_text().split()))
    if m:
        DIAGRAMS[m[1]] = norm(page.get_text())


def issued_letters(pk, path):
    doc = fitz.open(path)
    if pk != 1787:
        return dict((int(n), l) for n, l in re.findall(r'(\d+)\.\s*([ABC])(?= |$)', squash(doc)))
    def is_red(c):
        return c >> 16 > 0xC0 and (c >> 8 & 255) < 0x40 and (c & 255) < 0x40
    return [norm(s['text']) for page in doc for b in page.get_text('dict')['blocks'] for l in b.get('lines', [])
            for s in l['spans'] if is_red(s['color']) and norm(s['text'])]  # Post 6: the red text


def statement(pk, n, stem, answer, test):
    full = re.sub(r'_{3,}(?:\s+_{3,})?', answer, stem)
    fits = [k for k, t in SOF.items() if norm(full) in norm(t)]
    m = re.search(re.escape(' '.join(stem.split())[:30]) + r'.*?\(#?(\d+)\)', test)
    cited = int(m[1]) if m else None
    sof = cited if cited in fits or not fits else fits[0]
    if not fits:
        assert cited and norm(answer) in norm(SOF[cited]), (pk, n, full, cited)
        print(f'   {pk} q{n} not word for word: {full!r}\n      SOF {cited}: {SOF[cited]}')
    return f'SOF #{sof}'


def diagram(pk, n, stem, answer):
    m = re.match(r'Part (\d+): (.*)', stem)
    part = norm(m[1] + re.sub(r'_{3,}', answer, m[2]))
    fits = [name for name, text in DIAGRAMS.items() if part in text]
    assert len(fits) == 1, (pk, n, stem, answer, fits)
    return fits[0]


def key_rows(pk):
    doc = ProblemDocument.objects.get(pk=pk)
    test = squash(fitz.open(doc.file.path))
    issued_path = os.path.join(ROOT, 'media', CONTESTS[pk][2])
    rows = []
    for q in Quiz.objects.get(source_document=doc).questions.prefetch_related('choices'):
        letter, answer = next((l, c.text) for l, c in zip('ABC', q.choices.all(), strict=True) if c.is_correct)
        n = len(rows) + 1
        ref = diagram(pk, n, q.text, answer) if q.text.startswith('Part ') else statement(pk, n, q.text, answer, test)
        rows.append((letter, answer, ref))
    assert len(rows) == 20, (pk, len(rows))
    issued = issued_letters(pk, issued_path)
    if pk == 1787:
        red = ' '.join(issued)
        for letter, answer, _ in rows:
            assert norm(answer) in red, (answer, issued)
    else:
        assert issued == {n: r[0] for n, r in enumerate(rows, 1)}, (pk, issued)
    return rows


def body(title, rows):
    out = [para('', run(title, 'Aptos', 24)),
           para('<w:spacing w:after="240"/>', run(
               'Meant to be used in conjunction with the rules document. The Statements of Fact (SOF) and apparatus '
               'diagrams supporting each answer are referenced in parentheses.', 'Aptos', 16))]
    for letter, answer, ref in rows:
        out.append(para('<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>'
                        '<w:spacing w:after="240"/>',
                        run(f'{letter}, {answer[0].upper()}{answer[1:]} ({ref})', 'Aptos', 22)))
    return ''.join(out)


def main(template, out):
    keys = {pk: key_rows(pk) for pk in CONTESTS}   # everything is checked before anything is written
    os.makedirs(out, exist_ok=True)
    word = win32com.client.DispatchEx('Word.Application')
    try:
        for pk, rows in keys.items():
            title = f'2026 {CONTESTS[pk][0]} BioPak 240R Written Test Key'
            path = os.path.abspath(os.path.join(out, title))
            write_docx(template, path + '.docx', title, body(title, rows), None)
            doc = word.Documents.Open(path + '.docx', ReadOnly=True, AddToRecentFiles=False)
            doc.ExportAsFixedFormat(path + '.pdf', 17)
            doc.Close(False)
            made = fitz.open(path + '.pdf')
            text = squash(made)
            assert len(made) == 1 and all(f'{n}. {l}, {a[0].upper()}{a[1:]} ({r})' in text
                                          for n, (l, a, r) in enumerate(rows, 1)), (title, text)
            shutil.copyfile(path + '.pdf', os.path.join(ROOT, 'media', stored_name(pk)))
            print(pk, title)
    finally:
        word.Quit(False)


if __name__ == '__main__':
    main(*sys.argv[1:3])
