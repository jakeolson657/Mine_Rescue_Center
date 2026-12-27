"""Quizzes for the 2026 KMI Day 1 / Day 2 written tests (docs 2055, 2056).

Both tests are image-only scans, so the questions are transcribed here. Letters
come from the key PDFs, and each keyed letter must agree with the answer text
printed beside it. Two-blank choices are joined with "&", as in the keys.
Writes keyed_2026_12/<pk>.json; load each with insert_one_quiz.py.

Usage: python build_kmi_2026_field_quizzes.py DAY1_KEY.pdf DAY2_KEY.pdf
"""
import json, os, re, sys
import fitz

B = '______'
TESTS = {
 2055: ('Day 1 Written Test', [
  (50, f'Electrical fires are "{B}" fires.', 'Class A', 'Class B', 'Class C'),
  (64, f'Foam is useful only in fighting Class {B} and {B} fires.', 'A & B', 'C & D', 'C & E'),
  (56, f'{B} exploration should stop at any point where disruptions in ventilation are found.', 'Team', 'Barefaced', 'All'),
  (12, f'An {B} of an {B} may be a jump in the pressure recording chart for the main fan.', 'sign & fire', 'reason & storm', 'indication & explosion'),
  (118, f'Any flammable {B} can {B} under certain conditions.', 'liquid & ignite', 'paper & dissolve', 'gas & explode'),
  (146, f'Class {B} fires involve combustible metals.', 'A', 'D', 'C'),
  (145, f'Class {B} fires involve flammable or combustible {B}.', 'A & metals', 'B & liquids', 'C & trash'),
  (156, f'Team {B} must not be compromised.', 'travel', 'exploration', 'safety'),
  (170, f'Elevators should be tested before use following a {B}.', 'shift', 'storm', 'disaster'),
  (195, f'Once rescued, {B} should never be left alone.', 'Members', 'survivors', 'animals'),
 ]),
 2056: ('Day 2 Written Test', [
  (13, f'Gas {B} must be taken in the returns near the fire area to determine if the mine atmosphere is potentially {B}.', 'test & dangerous', 'checks & good', 'readings & explosive'),
  (3, f'{B} fires are best extinguished by nonconducting agents such as carbon dioxide and certain dry chemicals.', 'Mine', 'Electrical', 'Large'),
  (26, f'The {B} explosive limit of hydrogen is 4.0 percent.', 'upper', 'lower', 'new'),
  (76, f'The STEL for Carbon {B} is 200 ppm.', 'Sulfide', 'Monoxide', 'Dioxide'),
  (83, f'The IDLH of Carbon {B} is 40,000 ppm.', 'Monoxide', 'Dioxide', 'Sulfide'),
  (112, f'{B} dioxide is produced by burning and by the detonation of explosives.', 'Carbon', 'Nitrogen', 'All'),
  (137, f'It is recommended that team checks be conducted every {B} to {B} minutes.', '10 & 20', '15 & 20', '20 & 30'),
  (97, f'{B} has no taste.', 'Dioxide', 'Nitrogen', 'Gas'),
  (57, f'During {B}, teams will work according to a rotation schedule.', 'fires', 'exploration', 'explosions'),
  (14, f'Seals in high volatile coalbeds are often placed {B} feet or more from the fire area.', '500', '1000', '1500'),
 ]),
}
norm = lambda s: s.replace(',', '').casefold()
here = os.path.dirname(os.path.abspath(__file__))
for (pk, (title, qs)), path in zip(TESTS.items(), sys.argv[1:3], strict=True):
    text = ' '.join(p.get_text() for p in fitz.open(path))
    assert title.split(' W')[0] in text, path
    key = re.findall(r'(\d+)\.\s+([ABC]),\s+(.+?)\s+\(SOF #(\d+)\)', text)
    assert [int(k[0]) for k in key] == list(range(1, 11)), key
    out = []
    for (n, letter, answer, sof), (cite, stem, *opts) in zip(key, qs, strict=True):
        assert int(sof) == cite and norm(opts['ABC'.index(letter)]) == norm(answer), (pk, n, letter, answer, sof)
        out.append({'text': stem, 'choices': [{'text': o, 'is_correct': l == letter} for l, o in zip('ABC', opts)]})
    with open(os.path.join(here, f'keyed_2026_12/{pk}.json'), 'w', encoding='utf-8') as f:
        json.dump({'source_pk': pk, 'title': title, 'questions': out}, f, indent=1, ensure_ascii=False)
    print(pk, title, 'key agrees', len(out))
