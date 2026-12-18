from django.urls import path
from django.views.generic import RedirectView

from . import views

urlpatterns = [
    path('', views.landing_page, name='landing'),
    path('problems/', views.past_problems, name='past_problems'),
    path('problems/quiz/<int:pk>/', views.quiz_detail, name='quiz_detail'),
    path('problems/company-files/<path:name>', views.protected_file, name='protected_file'),
    path('training/', views.training_resources, name='training_resources'),
    path('training/parts/<slug:unit_slug>/<slug:assembly_slug>/', views.parts_practice, name='parts_practice'),
    path('training/written-test/<slug:test_slug>/', views.written_test_practice, name='written_test_practice'),
    path('training/statements-of-fact/<slug:test_slug>/', views.sof_practice, name='sof_practice'),
    path('training/benching/trainer-name/', views.bench_trainer_name, name='bench_trainer_name'),
    path('training/benching/<slug:unit_slug>/trainer/', views.bench_trainer, name='bench_trainer'),
    path('training/timbering/tutorial/', views.timbering_tutorial, name='timbering_tutorial'),
    path('training/timbering/worksheet/', views.timbering_worksheet, name='timbering_worksheet'),
    path('training/timbering/worksheet/print/', views.timbering_print, name='timbering_print'),
    path('training/timbering/maps/', views.timbering_repository, name='timbering_repository'),
    path('training/timbering/maps/<int:pk>/', views.timbering_map, name='timbering_map'),
    path('training/ventilation/tutorial/', views.ventilation_tutorial, name='ventilation_tutorial'),
    path('training/ventilation/worksheet/', views.ventilation_worksheet, name='ventilation_worksheet'),
    path('training/ventilation/maps/', views.ventilation_repository, name='ventilation_repository'),
    path('training/ventilation/maps/<int:pk>/', views.ventilation_map, name='ventilation_map'),
    path('training/ventilation/coal/tutorial/', views.ventilation_tutorial, {'kind': 'coal'}, name='coal_ventilation_tutorial'),
    path('training/ventilation/coal/worksheet/', views.ventilation_worksheet, {'kind': 'coal'}, name='coal_ventilation_worksheet'),
    path('training/ventilation/coal/maps/', views.ventilation_repository, {'kind': 'coal'}, name='coal_ventilation_repository'),
    path('training/ventilation/coal/maps/<int:pk>/', views.ventilation_map, {'kind': 'coal'}, name='coal_ventilation_map'),
    path('about/', views.about, name='about'),
    path('feedback/', views.feedback, name='feedback'),
    path('calendar/', views.CalendarView.as_view(), name='calendar'),
    path('calendar/search/', views.calendar_search, name='calendar_search'),
    path('event/<int:pk>/', views.EventDetailView.as_view(), name='event_detail'),
    path('event/<int:pk>/calendar.ics', views.event_ics, name='event_ics'),

    # Retired section - keep old links working.
    path('updates/', RedirectView.as_view(pattern_name='landing')),
]
