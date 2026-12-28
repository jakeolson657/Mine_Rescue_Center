from django.shortcuts import render, redirect, get_object_or_404
from django.templatetags.static import static
from django.http import FileResponse, Http404, HttpResponse, JsonResponse
from django.views.decorators.http import require_POST
from django.urls import reverse
from django.conf import settings
from django.db.models import Count, Q
from django.core.files.storage import default_storage
from urllib.parse import urlencode
import mimetypes
import os
from django.core.mail import EmailMessage
from django.utils.text import slugify
from django.views.generic import ListView, DetailView
from django.utils import timezone
from datetime import date, timedelta
from calendar import Calendar, month_name, monthrange
from functools import wraps
from .models import (
    CalendarEvent, Competition, CompetitionProblem,
    PROBLEM_CATEGORIES, apparatus_order, categorize_problem,
    WRITTEN_TEST_SUBJECTS, problem_order, written_test_order, written_test_subjects,
    InstructionGuide, CompetitionRuleDocument, PastRuleDocument, Scorecard,
    Quiz, BenchingApparatus, FirstAidResource, RopeRescueResource,
    ProblemDocument,
)
from .company_access import (
    MAP_NAME, company_label, email_hint, practice_map_url, user_can_open, visible_problems,
)
from .forms import FeedbackForm, ProblemSubmissionForm
from forum.models import Status, Thread, profile_for
from .parts import find_assembly, unit_for_apparatus
from .sof import iop_unit, sof_test
from .bench_trainer import trainer_unit
from .timbering import repository_pages, worksheet_problems
from . import ventilation
from .geo import MAP_HEIGHT, MAP_WIDTH, is_surface, map_markers
from .search import search_events, state_name
from .calendar_export import (
    build_event_ics, google_calendar_url, outlook_calendar_url,
)


def landing_page(request):
    return render(request, 'landing.html')


def _send_problem_submission_email(data):
    """Email a visitor's problem submission to the team, with their files
    attached. Mirrors the feedback email path (same SMTP config)."""
    email = data.get('email') or ''
    files = data.get('files') or []
    body = "\n".join([
        f"Contest:     {data['competition_name']}",
        f"Year:        {data.get('year') or '(not provided)'}",
        f"Location:    {data.get('location') or '(not provided)'}",
        f"Submitted by: {data.get('name') or '(not provided)'}",
        f"Email:       {email or '(not provided)'}",
        f"Files:       {len(files)} attached" if files else "Files:       (none)",
        "",
        "Context / details:",
        data['context'],
    ])
    message = EmailMessage(
        # Collapse newlines: a CharField can contain them and headers can't.
        subject="New problem submission: " + " ".join(
            data['competition_name'].split()
        ),
        body=body,
        from_email=settings.DEFAULT_FROM_EMAIL,
        to=[settings.FEEDBACK_TO_EMAIL],
        reply_to=[email] if email else None,
    )
    for upload in files:
        message.attach(
            upload.name, upload.read(),
            upload.content_type or 'application/octet-stream',
        )
    message.send(fail_silently=False)


