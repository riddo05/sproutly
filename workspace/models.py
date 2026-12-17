from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.utils import timezone


class Subject(models.Model):
    """A course, subject, or exam module inside a student's study space."""

    COLOR_CHOICES = [
        ('#2E5A44', 'Sage'),
        ('#3D5A80', 'Slate'),
        ('#8A4F26', 'Ochre'),
        ('#6D4C6E', 'Plum'),
        ('#4F5D50', 'Moss'),
    ]

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='subjects',
    )
    name = models.CharField(max_length=120)
    code = models.CharField(max_length=24, blank=True, help_text="Optional course code (e.g. CS201)")
    color_hex = models.CharField(max_length=7, choices=COLOR_CHOICES, default='#2E5A44')
    weekly_goal_minutes = models.PositiveIntegerField(default=180)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']
        constraints = [
            models.UniqueConstraint(fields=['user', 'name'], name='unique_user_subject_name'),
        ]

    def __str__(self):
        return f"{self.code} · {self.name}" if self.code else self.name


class StudyTask(models.Model):
    """An actionable study task or assignment."""

    class PriorityChoices(models.TextChoices):
        LOW = 'Low', 'Low'
        MEDIUM = 'Medium', 'Medium'
        HIGH = 'High', 'High'

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='study_tasks',
    )
    subject = models.ForeignKey(
        Subject,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='tasks',
    )
    title = models.CharField(max_length=200)
    notes = models.TextField(blank=True)
    due_date = models.DateField(null=True, blank=True, db_index=True)
    priority = models.CharField(
        max_length=10,
        choices=PriorityChoices.choices,
        default=PriorityChoices.MEDIUM,
    )
    is_completed = models.BooleanField(default=False, db_index=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['is_completed', 'due_date', '-created_at']
        indexes = [
            models.Index(fields=['user', 'is_completed', 'due_date']),
        ]

    def __str__(self):
        return self.title


class StudySession(models.Model):
    """A focused study block logged from the focus timer or manual entry."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='study_sessions',
    )
    subject = models.ForeignKey(
        Subject,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='sessions',
    )
    topic = models.CharField(max_length=200, blank=True)
    duration_minutes = models.PositiveIntegerField(
        default=25,
        validators=[MinValueValidator(1), MaxValueValidator(720)],
    )
    focus_rating = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(1), MaxValueValidator(5)],
    )
    session_date = models.DateField(default=timezone.localdate, db_index=True)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-session_date', '-created_at']
        indexes = [
            models.Index(fields=['user', '-session_date']),
        ]

    def __str__(self):
        label = self.topic or (self.subject.name if self.subject else 'Focus Session')
        return f"{label} ({self.duration_minutes}m)"
