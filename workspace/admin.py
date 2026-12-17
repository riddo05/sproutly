from django.contrib import admin
from .models import StudySession, StudyTask, Subject


@admin.register(Subject)
class SubjectAdmin(admin.ModelAdmin):
    list_display = ('name', 'code', 'user', 'weekly_goal_minutes', 'created_at')
    search_fields = ('name', 'code', 'user__username')


@admin.register(StudyTask)
class StudyTaskAdmin(admin.ModelAdmin):
    list_display = ('title', 'user', 'subject', 'priority', 'due_date', 'is_completed')
    list_filter = ('is_completed', 'priority', 'due_date')
    search_fields = ('title', 'user__username')


@admin.register(StudySession)
class StudySessionAdmin(admin.ModelAdmin):
    list_display = ('user', 'subject', 'topic', 'duration_minutes', 'focus_rating', 'session_date')
    list_filter = ('session_date', 'focus_rating')
    search_fields = ('user__username', 'topic', 'subject__name')
