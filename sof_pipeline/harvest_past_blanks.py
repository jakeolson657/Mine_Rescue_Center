"""Find past written-test questions on the site that were written from a
current Statement of Fact, and keep their blank and wrong answers.

A past question matches a statement when its words, with the blank(s) as
wildcards, read straight through the statement and the blanked words are
the question's right answer. Statements whose wording or value has changed
since that test simply don't match, so stale answers never carry over.

Reads the local db.sqlite3; writes sof_pipeline/harvested.json:
{test: {statement number: [{"answer": [...], "wrong": [[...], ...], "seen": n}]}}

    venv/Scripts/python sof_pipeline/harvest_past_blanks.py
"""
import json
import re
import sqlite3
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
DB = HERE.parent / 'db.sqlite3'

# Which statement lists a past test's questions may come from. The BG4 and
# ProAir lists share most of their statements.
SOURCES = {
    'biopak': ['biopak-240r'],
    'bg4': ['bg4', 'bg-proair'],
    'proair': ['bg-proair', 'bg4'],
    'firstaid': ['first-aid'],
}

BLANK = re.compile(r'_{2,}(?:[\s/]*_{2,})*')


def kind(title):
    t = title.lower()
    if 'biopak' in t or 'bio pak' in t or 'biomarine' in t or '240' in t:
        return 'biopak'
    if 'proair' in t or 'pro air' in t:
        return 'proair'
    if 'bg4' in t or 'bg-4' in t or 'bg 4' in t:
        return 'bg4'
    if 'first aid' in t:
        return 'firstaid'
    return None


def norm(s):
    return re.sub(r'[^a-z0-9%+.-]+', ' ', s.lower()).strip(' .')


def pattern(question):
    """Regex for a statement that the question was written from: its words in
    order with any punctuation between them, each blank group a capture."""
    parts = BLANK.split(question.strip().rstrip('.?'))
    if len(parts) < 2:
        return None
    pieces = []
    for i, part in enumerate(parts):
        words = re.findall(r'[A-Za-z0-9%+]+', part)
        pieces.append(r'\W+'.join(re.escape(w) for w in words))
        if i < len(parts) - 1:
            pieces.append(r'(.+?)')
    regex = r'\W*'.join(p for p in pieces if p)
    regex = regex.replace(r'\W*(.+?)\W*', r'\W*(.+?)\W*')
    return re.compile(r'(?:^|\W)' + regex + r'(?=\W|$)', re.I)


def split_choice(text, n):
    if n == 1:
        return [text.strip()]
    for sep in (' / ', '/', ' and ', ', ', ' & ', ' - '):
        bits = [b.strip() for b in text.split(sep)]
        if len(bits) == n:
            return bits
    return None


def usable(wrong, spans):
    """A wrong answer the rules allow and that reads in the blank's place."""
    if [norm(x) for x in wrong] == [norm(s) for s in spans]:
        return False
    for w, s in zip(wrong, spans):
        if 'none of the' in w.lower() or 'all of the' in w.lower():
            return False
        if not w.strip() or len(w.split()) > max(2, len(s.split()) + 1) or len(w) > 3 * len(s) + 8:
            return False
    return True


def strip_edges(s):
    return s.strip(' ,;:()"\'')


def main():
    statements = json.loads((HERE / 'statements.json').read_text(encoding='utf-8'))
    con = sqlite3.connect(DB)
    quizzes = con.execute('select id, title from pages_quiz').fetchall()
    found = defaultdict(lambda: defaultdict(dict))
    unmatched = 0
    for quiz_id, title in quizzes:
        k = kind(title)
        if not k:
            continue
        questions = con.execute(
            "select id, text from pages_quizquestion where quiz_id=? and (image is null or image='')", (quiz_id,))
        for qid, text in questions:
            choices = con.execute('select text, is_correct from pages_quizchoice where question_id=?', (qid,)).fetchall()
            right = [c for c, ok in choices if ok]
            if len(right) != 1 or len(choices) < 3:
                continue
            pat = pattern(text)
            if not pat:
                continue
            hit = False
            for test in SOURCES[k]:
                for st in statements[test]:
                    m = pat.search(st['text'])
                    if not m:
                        continue
                    spans = [strip_edges(g) for g in m.groups()]
                    answer = split_choice(right[0], len(spans))
                    if not answer or [norm(a) for a in answer] != [norm(s) for s in spans]:
                        continue
                    # The rules' form: a blank is one key word, at most two
                    # back to back; keep to one or two blanks a question.
                    if len(spans) > 2 or any(len(s.split()) > 2 for s in spans):
                        continue
                    wrong = [split_choice(c, len(spans)) for c, ok in choices if not ok]
                    wrong = [w for w in wrong if w and usable(w, spans)]
                    if len(wrong) < 2:
                        continue
                    key = '|'.join(norm(s) for s in spans)
                    entry = found[test][st['n']].setdefault(key, {'answer': spans, 'wrong': [], 'seen': 0})
                    entry['seen'] += 1
                    have = {'|'.join(norm(x) for x in w) for w in entry['wrong']}
                    for w in wrong:
                        if '|'.join(norm(x) for x in w) not in have:
                            entry['wrong'].append(w)
                            have.add('|'.join(norm(x) for x in w))
                    hit = True
                    break
                if hit:
                    break
            unmatched += not hit
    out = {test: {n: list(blanks.values()) for n, blanks in sorted(by_n.items())}
           for test, by_n in found.items()}
    (HERE / 'harvested.json').write_text(json.dumps(out, indent=1, ensure_ascii=False), encoding='utf-8')
    for test in statements:
        covered = len(out.get(test, {}))
        print(f'{test}: {covered}/{len(statements[test])} statements have past blanks')
    print('past questions with no current statement:', unmatched)


if __name__ == '__main__':
    main()
