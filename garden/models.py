from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.utils import timezone


class Subject(models.Model):
    """A school subject shown as a flower bed in the student's garden."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='garden_subjects',
    )
    name = models.CharField(max_length=120)
    exam_date = models.DateField(null=True, blank=True)
    target_grade = models.FloatField(default=85.0)

    class Meta:
        ordering = ['name']

    def __str__(self):
        return self.name


class Topic(models.Model):
    """A topic inside a subject, shown as a plant that wilts or recovers."""

    subject = models.ForeignKey(
        Subject,
        on_delete=models.CASCADE,
        related_name='topics',
    )
    name = models.CharField(max_length=120)
    keywords = models.TextField(
        blank=True,
        help_text='Comma-separated keywords used to check recall.',
    )
    # Higher strength means the student remembers this topic longer.
    strength = models.FloatField(default=2.0)
    last_reviewed = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ['name']

    def __str__(self):
        return f"{self.subject.name}: {self.name}"


class Task(models.Model):
    """Homework or study task; overdue unfinished tasks show as weeds."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='garden_tasks',
    )
    subject = models.ForeignKey(
        Subject,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='tasks',
    )
    topic = models.ForeignKey(
        Topic,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='tasks',
    )
    title = models.CharField(max_length=200)
    due_date = models.DateField(null=True, blank=True)
    done = models.BooleanField(default=False)

    class Meta:
        ordering = ['done', 'due_date', 'title']

    def __str__(self):
        return self.title


class TeachAttempt(models.Model):
    """Record of a student explaining a topic in their own words."""

    topic = models.ForeignKey(
        Topic,
        on_delete=models.CASCADE,
        related_name='teach_attempts',
    )
    text = models.TextField()
    score = models.IntegerField(default=0)
    missed = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.topic.name} ({self.score}%)"


class Exam(models.Model):
    """An upcoming exam covering a chosen set of topics."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='garden_exams',
    )
    subject = models.ForeignKey(
        Subject,
        on_delete=models.CASCADE,
        related_name='exams',
    )
    name = models.CharField(max_length=150)
    date = models.DateField()
    topics = models.ManyToManyField(Topic, blank=True, related_name='exams')

    class Meta:
        ordering = ['date', 'name']

    def __str__(self):
        return f"{self.subject.name}: {self.name}"


class StudyEvent(models.Model):
    """A timestamped study action used to calculate memory freshness and readiness."""

    class KindChoices(models.TextChoices):
        FOCUS = 'focus', 'Focus'
        CHECK = 'check', 'Check'
        TASK_DONE = 'task_done', 'Task Done'

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='garden_events',
    )
    topic = models.ForeignKey(
        Topic,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='events',
    )
    task = models.ForeignKey(
        Task,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='events',
    )
    kind = models.CharField(max_length=20, choices=KindChoices.choices)
    minutes = models.IntegerField(default=0)
    score = models.IntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(0), MaxValueValidator(100)],
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        target = self.topic.name if self.topic else (self.task.title if self.task else 'General')
        return f"{target} · {self.kind}"


class Review(models.Model):
    """A real student review displayed on the Sproutly landing page."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='sproutly_review',
    )
    rating = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(5)],
    )
    comment = models.TextField(max_length=600)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-updated_at', '-created_at']

    def __str__(self):
        return f"{self.user.username} ({self.rating}/5)"