def past_problems(request):
    form = ProblemSubmissionForm()
    submit_error = False

    if request.method == 'POST':
        form = ProblemSubmissionForm(request.POST, request.FILES)
        if form.is_valid():
            # Honeypot filled => treat as spam: show success, send nothing.
            if form.cleaned_data['website']:
                return redirect(f"{reverse('past_problems')}?submitted=1#contribute")
            try:
                _send_problem_submission_email(form.cleaned_data)
            except Exception:
                submit_error = True
            else:
                return redirect(f"{reverse('past_problems')}?submitted=1#contribute")

    competitions = list(
        Competition.objects
        .select_related('calendar_event')
        .prefetch_related('problems__documents', 'problems__quizzes')
    )
    # Within a year: most recent first, undated competitions last (by name).
    # A competition without an event can still be placed via its sort_date.
    # Practice-problem collections always sink to the very bottom of the year.
    def listing_date(c):
        return c.start_date or c.sort_date

    competitions.sort(key=lambda c: (
        'practice' in c.name.lower(),
        listing_date(c) is None,
        -listing_date(c).toordinal() if listing_date(c) else 0,
        c.name.lower(),
    ))

    # Tag each problem with its discipline slugs for the client-side filter,
    # and bundle its documents as data. The document rows are rendered on the
    # client when a problem is opened, so the full archive page stays light.
    for competition in competitions:
        competition.state_name = state_name(competition.location)
        competition.locked = not user_can_open(request.user, competition)
        unlock_url = _company_signin_url(request, competition)
        if competition.company_only:
            competition.company_label = company_label(competition)
            competition.email_hint = email_hint(competition)
        # Every contest lists its events, and its written tests, in one order.
        competition.ordered_problems = sorted(
            competition.problems.all(), key=lambda p: problem_order(p.title))
        for problem in competition.ordered_problems:
            categories = categorize_problem(problem.title, competition.name)
            problem.category_csv = ' '.join(categories)
            is_written = 'written' in categories
            documents = list(problem.documents.all())
            if is_written:
                documents.sort(key=lambda d: written_test_order(d.title))
            elif 'bench' in categories:
                documents.sort(key=lambda d: apparatus_order(d.title))
            quiz_by_doc_id = {
                q.source_document_id: q.pk for q in problem.quizzes.all() if q.source_document_id
            }
            if competition.locked:
                # Titles only: no file, key or quiz address leaves the server.
                problem.docs_data = [
                    {'title': d.title, 'locked': True, 'unlock_url': unlock_url,
                     'company': competition.company_label,
                     'tests': written_test_subjects(d.title) if is_written else []}
                    for d in documents
                ]
                problem.docs_script_id = f'docs-{problem.pk}'
                continue
            problem.docs_data = [
                {
                    'title': d.title, 'url': d.file.url, 'kind': d.preview_kind,
                    'quiz_url': reverse('quiz_detail', args=[quiz_by_doc_id[d.pk]]) if d.pk in quiz_by_doc_id else None,
                    'key_url': d.answer_key.url if d.answer_key else None,
                    'key_kind': d.answer_key_kind,
                    # Subjects for the "Written test" dropdown filter.
                    'tests': written_test_subjects(d.title) if is_written else [],
                }
                for d in documents
            ]
            problem.docs_script_id = f'docs-{problem.pk}'

    # Forum threads per problem, for each problem's Discuss button.
    discussion_counts = dict(
        Thread.objects.filter(status=Status.VISIBLE, problem__isnull=False)
        .values_list('problem').annotate(n=Count('pk')).order_by()
    )
    for competition in competitions:
        for problem in competition.problems.all():
            problem.discussion_count = discussion_counts.get(problem.pk, 0)

    by_year = {}
    for competition in competitions:
        by_year.setdefault(competition.year, []).append(competition)

    # Most recent year first; competitions without a year at the bottom.
    year_groups = [
        {'year': year, 'competitions': by_year[year]}
        for year in sorted(by_year, key=lambda y: (y is None, -(y or 0)))
    ]
    company = [c for c in competitions if c.company_only]
    company_files = {
        'total': len(company),
        'locked': sum(c.locked for c in company),
        'open': [c for c in company if not c.locked],
        'signin_url': reverse('signin') + '?' + urlencode({'next': reverse('past_problems')}),
    }
    return render(request, 'past_problems.html', {
        'year_groups': year_groups,
        'company_files': company_files,
        'categories': PROBLEM_CATEGORIES,
        'written_test_subjects': WRITTEN_TEST_SUBJECTS,
        'form': form,
        'submitted': request.GET.get('submitted') == '1',
        'submit_error': submit_error,
    })


def _company_signin_url(request, competition):
    """Sign-in page that comes back to this contest on the archive."""
    if not competition.company_only:
        return ''
    back = reverse('past_problems') + f'#comp-{competition.pk}'
    return reverse('signin') + '?' + urlencode({'next': back})


def _company_locked(request, competition):
    """The page shown in place of a company contest's file or quiz."""
    if not request.user.is_authenticated:
        return redirect(reverse('signin') + '?' + urlencode({'next': request.get_full_path()}))
    return render(request, 'company_locked.html', {
        'competition': competition,
        'company_label': company_label(competition),
        'email_hint': email_hint(competition),
        'back_url': reverse('past_problems') + f'#comp-{competition.pk}',
    }, status=403)


