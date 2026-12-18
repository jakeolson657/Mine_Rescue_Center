"""File storage that keeps company-contest files off the public media path.

Files whose stored name starts with ``private/`` live under
``PRIVATE_MEDIA_ROOT`` instead of ``MEDIA_ROOT``. The web server only serves
``MEDIA_ROOT`` directly (Caddy's ``/media/*``), so a private file can only be
reached through the ``protected_file`` view, which checks who is signed in.
Their ``url`` points at that view, so every existing ``.file.url`` in the
templates keeps working for the people allowed to open them.
"""
import os

from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.urls import reverse
from django.utils._os import safe_join

PRIVATE_PREFIX = 'private/'


def is_private(name):
    return bool(name) and name.startswith(PRIVATE_PREFIX)


class SiteStorage(FileSystemStorage):
    def path(self, name):
        if is_private(name):
            return safe_join(settings.PRIVATE_MEDIA_ROOT, name[len(PRIVATE_PREFIX):])
        return super().path(name)

    def _save(self, name, content):
        saved = super()._save(name, content)
        if not is_private(name):
            return saved
        # FileSystemStorage names the saved file relative to MEDIA_ROOT
        # ("../private_media/..."); give it back its private/ name.
        full = os.path.normpath(os.path.join(self.location, saved))
        rel = os.path.relpath(full, settings.PRIVATE_MEDIA_ROOT).replace('\\', '/')
        return PRIVATE_PREFIX + rel

    def url(self, name):
        if is_private(name):
            return reverse('protected_file', args=[name[len(PRIVATE_PREFIX):]])
        return super().url(name)
