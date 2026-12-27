from django.urls import path

from . import views

app_name = 'forum'

urlpatterns = [
    path('', views.index, name='index'),
    path('recent/', views.recent, name='recent'),
    path('search/', views.search, name='search'),
    path('new/', views.new_thread, name='new_thread'),
    path('about/<str:kind>/<int:pk>/', views.about, name='about'),
    path('c/<slug:slug>/', views.category, name='category'),
    path('reply/<int:pk>/', views.reply, name='reply'),
    path('follow/<int:pk>/', views.toggle_follow, name='follow'),
    path('t/<int:pk>/', views.thread_detail),
    path('t/<int:pk>/<slug:slug>/', views.thread_detail, name='thread'),
    path('post/<int:pk>/edit/', views.edit_post, name='edit_post'),
    path('post/<int:pk>/answer/', views.mark_answer, name='mark_answer'),
    path('post/<int:pk>/report/', views.report_post, name='report_post'),
    path('post/<int:pk>/moderate/', views.moderate, name='moderate'),
    # Sign-in moved to /signin/ (it's for the whole site now); old links forward.
    path('signin/', views.moved_signin_redirect, {'name': 'signin'}),
    path('signin/confirm/', views.moved_signin_redirect, {'name': 'signin_confirm'}),
    path('signout/', views.moved_signin_redirect, {'name': 'signout'}),
    path('profile/', views.profile, name='profile'),
    path('profile/email/', views.change_email, name='change_email'),
    path('profile/email/confirm/', views.change_email_confirm, name='change_email_confirm'),
    path('teams/yours/', views.team_listing, name='team_listing'),
    path('teams/yours/remove/', views.remove_team_listing, name='remove_team_listing'),
]