def protected_file(request, name):
    """Serve a company contest's file to the people allowed to open it."""
    stored = 'private/' + name
    docs = ProblemDocument.objects.select_related('problem__competition')
    map_image = MAP_NAME.match(name)
    if map_image:  # a practice map rendered from one of the documents
        doc = docs.filter(pk=int(map_image.group(1))).first()
    else:
        doc = docs.filter(Q(file=stored) | Q(answer_key=stored)).first()
    if doc is None or not default_storage.exists(stored):
        raise Http404
    competition = doc.problem.competition
    if not user_can_open(request.user, competition):
        return _company_locked(request, competition)
    response = FileResponse(
        default_storage.open(stored, 'rb'),
        filename=os.path.basename(name),
        content_type=mimetypes.guess_type(name)[0] or 'application/octet-stream',
    )
    response['Cache-Control'] = 'private, no-store'
    return response


def quiz_detail(request, pk):
    quiz = get_object_or_404(
        Quiz.objects.select_related('problem__competition'), pk=pk
    )
    if not user_can_open(request.user, quiz.problem.competition):
        return _company_locked(request, quiz.problem.competition)
    quiz_data = [
        {
            'text': q.text,
            'image': q.image.url if q.image else None,
            'choices': [{'text': c.text, 'is_correct': c.is_correct} for c in q.choices.all()],
        }
        for q in quiz.questions.prefetch_related('choices')
    ]
    return render(request, 'quiz.html', {
        'quiz': quiz,
        'quiz_data': quiz_data,
        'back_url': reverse('past_problems') + f'#comp-{quiz.problem.competition.pk}',
    })


def parts_practice(request, unit_slug, assembly_slug):
    unit, assembly = find_assembly(unit_slug, assembly_slug)
    if assembly is None:
        raise Http404('No such parts assembly')
    return render(request, 'parts_quiz.html', {
        'unit': unit,
        'assembly': assembly,
        'quiz_data': {
            'image': static(assembly['image']),
            'parts': assembly['parts'],
        },
        'back_url': reverse('training_resources') + f"#parts-{unit['slug']}",
    })


# How many Identification of Parts questions a bench written test asks.
IOP_QUESTION_COUNT = 10


def written_test_practice(request, test_slug):
    """A practice written test laid out like the contest's: for a bench
    apparatus 10 Statements of Fact then 10 Identification of Parts, for
    First Aid 15 Statements of Fact. Questions are drawn fresh each attempt."""
    test = sof_test(test_slug)
    if test is None:
        raise Http404('No written test for that')
    iop = iop_unit(test_slug)
    iop_data = None
    if iop:
        iop_data = {
            'count': IOP_QUESTION_COUNT,
            'assemblies': [{'title': a['title'], 'image': static(a['image']), 'parts': a['parts']}
                           for a in iop['assemblies']],
        }
    return render(request, 'written_test.html', {
        'test': test,
        'every': False,
        'has_parts': bool(iop),
        'question_count': test['count'] + (IOP_QUESTION_COUNT if iop else 0),
        'quiz_data': {'sof': {'count': test['count'], 'statements': test['statements']}, 'iop': iop_data},
        'back_url': reverse('training_resources') + f"#written-{test['slug']}",
    })


def sof_practice(request, test_slug):
    """Every Statement of Fact in the test's list, in random order."""
    test = sof_test(test_slug)
    if test is None:
        raise Http404('No Statements of Fact for that test')
    anchor = 'sof' if iop_unit(test_slug) else 'written'
    return render(request, 'written_test.html', {
        'test': test,
        'every': True,
        'question_count': len(test['statements']),
        'quiz_data': {'sof': {'count': None, 'statements': test['statements']}, 'iop': None},
        'back_url': reverse('training_resources') + f"#{anchor}-{test['slug']}",
    })


# The benching trainer and the timbering and ventilation practice are still in
# development: only these accounts can see them (their links on /training/ and
# the pages themselves). Everyone else, staff included, gets a 404, as if they
# didn't exist. To open them all to everyone, make can_see_trainers return True.
TRAINER_EMAILS = {
    'info@minerescuecenter.com',
    'jakeolson44557@gmail.com',
    'jwsh359@gmail.com',
}


