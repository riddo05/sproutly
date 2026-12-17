from django.urls import path

from . import views

app_name = 'garden'

urlpatterns = [
    path('', views.garden_view, name='garden'),
    path('next-day/', views.next_day, name='next_day'),
    path('teach/', views.teach, name='teach_index'),
    path('teach/<int:topic_id>/', views.teach, name='teach'),
    path('focus/', views.focus_view, name='focus_index'),
    path('focus/<int:topic_id>/', views.focus_view, name='focus'),
    path('progress/', views.progress_view, name='progress'),
    path('subjects/', views.subjects_view, name='subjects'),
    path('work/', views.my_work_view, name='my_work'),
    path('work/<int:pk>/toggle/', views.toggle_task_view, name='toggle_task'),
]
