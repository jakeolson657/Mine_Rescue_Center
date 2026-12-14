"""Pull the Statements of Fact out of the four contest rules PDFs.

Writes sof_pipeline/statements.json: per test, the numbered statements with
their reference (manual section or textbook chapter) split off. The rules
PDFs carry visible edit marks (red strike-throughs); FIXES below swaps in the
text as it reads once the struck words are dropped, checked against the
rendered pages.

    venv/Scripts/python sof_pipeline/extract_statements.py
"""
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RULES = ROOT / 'media' / 'training' / 'rules'

TESTS = [
    ('biopak-240r', 'section-4-bio-240r-bench-rules.pdf', 'BIOPAK 240-R BENCH STATEMENTS OF FACT'),
    ('bg4', 'section-5-bg-4-bench-rules.pdf', 'BG-4 BENCH STATEMENTS OF FACT'),
    ('bg-proair', 'section-6-bg-proair-oxygen-dosage-bench-rules.pdf', 'BG-PROAIR BENCH STATEMENTS OF FACT'),
    ('first-aid', 'section-3-first-aid-rules.pdf', 'FIRST AID STATEMENTS OF FACT'),
]

# (test, number) -> statement text with the struck-through words removed.
FIXES = {
    ('biopak-240r', 3): 'MSHA approved for use with one of the following 9-Volt batteries only: Energizer 522 and Duracell MN 1604.',
    ('biopak-240r', 89): 'Use the 1/4 inch hex driver from the service Kit to remove the flow restrictor.',
    ('first-aid', 1): 'Covid-19, hepatitis, and tetanus are commonly recommended immunization for health care providers.',
    ('first-aid', 5): 'The abdominal cavity contains the liver and most of the large intestine.',
    ('first-aid', 8): 'When lifting a patient, your feet should be placed shoulder-width apart.',
    ('first-aid', 17): 'On the lower half of the sternum is the most appropriate hand location for chest compressions on an adult.',
    # "metal status" is a typo in the rules for "mental status".
    ('first-aid', 26): 'The steps of primary assessment include forming a general impression, assessing mental status, assessing ABCs, and determining priority for transport.',
    ('first-aid', 52): 'A large triangular bandage or other cloth device used to immobilize the elbow and support the arm is called a sling.',
    ('first-aid', 71): 'The ratio of chest compressions to breaths when providing CPR to an adult is 30 compressions to 2 breaths.',
    ('first-aid', 90): 'Use abdominal thrusts to relieve choking in a responsive adult or child only, not infants.',
    ('first-aid', 91): 'Give each individual thrust with the intention of relieving the obstruction, it may be necessary to repeat the thrust several times to clear the airway.',
    ('bg4', 81): 'To prepare the ice pack, fill the ice receptacle with water up to 2 inches from rim, freeze at least 16 hours at -15 degree C (5-degree F), fill to rim with water, and freeze again for another 8 hours.',
    ('bg4', 88): 'Only the following batteries are approved for use in the Sentinel: Rayovac, Eveready, Panasonic, and Ultra-life Lithium.',
    ('bg-proair', 71): 'To prepare the ice pack, insert ice packs into freezing aid, freeze at least 24 hours at -16 degree C (3-degree F), remove from freezing aid, and stack on top of each other.',
}

# The chapter number of these wrapped onto a line of its own in the PDF and
# reads like a page number to the parser.
REF_FIXES = {
    ('first-aid', 26): 'Ch.-13 pg. 259',
    ('first-aid', 36): 'Ch.-16',
    ('first-aid', 67): 'Ch.-27',
}

REF_RE = re.compile(
    r'\s*(\((?:Users?|Benchman|USER|Remote)[^()]*(?:\([^()]*\)[^()]*)*\)|Ch\.-.*)\s*$'
)


def pdf_text(pdf):
    return subprocess.run(['pdftotext', '-layout', str(pdf), '-'], capture_output=True,
                          text=True, encoding='utf-8', errors='replace').stdout


def statements(slug, pdf, heading):
    text = pdf_text(RULES / pdf)
    body = text[text.index(heading) + len(heading):]
    items, cur = [], None
    for line in body.splitlines():
        s = line.strip()
        if not s or re.fullmatch(r'\d+', s):           # blank or page number
            continue
        if s.startswith('NOTE:') or 'Cons. No.' in s or re.match(r'^[A-Z][\w -]+$', s) and cur and cur['n'] == expected_last(slug):
            if cur and cur['n'] == expected_last(slug):
                break
        m = re.match(r'^(\d+)\.\s+(.*)$', s)
        if m and int(m.group(1)) == (cur['n'] + 1 if cur else 1):
            cur = {'n': int(m.group(1)), 'raw': m.group(2)}
            items.append(cur)
        elif cur:
            cur['raw'] += ' ' + s
    out = []
    for it in items:
        raw = re.sub(r'\s+', ' ', it['raw']).strip()
        raw = re.sub(r'(\w)- (?=threatening)', r'\1-', raw)   # "life- threatening"
        ref = ''
        m = REF_RE.search(raw)
        if m:
            ref, raw = m.group(1).strip('() .'), raw[:m.start()].strip()
        ref = REF_FIXES.get((slug, it['n']), ref)
        # "Ch.-13 pg. 257" -> "Ch. 13, pg. 257"
        ref = re.sub(r'Ch\.-\s*(\d+)\s*(?:pg\.\s*(.+))?', lambda m: f"Ch. {m.group(1)}" + (f", pg. {m.group(2)}" if m.group(2) else ''), ref)
        text = FIXES.get((slug, it['n']), raw)
        if not text.endswith(('.', ')')):
            text += '.'
        out.append({'n': it['n'], 'text': text, 'ref': ref})
    return out


def expected_last(slug):
    return {'biopak-240r': 89, 'bg4': 88, 'bg-proair': 77, 'first-aid': 100}[slug]


def main():
    data = {}
    for slug, pdf, heading in TESTS:
        items = statements(slug, pdf, heading)
        assert len(items) == expected_last(slug), (slug, len(items))
        data[slug] = items
    out = Path(__file__).with_name('statements.json')
    out.write_text(json.dumps(data, indent=1, ensure_ascii=False), encoding='utf-8')
    print({k: len(v) for k, v in data.items()})


if __name__ == '__main__':
    main()
