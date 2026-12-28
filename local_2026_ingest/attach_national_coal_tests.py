"""Dec 28 2026: 2026 National coal written tests: clean copies, keys, new titles.
Idempotent; run from the repo root, locally and on the server. The scans stay
on disk in media/problems."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
import django
django.setup()
from pages.models import ProblemDocument

for pk, day in ((2059, 1), (2060, 2)):
    title = f'Coal Day {day} Written Test'
    base = f'problems/2026_National_Mine_Rescue_Contest_Coal_Day_{day}_Written_Test'
    doc = ProblemDocument.objects.get(pk=pk, title__in=[title, f'Day {day} Written Test'])
    for path in (f'{base}.pdf', f'{base}_Key.pdf'):
        assert doc.file.storage.exists(path), path
    ProblemDocument.objects.filter(pk=pk).update(title=title, file=f'{base}.pdf', answer_key=f'{base}_Key.pdf')
    print(pk, doc.title, '->', title)
