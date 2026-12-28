from datetime import date, datetime, timezone
from unittest import mock

from django.test import TestCase
from django.urls import reverse

from . import geo, ventilation
from .search import search_events, state_name
from .timbering import worksheet_problems
from .parts import parts_units
from .sof import iop_units, sof_tests
from .calendar_export import (
    build_event_ics, google_calendar_url, outlook_calendar_url,
)
from .models import (
    BenchingApparatus, CalendarEvent, Competition, CompetitionProblem, GeocodedLocation,
    PROBLEM_CATEGORIES, ProblemDocument, categorize_problem,
    rule_order, written_test_subjects,
)


class CalendarExportTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.event = CalendarEvent.objects.create(
            title="Loveland, Colorado Contest",
            start_date=date(2026, 6, 16),
            end_date=date(2026, 6, 18),
            location="Loveland, CO",
            description="Coal & nonmetal; bring SCBA.",
        )
        cls.one_day = CalendarEvent.objects.create(
            title="Bench Contest",
            start_date=date(2026, 7, 1),
            end_date=date(2026, 7, 1),
            location="Denver, CO",
        )

    def test_ics_is_well_formed_all_day_event(self):
        ics = build_event_ics(
            self.event, now=datetime(2026, 1, 2, 3, 4, 5, tzinfo=timezone.utc)
        )
        self.assertTrue(ics.startswith("BEGIN:VCALENDAR\r\n"))
        self.assertIn("\r\nEND:VCALENDAR\r\n", ics)
        self.assertIn("DTSTART;VALUE=DATE:20260616", ics)
        # DTEND is exclusive -> day after the last day (the 18th -> the 19th).
        self.assertIn("DTEND;VALUE=DATE:20260619", ics)
        self.assertIn("SUMMARY:Loveland\\, Colorado Contest", ics)
        self.assertIn("LOCATION:Loveland\\, CO", ics)
        self.assertIn("DTSTAMP:20260102T030405Z", ics)
        self.assertIn("UID:event-{}@minerescuecenter.com".format(self.event.pk), ics)
        # Every line must use CRLF endings.
        self.assertNotIn("\n", ics.replace("\r\n", ""))

    def test_ics_single_day_end_is_next_day(self):
        ics = build_event_ics(self.one_day)
        self.assertIn("DTSTART;VALUE=DATE:20260701", ics)
        self.assertIn("DTEND;VALUE=DATE:20260702", ics)

    def test_ics_escapes_special_characters(self):
        event = CalendarEvent.objects.create(
            title="A; B, C",
            start_date=date(2026, 5, 1),
            end_date=date(2026, 5, 1),
            location="X",
            description="line one\nline two",
        )
        ics = build_event_ics(event)
        self.assertIn("SUMMARY:A\\; B\\, C", ics)
        self.assertIn("line one\\nline two", ics)

    def test_google_link_uses_exclusive_end(self):
        url = google_calendar_url(self.event)
        self.assertIn("calendar.google.com/calendar/render", url)
        self.assertIn("action=TEMPLATE", url)
        self.assertIn("dates=20260616%2F20260619", url)  # 16th .. 19th exclusive
        self.assertIn("Loveland", url)

    def test_outlook_link_is_all_day(self):
        url = outlook_calendar_url(self.event)
        self.assertIn("outlook.live.com/calendar", url)
        self.assertIn("allday=true", url)
        self.assertIn("startdt=2026-06-16", url)
        self.assertIn("enddt=2026-06-19", url)

    def test_event_ics_endpoint_downloads_file(self):
        response = self.client.get(reverse('event_ics', args=[self.event.pk]))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response['Content-Type'], 'text/calendar; charset=utf-8'
        )
        self.assertIn('attachment', response['Content-Disposition'])
        self.assertIn('.ics', response['Content-Disposition'])
        body = response.content.decode('utf-8')
        self.assertIn('BEGIN:VEVENT', body)
        # The downloaded file links back to the event's absolute URL.
        self.assertIn('URL:http', body)

    def test_event_ics_endpoint_404_for_missing_event(self):
        response = self.client.get(reverse('event_ics', args=[999999]))
        self.assertEqual(response.status_code, 404)


class CalendarPageTests(TestCase):
    def test_calendar_page_has_picker(self):
        response = self.client.get(reverse('calendar'))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'cal-picker-toggle')
        self.assertContains(response, 'data-today-year')

    def test_event_detail_has_export_buttons(self):
        event = CalendarEvent.objects.create(
            title="Test Contest",
            start_date=date(2026, 9, 1),
            end_date=date(2026, 9, 2),
            location="Somewhere",
        )
        response = self.client.get(reverse('event_detail', args=[event.pk]))
        self.assertContains(response, 'calendar.google.com')
        self.assertContains(response, 'outlook.live.com')
        self.assertContains(response, reverse('event_ics', args=[event.pk]))