def can_see_trainers(request):
    user = request.user
    return user.is_authenticated and (user.email or '').strip().lower() in TRAINER_EMAILS


def trainer_preview(view):
    """404 for anyone who can't see the trainers yet."""
    @wraps(view)
    def wrapped(request, *args, **kwargs):
        if not can_see_trainers(request):
            raise Http404('Not open yet')
        return view(request, *args, **kwargs)
    return wrapped


@trainer_preview
def bench_trainer(request, unit_slug):
    unit = trainer_unit(unit_slug)
    if unit is None:
        raise Http404('No trainer for that apparatus')
    # Signed-in members keep their benchman name on their account; everyone
    # else gets it remembered in the browser only.
    account = None
    if request.user.is_authenticated:
        profile = profile_for(request.user)
        account = {
            'name': profile.bench_name or profile.display_name,
            'save_url': reverse('bench_trainer_name'),
        }
    return render(request, 'bench_trainer.html', {
        'unit': unit,
        'trainer_data': {
            **unit,
            'image_base': static(unit['image_dir']),
            'model_base': static(unit['model_dir']) if unit.get('model_dir') else None,
            'account': account,
            'signin_url': reverse('signin') + '?next=' + request.path,
        },
        'back_url': reverse('training_resources') + f"#trainer-{unit['slug']}",
    })


@require_POST
def bench_trainer_name(request):
    """Save the benchman name a signed-in member types into the trainer."""
    if not request.user.is_authenticated:
        return JsonResponse({'error': 'Sign in to save your name.'}, status=403)
    profile = profile_for(request.user)
    profile.bench_name = request.POST.get('name', '').strip()[:40]
    profile.save(update_fields=['bench_name'])
    return JsonResponse({'name': profile.bench_name})


@trainer_preview
def timbering_tutorial(request):
    return render(request, 'timbering/tutorial.html', {'past_contests_open': PAST_CONTESTS_OPEN})


@trainer_preview
def timbering_worksheet(request):
    return render(request, 'timbering/worksheet.html', {'problems': worksheet_problems()})


@trainer_preview
def timbering_print(request):
    return render(request, 'timbering/print.html', {'problems': worksheet_problems()})


def _timbering_archive(request):
    return visible_problems(
        CompetitionProblem.objects
        .filter(pk__in=repository_pages())
        .select_related('competition'),
        request.user,
    )


# Past-contest maps are turned off for every account, staff included, until the
# rest of the timbering and ventilation work is finished. The pages, map data
# and images are all kept: set this True to turn them back on (for the accounts
# that can see the trainers).
PAST_CONTESTS_OPEN = False


def _coming_soon(request, heading, anchor, tutorial, worksheet):
    return render(request, 'coming_soon.html', {
        'heading': heading, 'anchor': anchor, 'tutorial': tutorial, 'worksheet': worksheet,
    })


def _timbering_soon(request):
    return _coming_soon(request, 'Timber Past Contests', 'timbering', 'timbering_tutorial', 'timbering_worksheet')


def _ventilation_soon(request, v):
    name = 'Coal' if v['coal'] else 'Metal and Nonmetal'
    return _coming_soon(request, f'{name} Ventilation Past Contests', v['anchor'],
                        v['urls']['tutorial'], v['urls']['worksheet'])


@trainer_preview
def timbering_repository(request):
    if not PAST_CONTESTS_OPEN:
        return _timbering_soon(request)
    problems = sorted(
        _timbering_archive(request),
        key=lambda p: (-(p.competition.year or 0), p.competition.name, p.title),
    )
    for problem in problems:
        # Title only: a contest named "National Coal..." can also hold MNM problems.
        problem.kinds = ' '.join(
            c for c in categorize_problem(problem.title) if c in ('coal', 'mnm')
        )
    return render(request, 'timbering/repository.html', {'problems': problems})


