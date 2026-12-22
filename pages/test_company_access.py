"""Company contests: files only open to that company's email domains."""
import json
import os
import re
import shutil
import tempfile

from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.test import TestCase, override_settings
from django.urls import reverse

from .company_access import email_allowed, parse_domains, user_can_open
from .models import Competition, CompetitionProblem, ProblemDocument, Quiz

PDF = b'%PDF-1.4 company test\n'


class CompanyAccessRuleTests(TestCase):
    def test_parse_domains(self):
        self.assertEqual(parse_domains(' A.com, @b.com\nc.com;d.com '), ['a.com', 'b.com', 'c.com', 'd.com'])

    def test_domain_and_subdomain_match(self):
        self.assertTrue(email_allowed('Joe@ACNRinc.com', ['acnrinc.com']))
        self.assertTrue(email_allowed('joe@mail.acnrinc.com', ['acnrinc.com']))

    def test_lookalike_domains_do_not_match(self):
        self.assertFalse(email_allowed('joe@notacnrinc.com', ['acnrinc.com']))
        self.assertFalse(email_allowed('joe@acnrinc.com.evil.io', ['acnrinc.com']))
        self.assertFalse(email_allowed('', ['acnrinc.com']))

    def test_site_staff_emails_always_allowed(self):
        self.assertTrue(email_allowed('info@minerescuecenter.com', []))
        self.assertTrue(email_allowed('JakeOlson44557@gmail.com', ['acnrinc.com']))