class DateTbdEventTests(TestCase):
    def setUp(self):
        self.event = CalendarEvent.objects.create(
            title='Undated Contest', location='Carlsbad, New Mexico',
            start_date=date(2027, 6, 1), end_date=date(2027, 6, 1), date_tbd=True)

    def test_stored_as_end_of_year(self):
        self.assertEqual(self.event.start_date, date(2027, 12, 31))
        self.assertEqual(self.event.end_date, date(2027, 12, 31))

    def test_on_map_but_not_calendar(self):
        response = self.client.get(reverse('calendar'), {'year': 2027, 'month': 12})
        self.assertEqual(response.context['events_by_day'], {})
        self.assertEqual(len(response.context['map_markers']), 1)
        self.assertContains(response, 'Date TBD')
        self.assertNotContains(response, 'Dec 31')

    def test_detail_page_has_no_date_or_export(self):
        response = self.client.get(reverse('event_detail', args=[self.event.pk]))
        self.assertContains(response, '2027, date to be announced')
        self.assertNotContains(response, 'Add to Calendar')
        self.assertNotContains(response, 'December 31')
        ics = self.client.get(reverse('event_ics', args=[self.event.pk]))
        self.assertEqual(ics.status_code, 404)

    def test_search_shows_tbd(self):
        response = self.client.get(reverse('calendar'), {'q': 'undated'})
        self.assertContains(response, 'Date TBD, 2027')
        self.assertNotContains(response, 'Show in calendar')


class CalendarMapTests(TestCase):
    def _event(self, location, title='Test Contest'):
        return CalendarEvent.objects.create(
            title=title, start_date=date(2026, 9, 1), end_date=date(2026, 9, 2),
            location=location,
        )

    def _markers(self):
        return geo.map_markers(CalendarEvent.objects.all())

    def test_known_city_is_placed_exactly(self):
        self._event('Some Hall, 1 Main St, Morgantown, WV 26501')
        markers, unmapped = self._markers()
        self.assertEqual(unmapped, [])
        self.assertEqual(markers[0]['places'][0]['label'], 'Morgantown, WV')
        self.assertFalse(markers[0]['places'][0]['approximate'])

    def test_alaska_and_hawaii_use_the_insets(self):
        # The insets sit in the bottom-left corner of the 975 x 610 map.
        for lat, lng in ((64.838, -147.716), (21.307, -157.858)):
            x, y = geo.project(lat, lng)
            self.assertLess(x, 350)
            self.assertGreater(y, 480)
        self._event('Civic Center, Fairbanks, Alaska')
        markers, unmapped = self._markers()
        self.assertEqual(unmapped, [])
        self.assertFalse(markers[0]['places'][0]['approximate'])

    def test_blank_location_is_left_off(self):
        self._event('')
        markers, unmapped = self._markers()
        self.assertEqual(markers, [])
        self.assertEqual(len(unmapped), 1)

    def test_unknown_city_uses_lookup_then_state_center(self):
        self._event('Civic Center, Newtown, WV')
        place = self._markers()[0][0]['places'][0]
        self.assertTrue(place['approximate'])
        GeocodedLocation.objects.create(query='Newtown, WV', latitude=38.0, longitude=-81.0)
        place = self._markers()[0][0]['places'][0]
        self.assertFalse(place['approximate'])

    def test_saving_event_looks_up_new_city(self):
        with mock.patch.object(geo, '_nominatim', return_value=(38.1, -81.2)) as lookup:
            with self.captureOnCommitCallbacks(execute=True):
                self._event('Civic Center, Newtown, WV')
            with self.captureOnCommitCallbacks(execute=True):
                self._event('Rec Center, Morgantown, WV')   # in the built-in table
        lookup.assert_called_once_with('Newtown, WV')
        self.assertTrue(GeocodedLocation.objects.filter(query='Newtown, WV').exists())

    def test_failed_lookup_does_not_break_save(self):
        with mock.patch.object(geo, '_nominatim', side_effect=OSError('offline')):
            with self.captureOnCommitCallbacks(execute=True):
                event = self._event('Civic Center, Newtown, WV')
        self.assertTrue(CalendarEvent.objects.filter(pk=event.pk).exists())
        self.assertFalse(GeocodedLocation.objects.exists())

    def test_fixture_load_does_not_auto_link_competitions(self):
        from django.db.models.signals import post_save
        comp = Competition.objects.create(name='Test Contest', year=2026)
        event = CalendarEvent(title='Test Contest', location='Elko, NV',
                              start_date=date(2026, 9, 1), end_date=date(2026, 9, 2))
        CalendarEvent.objects.bulk_create([event])
        post_save.send(sender=CalendarEvent, instance=event, created=True, raw=True)
        comp.refresh_from_db()
        self.assertIsNone(comp.calendar_event_id)

    def test_surface_and_underground_colors(self):
        self._event('Elko, NV', title='Nevada Surface Mine Rescue Contest')
        self._event('Price, UT', title='Western Regional Mine Rescue Contest')
        response = self.client.get(reverse('calendar'), {'year': 2026, 'month': 9})
        self.assertContains(response, 'md-core md-surface')
        self.assertContains(response, 'md-core md-underground')
        self.assertContains(response, 'Contests without a location are left off the map')


