"""Mark the company-run contests and move their files to the private root:
the documents themselves and the practice-map images rendered from them
(media/training/<set>/maps*/<doc pk>-*.webp).

Each row is matched by pk AND name, so a database where that pk holds some
other contest is left alone. Domains were researched 2026-12-18:
  * ACNR (American Consolidated Natural Resources) also manages and operates
    the Foresight Energy mines; the 2026 contest's papers are Foresight's.
  * Metinvest's US arm is United Coal Company.
  * Jim Walter Resources (Walter Energy) mines became Warrior Met Coal.
  * Alliance Coal is Alliance Resource Partners (arlp.com).
"""
import glob
import os
import shutil

from django.conf import settings
from django.db import migrations

ACNR = 'acnrinc.com, foresight.com'
METINVEST = 'unitedcoal.com, metinvestholding.com'
WALTER = 'warriormetcoal.com'

COMPANY_CONTESTS = [
    (409, 'ACNR Company Mine Rescue Contest', ACNR),
    (340, 'Metinvest Intra-Company Mine Rescue Contest', METINVEST),
    (327, 'Metinvest/United Coal Company Intracompany Mine Rescue Contest', METINVEST),
    (283, 'Metinvest Intra Company Contest', METINVEST),
    (85, 'Knight Hawk Coal Company Contest', 'knighthawkcoal.com'),
    (108, 'Alliance Coal Mine Rescue Contest', 'arlp.com'),
    (80, 'Jim Walter Resources', WALTER),
    (141, 'Walter Energy Mine Rescue Contest', WALTER),
    (166, 'Walter Energy Mine Rescue Contest', WALTER),
]

PREFIX = 'private/'


def _abs(name):
    if name.startswith(PREFIX):
        return os.path.join(settings.PRIVATE_MEDIA_ROOT, name[len(PREFIX):])
    return os.path.join(settings.MEDIA_ROOT, name)


def _move(name, private):
    if not name or name.startswith(PREFIX) == private:
        return name
    new = PREFIX + name if private else name[len(PREFIX):]
    src, dst = _abs(name), _abs(new)
    if os.path.exists(src):
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.move(src, dst)
    return new


def _move_maps(doc_pk, private):
    src_root = settings.MEDIA_ROOT if private else settings.PRIVATE_MEDIA_ROOT
    dst_root = settings.PRIVATE_MEDIA_ROOT if private else settings.MEDIA_ROOT
    pattern = os.path.join(src_root, 'training', '*', 'maps*', f'{doc_pk}-*')
    for src in glob.glob(pattern):
        dst = os.path.join(dst_root, os.path.relpath(src, src_root))
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.move(src, dst)


def _apply(apps, private):
    Competition = apps.get_model('pages', 'Competition')
    ProblemDocument = apps.get_model('pages', 'ProblemDocument')
    for pk, name, domains in COMPANY_CONTESTS:
        comp = Competition.objects.filter(pk=pk, name=name).first()
        if comp is None:
            continue
        Competition.objects.filter(pk=pk).update(
            company_only=private, company_domains=domains if private else '')
        for doc in ProblemDocument.objects.filter(problem__competition_id=pk):
            ProblemDocument.objects.filter(pk=doc.pk).update(
                file=_move(doc.file.name, private),
                answer_key=_move(doc.answer_key.name, private),
            )
            _move_maps(doc.pk, private)


def forwards(apps, schema_editor):
    _apply(apps, True)


def backwards(apps, schema_editor):
    _apply(apps, False)


class Migration(migrations.Migration):

    dependencies = [
        ('pages', '0028_company_contests'),
    ]

    operations = [
        migrations.RunPython(forwards, backwards),
    ]
