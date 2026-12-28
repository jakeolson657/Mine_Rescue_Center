"""Dec 28 2026: at the site owner's request, correct one printed answer on three
2026 BioPak 240R tests so they agree with the Statements of Fact and the keys:
  * U of Utah, WMRA Nevada question 9, choice B: 1500 psi (SOF 47), not 2800
  * Post 2 Smokeaters question 5, choice A: "as soon as possible" (SOF 23), not
    "immediately"
Nothing else on the tests changes. The corrected copies get new names, so the
issued tests stay on disk. Idempotent; on the server, copy the corrected PDFs up
first and it only repoints the documents."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
import django
django.setup()
from pages.models import ProblemDocument

# Replacements in the PDF's text-drawing code. The Smokeaters one also moves the
# space that followed the old word to the end of the longer answer.
PSI = [(b'[(2800)] TJ', b'[(1500)] TJ')]
SOON = [(b'[(A. imm)-3(e)4(diate)4(ly)] TJ', b'[(A. as soon as possible)] TJ'),
        (b'1 0 0 1 182.66 209.78 Tm', b'1 0 0 1 213.68 209.78 Tm')]
TESTS = {2077: (PSI, 'problems/2026_UofU_Written_Tests_2026_BioPak_240R_Written_Test.pdf',
                'problems/2026_University_of_Utah_College_Mine_Rescue_Contest_BioPak_240R_Written_Test.pdf'),
         2079: (PSI, 'problems/2026_WMRA_Written_Tests_2026_BioPak_240R_Written_Test.pdf',
                'problems/2026_WMRA_Nevada_Underground_Mine_Rescue_Contest_BioPak_240R_Written_Test.pdf'),
         2091: (SOON, 'problems/2026_Smokeaters_Written_Tests_2026_BioPak_240R_Written_Test.pdf',
                'problems/2026_NMRA_Post_2_Smokeaters_Bench_Contest_BioPak_240R_Written_Test.pdf')}


def correct(old, new, changes):
    import fitz
    doc = fitz.open(old)
    hits = [x for page in doc for x in page.get_contents() if changes[0][0] in doc.xref_stream(x)]
    assert len(hits) == 1, hits
    code = doc.xref_stream(hits[0])
    for before, after in changes:
        assert code.count(before) == 1, before
        code = code.replace(before, after)
    doc.update_stream(hits[0], code)
    doc.save(new)


for pk, (changes, old, new) in TESTS.items():
    assert len(new) <= 100
    doc = ProblemDocument.objects.get(pk=pk, file__in=[old, new])
    storage = doc.file.storage
    if not storage.exists(new):
        correct(storage.path(old), storage.path(new), changes)
    ProblemDocument.objects.filter(pk=pk).update(file=new)
    print(pk, doc.problem.competition, '->', new)