class CalendarSearchTests(TestCase):
    def setUp(self):
        def make(title, location, year):
            return CalendarEvent.objects.create(
                title=title, location=location,
                start_date=date(year, 6, 1), end_date=date(year, 6, 2))
        self.lex = make('KMI Mine Rescue Contest', 'Heritage Hall, Lexington, KY 40507', 2019)
        self.lex_old = make('KMI Mine Rescue Contest', 'Lexington, KY', 2015)
        self.nat = make('National Mine Rescue Contest', 'Sevierville, TN', 2018)
        self.wv = make('Fallen Heroes Contest', 'Logan, WV', 2020)
        self.va = make('Governors Cup', 'Abingdon, VA', 2021)

    def titles(self, query):
        return [e.pk for e in search_events(query)[0]]

    def test_matches_name_and_city(self):
        self.assertEqual(self.titles('kmi'), [self.lex.pk, self.lex_old.pk])  # newest first
        self.assertEqual(self.titles('sevierville'), [self.nat.pk])
        self.assertEqual(self.titles('fallen logan'), [self.wv.pk])

    def test_state_name_matches_abbreviation(self):
        self.assertEqual(set(self.titles('Kentucky')), {self.lex.pk, self.lex_old.pk})
        self.assertEqual(self.titles('west virginia'), [self.wv.pk])
        self.assertEqual(self.titles('virginia'), [self.va.pk])
        self.assertEqual(self.titles('WV'), [self.wv.pk])

    def test_lowercase_short_words_are_not_states(self):
        # "in" must not turn into Indiana.
        self.assertEqual(set(self.titles('contest in lexington')), {self.lex.pk, self.lex_old.pk})

    def test_year_matches_event_year(self):
        self.assertEqual(self.titles('2019 kmi'), [self.lex.pk])
        self.assertEqual(self.titles('kmi 2015'), [self.lex_old.pk])
        self.assertEqual(self.titles('2017 kmi'), [])

    def test_file_search_narrows_to_matching_files(self):
        from django.core.files.base import ContentFile
        from .models import ProblemDocument
        comp = Competition.objects.create(name='KMI', year=2019, calendar_event=self.lex)
        problem = CompetitionProblem.objects.create(competition=comp, title='Written Tests')
        for title in ('Team Trainer Written Test', 'Field Written Test'):
            doc = ProblemDocument(problem=problem, title=title)
            doc.file.save('t.pdf', ContentFile(b'%PDF-'), save=True)
            self.addCleanup(doc.file.delete, save=False)
        self.va.resources = [{'label': 'Final Results', 'url': 'https://example.com/r.pdf'}]
        self.va.save()

        results, _ = search_events('2019 trainer test')
        self.assertEqual([e.pk for e in results], [self.lex.pk])
        self.assertEqual([f['label'] for f in results[0].matched_files], ['Team Trainer Written Test'])

        results, _ = search_events('governors results')
        self.assertEqual([f['label'] for f in results[0].matched_files], ['Final Results'])

        # A contest-level match lists the event without picking out files.
        results, _ = search_events('2019 kmi')
        self.assertEqual(results[0].matched_files, [])

    def test_plural_matches_singular(self):
        self.assertEqual(self.titles('nationals'), [self.nat.pk])

    def test_matches_linked_competition_name(self):
        Competition.objects.create(name='Big Blue Classic', year=2021, calendar_event=self.va)
        self.assertEqual(self.titles('big blue'), [self.va.pk])

    def test_state_name_for_past_problems_search(self):
        self.assertEqual(state_name('Heritage Hall, Lexington, KY 40507'), 'Kentucky')
        self.assertEqual(state_name('Logan, WV'), 'West Virginia')
        self.assertEqual(state_name('Somewhere'), '')
        Competition.objects.create(name='KMI', year=2019, calendar_event=self.lex)
        response = self.client.get(reverse('past_problems'))
        self.assertContains(response, 'Lexington, KY 40507 Kentucky')

    def test_suggest_endpoint_and_full_results(self):
        response = self.client.get(reverse('calendar_search'), {'q': 'lexington'})
        self.assertContains(response, 'KMI Mine Rescue Contest', count=2)
        response = self.client.get(reverse('calendar_search'), {'q': 'nothing-here'})
        self.assertContains(response, 'No calendar events match')
        self.assertContains(response, reverse('past_problems') + '?q=nothing-here')
        response = self.client.get(reverse('calendar'), {'q': 'logan'})
        self.assertContains(response, '1 result for')
        self.assertContains(response, 'Fallen Heroes Contest')


class CategorizeProblemTests(TestCase):
    def test_event_types_match_on_title(self):
        self.assertEqual(categorize_problem("First Aid"), ['first-aid'])
        self.assertEqual(categorize_problem("Preshift"), ['preshift'])
        self.assertEqual(categorize_problem("Pre-Shift"), ['preshift'])
        self.assertEqual(categorize_problem("Bench"), ['bench'])
        self.assertEqual(categorize_problem("Written Exams"), ['written'])

    def test_team_technician_title_variants(self):
        # The archive files this contest under both word orders.
        self.assertEqual(categorize_problem("Tech Team"), ['team-technician'])
        self.assertEqual(categorize_problem("Technician Team"), ['team-technician'])
        self.assertEqual(categorize_problem("Team Technician"), ['team-technician'])
        # "Benchman" is the bench contest, not the team technician contest.
        self.assertEqual(categorize_problem("First Aid & Benchman Day 1"),
                         ['first-aid', 'bench'])

    def test_mine_type_matches_title_or_competition(self):
        self.assertEqual(categorize_problem("2024 Loveland COAL Day 1"), ['coal'])
        self.assertEqual(categorize_problem("2024 Loveland MNM Day 1"), ['mnm'])
        self.assertEqual(categorize_problem("Nonmetal"), ['mnm'])
        # The generic field problem inherits coal/MNM from the contest name...
        self.assertEqual(
            categorize_problem("Mine Rescue", "2022 National Coal Mine Rescue Contest"),
            ['coal'],
        )
        # ...but event-type words in the contest name do NOT bleed onto every
        # problem (First Aid here is only in the competition name).
        self.assertEqual(
            categorize_problem("Mine Rescue", "2022 Coal Mine Rescue and First Aid Contest"),
            ['coal'],
        )

    def test_generic_problem_has_no_category(self):
        self.assertEqual(
            categorize_problem("Mine Rescue", "2024 Colorado Mine Rescue Contest"), []
        )

    def test_multiple_categories_keep_display_order(self):
        self.assertEqual(categorize_problem("Coal Written Exam"), ['coal', 'written'])


