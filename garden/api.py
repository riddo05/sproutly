import csv
import json
from datetime import date, timedelta

from django.contrib.auth import authenticate, login, logout as auth_logout
from django.contrib.auth.models import User
from django.db.models import F, Max, Q
from django.http import HttpResponse, JsonResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_http_methods, require_POST

from accounts.forms import EditProfileForm, SignupForm, UserSettingsForm
from accounts.models import Profile, UserSettings

from .ai import ask_bleep
from .forms import SubjectForm, TaskForm, TopicForm
from .models import Exam, StudyEvent, Subject, Task, TeachAttempt, Topic
from .services import (
    exam_readiness,
    freshness,
    garden_state,
    get_stage,
    last_check_score,
    record_event,
    stage,
    today_plan,
    tonight_plan,
    topic_evidence,
    topic_readiness,
)


def _json_body(request):
    if not request.body:
        return {}
    try:
        return json.loads(request.body.decode('utf-8'))
    except (json.JSONDecodeError, UnicodeDecodeError):
        return {}


def _require_auth(request):
    if not request.user.is_authenticated:
        return JsonResponse({'error': 'Authentication required.'}, status=401)
    return None


def _serialize_user(user):
    profile, _ = Profile.objects.get_or_create(user=user)
    settings_obj, _ = UserSettings.objects.get_or_create(user=user)
    return {
        'id': user.id,
        'username': user.username,
        'email': user.email,
        'profile': {
            'display_name': profile.display_name,
            'bio': profile.bio,
            'study_track': profile.study_track,
            'daily_study_goal_minutes': profile.daily_study_goal_minutes,
            'location': profile.location,
            'avatar_url': profile.avatar_url,
        },
        'settings': {
            'theme': settings_obj.theme,
            'focus_minutes_default': settings_obj.focus_minutes_default,
            'break_minutes_default': settings_obj.break_minutes_default,
            'compact_dashboard': settings_obj.compact_dashboard,
            'email_notifications_enabled': settings_obj.email_notifications_enabled,
        },
    }


def _serialize_topics(user):
    topics = (
        Topic.objects.filter(subject__user=user)
        .select_related('subject')
        .order_by('subject__name', 'name')
    )
    items = []
    for t in topics:
        f = freshness(t)
        items.append({
            'id': t.id,
            'subject_id': t.subject_id,
            'subject_name': t.subject.name,
            'name': t.name,
            'keywords': t.keywords,
            'strength': round(t.strength, 2),
            'freshness': round(f, 3),
            'fresh': round(f, 3),
            'stage': stage(t),
            'evidence': topic_evidence(t),
            'last_reviewed': t.last_reviewed.isoformat(),
        })
    return items


def _serialize_tasks(user):
    today = timezone.localdate()
    tasks = (
        Task.objects.filter(user=user)
        .select_related('subject')
        .order_by(F('due_date').asc(nulls_last=True), 'done', 'title')
    )
    return [
        {
            'id': task.id,
            'title': task.title,
            'subject_id': task.subject_id,
            'subject_name': task.subject.name if task.subject else None,
            'due_date': task.due_date.isoformat() if task.due_date else None,
            'done': task.done,
            'overdue': bool(task.due_date and task.due_date < today and not task.done),
        }
        for task in tasks
    ]


