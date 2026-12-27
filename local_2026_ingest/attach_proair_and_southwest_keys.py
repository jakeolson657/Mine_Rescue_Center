"""Dec 27 2026: KMI ProAir key + remade test, renamed Southwest BG4 key.
Idempotent; run from the repo root, locally and on the server. The replaced
files stay on disk in media/problems."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
import django
django.setup()
from pages.models import ProblemDocument

WANT = {
    1901: ('ProAir Written Test', {
        'file': 'problems/2026_KMI_Mine_Rescue_Contest_BG_ProAir_Written_Test.pdf',
        'answer_key': 'problems/2026_KMI_Mine_Rescue_Contest_BG_ProAir_Written_Test_Key.pdf'}),
    2192: ('BG4 Bench Written Test', {
        'answer_key': 'problems/2026_Southwest_Regional_Mine_Rescue_Contest_BG4_Written_Test_Key.pdf'}),
}
for pk, (title, fields) in WANT.items():
    doc = ProblemDocument.objects.get(pk=pk, title=title)
    for name, path in fields.items():
        assert doc._meta.get_field(name).storage.exists(path), path
        print(pk, name, getattr(doc, name).name, '->', path)
    ProblemDocument.objects.filter(pk=pk).update(**fields)