class WrittenTestSubjectTests(TestCase):
    def test_answer_keys_land_with_their_test(self):
        self.assertEqual(written_test_subjects("First Aid Written Test"), ['first-aid'])
        self.assertEqual(written_test_subjects("First Aid Written Test Answers"), ['first-aid'])
        self.assertEqual(written_test_subjects("Coal Trainer Written Test"), ['team-trainer'])
        self.assertEqual(written_test_subjects("Pre-Shift Written Test Key"), ['preshift'])

    def test_field_tests(self):
        for title in ("Field Written Test", "Day 1 Written Test", "MNM Mine Rescue Written Test"):
            self.assertEqual(written_test_subjects(title), ['field'], title)

    def test_bench_and_technician_tests(self):
        self.assertEqual(written_test_subjects("BG4 Day 1 Written Test"), ['bench'])
        self.assertEqual(written_test_subjects("BioMarine 240R Bench Written Test"), ['bench'])
        self.assertEqual(written_test_subjects("ProAir Written Test"), ['bench'])
        self.assertEqual(written_test_subjects("Technician Dräger BG4 Written Test"), ['bench'])
        self.assertEqual(written_test_subjects("Dräger Written Test"), ['bench'])
        self.assertEqual(written_test_subjects("Technician Apparatus Biomarine Written Test"), ['bench'])
        self.assertEqual(written_test_subjects("Technician iBrid MX6 Written Test"), ['technician'])
        self.assertEqual(written_test_subjects("Tech Team Written Test"), ['technician'])

    def test_unnamed_tests_have_no_subject(self):
        self.assertEqual(written_test_subjects("Practice Exam No. 1"), [])
        self.assertEqual(written_test_subjects("Gas Explosive Ranges"), [])


class RuleOrderTests(TestCase):
    def test_rules_follow_the_event_order(self):
        titles = [
            "Section I: Coal Mine Rescue Rules",
            "Section II: Metal and Nonmetal Mine Rescue Rules",
            "Section III: First Aid Rules",
            "Section IV: Bio 240-R Bench Rules",
            "Section V: BG-4 Bench Rules",
            "Section VI: BG ProAir Oxygen Dosage Bench Rules",
            "Section VII: Preshift Rules",
            "Section VIII: Technician Team Rules",
            "Mine Rescue Skills Rules",
            "First Aid Questions & Answers",
            "Bench Questions & Answers",
            "Technician Team Questions & Answers",
        ]
        self.assertEqual(sorted(reversed(titles), key=rule_order), titles)

    def test_benching_section_lists_units_in_the_same_order(self):
        units = ["BIOMARINE BioPak 240R", "Dräger PSS BG4 plus", "Dräger BG ProAir"]
        BenchingApparatus.objects.all().delete()
        for n, name in enumerate(reversed(units)):
            BenchingApparatus.objects.create(name=name, sort_order=n)
        response = self.client.get(reverse('training_resources'))
        self.assertEqual([u.name for u in response.context['benching_apparatus']], units)


class PastProblemsPageTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        # A contest with no mine type in its name: its First Aid problem is
        # tagged purely from the title, and the field problem stays untagged.
        cls.generic = Competition.objects.create(
            name="2024 Colorado Mine Rescue Contest", year=2024
        )
        CompetitionProblem.objects.create(competition=cls.generic, title="First Aid")
        CompetitionProblem.objects.create(competition=cls.generic, title="Mine Rescue")
        # A coal contest: its generic field problem inherits the coal tag.
        cls.coal = Competition.objects.create(
            name="2022 National Coal Mine Rescue Contest", year=2022
        )
        CompetitionProblem.objects.create(competition=cls.coal, title="Mine Rescue")

    def test_toolbar_and_chips_rendered(self):
        response = self.client.get(reverse('past_problems'))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'repo-toolbar')
        self.assertContains(response, 'id="repo-search"')
        for slug, label in PROBLEM_CATEGORIES:
            self.assertContains(response, 'data-cat="%s"' % slug)
            self.assertContains(response, label)

    def test_problems_carry_category_data(self):
        response = self.client.get(reverse('past_problems'))
        # First Aid problem tagged from its title.
        self.assertContains(response, 'data-categories="first-aid"')
        # Generic "Mine Rescue" field problem tagged coal from the contest name.
        self.assertContains(response, 'data-categories="coal"')

    def test_competitions_carry_search_data(self):
        response = self.client.get(reverse('past_problems'))
        self.assertContains(response, 'data-search=')

    def test_documents_are_deferred_to_client(self):
        response = self.client.get(reverse('past_problems'))
        # Document rows are built client-side, not rendered server-side.
        self.assertNotContains(response, '<div class="document-item">')
        # Each problem ships a lazy-load container plus a JSON data bundle.
        self.assertContains(response, 'data-docs="docs-')
        self.assertContains(response, 'type="application/json"')

    def test_events_and_written_tests_listed_in_standard_order(self):
        # Entered backwards: the page order must not depend on sort_order.
        contest = Competition.objects.create(name="Order Contest", year=2025)
        problems = ["Coal Day 1 Field", "Coal Day 2 Field", "MNM Day 1 Field", "First Aid",
                    "Bench", "Preshift", "Team Technician", "Written Tests"]
        for n, title in enumerate(reversed(problems)):
            written = CompetitionProblem.objects.create(
                competition=contest, title=title, sort_order=n if 'Day' not in title else 90 + problems.index(title))
            if title == "Written Tests":
                tests = ["Coal Field Written Test", "MNM Field Written Test", "First Aid Written Test",
                         "BioPak 240R Written Test", "Technician Dräger BG4 Written Test",
                         "ProAir Written Test", "Preshift Written Test",
                         "Technician iBrid MX6 Written Test", "Team Trainer Written Test"]
                for m, test in enumerate(reversed(tests)):
                    ProblemDocument.objects.create(problem=written, title=test, file='x.pdf', sort_order=m)
            if title == "Bench":
                for m, unit in enumerate(["ProAir", "BG4", "BioPak 240R"]):
                    ProblemDocument.objects.create(problem=written, title=unit, file='x.pdf', sort_order=m)
        response = self.client.get(reverse('past_problems'))
        listed = next(c for g in response.context['year_groups'] for c in g['competitions']
                      if c.pk == contest.pk).ordered_problems
        self.assertEqual([p.title for p in listed], problems)
        self.assertEqual([d['title'] for d in listed[-1].docs_data], tests)
        bench = listed[problems.index("Bench")]
        self.assertEqual([d['title'] for d in bench.docs_data], ["BioPak 240R", "BG4", "ProAir"])


def site_team_user(**kwargs):
    """An account that helps run the site (sees the unfinished trainers)."""
    from django.contrib.auth.models import User
    from forum.models import ForumProfile
    user = User.objects.create_user('siteteam', 'siteteam@example.com', **kwargs)
    ForumProfile.objects.create(user=user, site_team=True)
    return user


class PastContestsGateTests(TestCase):
    URLS = ('timbering_repository', 'ventilation_repository', 'coal_ventilation_repository')

    def setUp(self):
        # Even a superuser who can see the trainers.
        self.client.force_login(site_team_user(is_staff=True, is_superuser=True))

    def test_closed_to_everyone(self):
        for name in self.URLS:
            page = self.client.get(reverse(name))
            self.assertContains(page, 'Coming soon', msg_prefix=name)
            self.assertNotContains(page, 'id="list"', msg_prefix=name)
        self.assertContains(self.client.get(reverse('timbering_map', args=[1])), 'Coming soon')
        self.assertContains(self.client.get(reverse('coal_ventilation_map', args=[1])), 'Coming soon')
        training = self.client.get(reverse('training_resources'))
        self.assertContains(training, 'coming soon', count=3)
        for name in self.URLS:
            self.assertNotContains(training, reverse(name) + '"')

    @mock.patch('pages.views.PAST_CONTESTS_OPEN', True)
    def test_switch_turns_them_back_on(self):
        for name in self.URLS:
            self.assertNotContains(self.client.get(reverse(name)), 'Coming soon', msg_prefix=name)
        self.assertContains(self.client.get(reverse('training_resources')), reverse('timbering_repository') + '"')


class TrainerPreviewTests(TestCase):
    """Timbering, ventilation and the BG4 trainer are open to the site team only."""
    URLS = [reverse(name) for name in (
        'timbering_tutorial', 'timbering_worksheet', 'timbering_print', 'timbering_repository',
        'ventilation_tutorial', 'ventilation_worksheet', 'ventilation_repository',
        'coal_ventilation_tutorial', 'coal_ventilation_worksheet', 'coal_ventilation_repository',
    )] + [reverse(name, args=[1]) for name in ('timbering_map', 'ventilation_map', 'coal_ventilation_map')] + [
        reverse('bench_trainer', args=['bg4'])]

    def _sign_in(self, email, **kwargs):
        from django.contrib.auth.models import User
        self.client.force_login(User.objects.create_user(email, email, **kwargs))

    def _assert_hidden(self):
        for url in self.URLS:
            self.assertEqual(self.client.get(url).status_code, 404, url)
        training = self.client.get(reverse('training_resources'))
        self.assertEqual(training.status_code, 200)
        for text in ('Timbering Practice', 'Ventilation Practice', 'id="underground"'):
            self.assertNotContains(training, text)

    def test_hidden_from_everyone_else(self):
        self._assert_hidden()   # signed out
        self._sign_in('other@example.com')
        self._assert_hidden()
        self._sign_in('staff@example.com', is_staff=True)
        self._assert_hidden()

    def test_open_to_the_site_team_whatever_their_email(self):
        from forum import signin
        user = site_team_user()
        self.client.force_login(user)
        for email in (user.email, 'brand.new@example.com'):
            if email != user.email:
                signin.change_email(user, email)
            for url in self.URLS:
                self.assertEqual(self.client.get(url).status_code, 200, (email, url))
            training = self.client.get(reverse('training_resources'))
            self.assertContains(training, 'Timbering Practice')
            self.assertContains(training, 'Ventilation Practice')

    def test_members_cannot_add_themselves(self):
        from forum.models import profile_for
        self._sign_in('other@example.com')
        self.client.post(reverse('forum:profile'), {
            'display_name': 'Pat', 'role': 'member', 'district': 'coal', 'state': 'WV', 'team': 'Test Mine', 'site_team': 'on'})
        from django.contrib.auth.models import User
        profile = profile_for(User.objects.get(email='other@example.com'))
        self.assertEqual(profile.display_name, 'Pat')
        self.assertFalse(profile.site_team)


