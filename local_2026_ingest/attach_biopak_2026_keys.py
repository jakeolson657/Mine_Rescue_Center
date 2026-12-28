"""Dec 28 2026: point the 2026 BioPak 240R written tests at the reformatted keys
from build_biopak_2026_keys.py. Idempotent; run from the repo root, locally and
on the server. The issued keys stay on disk in media/problems."""
import os, sys

# ProblemDocument pk: (contest name on the key, name in the stored file, issued key)
CONTESTS = {
    2117: ('National Mine Rescue Contest', 'National Mine Rescue Contest',
           'problems/2026_Nationals_Written_Tests_2026_BioPak_240R_Written_Test_Answer_Key.pdf'),
    2113: ('Fallen Heroes Mine Rescue Contest', 'Fallen Heroes Mine Rescue Contest',
           'problems/2026_FallenHeroes_Written_Tests_2026_BioPak_240R_Written_Test_Answer_Key.pdf'),
    2111: ('Colorado Regional Mine Rescue Contest', 'Colorado Regional Mine Rescue Contest',
           'problems/2026_Loveland_Written_Tests_2026_BioPak_240R_Written_Test_Answer_Key.pdf'),
    2107: ('Illinois State Mine Rescue Contest', 'Illinois State Mine Rescue Contest',
           'problems/2026_Illinois_Written_Tests_2026_BioPak_240R_Written_Test_Answer_Key.pdf'),
    2097: ('Indiana State Mine Rescue Contest', 'Indiana State Mine Rescue Contest',
           'problems/2026_Indiana_Written_Tests_2026_BioPak_240R_Written_Test_Answer_Key.pdf'),
    1787: ('Post 6 Ohio Valley Mine Rescue Contest', 'Post 6 Ohio Valley Mine Rescue Contest',
           'problems/2026_Post6_Written_Tests_240R_and_Parts_Answers.pdf'),
    2095: ('Kentucky Mining Institute Mine Rescue Contest', 'KMI Mine Rescue Contest',
           'problems/2026_KMI_Written_Tests_2026_BioPak_240R_Written_Test_Answer_Key.pdf'),
    2121: ('Western Kentucky Mine Institute Safety Days Mine Rescue Contest', 'Western Kentucky Mine Institute Safety Days',
           'problems/2026_WKMI_Written_Tests_2026_BioPak_240R_Written_Test_Answer_Key.pdf'),
    2093: ('Alabama State Mine Rescue Contest', 'Alabama State Mine Rescue Contest',
           'problems/2026_Alabama_Written_Tests_2026_BioPak_240R_Written_Test_Answer_Key.pdf'),
    2099: ('NMRA Post 7 Overmountain Mine Rescue Contest', 'NMRA Post 7 Overmountain Mine Rescue Contest',
           'problems/2026_Post7_Written_Tests_2026_BioPak_240R_Written_Test_Answer_Key.pdf'),
    2085: ('Southern Regional Mine Rescue Contest', 'Southern Regional Mine Rescue Contest',
           'problems/2026_Southern_Written_Tests_2026_BioPak_240R_Written_Test_Answer_Key.pdf'),
    2083: ('Missouri Regional Skills Contest', 'Missouri Regional Skills Contest',
           'problems/2026_MOSkills_Written_Tests_2026_BioPak_240R_Written_Test_Answer_Key.pdf'),
    2079: ('Western Mine Rescue Association Nevada Underground Mine Rescue Contest', 'WMRA Nevada Underground Mine Rescue Contest',
           'problems/2026_WMRA_Written_Tests_2026_BioPak_240R_Written_Test_Answer_Key.pdf'),
    2081: ('Southeast Regional Mine Rescue Competition', 'Southeast Regional Mine Rescue Competition',
           'problems/2026_SERMRC_Written_Tests_2026_BioPak_240R_Written_Test_Answer_Key.pdf'),
    2077: ('University of Utah College Mine Rescue Contest', 'University of Utah College Mine Rescue Contest',
           'problems/2026_UofU_Written_Tests_2026_BioPak_240R_Written_Test_Answer_Key.pdf'),
    2087: ('NMRA Post 11 Contest', 'NMRA Post 11 Contest',
           'problems/2026_Post11_Written_Tests_2026_BioPak_240R_Written_Test_Answer_Key.pdf'),
    2091: ('NMRA Post 2 Smokeaters Bench Contest', 'NMRA Post 2 Smokeaters Bench Contest',
           'problems/2026_Smokeaters_Written_Tests_2026_BioPak_240R_Written_Test_Answer_Key.pdf'),
}


def stored_name(pk):
    name = f'problems/2026_{CONTESTS[pk][1]}_BioPak_240R_Written_Test_Key.pdf'.replace(' ', '_')
    assert len(name) <= 100, name   # FileField max_length
    return name


if __name__ == '__main__':
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
    import django
    django.setup()
    from pages.models import ProblemDocument
    docs = {pk: ProblemDocument.objects.get(pk=pk, title='BioPak 240R Written Test',
                                            answer_key__in=[CONTESTS[pk][2], stored_name(pk)]) for pk in CONTESTS}
    for pk, doc in docs.items():
        assert doc.answer_key.storage.exists(stored_name(pk)), stored_name(pk)
    for pk, doc in docs.items():
        ProblemDocument.objects.filter(pk=pk).update(answer_key=stored_name(pk))
        print(pk, doc.problem.competition, '->', stored_name(pk))
