from django.contrib import admin
from django.urls import path, include, re_path
from django.conf import settings
from django.views.static import serve
from django.views.generic import TemplateView

urlpatterns = [
    path('admin/', admin.site.urls),
    path('terms/', TemplateView.as_view(template_name='legal/terms.html'), name='terms'),
    path('privacy/', TemplateView.as_view(template_name='legal/privacy.html'), name='privacy'),
    path('cookies/', TemplateView.as_view(template_name='legal/cookies.html'), name='cookies'),
    path('welcome/', TemplateView.as_view(template_name='landing/index.html'), name='welcome'),
    path('api/', include('garden.api_urls')),
    path('accounts/', include('allauth.urls')),
    path('user/', include('accounts.urls')),
    path('garden/', include('garden.urls')),
    path('', include('workspace.urls')),
    re_path(r'^static/(?P<path>.*)$', serve, {'document_root': settings.STATICFILES_DIRS[0]}),
]
