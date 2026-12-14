"""Build pages/sof_data.json, the Statements of Fact practice data.

Every statement gets one or more blanks, each a key word (or two back to
back) from the statement plus wrong answers to choose from. Blanks come from
two places, merged:

  harvested.json  real blanks and wrong answers from past written tests on
                  the site (harvest_past_blanks.py)
  blanks.txt      hand-written blanks for the rest, and fixes to harvested
                  ones (see the notes at the top of that file)

The practice page draws statements at random, picks one of each statement's
blanks and two of its wrong answers, so the same statement reads differently
from one attempt to the next.

    venv/Scripts/python sof_pipeline/extract_statements.py   # rules PDFs -> statements.json
    venv/Scripts/python sof_pipeline/harvest_past_blanks.py   # past tests  -> harvested.json
    venv/Scripts/python sof_pipeline/build_sof.py             # -> pages/sof_data.json

Fails loudly if a blank's answer isn't in its statement exactly once, or if
a statement ends up without a usable blank.
"""
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / 'pages' / 'sof_data.json'

# Display info per test, in the order the training page lists them. "count"
# is how many Statement of Fact questions the contest's written test has.
TESTS = {
    'biopak-240r': {'name': 'BioPak 240R', 'count': 10, 'rules': 'Section 4: BioPak 240R Bench Rules'},
    'bg4': {'name': 'BG4', 'count': 10, 'rules': 'Section 5: BG-4 Bench Rules'},
    'bg-proair': {'name': 'BG ProAir', 'count': 10, 'rules': 'Section 6: BG-ProAir Oxygen Dosage Bench Rules'},
    # The First Aid test words every choice with a capital letter.
    'first-aid': {'name': 'First Aid', 'count': 15, 'rules': 'Section 3: First Aid Rules', 'capitalize': True},
}

MIN_WRONG = 2


def norm(s):
    return re.sub(r'\s+', ' ', s.strip().lower())


def key(parts):
    return ' / '.join(norm(p) for p in parts)


def split_parts(s):
    return [p.strip() for p in s.split(' / ')]


def parse_blanks_file():
    ops, current = {}, None
    for lineno, line in enumerate((HERE / 'blanks.txt').read_text(encoding='utf-8').splitlines(), 1):
        line = line.strip()
        if not line or line.startswith('#'):
            continue
        m = re.fullmatch(r'\[([\w-]+) (\d+)\]', line)
        if m:
            current = (m.group(1), m.group(2))
            ops.setdefault(current, [])
            continue
        if current is None:
            sys.exit(f'blanks.txt:{lineno}: line outside a [test n] block')
        if line.startswith('-') and '=>' not in line:
            ops[current].append(('drop', split_parts(line[1:]), None, lineno))
            continue
        if '=>' not in line:
            sys.exit(f'blanks.txt:{lineno}: expected "answer => wrong | wrong"')
        answer, wrong = (s.strip() for s in line.split('=>', 1))
        kind = 'replace' if answer.startswith('!') else 'add'
        answer = split_parts(answer.lstrip('!'))
        wrongs = [split_parts(w) for w in wrong.split('|') if w.strip()]
        ops[current].append((kind, answer, wrongs, lineno))
    return ops


def boundary_ok(text, start, end):
    """The match isn't the middle of a longer word or number."""
    before = text[start - 1] if start > 0 else ' '
    after = text[end] if end < len(text) else ' '
    first, last = text[start], text[end - 1]
    if first.isdigit() or first in '+-':
        if before.isdigit() or before == '.':
            return False
        # "-5" or "+10" as a whole number: a bare 5 or 10 inside it isn't one.
        if first.isdigit() and before in '+-' and (start < 2 or text[start - 2] in ' ('):
            return False
    elif first.isalpha() and before.isalnum():
        return False
    if last.isdigit():
        if after.isdigit() or (after == '.' and end + 1 < len(text) and text[end + 1].isdigit()):
            return False
    elif last.isalpha() and after.isalpha():
        return False
    return True


def occurrences(text, word, start=0):
    found = []
    for flags in (0, re.I):
        found = [m.span() for m in re.finditer(re.escape(word), text[start:], flags)]
        found = [(a + start, b + start) for a, b in found if boundary_ok(text, a + start, b + start)]
        if found:
            break
    return found


def locate(text, answer):
    """Character spans of each answer part, in order; None if not found
    exactly once. "word@2" means the second time the word appears."""
    spans, pos = [], 0
    for i, part in enumerate(answer):
        part, _, nth = part.partition('@')
        if nth:
            hits = occurrences(text, part)
            if len(hits) < int(nth):
                return None
            hits = hits[int(nth) - 1:]
        else:
            hits = occurrences(text, part, pos)
            if i == 0 and len(occurrences(text, part)) != 1:
                return None
        if not hits:
            return None
        spans.append(hits[0])
        pos = hits[0][1]
    return spans


