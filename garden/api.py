import csv
import json
from collections import defaultdict
from datetime import date, timedelta

from django.contrib.auth import authenticate, login, logout as auth_logout
from django.core.cache import cache
from django.db import connection
from django.contrib.auth.models import User
from django.db.models import Avg, F, Max, Q
from django.http import HttpResponse, JsonResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_http_methods, require_POST

from accounts.forms import EditProfileForm, SignupForm, UserSettingsForm
from accounts.models import Profile, UserSettings

from .ai import ask_bleep
from .forms import SubjectForm, TaskForm, TopicForm
from .models import Exam, Review, StudyEvent, Subject, Task, TeachAttempt, Topic
from .services import (
    exam_readiness,
    focus_leaderboard,
    freshness,
    garden_state,
    get_stage,
    last_check_score,
    record_event,
    stage,
    today_plan,
    today_stats,
    tonight_plan,
    topic_events,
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


def require_api_auth(view_fn):
    """Guard API views with a clean 401 JSON response when unauthenticated."""
    def wrapper(request, *args, **kwargs):
        err = _require_auth(request)
        if err:
            return err
        return view_fn(request, *args, **kwargs)
    wrapper.__name__ = view_fn.__name__
    wrapper.__doc__ = view_fn.__doc__
    return wrapper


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
            'gender': profile.gender,
        },
        'settings': {
            'theme': settings_obj.theme,
            'focus_minutes_default': settings_obj.focus_minutes_default,
            'break_minutes_default': settings_obj.break_minutes_default,
            'compact_dashboard': settings_obj.compact_dashboard,
            'email_notifications_enabled': settings_obj.email_notifications_enabled,
        },
    }



def _topic_task_growth(topic):
    """Compute deterministic task-based growth (100% / total_tasks per done task)."""
    tasks = list(topic.tasks.all()) if hasattr(topic, '_prefetched_objects_cache') and 'tasks' in topic._prefetched_objects_cache else list(Task.objects.filter(topic=topic).order_by('id'))
    total = len(tasks)
    done = sum(1 for tk in tasks if tk.done)
    if total == 0:
        pct = 0.0
        per_task = 0.0
    else:
        pct = round((done / total) * 100.0, 1)
        per_task = round(100.0 / total, 1)
    if total == 0 or done == 0:
        growth_stage = 'seed'
    elif done >= total:
        growth_stage = 'fruit'
    elif pct >= 70:
        growth_stage = 'bloom'
    elif pct >= 35:
        growth_stage = 'leafy'
    else:
        growth_stage = 'sprout'
    return {
        'tasks': [
            {
                'id': tk.id,
                'title': tk.title,
                'due_date': tk.due_date.isoformat() if tk.due_date else None,
                'done': tk.done,
                'growth_share': per_task,
            }
            for tk in tasks
        ],
        'total_tasks': total,
        'done_tasks': done,
        'growth_pct': pct,
        'per_task_pct': per_task,
        'growth_stage': growth_stage,
    }


def _serialize_topics(user):
    topics = (
        Topic.objects.filter(subject__user=user)
        .select_related('subject')
        .prefetch_related('events', 'tasks')
        .order_by('subject__name', 'name')
    )
    items = []
    for t in topics:
        events = topic_events(t)
        f = freshness(t, events)
        st = stage(t, events, f)
        tg = _topic_task_growth(t)
        effective_stage = tg['growth_stage'] if tg['total_tasks'] > 0 else st
        effective_fresh = round(tg['growth_pct'] / 100.0, 3) if tg['total_tasks'] > 0 else round(f, 3)
        items.append({
            'id': t.id,
            'subject_id': t.subject_id,
            'subject_name': t.subject.name,
            'name': t.name,
            'keywords': t.keywords,
            'strength': round(t.strength, 2),
            'freshness': effective_fresh,
            'fresh': effective_fresh,
            'stage': effective_stage,
            'growth_pct': tg['growth_pct'],
            'done_tasks': tg['done_tasks'],
            'total_tasks': tg['total_tasks'],
            'per_task_pct': tg['per_task_pct'],
            'tasks': tg['tasks'],
            'evidence': topic_evidence(t, events, effective_stage, effective_fresh),
            'last_reviewed': t.last_reviewed.isoformat(),
        })
    return items