@trainer_preview
def timbering_map(request, pk):
    if not PAST_CONTESTS_OPEN:
        return _timbering_soon(request)
    problem = get_object_or_404(_timbering_archive(request), pk=pk)
    docs = {d.pk: d for d in problem.documents.all() if d.file}
    pages = [page for page in repository_pages()[pk] if page['doc'] in docs]
    titles = [docs[page['doc']].title for page in pages]
    maps = [
        {
            'url': practice_map_url(f"training/timbering/maps-hd/{page['doc']}-{page['page']}" + (f"-s{page['scrub']}" if page.get('scrub') else '') + ('-c' if page.get('clean') else '') + '.webp'),
            'label': title if titles.count(title) == 1 else f"{title}, page {page['page']}",
        }
        for page, title in zip(pages, titles)
    ]
    if not maps:
        raise Http404('The map for this problem is no longer available')
    return render(request, 'timbering/map.html', {
        'problem': problem,
        'docs': docs.values(),
        'map_data': {'id': pk, 'maps': maps},
        'others': list(_timbering_archive(request).exclude(pk=pk).values_list('pk', flat=True)),
    })


@trainer_preview
def ventilation_tutorial(request, kind='mnm'):
    v = ventilation.SETS[kind]
    template = 'ventilation/coal_tutorial.html' if v['coal'] else 'ventilation/tutorial.html'
    return render(request, template, {
        'v': v, 'worksheet_count': len(ventilation.worksheet_problems(kind)),
        'rules_doc': CompetitionRuleDocument.objects.filter(file__contains=v['rules']).first(),
        'past_contests_open': PAST_CONTESTS_OPEN,
    })


@trainer_preview
def ventilation_worksheet(request, kind='mnm'):
    return render(request, 'ventilation/worksheet.html', {
        'v': ventilation.SETS[kind],
        'problems': ventilation.worksheet_problems(kind),
        'past_contests_open': PAST_CONTESTS_OPEN,
    })


def _ventilation_archive(request, kind='mnm'):
    return visible_problems(
        CompetitionProblem.objects
        .filter(pk__in=ventilation.repository_pages(kind))
        .select_related('competition'),
        request.user,
    )


@trainer_preview
def ventilation_repository(request, kind='mnm'):
    if not PAST_CONTESTS_OPEN:
        return _ventilation_soon(request, ventilation.SETS[kind])
    problems = sorted(
        _ventilation_archive(request, kind),
        key=lambda p: (-(p.competition.year or 0), p.competition.name, p.title),
    )
    return render(request, 'ventilation/repository.html', {'v': ventilation.SETS[kind], 'problems': problems})


@trainer_preview
def ventilation_map(request, pk, kind='mnm'):
    v = ventilation.SETS[kind]
    if not PAST_CONTESTS_OPEN:
        return _ventilation_soon(request, v)
    problem = get_object_or_404(_ventilation_archive(request, kind), pk=pk)
    docs = {d.pk: d for d in problem.documents.all() if d.file}
    pages = [page for page in ventilation.repository_pages(kind)[pk] if page['doc'] in docs]
    titles = [docs[page['doc']].title for page in pages]
    maps = [
        {
            'url': practice_map_url(f"training/{v['media']}/maps-hd/{page['doc']}-{page['page']}" + (f"-s{page['scrub']}" if page.get('scrub') else '') + ('-c' if page.get('clean') else '') + '.webp'),
            'label': title if titles.count(title) == 1 else f"{title}, page {page['page']}",
        }
        for page, title in zip(pages, titles)
    ]
    if not maps:
        raise Http404('The map for this problem is no longer available')
    return render(request, 'ventilation/map.html', {
        'v': v,
        'problem': problem,
        'docs': docs.values(),
        'map_data': {'id': pk, 'maps': maps, 'coal': v['coal'], 'key': v['map_key']},
        'others': list(_ventilation_archive(request, kind).exclude(pk=pk).values_list('pk', flat=True)),
    })


def about(request):
    return render(request, 'about.html')


