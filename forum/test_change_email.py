"""Members can change their email from the profile page, once they confirm it."""
import re
from unittest import mock

from django.contrib.auth import get_user_model
from django.core import mail
from django.core.cache import cache
from django.test import TestCase
from django.urls import reverse

from forum import signin

User = get_user_model()


class ChangeEmailTests(TestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create(username='old@example.com', email='old@example.com')
        self.client.force_login(self.user)

    def ask(self, email='New@Example.com'):
        return self.client.post(reverse('forum:change_email'), {'new_email': email}, follow=True)

    def link(self):
        return re.search(r'https?://testserver(\S+)', mail.outbox[-1].body).group(1)

    def confirm(self, path):
        token = self.client.get(path).context['token']
        return self.client.post(reverse('forum:change_email_confirm'), {'t': token}, follow=True)

    def current(self):
        self.user.refresh_from_db()
        return self.user.email

    def test_changes_only_after_confirming(self):
        self.assertContains(self.ask(), 'Check new@example.com')
        self.assertEqual(mail.outbox[-1].to, ['new@example.com'])
        path = self.link()
        self.assertContains(self.client.get(path), 'new@example.com')
        self.assertEqual(self.current(), 'old@example.com')

        self.assertContains(self.confirm(path), 'Your email is now new@example.com')
        self.assertEqual(self.current(), 'new@example.com')
        self.assertEqual(self.user.username, 'new@example.com')
        self.assertEqual(mail.outbox[-1].to, ['old@example.com'])
        self.assertEqual(signin.get_or_create_user('new@example.com'), self.user)
        # The link is used up.
        self.assertEqual(self.client.get(path).status_code, 400)

    def test_other_usernames_are_kept(self):
        User.objects.filter(pk=self.user.pk).update(username='jacob')
        self.ask()
        self.confirm(self.link())
        self.assertEqual(self.current(), 'new@example.com')
        self.assertEqual(self.user.username, 'jacob')

    def test_link_needs_the_same_account(self):
        self.ask()
        path = self.link()
        self.client.logout()
        self.assertContains(self.client.get(path), 'Sign in first')
        other = User.objects.create(username='x@example.com', email='x@example.com')
        self.client.force_login(other)
        self.assertEqual(self.client.get(path).status_code, 400)
        other.refresh_from_db()
        self.assertEqual((self.current(), other.email), ('old@example.com', 'x@example.com'))

    def test_address_with_an_account_gets_no_link(self):
        User.objects.create(username='t', email='Taken@example.com')
        # The page says the same thing either way.
        self.assertContains(self.ask('taken@example.com'), 'Check taken@example.com')
        self.assertNotIn('http', mail.outbox[-1].body)

    def test_address_taken_before_confirming(self):
        self.ask()
        path = self.link()
        User.objects.create(username='n', email='new@example.com')
        self.assertEqual(self.client.get(path).status_code, 400)

    def test_expired_link(self):
        self.ask()
        with mock.patch.object(signin, 'LINK_MAX_AGE', -1):
            self.assertEqual(self.client.get(self.link()).status_code, 400)

    def test_bad_input_and_throttle(self):
        for email in ['nope', 'OLD@example.com', '']:
            self.assertEqual(self.ask(email).status_code, 400)
        self.assertEqual(len(mail.outbox), 0)
        self.ask()
        self.assertContains(self.ask('another@example.com'), 'just sent')
        self.assertEqual(len(mail.outbox), 1)

    def test_mail_failure_is_reported(self):
        with mock.patch('forum.notify.send_mail', side_effect=OSError), self.assertLogs('forum.views', 'ERROR'):
            self.assertContains(self.ask(), 'send the email just now')

    def test_signed_out_goes_to_sign_in(self):
        self.client.logout()
        self.assertTrue(self.client.post(reverse('forum:change_email')).url.startswith(reverse('signin')))
