import re
from datetime import timedelta

from django import forms
from django.utils import timezone

from pages.geo import STATE_CENTERS
from pages.models import US_STATES

from .models import Category, ForumProfile, Post, Status, TeamListing, Thread, is_moderator
from .similar_teams import COLORS, names_alike, same_name, similar_teams

THREADS_PER_DAY = 5
POSTS_PER_DAY = 30
LINK_RE = re.compile(r'https?://|www\.', re.IGNORECASE)
# What each team type must name in the listing's company field.
# "Blue Team" on the end of a mine's name belongs in the Teams box.
COLOR_TEAM_RE = re.compile(rf"\b({'|'.join(sorted(COLORS))}) team$", re.IGNORECASE)
CITY_RE = re.compile(r"^[^\W\d_][^\W\d_ .'’-]*(?:[ .'’-]+[^\W\d_]+)*\.?$")

# (name, abbreviation) for the profile form's state suggestions, A-Z.
STATE_OPTIONS = sorted((name.title(), abbr) for name, abbr in US_STATES.items())
_STATE_LOOKUP = {**US_STATES, **{abbr.lower(): abbr for abbr in US_STATES.values()}}
_ABBR_TO_NAME = {abbr: name for name, abbr in STATE_OPTIONS}
# The site's own account isn't from any one state.
STATE_OPTIONAL_EMAILS = {'info@minerescuecenter.com'}


class HoneypotMixin(forms.Form):
    # Real people leave this empty; bots tend to fill every field. Hidden
    # off-screen in the template, same as the feedback form.
    website = forms.CharField(
        required=False,
        widget=forms.TextInput(attrs={'tabindex': '-1', 'autocomplete': 'off'}),
    )

    @property
    def is_spam(self):
        return bool(self.cleaned_data.get('website'))


class SignInForm(HoneypotMixin):
    email = forms.EmailField(widget=forms.EmailInput(attrs={'placeholder': 'you@example.com', 'autofocus': True}))


class ChangeEmailForm(forms.Form):
    new_email = forms.EmailField(
        max_length=254, label='New email',
        widget=forms.EmailInput(attrs={'placeholder': 'you@example.com', 'autocomplete': 'email'}),
    )

    def __init__(self, *args, user, **kwargs):
        super().__init__(*args, **kwargs)
        self.user = user

    def clean_new_email(self):
        email = self.cleaned_data['new_email'].strip().lower()
        if email == self.user.email.lower():
            raise forms.ValidationError('That is already your email.')
        return email