def training_resources(request):
    benching_apparatus = list(BenchingApparatus.objects.prefetch_related('resources'))
    for unit in benching_apparatus:
        unit.manual_resources = [r for r in unit.resources.all() if not r.is_sds]
        unit.sds_resources = [r for r in unit.resources.all() if r.is_sds]
        unit.parts = unit_for_apparatus(unit.name)
        unit.trainer = trainer_unit(unit.parts['slug']) if unit.parts and can_see_trainers(request) else None
        unit.sof = sof_test(unit.parts['slug']) if unit.parts else None

    return render(request, 'training.html', {
        'instruction_guides': InstructionGuide.objects.all(),
        'rule_documents': CompetitionRuleDocument.objects.all(),
        'scorecards': Scorecard.objects.all(),
        'past_rule_documents': PastRuleDocument.objects.all(),
        'first_aid_resources': FirstAidResource.objects.all(),
        'first_aid_sof': sof_test('first-aid'),
        'rope_rescue_resources': RopeRescueResource.objects.all(),
        'benching_apparatus': benching_apparatus,
        'show_underground': can_see_trainers(request),
        'past_contests_open': PAST_CONTESTS_OPEN,
        'timbering_map_count': _timbering_archive(request).count(),
        'timbering_worksheet_count': len(worksheet_problems()),
        'ventilation_map_count': _ventilation_archive(request).count(),
        'ventilation_worksheet_count': len(ventilation.worksheet_problems()),
        'coal_ventilation_map_count': _ventilation_archive(request, 'coal').count(),
        'coal_ventilation_worksheet_count': len(ventilation.worksheet_problems('coal')),
    })


class CalendarView(ListView):
    model = CalendarEvent
    template_name = 'calendar.html'
    context_object_name = 'events'

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)

        year = self.request.GET.get('year', timezone.now().year)
        month = self.request.GET.get('month', timezone.now().month)

        try:
            year = int(year)
            month = int(month)
        except (ValueError, TypeError):
            year = timezone.now().year
            month = timezone.now().month

        context['year'] = year
        context['month'] = month
        context['month_name'] = month_name[month]

        today = timezone.localdate()
        context['today_year'] = today.year
        context['today_month'] = today.month

        query = self.request.GET.get('q', '').strip()
        context['search_query'] = query
        if query:
            context['search_results'], context['search_total'] = search_events(query)

        cal = Calendar(firstweekday=6).monthdayscalendar(year, month)
        context['calendar'] = cal

        first_day = date(year, month, 1)
        last_day = date(year, month, monthrange(year, month)[1])

        # All events that overlap with this month
        # Earliest-starting event on top; among events that start the same day,
        # the longer one (later end date) on top.
        events = CalendarEvent.objects.filter(
            start_date__lte=last_day,
            end_date__gte=first_day,
            date_tbd=False,
        ).order_by('start_date', '-end_date')

        events_by_day = {}
        for event in events:
            span_start = max(event.start_date, first_day)
            span_end = min(event.end_date, last_day)
            current = span_start
            while current <= span_end:
                day = current.day
                if day not in events_by_day:
                    events_by_day[day] = []
                events_by_day[day].append(event)
                current += timedelta(days=1)

        context['events_by_day'] = events_by_day

        # Map under the calendar: every contest in one year, colored by
        # surface vs. underground. Follows the calendar's year unless the
        # map's own year dropdown picked another (?map_year=).
        try:
            map_year = int(self.request.GET.get('map_year', year))
        except (ValueError, TypeError):
            map_year = year
        context['map_year'] = map_year
        map_years = {d.year for d in CalendarEvent.objects.dates('start_date', 'year')}
        map_years.add(map_year)
        context['map_years'] = sorted(map_years, reverse=True)
        year_events = list(CalendarEvent.objects.filter(
            start_date__lte=date(map_year, 12, 31),
            end_date__gte=date(map_year, 1, 1),
        ).order_by('start_date', '-end_date'))
        for event in year_events:
            event.is_surface = is_surface(event)
        markers, _ = map_markers(year_events)
        for marker in markers:
            kinds = {e.is_surface for p in marker['places'] for e in p['events']}
            marker['kind'] = ('mixed' if len(kinds) > 1
                              else 'surface' if True in kinds else 'underground')
            r = marker['r'] = 6 + 1.5 * min(marker['count'] - 1, 4)
            marker['halo'] = r + 9  # larger invisible hit area
            if marker['kind'] == 'mixed':
                # Split dot: surface on the left half, underground on the right.
                x, y = marker['x'], marker['y']
                top, bottom = f"M{x},{y - r:.1f}", f"{x},{y + r:.1f}Z"
                marker['surface_half'] = f"{top}A{r},{r} 0 0 0 {bottom}"
                marker['underground_half'] = f"{top}A{r},{r} 0 0 1 {bottom}"
            marker['left'] = round(marker['x'] / MAP_WIDTH * 100, 2)
            marker['top'] = round(marker['y'] / MAP_HEIGHT * 100, 2)
        context['map_markers'] = markers
        context['map_kinds'] = {m['kind'] for m in markers}

        if month == 1:
            context['prev_month'] = 12
            context['prev_year'] = year - 1
        else:
            context['prev_month'] = month - 1
            context['prev_year'] = year

        if month == 12:
            context['next_month'] = 1
            context['next_year'] = year + 1
        else:
            context['next_month'] = month + 1
            context['next_year'] = year

        return context


