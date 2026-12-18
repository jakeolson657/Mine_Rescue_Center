"""
URL configuration for config project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/6.0/topics/http/urls/
Examples:
Function views
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('', views.home, name='home')
Class-based views
    1. Add an import:  from other_app.views import Home
    2. Add a URL to urlpatterns:  path('', Home.as_view(), name='home')
Including another URLconf
    1. Import the include() function: from django.urls import include, path
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""
from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import path, include

from forum import views as forum_views
from forum.views import old_address_redirect

urlpatterns = [
    path('admin/', admin.site.urls),
    # One sign-in for the whole site (community posting, company contest files).
    path('signin/', forum_views.signin_view, name='signin'),
    path('signin/confirm/', forum_views.signin_confirm, name='signin_confirm'),
    path('signout/', forum_views.signout, name='signout'),
    path('community/', include('forum.urls')),
    # The community used to live at /forum/; keep old links working.
    path('forum/', old_address_redirect),
    path('forum/<path:rest>', old_address_redirect),
    path('', include('pages.urls')),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
