"""Quiz for the 2026 Fallen Heroes First Aid Written Test (doc 2063).

Questions come from the test PDF and letters from its attached key. Each keyed
letter must agree with the answer text printed beside it, and the completed
sentence must match the cited Statement of Fact in the 2026 First Aid rules.
Writes keyed_2026_12/2063.json; load it with insert_one_quiz.py.

Usage: python quiz_pipeline/build_fallen_heroes_2026_first_aid_quiz.py
"""
import json, os, re
import fitz

HERE = os.path.dirname(os.path.abspath(__file__))
MEDIA = os.path.join(os.path.dirname(HERE), 'media')
STEM = 'problems/2026_Fallen_Heroes_Written_Tests_2026_Fallen_Heroes_First_Aid_Written_Test.pdf'
KEY = 'problems/2026_Fallen_Heroes_Mine_Rescue_Contest_First_Aid_Written_Test_Key.pdf'
RULES = 'training/rules/section-3-first-aid-rules.pdf'
BLANK = '______'
FIXES = {15: ('one-way value', 'one-way valve')}  # quiz text only


def text(rel):
    pages = (p.get_text() for p in fitz.open(os.path.join(MEDIA, rel)))
    return re.sub(r'\s+', ' ', ' '.join(pages))


def norm(s):
    return re.sub(r'[^a-z0-9]', '', s.lower())


test = text(STEM)
rules = text(RULES)
facts = norm(rules[rules.index('1. Pertussis, Covid-19'):])
key = re.findall(r'(\d+)\.\s*([ABC]), (.+?) \(SOF #(\d+)\)(?= \d+\.\s*[ABC],|\s*$)', text(KEY))
found = re.findall(r'(?<!\S)(\d+)\. (.+?) A\. (.+?) B\. (.+?) C\. (.+?)(?= \d+\. |\s*$)', test)
assert [int(k[0]) for k in key] == [int(q[0]) for q in found] == list(range(1, 16)), (key, found)

out = []
for (n, letter, answer, sof), (_, stem, *opts) in zip(key, found, strict=True):
    n = int(n)
    sof = int(sof)
    opts = [o.strip() for o in opts]
    right = opts['ABC'.index(letter)]
    assert norm(answer) == norm(right), (n, answer, right)
    stem = re.sub(r'_+(?: +_+)?', BLANK, stem).strip()
    if n in FIXES:
        assert FIXES[n][0] in stem, n
        stem = stem.replace(*FIXES[n])
    stem = re.sub(rf'(?<=\w){BLANK}', f' {BLANK}', stem)
    # SOF 1 lists "Pertussis, Covid-19, hepatitis, ..."; the test drops the
    # first word, so Pertussis fits the blank too. The key's answer is used.
    sentence = ('Pertussis, ' if n == 1 else '') + stem.replace(BLANK, right)
    assert norm(f'{sof}. {sentence}') in facts, (n, sof, sentence)
    print(n, letter, right, f'SOF {sof}')
    out.append({'text': stem, 'choices': [
        {'text': o if o[0].isdigit() else o[0].lower() + o[1:] if not stem.startswith(BLANK) else o,
         'is_correct': l == letter} for l, o in zip('ABC', opts, strict=True)]})

with open(os.path.join(HERE, 'keyed_2026_12', '2063.json'), 'w', encoding='utf-8') as f:
    json.dump({'source_pk': 2063, 'title': 'First Aid Written Test', 'questions': out},
              f, indent=1, ensure_ascii=False)
