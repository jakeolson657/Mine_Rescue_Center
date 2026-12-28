"""Dec 28 2026: site owner's corrections to four 2026 BioPak 240R quizzes, so they
agree with the 2026 Statements of Fact and the reformatted keys (the Utah and
Nevada tests are corrected by fix_biopak_2026_tests.py). Idempotent; finds questions by source test and text,
because quiz ids differ between the local and live databases.
  * U of Utah, WMRA Nevada: high-pressure leak test is 1500 psi (SOF 47), not 2800
  * Post 2 Smokeaters: "as soon as possible" (SOF 23), not "immediately"
  * Post 6: question 1 (SOF 3), which the extractor had missed
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
import django
django.setup()
from django.db import transaction
from django.db.models import F
from pages.models import Quiz, QuizChoice

ANSWERS = [(2077, 'The oxygen cylinder must be fully charged to above', '2800', '1500'),
           (2079, 'The oxygen cylinder must be fully charged to above', '2800', '1500'),
           (2091, 'Turn-around maintenance should be performed', 'immediately', 'as soon as possible')]
POST6 = ('MSHA approved for use with one of the following ______ batteries only: Energizer 522 and Duracell MN 1604',
         [('CR-2025', False), ('9-Volt', True), ('12-Volt', False)])

with transaction.atomic():
    for source, stem, old, new in ANSWERS:
        choice = QuizChoice.objects.get(question__quiz__source_document=source, question__text__startswith=stem,
                                        is_correct=True)
        assert choice.text in (old, new), choice.text
        QuizChoice.objects.filter(pk=choice.pk).update(text=new)
        print(source, choice.text, '->', new)
    quiz = Quiz.objects.get(source_document=1787)
    if not quiz.questions.filter(text=POST6[0]).exists():
        assert quiz.questions.count() == 19
        quiz.questions.update(sort_order=F('sort_order') + 1)
        q = quiz.questions.create(text=POST6[0], sort_order=0)
        for i, (text, correct) in enumerate(POST6[1]):
            q.choices.create(text=text, is_correct=correct, sort_order=i)
    print(1787, quiz.questions.count(), 'questions, first:', quiz.questions.order_by('sort_order').first().text)
