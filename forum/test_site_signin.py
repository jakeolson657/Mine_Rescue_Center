"""Sign-in lives at /signin/ for the whole site, linked from every page."""
from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse

from forum import signin


class SiteSigninTests(TestCase):
    def test_signin_page_is_site_wide(self):
        r = self.client.get('/signin/')
        self.assertEqual(r.status_code, 200)
        self.assertContains(r, 'Sign in to Mine Rescue Center')
        self.assertContains(r, 'company contest files')

    def test_old_community_addresses_forward(self):
        r = self.client.get('/community/signin/?next=%2Fproblems%2F')
        self.assertEqual((r.status_code, r['Location']), (301, '/signin/?next=%2Fproblems%2F'))
        r = self.client.get('/community/signin/confirm/?t=abc')
        self.assertEqual(r['Location'], '/signin/confirm/?t=abc')
        r = self.client.post('/community/signin/', {'email': 'a@example.com'})
        self.assertEqual((r.status_code, r['Location']), (308, '/signin/'))

    def test_header_shows_sign_in_then_account_menu(self):
        r = self.client.get(reverse('past_problems'))
        self.assertContains(r, 'class="nav-signin" href="/signin/?next=/problems/"')
        user = get_user_model().objects.create_user('u', 'pat@example.com')
        self.client.force_login(user)
        r = self.client.get(reverse('past_problems'))
        self.assertNotContains(r, 'class="nav-signin"')
        self.assertContains(r, 'Signed in as<br><strong>pat@example.com</strong>')

    def test_sign_out_returns_to_the_page(self):
        self.client.force_login(get_user_model().objects.create_user('u', 'pat@example.com'))
        r = self.client.post('/signout/', {'next': '/calendar/'})
        self.assertEqual(r['Location'], '/calendar/')
        self.assertNotIn('_auth_user_id', self.client.session)

    def test_file_sign_in_skips_the_community_profile_step(self):
        token = signin.make_token('new@acme.com', '/problems/')
        r = self.client.post(reverse('signin_confirm'), {'t': token})
        self.assertEqual(r['Location'], '/problems/')

    def test_community_sign_in_still_asks_for_a_display_name(self):
        token = signin.make_token('new@acme.com', reverse('forum:index'))
        r = self.client.post(reverse('signin_confirm'), {'t': token})
        self.assertTrue(r['Location'].startswith(reverse('forum:profile')))
