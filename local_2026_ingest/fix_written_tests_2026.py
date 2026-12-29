"""Dec 28 2026: site owner's round of 2026 written tests (field, first aid, BG4,
ProAir, preshift). Database side; idempotent; run from the repo root, locally and
on the server (copy the new PDFs and quiz images up first):
  1. deletes the WKMI "First Aid Written Test (with references)" entry
  2. Northern Day 1 / Day 2 written tests, and the Coal Day 1 / 2 field problems, become
     MNM Day 1 / 2: the field briefings are headed "2026 Northern Regional M/NM"
  3. Alabama and Rocky Mountain BG4 tests lose the answer-key pages at the end; Northern MNM Day 2
     question 7 prints 0.5545 (MSHA 3027 p. 2-22) in place of .05545; WMRA Team Technician question 24
     prints 50% (MX6 manual Rev. 11 p. 36) in place of 60%
  4. quiz answers that disagree with their source, and misread choices, corrected
  5. every test in KEYS points at its key from build_written_keys_2026.py
The quizzes for the scanned tests come from quiz_pipeline/keyed_2026_12/*.json.
Questions are found by source test and text: quiz ids differ between databases."""
import os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

WMRA, SE = 'Western Mine Rescue Association Nevada Underground Mine Rescue Contest', 'Southeast Regional Mine Rescue Competition'
FH, AL = 'Fallen Heroes Mine Rescue Contest', 'Alabama State Mine Rescue Contest'
NORTH, WVU = 'Northern Mine Rescue Association Competition', 'WVU Bench Bash'
KMI, WKMI = 'Kentucky Mining Institute Mine Rescue Contest', 'Western Kentucky Mine Institute Safety Days Mine Rescue Contest'
RMMRC = '50th Annual Rocky Mountain Mine Rescue Association Contest'
SHORT = {WMRA: 'WMRA Nevada Underground Mine Rescue Contest', KMI: 'KMI Mine Rescue Contest', WKMI: 'WKMI Safety Days', RMMRC: 'Rocky Mountain Mine Rescue Association Contest'}
KEYS = {  # ProblemDocument pk: (contest, test type)
    2053: (FH, 'Preshift'), 1796: (RMMRC, 'BG4'), 1902: (KMI, 'First Aid'), 2020: (WKMI, 'First Aid'), 2024: (WKMI, 'Preshift'),
    2027: (AL, 'Field Day 1'), 2028: (AL, 'Field Day 2'), 2029: (AL, 'First Aid'),
    2034: (NORTH, 'MNM Day 1'), 2035: (NORTH, 'MNM Day 2'),
    1780: (WMRA, 'Field'), 1781: (WMRA, 'First Aid'), 1782: (WMRA, 'BG4'), 1784: (WMRA, 'BG ProAir'),
    1785: (WMRA, 'Team Technician'), 1786: (WMRA, 'Team Trainer'),
    1821: (SE, 'Coal Day 1'), 1823: (SE, 'Coal Day 2'), 1825: (SE, 'Metal Field'), 1827: (SE, 'First Aid'),
    2036: (WVU, 'BG4 Day 1'), 2037: (WVU, 'BG ProAir Day 1'), 2038: (WVU, 'BG4 Day 2'), 2039: (WVU, 'BG ProAir Day 2'),
}

P = 'problems/2026_'
TESTS = {  # pk: (issued file, corrected file, pages kept, or (misprint, correction))
    2028: (P + 'Alabama_Written_Tests_Mine_Rescue_Written_Test_Day_2.pdf', P + 'Alabama_State_Mine_Rescue_Contest_Field_Day_2_Written_Test.pdf', 3),
    2029: (P + 'Alabama_Written_Tests_First_Aid_Written_Test.pdf', P + 'Alabama_State_Mine_Rescue_Contest_First_Aid_Written_Test.pdf', 3),
    1796: (P + 'RMMRC_Price_Utah_BG4_Written_Test.pdf', P + 'Rocky_Mountain_Mine_Rescue_Association_Contest_BG4_Written_Test.pdf', 5),
    2035: (P + 'Northern_Written_Tests_2026_Northern_Regional_Day_2_Written_Test.pdf', P + 'Northern_MNM_Day_2_Written_Test.pdf', ('.05545', '0.5545')),
    1785: (P + 'WMRA_Written_Tests_2026_WMRA_Team_Technician_Test.pdf', P + 'WMRA_Nevada_Underground_Mine_Rescue_Contest_Team_Technician_Written_Test.pdf', ('60%', '50%')),
}
TITLES = {2034: ('Day 1 Written Test', 'MNM Day 1 Written Test'), 2035: ('Day 2 Written Test', 'MNM Day 2 Written Test')}
FIELD = {2032: ('Coal Day 1 Field', 'MNM Day 1 Field'), 2033: ('Coal Day 2 Field', 'MNM Day 2 Field')}   # document in the problem

BENCH = [('9. ', None, {'Couling': 'Coupling'}, None), ('2. ', None, {'Cross Over': 'Cross Over Box'}, None),
         ('1. Mask Body', None, {'EDPM Rubber': 'EPDM Rubber'}, None),
         ('7. ', None, {'PressureTrancducer': 'Pressure Transducer', 'Presure Sensor': 'Pressure Sensor'}, None),
         ('8. ', None, {'Copper': 'Copper Ring'}, None)]
