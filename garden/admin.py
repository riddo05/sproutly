from django.contrib import admin

from .models import Exam, Review, StudyEvent, Subject, Task, TeachAttempt, Topic


@admin.register(Subject)
class SubjectAdmin(admin.ModelAdmin):
    list_display = ('name', 'user', 'exam_date')
    list_filter = ('user',)
    search_fields = ('name',)


@admin.register(Topic)
class TopicAdmin(admin.ModelAdmin):
    list_display = ('name', 'subject', 'strength', 'last_reviewed')
    list_filter = ('subject',)
    search_fields = ('name', 'keywords')


@admin.register(Task)
class TaskAdmin(admin.ModelAdmin):
    list_display = ('title', 'user', 'subject', 'due_date', 'done')
    list_filter = ('done', 'subject')
    search_fields = ('title',)


@admin.register(TeachAttempt)
class TeachAttemptAdmin(admin.ModelAdmin):
    list_display = ('topic', 'score', 'created_at')
    list_filter = ('topic',)
    search_fields = ('text', 'missed')


@admin.register(Exam)
class ExamAdmin(admin.ModelAdmin):
    list_display = ('name', 'subject', 'user', 'date')
    list_filter = ('subject', 'user')
    search_fields = ('name',)


@admin.register(StudyEvent)
class StudyEventAdmin(admin.ModelAdmin):
    list_display = ('topic', 'user', 'kind', 'minutes', 'score', 'created_at')
    list_filter = ('kind', 'user')
    search_fields = ('topic__name',)


@admin.register(Review)
class ReviewAdmin(admin.ModelAdmin):
    list_display = ('user', 'rating', 'updated_at')
    list_filter = ('rating',)
    search_fields = ('user__username', 'comment')