def match_case(word, like, capitalize):
    """Give a past test's wrong answer the same case as the right one, so a
    capital letter never gives the answer away ("Negative" next to
    "positive")."""
    if capitalize:
        return word[:1].upper() + word[1:]
    if not like[:1].isalpha():
        return word
    def acronym(w):
        return sum(c.isupper() for c in w) > 1 or any(c.isdigit() for c in w)
    words = word.split(' ')
    if like.islower():
        words = [w if acronym(w) else w[:1].lower() + w[1:] for w in words]
    elif not acronym(words[0]):
        words[0] = words[0][:1].upper() + words[0][1:]
    return ' '.join(words)


def main():
    statements = json.loads((HERE / 'statements.json').read_text(encoding='utf-8'))
    harvested = json.loads((HERE / 'harvested.json').read_text(encoding='utf-8'))
    ops = parse_blanks_file()
    problems = []

    # (test, n) -> {answer key: {"answer": [...], "wrong": [[...], ...]}}
    pools = {}
    for test, items in statements.items():
        for st in items:
            pool = {}
            for b in harvested.get(test, {}).get(str(st['n']), []):
                pool[key(b['answer'])] = {'answer': b['answer'], 'wrong': [w for w in b['wrong']]}
            for kind, answer, wrongs, lineno in ops.get((test, str(st['n'])), []):
                k = key(answer)
                if kind == 'drop':
                    if pool.pop(k, None) is None:
                        problems.append(f'blanks.txt:{lineno}: nothing harvested to drop for "{k}"')
                    continue
                if kind == 'replace':
                    if k not in pool:
                        problems.append(f'blanks.txt:{lineno}: nothing harvested to replace for "{k}"')
                    pool[k] = {'answer': answer, 'wrong': wrongs, 'written': [key(w) for w in wrongs]}
                    continue
                entry = pool.setdefault(k, {'answer': answer, 'wrong': []})
                entry.setdefault('written', [])
                have = {key(w) for w in entry['wrong']}
                for w in wrongs:
                    entry['written'].append(key(w))
                    if key(w) not in have:
                        entry['wrong'].append(w)
                        have.add(key(w))
            pools[(test, st['n'])] = pool

    # Statements worded the same in two lists (BG4 / BG-ProAir) share blanks.
    by_text = {}
    for test, items in statements.items():
        for st in items:
            by_text.setdefault(norm(st['text']), []).append((test, st['n']))
    for group in by_text.values():
        if len(group) < 2:
            continue
        merged = {}
        for ident in group:
            for k, b in pools[ident].items():
                entry = merged.setdefault(k, {'answer': b['answer'], 'wrong': [], 'written': []})
                have = {key(w) for w in entry['wrong']}
                entry['wrong'] += [w for w in b['wrong'] if key(w) not in have]
                entry['written'] += b.get('written', [])
        for ident in group:
            pools[ident] = json.loads(json.dumps(merged))

    out = []
    totals = {}
    for test, meta in TESTS.items():
        cap = meta.get('capitalize', False)
        built = []
        for st in statements[test]:
            text = st['text']
            blanks = []
            for k, b in pools[(test, st['n'])].items():
                where = f"{test} {st['n']} [{k}]"
                answer = b['answer']
                if any(len(p.split()) > 2 for p in answer) or len(answer) > 2:
                    problems.append(f'{where}: a blank is one key word, at most two back to back')
                    continue
                spans = locate(text, answer)
                if spans is None:
                    problems.append(f'{where}: answer not found exactly once in "{text}"')
                    continue
                answer = [text[a:e] for a, e in spans]   # as the statement words it
                wrong, seen = [], {key(answer)}
                for w in b['wrong']:
                    if len(w) != len(answer):
                        problems.append(f'{where}: wrong answer {w} has the wrong number of blanks')
                        continue
                    if cap or key(w) not in b.get('written', []):
                        w = [match_case(x, a, cap) for x, a in zip(w, answer)]
                    if key(w) in seen or any('none of the' in x.lower() for x in w):
                        continue
                    seen.add(key(w))
                    wrong.append(w)
                if len(wrong) < MIN_WRONG:
                    problems.append(f'{where}: needs at least {MIN_WRONG} wrong answers')
                    continue
                # The text around each blank; the question drops the final period.
                parts, pos = [], 0
                for a, e in spans:
                    parts.append(text[pos:a])
                    pos = e
                parts.append(re.sub(r'\.$', '', text[pos:]))
                shown = [match_case(a, a, cap) for a in answer]
                blanks.append({'parts': parts, 'answer': shown, 'wrong': wrong})
            if not blanks:
                problems.append(f'{test} {st["n"]}: no usable blank')
            built.append({'n': st['n'], 'ref': st['ref'], 'blanks': blanks})
        totals[test] = sum(len(s['blanks']) for s in built)
        out.append({'slug': test, **{k: v for k, v in meta.items() if k != 'capitalize'}, 'statements': built})

    if problems:
        print('\n'.join(problems))
        sys.exit(f'{len(problems)} problem(s); nothing written')
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    for test, n in totals.items():
        print(f'{test}: {len(statements[test])} statements, {n} blanks')
    print(f'wrote {OUT.relative_to(HERE.parent)} ({OUT.stat().st_size // 1024} KB)')


if __name__ == '__main__':
    main()