class EventDetailView(DetailView):
    model = CalendarEvent
    template_name = 'event_detail.html'
    context_object_name = 'event'

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        event = self.object
        detail_url = self.request.build_absolute_uri(
            reverse('event_detail', args=[event.pk])
        )
        if not event.date_tbd:
            context['google_url'] = google_calendar_url(event, url=detail_url)
            context['outlook_url'] = outlook_calendar_url(event, url=detail_url)
            context['ics_url'] = reverse('event_ics', args=[event.pk])

        # Deep-link to this contest's posted problems, but only once some have
        # been uploaded. An event can be linked from more than one competition;
        # pick the most recent one that actually has problems.
        competitions = (
            event.competitions.prefetch_related('problems').order_by('-year', 'name')
        )
        context['problems_competition'] = next(
            (c for c in competitions if c.problems.all()), None
        )
        return context


# Live results under the calendar search box (same list a full search shows).
SEARCH_PREVIEW_LIMIT = 8


def calendar_search(request):
    query = request.GET.get('q', '').strip()
    results, total = search_events(query, limit=SEARCH_PREVIEW_LIMIT) if query else ([], 0)
    return render(request, 'partials/calendar_search_results.html', {
        'search_query': query,
        'search_results': results,
        'search_total': total,
        'preview': True,
    })


def event_ics(request, pk):
    """Download a single event as an .ics file (Apple Calendar, Outlook
    desktop, Google import, and any other calendar app that reads iCalendar)."""
    event = get_object_or_404(CalendarEvent, pk=pk, date_tbd=False)
    detail_url = request.build_absolute_uri(
        reverse('event_detail', args=[event.pk])
    )
    response = HttpResponse(
        build_event_ics(event, url=detail_url),
        content_type='text/calendar; charset=utf-8',
    )
    name = slugify(event.title) or f'event-{event.pk}'
    response['Content-Disposition'] = f'attachment; filename="{name}.ics"'
    return response


def _send_feedback_email(data):
    email = data.get('email') or ''
    body = "\n".join([
        f"Name:  {data.get('name') or '(not provided)'}",
        f"Email: {email or '(not provided)'}",
        "",
        data['message'],
    ])
    EmailMessage(
        subject="New website feedback (minerescuecenter.com)",
        body=body,
        from_email=settings.DEFAULT_FROM_EMAIL,
        to=[settings.FEEDBACK_TO_EMAIL],
        reply_to=[email] if email else None,
    ).send(fail_silently=False)


def feedback(request):
    error = False
    if request.method == 'POST':
        form = FeedbackForm(request.POST)
        if form.is_valid():
            # Honeypot filled => treat as spam: show success, send nothing.
            if form.cleaned_data['website']:
                return redirect(f"{reverse('feedback')}?sent=1")
            try:
                _send_feedback_email(form.cleaned_data)
            except Exception:
                error = True
            else:
                return redirect(f"{reverse('feedback')}?sent=1")
    else:
        form = FeedbackForm()

    return render(request, 'feedback.html', {
        'form': form,
        'sent': request.GET.get('sent') == '1',
        'error': error,
    })