@override_settings(COMPANY_FILE_ACCESS_EMAILS={'info@minerescuecenter.com'})
class CompanyFilesTests(TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.media = os.path.join(self.tmp, 'media')
        self.private = os.path.join(self.tmp, 'private')
        self.override = override_settings(MEDIA_ROOT=self.media, PRIVATE_MEDIA_ROOT=self.private)
        self.override.enable()

        self.comp = Competition.objects.create(name='Acme Company Contest', year=2026)
        self.problem = CompetitionProblem.objects.create(competition=self.comp, title='Coal Day 1 Field')
        self.doc = ProblemDocument(problem=self.problem, title='Field')
        self.doc.file.save('acme_field.pdf', ContentFile(PDF), save=False)
        self.doc.answer_key.save('acme_key.pdf', ContentFile(PDF), save=False)
        self.doc.save()
        os.makedirs(os.path.join(self.media, 'training', 'timbering', 'maps-hd'))
        self.map_rel = f'training/timbering/maps-hd/{self.doc.pk}-1.webp'
        with open(os.path.join(self.media, self.map_rel), 'wb') as fh:
            fh.write(b'RIFF')

        self.comp.company_only = True
        self.comp.company_domains = 'acme.com'
        self.comp.save()
        self.doc.refresh_from_db()

        User = get_user_model()
        self.employee = User.objects.create_user('emp', 'pat@acme.com')
        self.outsider = User.objects.create_user('out', 'sam@other.com')
        self.moderator = User.objects.create_user('mod', 'info@minerescuecenter.com')

    def tearDown(self):
        self.override.disable()
        shutil.rmtree(self.tmp, ignore_errors=True)

    def file_url(self):
        return self.doc.file.url

    def archive_docs(self):
        html = self.client.get(reverse('past_problems')).content.decode()
        m = re.search(rf'<script id="docs-{self.problem.pk}" type="application/json">(.*?)</script>', html, re.S)
        return html, json.loads(m.group(1))

    # --- where the files live ---------------------------------------------

    def test_marking_company_only_moves_files_out_of_public_media(self):
        self.assertTrue(self.doc.file.name.startswith('private/'))
        self.assertTrue(self.doc.answer_key.name.startswith('private/'))
        self.assertTrue(os.path.exists(self.doc.file.path))
        self.assertTrue(self.doc.file.path.startswith(self.private))
        self.assertFalse(os.listdir(os.path.join(self.media, 'problems')))
        self.assertTrue(os.path.exists(os.path.join(self.private, self.map_rel)))
        self.assertFalse(os.path.exists(os.path.join(self.media, self.map_rel)))

    def test_unmarking_moves_files_back(self):
        self.comp.company_only = False
        self.comp.save()
        self.doc.refresh_from_db()
        self.assertEqual(self.doc.file.name, 'problems/acme_field.pdf')
        self.assertTrue(os.path.exists(os.path.join(self.media, 'problems', 'acme_field.pdf')))
        self.assertTrue(os.path.exists(os.path.join(self.media, self.map_rel)))

    def test_new_upload_to_company_contest_goes_straight_to_private(self):
        doc = ProblemDocument(problem=self.problem, title='Statement')
        doc.file.save('acme_statement.pdf', ContentFile(PDF), save=False)
        self.assertTrue(doc.file.name.startswith('private/problems/'))
        self.assertFalse(os.path.exists(os.path.join(self.media, 'problems', 'acme_statement.pdf')))

    def test_url_points_at_protected_view(self):
        self.assertTrue(self.file_url().startswith('/problems/company-files/'))

    # --- who may open them --------------------------------------------------

    def test_anonymous_is_sent_to_sign_in(self):
        r = self.client.get(self.file_url())
        self.assertEqual(r.status_code, 302)
        self.assertIn(reverse('signin'), r['Location'])

    def test_other_company_is_refused(self):
        self.client.force_login(self.outsider)
        r = self.client.get(self.file_url())
        self.assertEqual(r.status_code, 403)
        self.assertNotIn(PDF, r.content)

    def test_employee_moderator_and_superuser_can_open(self):
        admin = get_user_model().objects.create_superuser('root', '', 'pw')
        for user in (self.employee, self.moderator, admin):
            self.client.force_login(user)
            r = self.client.get(self.file_url())
            self.assertEqual(r.status_code, 200, user)
            self.assertEqual(b''.join(r.streaming_content), PDF)
            self.assertEqual(r['Content-Type'], 'application/pdf')
            r = self.client.get(self.doc.answer_key.url)
            self.assertEqual(r.status_code, 200)

    def test_practice_map_image_is_gated_too(self):
        url = reverse('protected_file', args=[self.map_rel])
        self.client.force_login(self.outsider)
        self.assertEqual(self.client.get(url).status_code, 403)
        self.client.force_login(self.employee)
        self.assertEqual(self.client.get(url).status_code, 200)

    def test_unknown_private_name_is_404(self):
        self.client.force_login(self.employee)
        self.assertEqual(self.client.get(reverse('protected_file', args=['problems/nope.pdf'])).status_code, 404)

    def test_public_contest_unaffected(self):
        other = Competition.objects.create(name='State Contest', year=2026)
        self.assertTrue(user_can_open(None, other))

    # --- the archive page ---------------------------------------------------

    def test_archive_shows_titles_with_lock_and_no_addresses(self):
        html, docs = self.archive_docs()
        self.assertIn('Company contest', html)
        self.assertEqual(docs[0]['title'], 'Field')
        self.assertTrue(docs[0]['locked'])
        self.assertNotIn('url', docs[0])
        self.assertNotIn('key_url', docs[0])
        self.assertNotIn('company-files', html)
        self.assertNotIn('acme_field', html)

    def test_company_that_can_open_is_named(self):
        self.comp.company_name = 'NewCo Mining'
        self.comp.save()
        r = self.client.get(reverse('past_problems'))
        self.assertContains(r, 'NewCo Mining only')
        self.assertContains(r, 'an email at @acme.com')
        self.assertContains(r, '"company": "NewCo Mining"')
        self.client.force_login(self.outsider)
        r = self.client.get(self.file_url())
        self.assertContains(r, 'NewCo Mining', status_code=403)

    def test_domains_stand_in_for_a_missing_company_name(self):
        self.assertContains(self.client.get(reverse('past_problems')), 'acme.com only')

    def test_archive_gives_employee_working_links(self):
        self.client.force_login(self.employee)
        _, docs = self.archive_docs()
        self.assertNotIn('locked', docs[0])
        self.assertEqual(docs[0]['url'], self.file_url())
        self.assertEqual(docs[0]['key_url'], self.doc.answer_key.url)

    def test_quiz_is_gated(self):
        quiz = Quiz.objects.create(problem=self.problem, title='Written Test', source_document=self.doc)
        url = reverse('quiz_detail', args=[quiz.pk])
        self.assertEqual(self.client.get(url).status_code, 302)
        self.client.force_login(self.outsider)
        self.assertEqual(self.client.get(url).status_code, 403)
        self.client.force_login(self.employee)
        self.assertEqual(self.client.get(url).status_code, 200)


@override_settings(COMPANY_FILE_ACCESS_EMAILS={'info@minerescuecenter.com'})
class CompanyNoteTests(TestCase):
    def setUp(self):
        Competition.objects.create(name='Acme Company Contest', year=2026,
                                   company_only=True, company_domains='acme.com')
        Competition.objects.create(name='Bolt Company Contest', year=2025,
                                   company_only=True, company_domains='bolt.com')

    def note(self):
        html = self.client.get(reverse('past_problems')).content.decode()
        m = re.search(r'<p class="company-note">(.*?)</p>', html, re.S)
        return re.sub(r'\s+', ' ', m.group(1)) if m else ''

    def test_signed_out_is_invited_to_sign_in(self):
        note = self.note()
        self.assertIn('Sign in with your company email', note)

    def test_employee_is_told_what_they_can_open(self):
        self.client.force_login(get_user_model().objects.create_user('e', 'pat@acme.com'))
        note = self.note()
        self.assertIn('Acme Company Contest (2026)', note)
        self.assertNotIn('Bolt', note)

    def test_moderator_has_everything(self):
        self.client.force_login(get_user_model().objects.create_user('m', 'info@minerescuecenter.com'))
        self.assertIn('All company contest files are open to you', self.note())

    def test_other_email_is_told_none_match(self):
        self.client.force_login(get_user_model().objects.create_user('o', 'sam@other.com'))
        self.assertIn("doesn't match one", self.note())

    def test_no_note_without_company_contests(self):
        Competition.objects.all().delete()
        self.assertEqual(self.note(), '')