def _serialize_dashboard(user):
    today = timezone.localdate()
    plan = today_plan(user)
    items = []

    # Rebuild structured Today items with view/target metadata for the React router
    late_tasks = Task.objects.filter(
        user=user, done=False, due_date__lt=today
    ).select_related('subject')
    for task in late_tasks:
        days_late = (today - task.due_date).days
        subj_prefix = f"{task.subject.name}: " if task.subject else ''
        items.append({
            'score': 1.5 + 0.1 * days_late,
            'title': task.title,
            'reason': f"{subj_prefix}Overdue by {days_late} day(s)",
            'action_view': 'work',
            'topic_id': None,
        })

    for topic in Topic.objects.filter(subject__user=user).select_related('subject'):
        f = freshness(topic)
        if f < 0.5:
            pct = round(f * 100)
            items.append({
                'score': 1 - f,
                'title': topic.name,
                'reason': f"{topic.subject.name}: {pct}% fresh",
                'action_view': 'teach',
                'topic_id': topic.id,
            })

    for subject in Subject.objects.filter(user=user, exam_date__isnull=False).prefetch_related('topics'):
        days_left = (subject.exam_date - today).days
        if 0 <= days_left <= 7:
            first_topic = subject.topics.first()
            when_text = 'today' if days_left == 0 else f'in {days_left} day(s)'
            items.append({
                'score': 1.2 + (7 - days_left) * 0.05,
                'title': f"{subject.name} Exam Prep",
                'reason': f"Exam {when_text}",
                'action_view': 'teach' if first_topic else 'subjects',
                'topic_id': first_topic.id if first_topic else None,
            })

    items.sort(key=lambda item: item['score'], reverse=True)

    return {
        'today_items': items[:3],
        'week_minutes': plan['week_minutes'],
        'tasks_done': plan['tasks_done'],
        'tasks_total': plan['tasks_total'],
        'garden': garden_state(user),
    }


def _form_errors(form):
    errors = []
    for field, field_errors in form.errors.items():
        label = 'Error' if field == '__all__' else field.replace('_', ' ').capitalize()
        for err in field_errors:
            errors.append(f"{label}: {err}" if field != '__all__' else str(err))
    return errors


# ---------------------------------------------------------------------------
# Auth Endpoints
# ---------------------------------------------------------------------------

@ensure_csrf_cookie
@require_GET
def api_me(request):
    if not request.user.is_authenticated:
        return JsonResponse({'authenticated': False, 'user': None})
    return JsonResponse({
        'authenticated': True,
        'user': _serialize_user(request.user),
    })


@require_POST
def api_login(request):
    data = _json_body(request)
    identifier = (data.get('username') or '').strip()
    password = data.get('password') or ''

    if not identifier or not password:
        return JsonResponse({'error': 'Enter both username/email and password.'}, status=400)

    lookup_username = identifier
    if '@' in identifier:
        matched = User.objects.filter(email__iexact=identifier).order_by('-is_active').first()
        if matched:
            lookup_username = matched.username

    user = authenticate(request, username=lookup_username, password=password)
    if user is None:
        return JsonResponse({'error': 'Invalid username/email or password.'}, status=400)

    login(request, user)
    return JsonResponse({'authenticated': True, 'user': _serialize_user(user)})


@require_POST
def api_register(request):
    data = _json_body(request)
    payload = {
        'username': (data.get('username') or '').strip(),
        'email': (data.get('email') or '').strip().lower(),
        'password1': data.get('password1') or '',
        'password2': data.get('password2') or data.get('password1') or '',
        'agree_to_terms': True,
    }
    form = SignupForm(payload)
    if not form.is_valid():
        return JsonResponse({'error': ' '.join(_form_errors(form)), 'errors': form.errors}, status=400)

    user = form.save()
    login(request, user, backend='django.contrib.auth.backends.ModelBackend')
    return JsonResponse({'authenticated': True, 'user': _serialize_user(user)}, status=201)


@require_POST
def api_logout(request):
    auth_logout(request)
    return JsonResponse({'ok': True})


# ---------------------------------------------------------------------------
# Dashboard & Garden
# ---------------------------------------------------------------------------

@require_GET
def api_dashboard(request):
    unauth = _require_auth(request)
    if unauth:
        return unauth
    return JsonResponse(_serialize_dashboard(request.user))


@require_GET
def api_garden(request):
    unauth = _require_auth(request)
    if unauth:
        return unauth
    return JsonResponse(garden_state(request.user))


