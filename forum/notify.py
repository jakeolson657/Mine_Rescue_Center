"""Forum emails. Sending is best-effort: a mail failure is logged and never
stops a post from being saved."""
import logging

from django.conf import settings
from django.core.mail import send_mail
from django.urls import reverse

from .models import ForumProfile, Status, Subscription
from .similar_teams import similar_teams

log = logging.getLogger(__name__)


def _send(subject, body, to):
    try:
        send_mail(subject, body, settings.DEFAULT_FROM_EMAIL, to)
    except Exception:
        log.exception('Forum email failed: %s', subject)
        return False
    return True


def send_signin_link(email, url):
    """Unlike the other emails this one must succeed, so the caller can tell
    the visitor when it didn't."""
    body = (
        "Use this link to sign in to Mine Rescue Center:\n\n"
        f"{url}\n\n"
        "The link works once and expires in 30 minutes. If you didn't ask to "
        "sign in, you can ignore this email.\n"
    )
    send_mail('Your Mine Rescue Center sign-in link', body, settings.DEFAULT_FROM_EMAIL, [email])


def send_email_change_link(email, url):
    """Goes to the new address. Raises on failure, like the sign-in link."""
    body = (
        "Use this link to make this the email for your Mine Rescue Center account:\n\n"
        f"{url}\n\n"
        "Open it in the browser where you're already signed in. The link expires "
        "in 30 minutes. If you didn't ask for this, you can ignore this email.\n"
    )
    send_mail('Confirm your new Mine Rescue Center email', body, settings.DEFAULT_FROM_EMAIL, [email])


def send_email_change_taken(email):
    """Sent in place of the link when the address already has an account. The
    page itself never says so, which would reveal who has one."""
    body = (
        "Someone asked to use this address for a different Mine Rescue Center "
        "account, but it already has an account of its own, so nothing was changed.\n\n"
        "If that was you, you can sign in with this address, or choose another "
        "one for your other account. Otherwise you can ignore this email.\n"
    )
    send_mail('This email already has a Mine Rescue Center account', body, settings.DEFAULT_FROM_EMAIL, [email])


def notify_email_changed(old_email, new_email):
    """Tell the old address, in case someone else made the change."""
    body = (
        f"The email on your Mine Rescue Center account was changed to {new_email}. "
        "This address no longer signs in to that account.\n\n"
        "If you didn't make this change, contact info@minerescuecenter.com.\n"
    )
    _send('Your Mine Rescue Center email was changed', body, [old_email])


def notify_moderator_pending(request, post):
    admin_url = request.build_absolute_uri(
        reverse('admin:forum_post_changelist') + '?status__exact=pending'
    )
    body = (
        f"A post by {post.author.forum_profile} is waiting for approval in "
        f"“{post.thread.title}”:\n\n{post.body[:1500]}\n\n"
        f"Review the queue: {admin_url}\n"
    )
    _send('Community post awaiting approval', body, [settings.FEEDBACK_TO_EMAIL])


def notify_moderator_report(request, report):
    post = report.post
    hidden = ' (now hidden automatically)' if post.status == Status.HIDDEN else ''
    body = (
        f"{report.reporter.forum_profile} reported a post by {post.author.forum_profile if post.author else 'a deleted member'}"
        f"{hidden} in “{post.thread.title}”.\n\nReason: {report.reason}\n\n"
        f"Post:\n{post.body[:1500]}\n\n"
        f"View it: {request.build_absolute_uri(post.get_absolute_url())}\n"
        f"Reports: {request.build_absolute_uri(reverse('admin:forum_report_changelist'))}\n"
    )
    _send('Community post reported', body, [settings.FEEDBACK_TO_EMAIL])


def approve_and_notify(request, post):
    """Publish a post and send the emails that go with it. Returns True when
    the post was newly published."""
    was_queued = post.status == Status.PENDING
    if not post.approve():
        return False
    if was_queued:
        notify_author_approved(request, post)
    if not post.is_opening:
        notify_subscribers(request, post)
    return True


def notify_author_approved(request, post):
    """Tell a member on probation their queued post is up. Trusted members
    never hear this: their posts skip the queue."""
    if not post.author or not post.author.email:
        return
    body = (
        f"A moderator approved your post in “{post.thread.title}”, and it's "
        f"now in the community:\n\n{request.build_absolute_uri(post.get_absolute_url())}\n"
    )
    if ForumProfile.objects.filter(user=post.author, trusted=True).exists():
        body += "\nFrom now on your posts will appear right away, without waiting for approval.\n"
    _send('Your community post was approved', body, [post.author.email])


def notify_moderator_team(request, listing):
    admin_url = request.build_absolute_uri(
        reverse('admin:forum_teamlisting_changelist') + '?status__exact=pending'
    )
    alike = similar_teams(listing.name, listing.company, listing.state, exclude_pk=listing.pk)
    warning = ''
    if alike:
        warning = 'Check for a duplicate. Similar entries already listed or waiting:\n' + ''.join(
            f"- {team.name}{f', {team.company}' if team.company else ''} ({team.location})\n" for team in alike
        ) + '\n'
    body = (
        f"{listing.member.forum_profile} asked to add this to the community map:\n\n"
        f"Mine, college or group: {listing.name}\n"
        f"Type: {listing.get_team_type_display()}\n"
        f"Company: {listing.company or 'None'}\n"
        f"Teams: {listing.teams or 'Not given'}\n"
        f"Location: {listing.location}\n"
        f"Sector: {listing.get_sector_display()}\n"
        f"Contact email: {listing.contact_email or 'Not given'}\n"
        f"Contact phone: {listing.contact_phone or 'Not given'}\n\n"
        f"{warning}"
        f"Review the queue: {admin_url}\n"
    )
    _send('Map listing awaiting approval', body, [settings.FEEDBACK_TO_EMAIL])


def approve_team_and_notify(request, listing):
    """Publish a team on the map and tell the member who listed it. Returns
    True when the listing was newly published."""
    if not listing.approve():
        return False
    if listing.member.email:
        url = request.build_absolute_uri(reverse('forum:index') + '#teams')
        body = f"{listing.name} is now on the Mine Rescue Center community map:\n\n{url}\n"
        _send(f'{listing.name} is on the map', body, [listing.member.email])
    return True


def notify_subscribers(request, post):
    """Email everyone following the thread, except the post's author."""
    subs = (
        Subscription.objects.filter(thread=post.thread)
        .exclude(user=post.author)
        .select_related('user__forum_profile')
    )
    url = request.build_absolute_uri(post.get_absolute_url())
    profile_url = request.build_absolute_uri(reverse('forum:profile'))
    for sub in subs:
        profile = getattr(sub.user, 'forum_profile', None)
        if not sub.user.email or (profile and not profile.email_on_reply):
            continue
        body = (
            f"{post.author.forum_profile} replied to “{post.thread.title}”:\n\n"
            f"{post.body[:1500]}\n\n"
            f"Read the thread: {url}\n\n"
            f"To stop these emails, unfollow the thread or turn off reply "
            f"emails on your profile: {profile_url}\n"
        )
        _send(f'New reply: {post.thread.title}', body, [sub.user.email])
