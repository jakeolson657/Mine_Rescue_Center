"""Spotting a mine that's already listed under a slightly different name."""
import re
from difflib import SequenceMatcher

from .models import Status, TeamListing

# Words that don't tell one mine from another: "Raleigh Mine Rescue Team" and
# "Raleigh" are the same name.
FILLER = {
    'a', 'and', 'at', 'of', 'the', 'mine', 'mines', 'mining', 'rescue', 'team', 'teams', 'coal',
    'co', 'company', 'corp', 'corporation', 'inc', 'incorporated', 'llc', 'ltd',
    'college', 'university',
}
# A team's color on the end of a name: "Raleigh Blue" and "Raleigh Red" are
# both Raleigh.
COLORS = {'black', 'blue', 'gold', 'gray', 'green', 'grey', 'maroon', 'orange', 'purple', 'red', 'silver', 'white', 'yellow'}
CLOSE_SPELLING = 0.82


def _words(text):
    words = re.findall(r'[a-z0-9]+', text.lower().replace("'", '').replace('’', ''))
    return [word for word in words if word not in FILLER]


def _without_color(words):
    return words[:-1] if len(words) > 1 and words[-1] in COLORS else words


def same_name(a, b):
    """True when only the case, punctuation or words like "mine" differ."""
    return a.casefold() == b.casefold() or bool(_words(a)) and set(_words(a)) == set(_words(b))


def names_alike(a, b):
    """True when the telling words match, one name contains the other's, or
    they're spelled nearly the same."""
    a, b = _without_color(_words(a)), _without_color(_words(b))
    if not a or not b:
        return False
    if set(a) <= set(b) or set(b) <= set(a):
        return True
    return SequenceMatcher(None, ''.join(a), ''.join(b)).ratio() >= CLOSE_SPELLING


def similar_teams(name, company, state, exclude_pk=None):
    """Listed or waiting entries that could be this one. In the same state any
    likeness counts, including a company typed as the mine's name. Elsewhere
    the name and the company both have to be alike."""
    found = []
    teams = TeamListing.objects.filter(status__in=[Status.PENDING, Status.VISIBLE]).exclude(pk=exclude_pk)
    for team in teams:
        like_name = names_alike(name, team.name)
        like_company = names_alike(company, team.company)
        crossed = names_alike(name, team.company) or names_alike(company, team.name)
        if (like_name or like_company or crossed) if team.state == state else (like_name and like_company):
            found.append(team)
    return found