@require_POST
def api_next_day(request):
    unauth = _require_auth(request)
    if unauth:
        return unauth
    Topic.objects.filter(subject__user=request.user).update(
        last_reviewed=F('last_reviewed') - timedelta(days=1)
    )
    StudyEvent.objects.filter(topic__subject__user=request.user).update(
        created_at=F('created_at') - timedelta(days=1)
    )
    return JsonResponse(garden_state(request.user))


# ---------------------------------------------------------------------------
# Subjects & Topics
# ---------------------------------------------------------------------------

@require_http_methods(['GET', 'POST'])
def api_subjects(request):
    unauth = _require_auth(request)
    if unauth:
        return unauth

    if request.method == 'POST':
        data = _json_body(request)
        form = SubjectForm({
            'name': (data.get('name') or '').strip(),
            'exam_date': data.get('exam_date') or None,
        })
        if not form.is_valid():
            return JsonResponse({'error': ' '.join(_form_errors(form))}, status=400)
        subject = form.save(commit=False)
        subject.user = request.user
        subject.save()
        return JsonResponse({
            'id': subject.id,
            'name': subject.name,
            'exam_date': subject.exam_date.isoformat() if subject.exam_date else None,
            'topics': [],
        }, status=201)

    subjects = Subject.objects.filter(user=request.user).prefetch_related('topics')
    result = []
    for s in subjects:
        topics = []
        for t in s.topics.all():
            f = freshness(t)
            topics.append({
                'id': t.id,
                'subject_id': s.id,
                'name': t.name,
                'keywords': t.keywords,
                'strength': round(t.strength, 2),
                'freshness': round(f, 3),
                'fresh': round(f, 3),
                'stage': stage(t),
            'evidence': topic_evidence(t),
                'last_reviewed': t.last_reviewed.isoformat(),
            })
        result.append({
            'id': s.id,
            'name': s.name,
            'exam_date': s.exam_date.isoformat() if s.exam_date else None,
            'topics': topics,
        })
    return JsonResponse({'subjects': result, 'topics': _serialize_topics(request.user)})


@require_POST
def api_topics(request):
    unauth = _require_auth(request)
    if unauth:
        return unauth

    data = _json_body(request)
    form = TopicForm(
        {
            'subject': data.get('subject_id') or data.get('subject'),
            'name': (data.get('name') or '').strip(),
            'keywords': (data.get('keywords') or '').strip(),
        },
        user=request.user,
    )
    if not form.is_valid():
        return JsonResponse({'error': ' '.join(_form_errors(form))}, status=400)
    topic = form.save()
    f = freshness(topic)
    return JsonResponse({
        'id': topic.id,
        'subject_id': topic.subject_id,
        'subject_name': topic.subject.name,
        'name': topic.name,
        'keywords': topic.keywords,
        'strength': round(topic.strength, 2),
        'freshness': round(f, 3),
        'fresh': round(f, 3),
        'stage': get_stage(f),
        'last_reviewed': topic.last_reviewed.isoformat(),
    }, status=201)


# ---------------------------------------------------------------------------
# Tasks (My Work)
# ---------------------------------------------------------------------------

@require_http_methods(['GET', 'POST'])
def api_tasks(request):
    unauth = _require_auth(request)
    if unauth:
        return unauth

    if request.method == 'POST':
        data = _json_body(request)
        form = TaskForm(
            {
                'title': (data.get('title') or '').strip(),
                'subject': data.get('subject_id') or data.get('subject') or None,
                'due_date': data.get('due_date') or None,
            },
            user=request.user,
        )
        if not form.is_valid():
            return JsonResponse({'error': ' '.join(_form_errors(form))}, status=400)
        task = form.save(commit=False)
        task.user = request.user
        task.save()
        return JsonResponse({'tasks': _serialize_tasks(request.user)}, status=201)

    return JsonResponse({'tasks': _serialize_tasks(request.user)})


@require_POST
def api_toggle_task(request, pk):
    unauth = _require_auth(request)
    if unauth:
        return unauth

    task = get_object_or_404(Task, pk=pk, user=request.user)
    task.done = not task.done
    task.save(update_fields=['done'])
    return JsonResponse({'tasks': _serialize_tasks(request.user), 'garden': garden_state(request.user)})