class ProfileForm(forms.ModelForm):
    class Meta:
        model = ForumProfile
        fields = ['display_name', 'role', 'district', 'state', 'team', 'email_on_reply', 'newsletter']
        widgets = {
            'display_name': forms.TextInput(attrs={'placeholder': 'First and last name'}),
            # The template adds a suggestion list that filters as they type.
            'state': forms.TextInput(attrs={
                'placeholder': 'Start typing your state', 'autocomplete': 'off',
                'role': 'combobox', 'aria-autocomplete': 'list', 'aria-controls': 'state-suggest', 'aria-expanded': 'false',
            }),
            'team': forms.TextInput(attrs={'placeholder': 'Your mine or rescue team'}),
        }
        labels = {
            'display_name': 'Display name',
            'district': 'Coal or MNM',
            'team': 'Team or company',
            'email_on_reply': 'Email me when someone replies to a thread I follow',
            'newsletter': 'Email me the Mine Rescue Center newsletter',
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields['display_name'].required = True
        self.state_optional = self.instance.user.email.lower() in STATE_OPTIONAL_EMAILS
        if not self.state_optional:
            self.fields['state'].required = True
            self.fields['state'].error_messages['required'] = "Please enter your state."
        # Stored as the abbreviation; shown spelled out like the suggestions.
        if not self.is_bound and self.instance.state in _ABBR_TO_NAME:
            self.initial['state'] = _ABBR_TO_NAME[self.instance.state]

    def clean_state(self):
        typed = ' '.join(self.cleaned_data['state'].split()).lower()
        if not typed:
            return ''
        abbr = _STATE_LOOKUP.get(typed)
        if abbr is None:
            raise forms.ValidationError("Please pick your state from the list.")
        return abbr

    def clean_display_name(self):
        name = ' '.join(self.cleaned_data['display_name'].split())
        if len(name) < 2:
            raise forms.ValidationError("Please use at least 2 characters.")
        taken = ForumProfile.objects.filter(display_name__iexact=name).exclude(pk=self.instance.pk)
        if taken.exists():
            raise forms.ValidationError("Someone already uses that name. Try adding an initial.")
        return name


class TeamListingForm(forms.ModelForm):
    # Entries that could be the one being added. The page lists them, and the
    # member has to say theirs isn't one of them.
    similar = ()
    not_listed = forms.BooleanField(required=False, label="Mine isn't one of these.")

    state = forms.ChoiceField(choices=[('', 'Choose a state')] + [
        # Hawaii has no mine rescue teams and isn't drawn on the team map.
        (abbr, name) for name, abbr in STATE_OPTIONS if abbr in STATE_CENTERS and abbr != 'HI'
    ])
    consent = forms.BooleanField(
        label="I'm part of mine rescue here. It's okay to show these details on the public map and share the contact information with signed-in members.",
        error_messages={'required': "Please confirm before adding this to the map."},
    )

    class Meta:
        model = TeamListing
        fields = ['name', 'team_type', 'company', 'teams', 'sector', 'city', 'state', 'contact_email', 'contact_phone']
        widgets = {
            'name': forms.TextInput(attrs={'placeholder': 'Name of the mine'}),
            'company': forms.TextInput(attrs={'placeholder': 'Company that runs the mine'}),
            'teams': forms.TextInput(attrs={'placeholder': 'e.g. Blue, Red'}),
            'city': forms.TextInput(attrs={'placeholder': 'Where it is'}),
            'contact_email': forms.EmailInput(attrs={'placeholder': 'team@example.com'}),
            'contact_phone': forms.TextInput(attrs={'placeholder': '(304) 555-0100', 'inputmode': 'tel'}),
        }
        error_messages = {
            'team_type': {'required': "Please choose a type."},
            'contact_email': {'invalid': "Please enter a valid email address."},
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        listing = self.instance
        if listing.team_type == 'collegiate' and listing.company:
            # Listed when entries were named for the team: move the college to
            # the name and the team's name to the Teams box.
            self.initial.update(name=listing.company, company='', teams=listing.teams or listing.name)

    def _clean_text(self, field):
        value = ' '.join(self.cleaned_data[field].split())
        if LINK_RE.search(value):
            raise forms.ValidationError("Please leave out links.")
        return value

    def clean_name(self):
        name = self._clean_text('name')
        if len(name) < 2:
            raise forms.ValidationError("Please enter the name.")
        if COLOR_TEAM_RE.search(name):
            raise forms.ValidationError("Please enter just the mine or group's name, and put the team in the Teams box.")
        return name

    def clean_teams(self):
        return self._clean_text('teams')

    def clean_company(self):
        return self._clean_text('company')

    def clean_contact_phone(self):
        typed = self.cleaned_data['contact_phone'].strip()
        if not typed:
            return ''
        digits = re.sub(r'\D', '', typed)
        if len(digits) == 11 and digits[0] == '1':
            digits = digits[1:]
        if len(digits) != 10:
            raise forms.ValidationError("Please enter a 10-digit phone number.")
        return f'({digits[:3]}) {digits[3:6]}-{digits[6:]}'

    def clean_city(self):
        city = self._clean_text('city')
        if not CITY_RE.match(city):
            raise forms.ValidationError("Please enter just the town or city name.")
        return city

    def clean(self):
        cleaned = super().clean()
        team_type = cleaned.get('team_type')
        if team_type in ('collegiate', 'volunteer'):
            # The field is hidden for these, so ignore anything left in it.
            self.errors.pop('company', None)
            cleaned['company'] = ''
        elif team_type == 'professional' and 'company' not in self.errors and len(cleaned.get('company', '')) < 2:
            self.add_error('company', "Please enter the company.")
        name, state = cleaned.get('name'), cleaned.get('state')
        if name and state:
            taken = TeamListing.objects.filter(
                state=state, status__in=[Status.PENDING, Status.VISIBLE],
            ).exclude(pk=self.instance.pk)
            taken = [
                team for team in taken
                if same_name(name, team.name) or team.team_type == 'collegiate' and same_name(name, team.company)
            ]
            company = cleaned.get('company', '')
            # Two companies can each have a mine by the same name; that only
            # needs the confirmation below.
            if any(not (company and team.company) or names_alike(company, team.company) for team in taken):
                self.add_error('name', (
                    "This is already listed in this state, and each mine is listed once. To add a team "
                    "or fix a detail, email info@minerescuecenter.com."
                ))
            elif self.instance.pk is None:
                self.similar = similar_teams(name, company, state)
                if self.similar and not cleaned.get('not_listed'):
                    self.add_error('not_listed', "Please check these first.")
        return cleaned


class _PostingLimits:
    """Shared checks on what a member may post right now."""

    def __init__(self, *args, user=None, **kwargs):
        self.user = user
        super().__init__(*args, **kwargs)

    def check_body(self, body):
        body = body.strip()
        if len(body) < 2:
            raise forms.ValidationError("Please write a little more.")
        profile = self.user.forum_profile
        new_account = self.user.date_joined > timezone.now() - timedelta(days=1)
        if new_account and not profile.posts_freely and LINK_RE.search(body):
            raise forms.ValidationError(
                "New members can post links after their first day. Please "
                "remove the link for now, or describe where to find it."
            )
        return body

    def check_rate(self, new_thread=False):
        if is_moderator(self.user):
            return
        since = timezone.now() - timedelta(days=1)
        if new_thread and Thread.objects.filter(author=self.user, created_at__gte=since).count() >= THREADS_PER_DAY:
            raise forms.ValidationError(f"You can start up to {THREADS_PER_DAY} threads a day. Please try again tomorrow.")
        if Post.objects.filter(author=self.user, created_at__gte=since).count() >= POSTS_PER_DAY:
            raise forms.ValidationError(f"You can post up to {POSTS_PER_DAY} times a day. Please try again tomorrow.")


class ThreadForm(_PostingLimits, HoneypotMixin):
    category = forms.ModelChoiceField(queryset=Category.objects.all(), empty_label=None)
    title = forms.CharField(max_length=150, widget=forms.TextInput(attrs={'placeholder': 'Ask a question or name the topic'}))
    body = forms.CharField(max_length=10000, widget=forms.Textarea(attrs={'rows': 9}))

    def clean_title(self):
        title = ' '.join(self.cleaned_data['title'].split())
        if len(title) < 5:
            raise forms.ValidationError("Please use a more descriptive title.")
        return title

    def clean_body(self):
        return self.check_body(self.cleaned_data['body'])

    def clean(self):
        cleaned = super().clean()
        self.check_rate(new_thread=True)
        return cleaned


class ReplyForm(_PostingLimits, HoneypotMixin):
    body = forms.CharField(max_length=10000, widget=forms.Textarea(attrs={'rows': 6, 'placeholder': 'Write a reply…'}))

    def clean_body(self):
        return self.check_body(self.cleaned_data['body'])

    def clean(self):
        cleaned = super().clean()
        self.check_rate()
        return cleaned


class EditPostForm(_PostingLimits, forms.Form):
    body = forms.CharField(max_length=10000, widget=forms.Textarea(attrs={'rows': 9}))

    def clean_body(self):
        return self.check_body(self.cleaned_data['body'])


class ReportForm(forms.Form):
    reason = forms.CharField(max_length=300, widget=forms.TextInput(attrs={'placeholder': 'What’s wrong with this post?'}))
