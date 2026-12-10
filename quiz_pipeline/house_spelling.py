"""House spellings applied to interactive quiz text (derived study material).

The organizer PDFs stay verbatim; only the quiz text is normalized, so a quiz
rebuild keeps the site's spelling instead of re-extracting the source's.
"""
import re

# Dräger, however the source spelled it ("Drager", "Draeger", "DRAGERSORB").
# Not after @ . / so an email address or URL is left alone.
_DRAGER = re.compile(r'(?<![@./\w])(D)(?:r|R)(?:ae|AE|a|A)(ger|GER)')


def _drager(m):
    upper = m.group(2).isupper()
    return 'DRÄGER' if upper else 'Dräger'


def house_spelling(text):
    return _DRAGER.sub(_drager, text or '')