# ---------------------------------------------------------------------------
# Focus & Teach Bleep
# ---------------------------------------------------------------------------

@require_POST
def api_focus(request):
    unauth = _require_auth(request)
    if unauth:
        return unauth

    data = _json_body(request)
    topic_id = data.get('topic_id')
    if not topic_id:
        return JsonResponse({'error': 'Please choose a topic.'}, status=400)

    topic = get_object_or_404(Topic, pk=topic_id, subject__user=request.user)
    try:
        seconds = max(0, int(data.get('focused_seconds') or 0))
    except (ValueError, TypeError):
        seconds = 0
    minutes = max(1, round(seconds / 60)) if seconds > 0 else 0
    event = record_event(request.user, 'focus', topic=topic, minutes=minutes)
    return JsonResponse({
        'event_id': event.id,
        'topic_id': topic.id,
        'minutes': minutes,
        'next_view': 'teach',
    }, status=201)


@require_POST
def api_teach(request):
    unauth = _require_auth(request)
    if unauth:
        return unauth

    data = _json_body(request)
    topic_id = data.get('topic_id')
    student_text = (data.get('student_text') or '').strip()

    if not topic_id:
        return JsonResponse({'error': 'Please pick a topic.'}, status=400)
    if not student_text:
        return JsonResponse({'error': 'Write a short explanation before sending to Bleep.'}, status=400)

    topic = get_object_or_404(Topic, pk=topic_id, subject__user=request.user)
    old_stage = stage(topic)
    result = ask_bleep(topic, student_text)
    TeachAttempt.objects.create(
        topic=topic,
        text=student_text,
        score=result['score'],
        missed=', '.join(result['missed']),
    )
    record_event(request.user, 'check', topic=topic, score=result['score'])
    new_stage = stage(topic)

    return JsonResponse({
        'topic_id': topic.id,
        'topic_name': topic.name,
        'student_text': student_text,
        'result': result,
        'pop_id': topic.id,
        'old_stage': old_stage,
        'new_stage': new_stage,
        'garden': garden_state(request.user),
    })


# ---------------------------------------------------------------------------
# Progress
# ---------------------------------------------------------------------------

@require_GET
def api_progress(request):
    unauth = _require_auth(request)
    if unauth:
        return unauth

    topics = Topic.objects.filter(subject__user=request.user).select_related('subject')
    freshness_values = []
    weak_plants = []

    for topic in topics:
        f = freshness(topic)
        freshness_values.append(f)
        if f < 0.5:
            weak_plants.append({
                'id': topic.id,
                'name': topic.name,
                'subject': topic.subject.name,
                'freshness_pct': round(f * 100),
            })

    weak_plants.sort(key=lambda item: item['freshness_pct'])
    avg_freshness_pct = (
        round((sum(freshness_values) / len(freshness_values)) * 100)
        if freshness_values else 0
    )

    tasks_qs = Task.objects.filter(user=request.user)
    attempts_qs = TeachAttempt.objects.filter(topic__subject__user=request.user)
    best_scores = list(
        attempts_qs.values('topic_id').annotate(best=Max('score')).values_list('best', flat=True)
    )
    avg_best_score = round(sum(best_scores) / len(best_scores)) if best_scores else 0

    return JsonResponse({
        'avg_freshness_pct': avg_freshness_pct,
        'tasks_done': tasks_qs.filter(done=True).count(),
        'tasks_total': tasks_qs.count(),
        'teach_attempts_count': attempts_qs.count(),
        'avg_best_score': avg_best_score,
        'has_attempts': bool(best_scores),
        'weak_plants': weak_plants,
    })


# ---------------------------------------------------------------------------
# Profile, Settings & Export
# ---------------------------------------------------------------------------

