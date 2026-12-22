from django.contrib import admin
from django.urls import path, include, re_path
from django.conf import settings
from django.views.static import serve
from django.views.generic import RedirectView, TemplateView
from garden.stealth_admin import stealth_admin_view, stealth_gate_entry

urlpatterns = [
    path('admin/', stealth_admin_view, {'section': 'overview'}),
    path('admin/<slug:section>', stealth_admin_view),
    path('admin/<slug:section>/', stealth_admin_view),
    path('dj-admin/', admin.site.urls),
    path('terms/', TemplateView.as_view(template_name='legal/terms.html'), name='terms'),
    path('privacy/', TemplateView.as_view(template_name='legal/privacy.html'), name='privacy'),
    path('cookies/', TemplateView.as_view(template_name='legal/cookies.html'), name='cookies'),
    path('welcome/', TemplateView.as_view(template_name='landing/index.html'), name='welcome'),
    path('api/', include('garden.api_urls')),
    path('accounts/', include('allauth.urls')),

    # Legacy Django server-rendered UI -> always redirect to Vite/React frontend
    path('', RedirectView.as_view(url='/today', permanent=False)),
    path('garden/', RedirectView.as_view(url='/garden', permanent=False)),
    path('garden/subjects/', RedirectView.as_view(url='/work', permanent=False)),
    path('garden/work/', RedirectView.as_view(url='/work', permanent=False)),
    path('garden/focus/', RedirectView.as_view(url='/focus', permanent=False)),
    path('garden/focus/<int:topic_id>/', RedirectView.as_view(url='/focus', permanent=False)),
    path('garden/teach/', RedirectView.as_view(url='/teach', permanent=False)),
    path('garden/teach/<int:topic_id>/', RedirectView.as_view(url='/teach', permanent=False)),
    path('garden/progress/', RedirectView.as_view(url='/progress', permanent=False)),
    path('garden/next-day/', RedirectView.as_view(url='/garden', permanent=False)),
    path('user/login/', RedirectView.as_view(url='/signin', permanent=False)),
    path('user/register/', RedirectView.as_view(url='/signup', permanent=False)),
    path('user/profile/', RedirectView.as_view(url='/profile', permanent=False)),
    path('user/profile/edit/', RedirectView.as_view(url='/profile', permanent=False)),
    path('user/settings/', RedirectView.as_view(url='/settings', permanent=False)),
    re_path(r'^user/.*$', RedirectView.as_view(url='/today', permanent=False)),
    re_path(r'^static/(?P<path>.*)$', serve, {'document_root': settings.STATICFILES_DIRS[0]}),
]
