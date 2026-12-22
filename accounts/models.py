from django.conf import settings
from django.db import models


class Profile(models.Model):
    """Student profile & study goals."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='profile',
    )
    display_name = models.CharField(max_length=100, blank=True)
    bio = models.TextField(max_length=500, blank=True)
    study_track = models.CharField(
        max_length=120,
        blank=True,
        help_text="Major, exam target, or focus track (e.g. Computer Science, IELTS, MCAT)",
    )
    daily_study_goal_minutes = models.PositiveIntegerField(
        default=120,
        help_text="Daily study target in minutes",
    )
    avatar_url = models.TextField(blank=True)
    gender = models.CharField(max_length=32, blank=True)
    location = models.CharField(max_length=100, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.display_name or self.user.username


class UserSettings(models.Model):
    """Study space & account preferences."""

    class ThemeChoices(models.TextChoices):
        LIGHT = 'Light', 'Light'
        DARK = 'Dark', 'Dark'
        AUTO = 'Auto', 'Auto'

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='settings',
    )
    theme = models.CharField(max_length=10, choices=ThemeChoices.choices, default=ThemeChoices.LIGHT)
    focus_minutes_default = models.PositiveSmallIntegerField(default=25)
    break_minutes_default = models.PositiveSmallIntegerField(default=5)
    compact_dashboard = models.BooleanField(default=False)
    email_notifications_enabled = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.user.username} settings"


class DeletionRequest(models.Model):
    """Optional queued deletion requests."""

    class StatusChoices(models.TextChoices):
        PENDING = 'Pending', 'Pending'
        VERIFIED = 'Verified', 'Verified'
        COMPLETED = 'Completed', 'Completed'
        CANCELLED = 'Cancelled', 'Cancelled'

    email = models.EmailField(db_index=True)
    status = models.CharField(
        max_length=20,
        choices=StatusChoices.choices,
        default=StatusChoices.PENDING,
        db_index=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    verified_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.email} ({self.status})"