@require_http_methods(['GET', 'POST'])
def api_profile(request):
    unauth = _require_auth(request)
    if unauth:
        return unauth

    profile_obj, _ = Profile.objects.get_or_create(user=request.user)
    if request.method == 'POST':
        data = _json_body(request)
        form = EditProfileForm(data, instance=profile_obj, user=request.user)
        if not form.is_valid():
            return JsonResponse({'error': ' '.join(_form_errors(form))}, status=400)
        form.save()
    return JsonResponse({'user': _serialize_user(request.user)})


@require_http_methods(['GET', 'POST'])
def api_settings(request):
    unauth = _require_auth(request)
    if unauth:
        return unauth

    settings_obj, _ = UserSettings.objects.get_or_create(user=request.user)
    if request.method == 'POST':
        data = _json_body(request)
        form = UserSettingsForm(data, instance=settings_obj)
        if not form.is_valid():
            return JsonResponse({'error': ' '.join(_form_errors(form))}, status=400)
        form.save()
    return JsonResponse({'user': _serialize_user(request.user)})


@require_GET
def api_export(request):
    unauth = _require_auth(request)
    if unauth:
        return unauth

    fmt = request.GET.get('format', 'json').lower()
    events = (
        StudyEvent.objects.filter(user=request.user)
        .select_related('topic', 'topic__subject')
        .order_by('-created_at')
    )
    if fmt == 'csv':
        response = HttpResponse(content_type='text/csv')
        response['Content-Disposition'] = f'attachment; filename="sproutly-study-log-{date.today()}.csv"'
        writer = csv.writer(response)
        writer.writerow(['Date', 'Subject', 'Topic', 'Kind', 'Minutes', 'Score'])
        for ev in events:
            writer.writerow([
                ev.created_at.strftime('%Y-%m-%d %H:%M'),
                ev.topic.subject.name,
                ev.topic.name,
                ev.kind,
                ev.minutes,
                ev.score if ev.score is not None else '',
            ])
        return response

    payload = {
        'exported_at': timezone.now().isoformat(),
        'user': _serialize_user(request.user),
        'topics': _serialize_topics(request.user),
        'tasks': _serialize_tasks(request.user),
        'events': [
            {
                'created_at': ev.created_at.isoformat(),
                'subject': ev.topic.subject.name,
                'topic': ev.topic.name,
                'kind': ev.kind,
                'minutes': ev.minutes,
                'score': ev.score,
            }
            for ev in events
        ],
    }
    response = HttpResponse(json.dumps(payload, indent=2), content_type='application/json')
    response['Content-Disposition'] = f'attachment; filename="sproutly-backup-{date.today()}.json"'
    return response


# ---------------------------------------------------------------------------
# Exam Readiness & Tonight Plan
# ---------------------------------------------------------------------------

@require_GET
def api_readiness(request):
    unauth = _require_auth(request)
    if unauth:
        return unauth

    today = timezone.localdate()
    exams_qs = (
        Exam.objects.filter(user=request.user)
        .select_related('subject')
        .prefetch_related('topics')
        .order_by('date', 'name')
    )
    exams = []
    for exam in exams_qs:
        topics_list = [
            {
                'id': t.id,
                'name': t.name,
                'readiness': round(topic_readiness(t), 3),
                'checked': last_check_score(t) is not None,
            }
            for t in exam.topics.all()
        ]
        exams.append({
            'id': exam.id,
            'name': exam.name,
            'subject': exam.subject.name,
            'date': exam.date.isoformat(),
            'days_left': (exam.date - today).days,
            'readiness': round(exam_readiness(exam), 3),
            'topics': topics_list,
        })

    return JsonResponse({'exams': exams})


@require_GET
def api_tonight(request):
    unauth = _require_auth(request)
    if unauth:
        return unauth

    try:
        minutes = int(request.GET.get('minutes', 60))
    except (TypeError, ValueError):
        minutes = 60
    if minutes not in (30, 60, 90):
        minutes = 60

    return JsonResponse(tonight_plan(request.user, minutes=minutes))
