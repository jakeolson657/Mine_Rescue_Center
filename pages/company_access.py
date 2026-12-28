"""Who may open a company contest's files, and keeping those files private.

A competition marked ``company_only`` (a company's own internal contest) shows
its documents only to people signed in with an email address at one of the
competition's ``company_domains`` (subdomains count), to the site team
(accounts with ``site_team`` ticked on their forum profile), and to
superusers. Everyone else sees the titles with a
lock.
"""
import glob
import os
import re
import shutil

from django.conf import settings
from django.core.exceptions import ObjectDoesNotExist
from django.urls import reverse

from .storage import PRIVATE_PREFIX, is_private

FILE_FIELDS = ('file', 'answer_key')


def parse_domains(text):
    """'a.com, @b.com\\nc.com' -> ['a.com', 'b.com', 'c.com']"""
    parts = (text or '').replace('\n', ',').replace(';', ',').split(',')
    return [p.strip().lower().lstrip('@') for p in parts if p.strip()]


def company_label(competition):
    """Who can open the files, for display: the company's current name, or
    its email domains when no name has been entered."""
    return competition.company_name or ' or '.join(parse_domains(competition.company_domains))


def email_hint(competition):
    """'@a.com or @b.com', the addresses that unlock the files."""
    return ' or '.join('@' + d for d in parse_domains(competition.company_domains))


def email_allowed(email, domains):
    email = (email or '').strip().lower()
    if '@' not in email:
        return False
    host = email.rsplit('@', 1)[1]
    return any(host == d or host.endswith('.' + d) for d in domains)


def is_site_team(user):
    """Is this one of the accounts that help run the site? The mark is on the
    account (forum profile, set in /admin/), so changing its email keeps it."""
    if not (user and user.is_authenticated):
        return False
    try:
        return user.forum_profile.site_team
    except ObjectDoesNotExist:  # never signed in to the forum side
        return False


def user_can_open(user, competition):
    """May ``user`` open ``competition``'s files?"""
    if not competition.company_only:
        return True
    if not (user and user.is_authenticated):
        return False
    if user.is_superuser or is_site_team(user):
        return True
    return email_allowed(user.email, parse_domains(competition.company_domains))


def _move(name, private):
    """Move a stored file between the public and private roots. Returns the
    new stored name (unchanged when it's already where it belongs)."""
    if not name or is_private(name) == private:
        return name
    new = PRIVATE_PREFIX + name if private else name[len(PRIVATE_PREFIX):]
    src = _abs(name)
    dst = _abs(new)
    if os.path.exists(src):
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.move(src, dst)
    return new


def _abs(name):
    if is_private(name):
        return os.path.join(settings.PRIVATE_MEDIA_ROOT, name[len(PRIVATE_PREFIX):])
    return os.path.join(settings.MEDIA_ROOT, name)


def sync_document_files(doc, private):
    """Put ``doc``'s file and answer key where ``private`` says, saving the
    new names. Returns True when anything moved."""
    changed = []
    for field in FILE_FIELDS:
        f = getattr(doc, field)
        new = _move(f.name, private)
        if new != f.name:
            f.name = new
            changed.append(field)
    if changed:
        type(doc).objects.filter(pk=doc.pk).update(**{c: getattr(doc, c).name for c in changed})
    return bool(changed)


# Practice-map images rendered from a document: training/<set>/maps*/<doc pk>-*
MAP_NAME = re.compile(r'^training/[^/]+/maps[^/]*/(\d+)-[^/]+$')


def sync_practice_maps(doc_pk, private):
    """Move the practice-map images made from document ``doc_pk``."""
    src_root = settings.MEDIA_ROOT if private else settings.PRIVATE_MEDIA_ROOT
    dst_root = settings.PRIVATE_MEDIA_ROOT if private else settings.MEDIA_ROOT
    moved = 0
    for src in glob.glob(os.path.join(src_root, 'training', '*', 'maps*', f'{doc_pk}-*')):
        dst = os.path.join(dst_root, os.path.relpath(src, src_root))
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.move(src, dst)
        moved += 1
    return moved


def practice_map_url(rel):
    """URL of a practice-map image (``training/...``): the protected view when
    it has been made private, else the public media URL."""
    if os.path.isfile(os.path.join(settings.PRIVATE_MEDIA_ROOT, rel)):
        return reverse('protected_file', args=[rel])
    return settings.MEDIA_URL + rel


def visible_problems(queryset, user):
    """``queryset`` of CompetitionProblems minus company contests ``user``
    can't open."""
    from .models import Competition

    locked = [c.pk for c in Competition.objects.filter(company_only=True)
              if not user_can_open(user, c)]
    return queryset.exclude(competition_id__in=locked)


def sync_competition_files(competition):
    from .models import ProblemDocument

    moved = 0
    for doc in ProblemDocument.objects.filter(problem__competition=competition):
        moved += sync_document_files(doc, competition.company_only)
        moved += sync_practice_maps(doc.pk, competition.company_only)
    return moved