QUIZ = {  # pk: [(question starts with, new question text, {choice: corrected choice}, right answer if it changes)]
    1902: [('Covid-19, ', None, {}, 'hepatitis')],                                   # First Aid SOF 1
    2034: [('You may recognize H2S', None, {}, 'Smell')],                            # MSHA 3027 p. 2-20
    2035: [('Specific Gravity of Methane', None, {'.05545': '0.5545'}, None)],       # MSHA 3027 p. 2-22
    1785: [('During a bump test, the sensors', None, {'60%': '50%'}, None)],          # MX6 manual Rev. 11 p. 36
    2038: [('Drain/Relief/Minimum Valve Assembly: Part 11', None, {}, 'Reaction Ring')],   # 2026 rules strike out "Compression"
    1786: [('Hydrogen sulfide is dangerous at', None, {}, '0.01–0.02%'),              # MNM rules p. 21: IDLH is 0.01%
           ('Emergency Response Plans must be reviewed', None, {}, '6 months'),      # 30 USC 876(b)(2)(D)
           ('Under the MINER Act of 2006', None, {}, '$60,000')],                    # 30 USC 820(a)(2)
    1782: BENCH, 1796: BENCH,
    1784: [('The BG-ProAir is approved with', None, {'factory/clear BG ProAir LDV Bench Test Internal': 'factory/clear'}, None),
           ('The Connect ECU monitoring system', None, {'detector unt': 'detector unit'}, None),
           ('Part 15', '3. Retaining ______', {}, None), ('1. Snap-Fit', '1. ______', {}, None)],
}
METAL_IMAGE = 'quiz_images/se_2026_metal_transverse_brattice.png'


def stored_name(pk):
    contest, kind = KEYS[pk]
    name = f'problems/2026_{SHORT.get(contest, contest)}_{kind}_Written_Test_Key.pdf'.replace(' ', '_')
    assert len(name) <= 100, name   # FileField max_length
    return name


def make_test(old, new, keep):
    import fitz
    doc = fitz.open(old)
    if isinstance(keep, int):
        is_key = [bool(re.search(r'KEY|STATEMENTS OF FACT NUMBERS', p.get_text())) for p in doc]
        assert is_key == [False] * keep + [True] * (len(doc) - keep), is_key
        doc.select(range(keep))
    else:   # retype the one misprint, in the page's own font size and position
        wrong, right = keep
        (page,) = [p for p in doc if p.search_for(wrong)]
        (box,) = page.search_for(wrong)
        span = next(s for b in page.get_text('dict')['blocks'] for l in b.get('lines', []) for s in l['spans'] if wrong in s['text'])
        before = span['text'][:span['text'].index(wrong)].strip()
        page.add_redact_annot(box, fill=False)
        page.apply_redactions(images=0, graphics=0)
        font = 'C:/Windows/Fonts/calibri.ttf'
        page.insert_text((box.x0 if before else span['origin'][0], span['origin'][1]), right, fontsize=span['size'], fontfile=font, fontname='fix')
    doc.save(new, garbage=3, deflate=True)


def main():
    sys.path.insert(0, ROOT)
    os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
    import django
    django.setup()
    from django.db import transaction
    from pages.models import ProblemDocument, Quiz, QuizChoice, QuizQuestion
    docs = ProblemDocument.objects
    storage = docs.get(pk=2053).file.storage
    for old, new, keep in TESTS.values():
        if not storage.exists(new):
            make_test(storage.path(old), storage.path(new), keep)
    for name in [stored_name(pk) for pk in KEYS] + [METAL_IMAGE]:
        if '--no-keys' not in sys.argv:
            assert storage.exists(name), name
    with transaction.atomic():
        extra = docs.filter(pk=2022).first()
        if extra:
            assert extra.title == 'First Aid Written Test (with references)' and extra.problem_id == docs.get(pk=2020).problem_id
            extra.delete()
            print('deleted', extra.title)
        for pk, (old, new) in TITLES.items():
            assert docs.filter(pk=pk, title__in=[old, new]).update(title=new) == 1
            assert Quiz.objects.filter(source_document=pk, title__in=[old, new]).update(title=new) == 1
        for pk, (old, new) in FIELD.items():
            problem = docs.get(pk=pk).problem
            assert problem.title in (old, new) and problem.competition.name == NORTH, problem
            type(problem).objects.filter(pk=problem.pk).update(title=new)
        for pk, (old, new, _) in TESTS.items():
            assert docs.filter(pk=pk, file__in=[old, new]).update(file=new) == 1
        for pk, fixes in QUIZ.items():
            for stem, text, words, right in fixes:
                q = QuizQuestion.objects.filter(quiz__source_document=pk, text__startswith=stem).first()
                if q is None:
                    q = QuizQuestion.objects.get(quiz__source_document=pk, text=text)
                if text:
                    QuizQuestion.objects.filter(pk=q.pk).update(text=text)
                for c in q.choices.all():
                    if c.text in words:
                        QuizChoice.objects.filter(pk=c.pk).update(text=words[c.text])
                have = {c.text for c in q.choices.all()}
                assert set(words.values()) <= have, (pk, stem, have)
                if right:
                    assert right in have
                    for c in q.choices.all():
                        QuizChoice.objects.filter(pk=c.pk).update(is_correct=c.text == right)
        assert QuizQuestion.objects.filter(quiz__source_document=1825, text__startswith='This is a __').update(image=METAL_IMAGE) == 1
        if '--no-keys' not in sys.argv:
            for pk in KEYS:
                assert docs.filter(pk=pk).update(answer_key=stored_name(pk)) == 1
            print(len(KEYS), 'keys attached')
    print('done')


if __name__ == '__main__':
    main()