class TimberingTests(TestCase):
    def setUp(self):
        self.client.force_login(site_team_user())

    def test_pages_load(self):
        for name in ('training_resources', 'timbering_tutorial', 'timbering_worksheet',
                     'timbering_print', 'timbering_repository'):
            self.assertEqual(self.client.get(reverse(name)).status_code, 200, name)

    def test_worksheet_data(self):
        problems = worksheet_problems()
        self.assertEqual([p['n'] for p in problems], list(range(1, len(problems) + 1)))
        for p in problems:
            self.assertTrue(p['solution'], p['title'])
            self.assertTrue(p['dims'], p['title'])

    @mock.patch('pages.views.PAST_CONTESTS_OPEN', True)
    def test_map_only_opens_for_listed_problems(self):
        competition = Competition.objects.create(name='Test Contest', year=2026)
        problem = CompetitionProblem.objects.create(competition=competition, title='MNM Field')
        doc = ProblemDocument.objects.create(problem=problem, title='Field', file='x.pdf')
        url = reverse('timbering_map', args=[problem.pk])
        with mock.patch('pages.views.repository_pages', return_value={}):
            self.assertEqual(self.client.get(url).status_code, 404)
        pages = {problem.pk: [{'doc': doc.pk, 'page': 3}]}
        with mock.patch('pages.views.repository_pages', return_value=pages):
            self.assertContains(self.client.get(url), f'{doc.pk}-3.webp')
        doc.delete()
        with mock.patch('pages.views.repository_pages', return_value=pages):
            self.assertEqual(self.client.get(url).status_code, 404)


class VentilationTests(TestCase):
    def setUp(self):
        self.client.force_login(site_team_user())

    def test_pages_load(self):
        for kind in ('', 'coal_'):
            for name in ('tutorial', 'worksheet', 'repository'):
                url = reverse(f'{kind}ventilation_{name}')
                self.assertEqual(self.client.get(url).status_code, 200, url)
        page = self.client.get(reverse('training_resources'))
        # One dropdown holds both; the old links into the page still land.
        self.assertContains(page, 'Ventilation Practice</span>', count=1)
        for anchor in ('ventilation', 'coal-ventilation', 'mnm-ventilation'):
            self.assertContains(page, f'id="{anchor}"', count=1)

    def test_each_side_uses_its_own_rules(self):
        coal = self.client.get(reverse('coal_ventilation_tutorial'))
        mnm = self.client.get(reverse('ventilation_tutorial'))
        self.assertContains(coal, 'Rule 48E')
        self.assertNotContains(coal, 'Judge 2 item')
        self.assertContains(mnm, 'Judge 2 item')
        self.assertNotContains(mnm, 'Rule 48E')
        for kind in ('mnm', 'coal'):
            self.assertEqual({p['rules'] for p in ventilation.worksheet_problems(kind)}, {kind})

    def test_goals_follow_the_rules(self):
        # Coal Miscellaneous 4: all of the airflow clears gas or smoke (half of it each way behind a curtain).
        for p in ventilation.worksheet_problems('coal'):
            for g in p['goals']:
                if g['type'] == 'flush':
                    self.assertGreaterEqual(g.get('share', 0), 0.495, p['title'])
        # MNM Mine Fires, p. 25, and IG 7 Module 5: every way to the fire is closed.
        for kind in ('mnm', 'coal'):
            for p in ventilation.worksheet_problems(kind):
                types = {g['type'] for g in p['goals']}
                self.assertNotIn('starve', types, p['title'])
                if p.get('fire'):
                    self.assertIn('seal', types, p['title'])

    def test_worksheet_data(self):
        for kind in ('mnm', 'coal'):
            problems = ventilation.worksheet_problems(kind)
            self.assertEqual([p['n'] for p in problems], list(range(1, len(problems) + 1)), kind)
            for p in problems:
                if p['kind'] == 'map':
                    # Every tool on every map, so the tools never give the answer away.
                    self.assertEqual(set(p['tools']), {'temp', 'brattice', 'regulator'}, p['title'])
                    self.assertTrue(p['goals'], p['title'])
                    self.assertGreaterEqual(len(p['solution']), p['min'], p['title'])
                else:
                    self.assertIn('answer', p, p['title'])

    def test_each_problem_links_to_a_tutorial_section(self):
        for kind, prefix in (('mnm', ''), ('coal', 'coal_')):
            sections = ventilation.SETS[kind]['sections']
            page = self.client.get(reverse(f'{prefix}ventilation_tutorial'))
            for anchor, heading in sections.items():
                self.assertContains(page, f'<h3 id="{anchor}">{heading}</h3>', count=1)
            for p in ventilation.worksheet_problems(kind):
                self.assertTrue(p['learn'], p['title'])
                self.assertLessEqual(set(p['learn']), set(sections), p['title'])

    @mock.patch('pages.views.PAST_CONTESTS_OPEN', True)
    def test_coal_map_uses_coal_images(self):
        competition = Competition.objects.create(name='Test Contest', year=2026)
        problem = CompetitionProblem.objects.create(competition=competition, title='Coal Field')
        doc = ProblemDocument.objects.create(problem=problem, title='Field', file='x.pdf')
        url = reverse('coal_ventilation_map', args=[problem.pk])
        pages = {problem.pk: [{'doc': doc.pk, 'page': 2}]}
        with mock.patch('pages.ventilation.repository_pages', return_value=pages):
            self.assertContains(self.client.get(url), f'ventilation_coal/maps-hd/{doc.pk}-2.webp')
        with mock.patch('pages.ventilation.repository_pages', return_value={}):
            self.assertEqual(self.client.get(url).status_code, 404)


