from datetime import timedelta

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.db.models import F, Max
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.http import require_POST

from .ai import ask_bleep
from .forms import SubjectForm, TaskForm, TopicForm
from .models import StudyEvent, Subject, Task, TeachAttempt, Topic
from .services import freshness, garden_state, record_event, today_plan


@login_required
def home_today(request):
    """Home page for signed-in students: Today list, small Progress panel, and Garden."""
    plan = today_plan(request.user)
    state = garden_state(request.user)
    return render(request, 'garden/home_today.html', {
        'today_items': plan['items'],
        'week_minutes': plan['week_minutes'],
        'tasks_done': plan['tasks_done'],
        'tasks_total': plan['tasks_total'],
        'state': state,
        'pop_id': request.session.pop('pop_id', None),
    })


@login_required
def garden_view(request):
    """Render the student's living SVG garden from real study data."""
    state = garden_state(request.user)
    return render(request, 'garden/garden.html', {
        'state': state,
        'pop_id': request.session.pop('pop_id', None),  # set by the teach view
        'day_shift': request.session.get('day_shift', 0),
    })


@login_required
@require_POST
def next_day(request):
    """Demo button: pretend a day passed, so plants wilt in front of the judges."""
    Topic.objects.filter(subject__user=request.user).update(
        last_reviewed=F('last_reviewed') - timedelta(days=1)
    )
    StudyEvent.objects.filter(topic__subject__user=request.user).update(
        created_at=F('created_at') - timedelta(days=1)
    )
    request.session['day_shift'] = request.session.get('day_shift', 0) + 1
    return redirect('garden:garden')


@login_required
def teach(request, topic_id=None):
    """Teach a topic to Bleep, record TeachAttempt, and water the topic plant."""
    topics = Topic.objects.filter(subject__user=request.user).select_related('subject')

    selected_id = request.POST.get('topic_id') or topic_id
    topic = None
    if selected_id:
        topic = get_object_or_404(Topic, pk=selected_id, subject__user=request.user)
    elif topics.exists():
        topic = topics.first()

    result = None
    student_text = ''
    if request.method == 'POST' and topic is not None:
        student_text = (request.POST.get('student_text') or '').strip()
        if student_text:
            result = ask_bleep(topic, student_text)
            TeachAttempt.objects.create(
                topic=topic,
                text=student_text,
                score=result['score'],
                missed=', '.join(result['missed']),
            )
            record_event(request.user, 'check', topic=topic, score=result['score'])
            request.session['pop_id'] = topic.id
        else:
            messages.error(request, 'Write a short explanation before sending to Bleep.')

    return render(request, 'garden/teach.html', {
        'topics': topics,
        'topic': topic,
        'result': result,
        'student_text': student_text,
        'two_min_check': request.GET.get('check') == '2min',
    })


@login_required
def focus_view(request, topic_id=None):
    """Focus timer for a chosen topic; logs StudyEvent(kind='focus') on stop and redirects to Teach."""
    topics = Topic.objects.filter(subject__user=request.user).select_related('subject')
    selected_id = request.POST.get('topic_id') or topic_id
    topic = None
    if selected_id:
        topic = get_object_or_404(Topic, pk=selected_id, subject__user=request.user)
    elif topics.exists():
        topic = topics.first()

    if request.method == 'POST' and topic is not None:
        try:
            seconds = max(0, int(request.POST.get('focused_seconds') or 0))
        except ValueError:
            seconds = 0
        minutes = max(1, round(seconds / 60)) if seconds > 0 else 0
        record_event(request.user, 'focus', topic=topic, minutes=minutes)
        return redirect(reverse('garden:teach', kwargs={'topic_id': topic.pk}) + '?check=2min')

    return render(request, 'garden/focus.html', {
        'topics': topics,
        'topic': topic,
    })


@login_required
def progress_view(request):
    """Show plain-number study progress and plants under 50% freshness."""
    topics = Topic.objects.filter(subject__user=request.user).select_related('subject').prefetch_related('events')
    freshness_values = []
    weak_plants = []

    for topic in topics:
        f = freshness(topic)
        freshness_values.append(f)
        pct = round(f * 100)
        if f < 0.5:
            weak_plants.append({
                'id': topic.id,
                'name': topic.name,
                'subject': topic.subject.name,
                'freshness_pct': pct,
            })

    weak_plants.sort(key=lambda item: item['freshness_pct'])
    avg_freshness_pct = round((sum(freshness_values) / len(freshness_values)) * 100) if freshness_values else 0

    tasks_qs = Task.objects.filter(user=request.user)
    tasks_done = tasks_qs.filter(done=True).count()
    tasks_total = tasks_qs.count()

    attempts_qs = TeachAttempt.objects.filter(topic__subject__user=request.user)
    teach_attempts_count = attempts_qs.count()

    best_scores = list(attempts_qs.values('topic_id').annotate(best=Max('score')).values_list('best', flat=True))
    avg_best_score = round(sum(best_scores) / len(best_scores)) if best_scores else 0

    return render(request, 'garden/progress.html', {
        'avg_freshness_pct': avg_freshness_pct,
        'tasks_done': tasks_done,
        'tasks_total': tasks_total,
        'teach_attempts_count': teach_attempts_count,
        'avg_best_score': avg_best_score,
        'has_attempts': bool(best_scores),
        'weak_plants': weak_plants,
    })


@login_required
def subjects_view(request):
    """List the student's subjects with their topics, and handle adding either."""
    subject_form = SubjectForm()
    topic_form = TopicForm(user=request.user)

    if request.method == 'POST':
        action = request.POST.get('action')

        if action == 'add_subject':
            subject_form = SubjectForm(request.POST)
            if subject_form.is_valid():
                subject = subject_form.save(commit=False)
                subject.user = request.user
                subject.save()
                messages.success(request, f'Added subject "{subject.name}".')
                return redirect('garden:subjects')

        elif action == 'add_topic':
            topic_form = TopicForm(request.POST, user=request.user)
            if topic_form.is_valid():
                topic = topic_form.save()
                messages.success(request, f'Added topic "{topic.name}" to {topic.subject.name}.')
                return redirect('garden:subjects')

    subjects = Subject.objects.filter(user=request.user).prefetch_related('topics')
    return render(request, 'garden/subjects.html', {
        'subjects': subjects,
        'subject_form': subject_form,
        'topic_form': topic_form,
    })


@login_required
def my_work_view(request):
    """List tasks sorted by due date and handle adding a new task."""
    form = TaskForm(user=request.user)

    if request.method == 'POST':
        form = TaskForm(request.POST, user=request.user)
        if form.is_valid():
            task = form.save(commit=False)
            task.user = request.user
            task.save()
            messages.success(request, f'Added task "{task.title}".')
            return redirect('garden:my_work')

    # Sort by due_date ascending (tasks without a due date go last).
    tasks = (
        Task.objects.filter(user=request.user)
        .select_related('subject')
        .order_by(F('due_date').asc(nulls_last=True), 'done', 'title')
    )
    return render(request, 'garden/my_work.html', {
        'tasks': tasks,
        'form': form,
        'today': timezone.localdate(),
    })


@login_required
@require_POST
def toggle_task_view(request, pk):
    """Flip a task between done and not done."""
    task = get_object_or_404(Task, pk=pk, user=request.user)
    task.done = not task.done
    task.save(update_fields=['done'])
    return redirect('garden:my_work')
