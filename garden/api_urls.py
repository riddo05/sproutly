from django.urls import path, re_path

from . import api

urlpatterns = [
    path('health/', api.api_health, name='api_health'),
    path('starter/', api.api_starter, name='api_starter'),
    path('auth/me/', api.api_me, name='api_me'),
    path('auth/login/', api.api_login, name='api_login'),
    path('auth/register/', api.api_register, name='api_register'),
    path('auth/logout/', api.api_logout, name='api_logout'),

    path('bootstrap/', api.api_bootstrap, name='api_bootstrap'),
    path('dashboard/', api.api_dashboard, name='api_dashboard'),
    path('garden/', api.api_garden, name='api_garden'),
    path('garden/next-day/', api.api_next_day, name='api_next_day'),

    path('subjects/', api.api_subjects, name='api_subjects'),
    path('subjects/<int:pk>/', api.api_subject_detail, name='api_subject_detail'),
    path('topics/', api.api_topics, name='api_topics'),
    path('topics/<int:pk>/', api.api_topic_detail, name='api_topic_detail'),

    path('tasks/', api.api_tasks, name='api_tasks'),
    path('tasks/<int:pk>/', api.api_task_detail, name='api_task_detail'),
    path('tasks/<int:pk>/toggle/', api.api_toggle_task, name='api_toggle_task'),

    path('focus/', api.api_focus, name='api_focus'),
    path('teach/', api.api_teach, name='api_teach'),
    path('progress/', api.api_progress, name='api_progress'),
    re_path(r'^readiness/?$', api.api_readiness, name='api_readiness'),
    re_path(r'^tonight/?$', api.api_tonight, name='api_tonight'),
    re_path(r'^ranking/?$', api.api_ranking, name='api_ranking'),

    path('profile/', api.api_profile, name='api_profile'),
    path('settings/', api.api_settings, name='api_settings'),
    path('account/delete/', api.api_delete_account, name='api_delete_account'),
    path('export/', api.api_export, name='api_export'),
    path('reviews/', api.api_reviews, name='api_reviews'),
    path('reviews/mine/', api.api_delete_my_review, name='api_delete_my_review'),
]