class BenchTrainerTests(TestCase):
    def _sign_in_allowed(self):
        user = site_team_user()
        self.client.force_login(user)
        return user

    def test_trainer_page_renders_with_its_data(self):
        self._sign_in_allowed()
        response = self.client.get(reverse('bench_trainer', args=['bg4']))
        self.assertContains(response, 'BG4 Benching Trainer')
        self.assertContains(response, 'id="trainer-data"')
        self.assertContains(response, 'pages/bench/trainer.js')

    def test_unknown_apparatus_is_404(self):
        self._sign_in_allowed()
        self.assertEqual(self.client.get(reverse('bench_trainer', args=['nope'])).status_code, 404)

    def test_trainer_hidden_from_everyone_else(self):
        from django.contrib.auth import get_user_model
        url = reverse('bench_trainer', args=['bg4'])
        self.assertEqual(self.client.get(url).status_code, 404)   # signed out
        self.assertNotContains(self.client.get(reverse('training_resources')), url)
        self.client.force_login(get_user_model().objects.create_user('other', 'other@example.com', is_staff=True))
        self.assertEqual(self.client.get(url).status_code, 404)   # staff isn't enough
        self.client.logout()
        self._sign_in_allowed()
        self.assertEqual(self.client.get(url).status_code, 200)

    def test_benchman_name_saves_to_a_signed_in_account(self):
        from forum.models import profile_for
        url = reverse('bench_trainer_name')
        self.assertEqual(self.client.post(url, {'name': 'Pat'}).status_code, 403)
        user = site_team_user()
        profile = profile_for(user)
        profile.display_name = 'Pat Forum'
        profile.save()
        self.client.force_login(user)
        page = self.client.get(reverse('bench_trainer', args=['bg4']))
        self.assertEqual(page.context['trainer_data']['account']['name'], 'Pat Forum')   # forum name until one is saved
        self.assertEqual(self.client.post(url, {'name': '  Pat B.  '}).json(), {'name': 'Pat B.'})
        page = self.client.get(reverse('bench_trainer', args=['bg4']))
        self.assertEqual(page.context['trainer_data']['account']['name'], 'Pat B.')

    def test_bench_scene_has_every_part(self):
        import json
        import struct
        from pathlib import Path
        from django.conf import settings
        from .bench_trainer import UNITS, trainer_unit
        static_root = Path(settings.BASE_DIR) / 'pages' / 'static'
        for slug in UNITS:
            unit = trainer_unit(slug)
            if not unit.get('model_dir'):
                continue
            with open(static_root / unit['model_dir'] / 'scene.glb', 'rb') as f:
                head = f.read(20)
                names = {m.get('name') for m in json.loads(f.read(struct.unpack_from('<I', head, 12)[0]))['meshes']}
            for part in unit['parts']:
                self.assertIn(part['id'], names, f'{slug}: scene.glb has no {part["id"]}')

    def test_every_view_and_bug_has_an_image(self):
        from pathlib import Path
        from django.conf import settings
        from .bench_trainer import UNITS, trainer_unit
        static_root = Path(settings.BASE_DIR) / 'pages' / 'static'
        for slug in UNITS:
            unit = trainer_unit(slug)
            folder = static_root / unit['image_dir']
            for part in unit['parts']:
                view_ids = {v['id'] for v in part['views']}
                for view in view_ids:
                    self.assertTrue((folder / f'{view}.webp').exists(), f'{slug}: {view}.webp')
                for bug in part['bugs']:
                    if bug.get('test_only'):
                        self.assertNotIn('view', bug, f"{part['id']}/{bug['id']}")
                        self.assertTrue(bug.get('effect'), f"{part['id']}/{bug['id']} must show up in testing")
                        continue
                    self.assertIn(bug['view'], view_ids, f"{part['id']}/{bug['id']}")
                    name = f"{bug['view']}-{bug['id']}.webp"
                    self.assertTrue((folder / name).exists(), f'{slug}: {name}')

    def test_bug_ids_are_unique_within_a_part(self):
        from .bench_trainer import UNITS, trainer_unit
        for slug in UNITS:
            for part in trainer_unit(slug)['parts']:
                ids = [f['id'] for f in part['bugs']]
                self.assertEqual(len(ids), len(set(ids)), part['id'])

    def test_every_part_and_visible_bug_has_a_3d_model(self):
        from pathlib import Path
        from django.conf import settings
        from .bench_trainer import UNITS, trainer_unit
        static_root = Path(settings.BASE_DIR) / 'pages' / 'static'
        for slug in UNITS:
            unit = trainer_unit(slug)
            if not unit.get('model_dir'):
                continue
            folder = static_root / unit['model_dir']
            for part in unit['parts']:
                # all or nothing per part, or the missing model would give the bug away
                self.assertTrue(part.get('model'), f"{slug}: {part['id']} has no model")
                self.assertTrue((folder / f"{part['model']}.glb").exists(), part['model'])
                for bug in part['bugs']:
                    if bug.get('view'):
                        name = f"{part['model']}-{bug['id']}.glb"
                        self.assertTrue((folder / name).exists(), f'{slug}: {name}')

    def test_connections_exams_and_tests_point_at_real_things(self):
        from .bench_trainer import UNITS, trainer_unit
        for slug in UNITS:
            unit = trainer_unit(slug)
            parts = {p['id']: p for p in unit['parts']}
            for c in unit.get('connections', []):
                self.assertTrue(c['part'] in parts or c['part'] in ('frame', 'tester'), c['id'])
            examined = set()
            for ex in unit.get('exams', []):
                for pid in ex.get('parts', []):
                    self.assertIn(pid, parts, ex['name'])
                    examined.add(pid)
                for pid, items in ex.get('items', {}).items():
                    self.assertTrue(all(0 <= i < len(parts[pid]['checklist']) for i in items), ex['name'])
            if unit.get('exams'):
                self.assertEqual(examined, set(parts), f'{slug}: every part belongs to a visual examination')
            ids = [t['id'] for t in unit['tests']]
            self.assertEqual(len(ids), len(set(ids)))
            # the contest order: bypass valve after the minimum valve, the optional alternate relief test after it
            if 'bypass' in ids:
                self.assertEqual(ids.index('bypass'), ids.index('minimum') + 1)
                self.assertGreater(ids.index('altrelief'), ids.index('bypass'))