def _serialize_tasks(user):
    today = timezone.localdate()
    tasks = (
        Task.objects.filter(user=user, topic__isnull=False)
        .select_related('subject', 'topic')
        .order_by(F('due_date').asc(nulls_last=True), 'done', 'title')
    )
    return [
        {
            'id': task.id,
            'title': task.title,
            'subject_id': task.subject_id,
            'subject_name': task.subject.name if task.subject else None,
            'topic_id': task.topic_id,
            'topic_name': task.topic.name if task.topic else None,
            'due_date': task.due_date.isoformat() if task.due_date else None,
            'done': task.done,
            'overdue': bool(task.due_date and task.due_date < today and not task.done),
        }
        for task in tasks
    ]


def _serialize_dashboard(user):
    plan = today_plan(user)
    return {
        'today_items': [
            {
                'score': item['score'],
                'title': item['title'],
                'reason': item['reason'],
                'action_view': item['action_view'],
                'topic_id': item['topic_id'],
            }
            for item in plan['items']
        ],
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



def _rate_limited(key, limit, window_seconds):
    """Simple cache-backed rate limiter returning True when the caller exceeds limit."""
    count = cache.get(key)
    if count is None:
        cache.set(key, 1, timeout=window_seconds)
        return False
    if count >= limit:
        return True
    try:
        cache.incr(key)
    except ValueError:
        cache.set(key, 1, timeout=window_seconds)
    return False


def _client_ip(request):
    forwarded = request.META.get('HTTP_X_FORWARDED_FOR', '')
    if forwarded:
        return forwarded.split(',')[0].strip()
    return request.META.get('REMOTE_ADDR', 'unknown')


@require_GET
def api_health(request):
    """Lightweight healthcheck verifying database connectivity."""
    try:
        with connection.cursor() as cursor:
            cursor.execute('SELECT 1')
        return JsonResponse({'status': 'ok'})
    except Exception:
        return JsonResponse({'status': 'error'}, status=503)


@require_POST
def api_starter(request):
    """Seed 3 starter subjects & topics once for an empty account."""
    unauth = _require_auth(request)
    if unauth:
        return unauth
    if Subject.objects.filter(user=request.user).exists():
        return JsonResponse({'created': False, 'message': 'You already have subjects.'})

    today = date.today()
    starter_specs = [
        (
            'Biology',
            today + timedelta(days=10),
            [
                ('Photosynthesis', 'sunlight, chlorophyll, glucose, oxygen'),
                ('Cell Respiration', 'ATP, mitochondria, glucose, oxygen'),
            ],
        ),
        (
            'Computer Science',
            today + timedelta(days=14),
            [
                ('Binary Search', 'sorted array, divide and conquer, O(log n), midpoint'),
                ('Hash Tables', 'hash function, collision, bucket, O(1)'),
            ],
        ),
        (
            'Physics',
            today + timedelta(days=18),
            [
                ("Newton's Second Law", 'force, mass, acceleration, F=ma'),
            ],
        ),
    ]
    for name, exam_date, topics in starter_specs:
        subj = Subject.objects.create(user=request.user, name=name, exam_date=exam_date)
        for tname, kw in topics:
            Topic.objects.create(subject=subj, name=tname, keywords=kw)

    return JsonResponse({'created': True, 'dashboard': _serialize_dashboard(request.user)}, status=201)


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
    if _rate_limited(f"rl:login:{_client_ip(request)}", limit=15, window_seconds=300):
        return JsonResponse({'error': 'Too many login attempts. Please wait a few minutes.'}, status=429)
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
    if _rate_limited(f"rl:register:{_client_ip(request)}", limit=10, window_seconds=600):
        return JsonResponse({'error': 'Too many signup attempts. Please wait a few minutes.'}, status=429)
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
    profile_obj, _ = Profile.objects.get_or_create(user=user)
    g = str(data.get('gender') or '').strip()[:32]
    av = str(data.get('avatar_url') or '').strip()
    if g:
        profile_obj.gender = g
    if av and (av.startswith('data:image/') or av.startswith('https://') or av.startswith('http://')):
        profile_obj.avatar_url = av[:200000]
    if g or av:
        profile_obj.save()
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

    # Serialize every topic once (3 queries total) and group them under their subject.
    flat_topics = _serialize_topics(request.user)
    by_subject = defaultdict(list)
    for item in flat_topics:
        by_subject[item['subject_id']].append(
            {k: v for k, v in item.items() if k != 'subject_name'}
        )
    result = [
        {
            'id': s.id,
            'name': s.name,
            'exam_date': s.exam_date.isoformat() if s.exam_date else None,
            'topics': by_subject.get(s.id, []),
        }
        for s in Subject.objects.filter(user=request.user)
    ]
    return JsonResponse({'subjects': result, 'topics': flat_topics})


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
    try:
        f = freshness(topic)
    except Exception:
        f = 0.0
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
        raw_topic_id = data.get('topic_id') or data.get('topic') or None
        raw_subject_id = data.get('subject_id') or data.get('subject') or None
        if raw_topic_id and not raw_subject_id:
            t_obj = Topic.objects.filter(pk=raw_topic_id, subject__user=request.user).first()
            if t_obj:
                raw_subject_id = t_obj.subject_id
        form = TaskForm(
            {
                'title': (data.get('title') or '').strip(),
                'subject': raw_subject_id,
                'topic': raw_topic_id,
                'due_date': data.get('due_date') or None,
            },
            user=request.user,
        )
        if not form.is_valid():
            return JsonResponse({'error': ' '.join(_form_errors(form))}, status=400)
        task = form.save(commit=False)
        task.user = request.user
        if task.topic and not task.subject_id:
            task.subject_id = task.topic.subject_id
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
    if _rate_limited(f"rl:teach:{request.user.id}", limit=30, window_seconds=600):
        return JsonResponse({'error': 'Rate limit reached for Teach Bleep. Please try again in a few minutes.'}, status=429)

    data = _json_body(request)
    topic_id = data.get('topic_id')
    student_text = (data.get('student_text') or '').strip()

    if not topic_id:
        return JsonResponse({'error': 'Please pick a topic.'}, status=400)
    if not student_text:
        return JsonResponse({'error': 'Write a short explanation before sending to Bleep.'}, status=400)

    topic = get_object_or_404(Topic, pk=topic_id, subject__user=request.user)
    task_id = data.get('task_id')
    target_task = None
    if task_id:
        target_task = get_object_or_404(Task, pk=task_id, user=request.user, topic=topic)

    prev_tg = _topic_task_growth(topic)
    old_stage = prev_tg['growth_stage'] if prev_tg['total_tasks'] > 0 else stage(topic)
    result = ask_bleep(topic, student_text)
    TeachAttempt.objects.create(
        topic=topic,
        text=student_text,
        score=result['score'],
        missed=', '.join(result['missed']),
    )

    task_completed = False
    completed_task_title = None
    if target_task and result['score'] >= 50:
        if not target_task.done:
            target_task.done = True
            target_task.save(update_fields=['done'])
        task_completed = True
        completed_task_title = target_task.title

    record_event(request.user, 'check', topic=topic, task=target_task, score=result['score'])
    tg = _topic_task_growth(topic)
    new_stage = tg['growth_stage'] if tg['total_tasks'] > 0 else stage(topic)

    return JsonResponse({
        'topic_id': topic.id,
        'topic_name': topic.name,
        'task_id': target_task.id if target_task else None,
        'task_completed': task_completed,
        'completed_task_title': completed_task_title,
        'growth_pct': tg['growth_pct'],
        'done_tasks': tg['done_tasks'],
        'total_tasks': tg['total_tasks'],
        'per_task_pct': tg['per_task_pct'],
        'student_text': student_text,
        'result': result,
        'pop_id': topic.id,
        'old_stage': old_stage,
        'new_stage': new_stage,
        'tasks': _serialize_tasks(request.user),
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

    topics = Topic.objects.filter(subject__user=request.user).select_related('subject').prefetch_related('events', 'tasks')
    freshness_values = []
    weak_plants = []

    for topic in topics:
        f = freshness(topic, topic_events(topic))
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
        if 'gender' in data:
            profile_obj.gender = str(data.get('gender') or '').strip()[:32]
        if 'avatar_url' in data:
            av = str(data.get('avatar_url') or '').strip()
            if av == '' or av.startswith('data:image/') or av.startswith('https://') or av.startswith('http://'):
                profile_obj.avatar_url = av[:200000]
        profile_obj.save()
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
        .prefetch_related('topics__events')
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


# ---------------------------------------------------------------------------
# Community Reviews (real signed-in student reviews shared across landing & app)
# ---------------------------------------------------------------------------

def _serialize_review(review, current_user_id=None):
    profile = getattr(review.user, 'profile', None)
    display_name = (profile.display_name if profile and profile.display_name else '').strip()
    name = display_name or review.user.get_full_name().strip() or review.user.username
    parts = [p for p in name.split() if p]
    initials = ((parts[0][0] + parts[-1][0]) if len(parts) > 1 else name[:2]).upper()
    return {
        'id': review.id,
        'author_name': name,
        'username': review.user.username,
        'initials': initials,
        'avatar_url': profile.avatar_url if profile else '',
        'rating': review.rating,
        'comment': review.comment,
        'created_at': review.created_at.isoformat(),
        'updated_at': review.updated_at.isoformat(),
        'is_mine': current_user_id is not None and review.user_id == current_user_id,
    }


def _reviews_payload(request):
    uid = request.user.id if request.user.is_authenticated else None
    qs = Review.objects.select_related('user', 'user__profile').order_by('-updated_at')
    reviews = [_serialize_review(r, uid) for r in qs[:50]]
    agg = Review.objects.aggregate(avg=Avg('rating'))
    avg_rating = round(float(agg['avg']), 1) if agg['avg'] is not None else 0.0
    total_count = Review.objects.count()
    my_review = None
    if uid is not None:
        mine = Review.objects.select_related('user', 'user__profile').filter(user_id=uid).first()
        if mine:
            my_review = _serialize_review(mine, uid)
    return {
        'reviews': reviews,
        'average_rating': avg_rating,
        'total_count': total_count,
        'my_review': my_review,
    }


@ensure_csrf_cookie
@require_http_methods(['GET', 'POST'])
def api_reviews(request):
    if request.method == 'GET':
        return JsonResponse(_reviews_payload(request))

    unauth = _require_auth(request)
    if unauth:
        return unauth

    # Gentle per-user rate limit: max 10 review edits per 10 minutes
    rate_key = f'review_rl:{request.user.id}'
    hits = cache.get(rate_key, 0)
    if hits >= 10:
        return JsonResponse({'error': 'Too many updates. Please wait a few minutes.'}, status=429)

    data = _json_body(request)
    try:
        rating = int(data.get('rating'))
    except (TypeError, ValueError):
        return JsonResponse({'error': 'Please pick a rating from 1 to 5 stars.'}, status=400)
    if not (1 <= rating <= 5):
        return JsonResponse({'error': 'Rating must be between 1 and 5.'}, status=400)

    comment = (data.get('comment') or '').strip()
    if len(comment) < 10:
        return JsonResponse({'error': 'Please write at least 10 characters in your review.'}, status=400)
    if len(comment) > 600:
        return JsonResponse({'error': 'Reviews must be 600 characters or fewer.'}, status=400)

    Review.objects.update_or_create(
        user=request.user,
        defaults={'rating': rating, 'comment': comment},
    )
    cache.set(rate_key, hits + 1, timeout=600)
    payload = _reviews_payload(request)
    payload['ok'] = True
    return JsonResponse(payload)


@require_POST
def api_delete_my_review(request):
    unauth = _require_auth(request)
    if unauth:
        return unauth
    Review.objects.filter(user=request.user).delete()
    payload = _reviews_payload(request)
    payload['ok'] = True
    return JsonResponse(payload)



# ---------------------------------------------------------------------------
# Fast single-request bootstrap (reduces 4 Vercel/Turso round-trips to 1)
# ---------------------------------------------------------------------------

def _build_subjects_payload(user, flat_topics=None):
    if flat_topics is None:
        flat_topics = _serialize_topics(user)
    by_subject = defaultdict(list)
    for item in flat_topics:
        by_subject[item['subject_id']].append(
            {k: v for k, v in item.items() if k != 'subject_name'}
        )
    result = [
        {
            'id': s.id,
            'name': s.name,
            'exam_date': s.exam_date.isoformat() if s.exam_date else None,
            'topics': by_subject.get(s.id, []),
        }
        for s in Subject.objects.filter(user=user).order_by('name')
    ]
    return {'subjects': result, 'topics': flat_topics}


def _build_progress_payload(user, flat_topics=None, serialized_tasks=None):
    if flat_topics is None:
        flat_topics = _serialize_topics(user)
    if serialized_tasks is None:
        serialized_tasks = _serialize_tasks(user)

    freshness_values = []
    weak_plants = []
    for t in flat_topics:
        f = t.get('freshness', 0.0)
        freshness_values.append(f)
        if f < 0.5:
            weak_plants.append({
                'id': t['id'],
                'name': t['name'],
                'subject': t.get('subject_name', ''),
                'freshness_pct': round(f * 100),
            })

    weak_plants.sort(key=lambda item: item['freshness_pct'])
    avg_freshness_pct = (
        round((sum(freshness_values) / len(freshness_values)) * 100)
        if freshness_values else 0
    )

    attempts_qs = TeachAttempt.objects.filter(topic__subject__user=user)
    best_scores = list(
        attempts_qs.values('topic_id').annotate(best=Max('score')).values_list('best', flat=True)
    )
    avg_best_score = round(sum(best_scores) / len(best_scores)) if best_scores else 0
    tasks_done = sum(1 for item in serialized_tasks if item.get('done'))

    return {
        'avg_freshness_pct': avg_freshness_pct,
        'tasks_done': tasks_done,
        'tasks_total': len(serialized_tasks),
        'teach_attempts_count': attempts_qs.count(),
        'avg_best_score': avg_best_score,
        'has_attempts': bool(best_scores),
        'weak_plants': weak_plants,
    }


@require_GET
def api_bootstrap(request):
    unauth = _require_auth(request)
    if unauth:
        return unauth
    user = request.user
    dashboard = _serialize_dashboard(user)
    flat_topics = _serialize_topics(user)
    subjects_payload = _build_subjects_payload(user, flat_topics=flat_topics)
    tasks_list = _serialize_tasks(user)
    progress_payload = _build_progress_payload(
        user, flat_topics=flat_topics, serialized_tasks=tasks_list
    )
    return JsonResponse({
        'dashboard': dashboard,
        'subjects': subjects_payload,
        'tasks': {'tasks': tasks_list},
        'progress': progress_payload,
    })


@require_http_methods(['PATCH', 'PUT', 'POST', 'DELETE'])
def api_subject_detail(request, pk):
    unauth = _require_auth(request)
    if unauth:
        return unauth

    if request.method == 'DELETE':
        subject = Subject.objects.filter(pk=pk, user=request.user).first()
        if subject:
            Task.objects.filter(subject=subject).delete()
            subject.delete()
        return JsonResponse({'deleted': True, 'ok': True, 'id': pk, 'deleted_id': pk})

    subject = get_object_or_404(Subject, pk=pk, user=request.user)

    data = _json_body(request)
    form = SubjectForm(
        {
            'name': ((data.get('name') if 'name' in data else subject.name) or '').strip(),
            'exam_date': data.get('exam_date') if 'exam_date' in data else (
                subject.exam_date.isoformat() if subject.exam_date else None
            ),
        },
        instance=subject,
    )
    if not form.is_valid():
        return JsonResponse({'error': ' '.join(_form_errors(form))}, status=400)
    subject = form.save()
    return JsonResponse({
        'id': subject.id,
        'name': subject.name,
        'exam_date': subject.exam_date.isoformat() if subject.exam_date else None,
    })


@require_http_methods(['PATCH', 'PUT', 'POST', 'DELETE'])
def api_topic_detail(request, pk):
    unauth = _require_auth(request)
    if unauth:
        return unauth
    topic = get_object_or_404(Topic, pk=pk, subject__user=request.user)

    if request.method == 'DELETE':
        topic.delete()
        return JsonResponse({'deleted': True, 'id': pk})

    data = _json_body(request)
    form = TopicForm(
        {
            'subject': data.get('subject_id') or data.get('subject') or topic.subject_id,
            'name': ((data.get('name') if 'name' in data else topic.name) or '').strip(),
            'keywords': ((data.get('keywords') if 'keywords' in data else topic.keywords) or '').strip(),
        },
        instance=topic,
        user=request.user,
    )
    if not form.is_valid():
        return JsonResponse({'error': ' '.join(_form_errors(form))}, status=400)
    topic = form.save()
    events = topic_events(topic)
    f = freshness(topic, events)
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
    })


@require_GET
def api_ranking(request):
    unauth = _require_auth(request)
    if unauth:
        return unauth

    period = request.GET.get('period', 'weekly')
    if period not in ('daily', 'weekly', 'all_time'):
        period = 'weekly'

    return JsonResponse(focus_leaderboard(request.user, period=period))


@require_http_methods(['PATCH', 'PUT', 'POST', 'DELETE'])
def api_task_detail(request, pk):
    unauth = _require_auth(request)
    if unauth:
        return unauth
    task = get_object_or_404(Task, pk=pk, user=request.user)
    if request.method == 'DELETE':
        task.delete()
        return JsonResponse({'ok': True, 'deleted_id': pk, 'tasks': _serialize_tasks(request.user)})
    data = _json_body(request)
    title = (data.get('title') if 'title' in data else task.title).strip()
    if not title:
        return JsonResponse({'error': 'Task title cannot be empty.'}, status=400)
    task.title = title
    if 'due_date' in data:
        task.due_date = data.get('due_date') or None
    if 'topic_id' in data:
        tid = data.get('topic_id') or None
        if tid:
            t_obj = get_object_or_404(Topic, pk=tid, subject__user=request.user)
            task.topic = t_obj
            task.subject_id = t_obj.subject_id
        else:
            task.topic = None
    task.save()
    return JsonResponse({'ok': True, 'tasks': _serialize_tasks(request.user), 'garden': garden_state(request.user)})


@require_http_methods(['POST', 'DELETE'])
def api_delete_account(request):
    unauth = _require_auth(request)
    if unauth:
        return unauth
    data = _json_body(request)
    confirm = str(data.get('confirm') or '').strip()
    if confirm != 'DELETE':
        return JsonResponse({'error': 'Type DELETE to confirm account deletion.'}, status=400)
    user = request.user
    if user.has_usable_password():
        password = str(data.get('password') or '')
        if not password or not user.check_password(password):
            return JsonResponse({'error': 'Incorrect password. Please try again.'}, status=400)
    from django.contrib.auth import logout as auth_logout
    from django.contrib.sessions.models import Session
    from django.db import transaction
    uid = str(user.pk)
    with transaction.atomic():
        # Explicitly wipe every user record (safe even if FK cascade pragma is off in libsql/SQLite)
        StudyEvent.objects.filter(user=user).delete()
        TeachAttempt.objects.filter(topic__subject__user=user).delete()
        Task.objects.filter(user=user).delete()
        Task.objects.filter(subject__user=user).delete()
        Task.objects.filter(topic__subject__user=user).delete()
        Topic.objects.filter(subject__user=user).delete()
        Exam.objects.filter(user=user).delete()
        Subject.objects.filter(user=user).delete()
        Review.objects.filter(user=user).delete()
        try:
            from allauth.socialaccount.models import SocialAccount
            SocialAccount.objects.filter(user=user).delete()
        except Exception:
            pass
        try:
            from allauth.account.models import EmailAddress
            EmailAddress.objects.filter(user=user).delete()
        except Exception:
            pass
        # Purge all active sessions belonging to this user
        for sess in Session.objects.all():
            try:
                if str(sess.get_decoded().get('_auth_user_id')) == uid:
                    sess.delete()
            except Exception:
                pass
        auth_logout(request)
        user.delete()
    return JsonResponse({'ok': True, 'deleted': True})


def _seed_starter_tutorial_item(user):
    from datetime import timedelta
    if Subject.objects.filter(user=user).exists():
        return
    today = timezone.localdate()
    subj = Subject.objects.create(
        user=user,
        name='Getting Started',
        exam_date=today + timedelta(days=7),
        target_grade=90.0,
    )
    topic = Topic.objects.create(
        subject=subj,
        name='How Sproutly Works',
        keywords='subject, topic, task, teach, bleep, garden, focus',
    )
    Task.objects.create(
        user=user,
        subject=subj,
        topic=topic,
        title='Try teaching this topic to Bleep',
        due_date=today + timedelta(days=1),
        done=False,
    )


def _on_new_user_seed(sender, instance, created, **kwargs):
    if not created:
        return
    try:
        _seed_starter_tutorial_item(instance)
    except Exception:
        pass


try:
    from django.contrib.auth import get_user_model
    from django.db.models.signals import post_save
    post_save.connect(
        _on_new_user_seed,
        sender=get_user_model(),
        dispatch_uid='sproutly_seed_starter_tutorial',
        weak=False,
    )
except Exception:
    pass
