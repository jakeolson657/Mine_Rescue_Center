"""Password-free sign-in: we email a link, and following it signs you in.

The link carries a signed token holding the email address and the account's
last-login time. Signing in updates last_login, so each link works once, and
it expires after LINK_MAX_AGE regardless.
"""
from django.contrib.auth import get_user_model
from django.core import signing

SALT = 'forum.signin'
EMAIL_CHANGE_SALT = 'forum.email-change'
LINK_MAX_AGE = 60 * 30  # seconds


def _user_for(email):
    return get_user_model().objects.filter(email__iexact=email).order_by('pk').first()


def _login_stamp(user):
    return user.last_login.timestamp() if user and user.last_login else None


def make_token(email, next_url=''):
    email = email.strip().lower()
    return signing.dumps(
        {'e': email, 'l': _login_stamp(_user_for(email)), 'n': next_url},
        salt=SALT, compress=True,
    )


def read_token(token):
    """(email, next_url) for a valid, unused token, else None."""
    try:
        data = signing.loads(token, salt=SALT, max_age=LINK_MAX_AGE)
    except signing.BadSignature:  # includes SignatureExpired
        return None
    email = data.get('e', '')
    if not email or data.get('l') != _login_stamp(_user_for(email)):
        return None
    return email, data.get('n', '')


def email_in_use(email, user):
    """Does another account already sign in with ``email``?"""
    return get_user_model().objects.filter(email__iexact=email).exclude(pk=user.pk).exists()


def make_email_change_token(user, new_email):
    """Proof, sent to the new address, that its owner can read mail there. It
    holds the current address, so it stops working once the change is made."""
    return signing.dumps(
        {'u': user.pk, 'o': user.email, 'e': new_email.strip().lower()},
        salt=EMAIL_CHANGE_SALT, compress=True,
    )


def read_email_change_token(token, user):
    """The new address, if the token is current and was made for ``user``."""
    try:
        data = signing.loads(token, salt=EMAIL_CHANGE_SALT, max_age=LINK_MAX_AGE)
    except signing.BadSignature:  # includes SignatureExpired
        return None
    if data.get('u') != user.pk or data.get('o') != user.email:
        return None
    return data.get('e') or None


def change_email(user, new_email):
    """Move the account to ``new_email``. Accounts made by email sign-in use
    the address as the username too, so that follows along when it's free."""
    fields = ['email']
    taken = get_user_model().objects.filter(username=new_email).exclude(pk=user.pk).exists()
    if user.username.lower() == user.email.lower() and len(new_email) <= 150 and not taken:
        user.username = new_email
        fields.append('username')
    user.email = new_email
    user.save(update_fields=fields)


def get_or_create_user(email):
    user = _user_for(email)
    if user:
        return user
    User = get_user_model()
    username = email[:150]
    n = 1
    while User.objects.filter(username=username).exists():
        n += 1
        suffix = f'+{n}'
        username = email[:150 - len(suffix)] + suffix
    user = User(username=username, email=email)
    user.set_unusable_password()
    user.save()
    return user