class StatementsOfFactTests(TestCase):
    def test_every_statement_has_a_well_formed_blank(self):
        tests = {t['slug']: t for t in sof_tests()}
        self.assertEqual(
            {slug: len(t['statements']) for slug, t in tests.items()},
            {'biopak-240r': 89, 'bg4': 88, 'bg-proair': 77, 'first-aid': 100},
        )
        for test in tests.values():
            for st in test['statements']:
                self.assertTrue(st['blanks'], f"{test['slug']} {st['n']}")
                for b in st['blanks']:
                    where = f"{test['slug']} {st['n']} {b['answer']}"
                    self.assertEqual(len(b['parts']), len(b['answer']) + 1, where)
                    self.assertTrue(all(len(a.split()) <= 2 for a in b['answer']), where)
                    self.assertGreaterEqual(len(b['wrong']), 2, where)
                    right = ' / '.join(b['answer']).lower()
                    self.assertNotIn(right, [' / '.join(w).lower() for w in b['wrong']], where)

    def test_parts_questions_are_well_formed(self):
        parts = {u['slug']: u for u in parts_units()}
        for unit in iop_units():
            names = {a['slug']: {p['number']: p['name'] for p in a['parts']}
                     for a in parts[unit['slug']]['assemblies']}
            for a in unit['assemblies']:
                self.assertTrue(a['parts'], a['slug'])
                for part in a['parts']:
                    where = f"{unit['slug']} {a['slug']} {part['number']}"
                    for b in part['blanks']:
                        # Filling the blank gives the part's name back.
                        self.assertEqual(b['parts'][0] + b['answer'] + b['parts'][1],
                                         names[a['slug']][part['number']], where)
                        self.assertGreaterEqual(len(b['wrong']), 2, where)
                        self.assertNotIn(b['answer'].lower(), [w.lower() for w in b['wrong']], where)

    def test_written_test_pages(self):
        # Bench tests: 10 Statements of Fact + 10 Identification of Parts
        # (with their diagrams); First Aid: 15 Statements of Fact.
        for slug, count in [('biopak-240r', 20), ('bg4', 20), ('bg-proair', 20), ('first-aid', 15)]:
            response = self.client.get(reverse('written_test_practice', args=[slug]))
            self.assertContains(response, f'Question 1 of {count}')
            self.assertEqual(bool(response.context['quiz_data']['iop']), slug != 'first-aid')
        self.assertEqual(self.client.get(reverse('written_test_practice', args=['nope'])).status_code, 404)

    def test_all_statements_pages(self):
        response = self.client.get(reverse('sof_practice', args=['first-aid']))
        self.assertContains(response, 'Question 1 of 100')
        self.assertIsNone(response.context['quiz_data']['iop'])
        self.assertEqual(self.client.get(reverse('sof_practice', args=['nope'])).status_code, 404)

    def test_training_page_has_first_aid_written_test_study(self):
        # (The bench units' dropdowns need apparatus records, which the
        # test database doesn't have.)
        response = self.client.get(reverse('training_resources'))
        self.assertContains(response, 'Written Test Study')
        self.assertContains(response, reverse('written_test_practice', args=['first-aid']))
        self.assertContains(response, reverse('sof_practice', args=['first-aid']))
