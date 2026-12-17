import math
from datetime import timedelta

from django.db.models import Sum
from django.urls import reverse
from django.utils import timezone

from .models import StudyEvent, Subject, Task, Topic


def record_event(user, topic, kind, task=None, minutes=0, score=None):
    """Save a StudyEvent and grow topic strength on teach/quiz scores."""
    event = StudyEvent.objects.create(
        user=user,
        topic=topic,
        task=task,
        kind=kind,
        minutes=minutes,
        score=score,
    )
    topic.last_reviewed = event.created_at
    if kind in ('teach', 'quiz') and score is not None:
        topic.strength = min(30, topic.strength * (1 + score / 60))
    topic.save(update_fields=['last_reviewed', 'strength'])
    return event


def freshness(topic):
    """Forgetting curve: fresh = e^(-days / strength) using the latest StudyEvent."""
    latest = topic.events.order_by('-created_at').first()
    last_time = latest.created_at if latest else topic.last_reviewed
    days = max(0.0, (timezone.now() - last_time).total_seconds() / 86400)
    return math.exp(-days / topic.strength)


def get_stage(fresh):
    """Map freshness (0..1) to one of the 5 plant stages."""
    if fresh > 0.8:
        return 'bloom'
    if fresh > 0.6:
        return 'healthy'
    if fresh > 0.4:
        return 'sprout'
    if fresh > 0.2:
        return 'wilting'
    return 'dead'


def priority(topic):
    """Study Next score for a topic. Plain maths, not AI."""
    today = timezone.localdate()
    f = freshness(topic)
    overdue = Task.objects.filter(
        user=topic.subject.user,
        subject=topic.subject,
        done=False,
        due_date__lt=today,
    ).count()
    exam_soon = bool(topic.subject.exam_date) and 0 <= (topic.subject.exam_date - today).days <= 7
    return (1 - f) + 0.15 * overdue + (0.3 if exam_soon else 0)


def garden_state(user):
    """Return the student's garden state calculated from real subjects, topics, and tasks."""
    today = timezone.localdate()
    subjects, total, count, best = [], 0, 0, None

    for s in Subject.objects.filter(user=user).prefetch_related('topics'):
        overdue_count = Task.objects.filter(
            user=user,
            subject=s,
            done=False,
            due_date__lt=today,
        ).count()
        days_to_exam = (s.exam_date - today).days if s.exam_date else None
        exam_soon = days_to_exam is not None and 0 <= days_to_exam <= 7
        topics = []

        for t in s.topics.all()[:5]:  # up to 5 plants fit per soil bed
            f = freshness(t)
            stage = get_stage(f)
            total += f
            count += 1
            item = {
                'id': t.id,
                'name': t.name,
                'freshness': round(f, 3),
                'fresh': round(f, 3),
                'stage': stage,
                'strength': round(t.strength, 2),
            }
            topics.append(item)
            p = priority(t)
            if best is None or p > best[0]:
                best = (p, item, s.name, overdue_count, exam_soon, days_to_exam)

        subjects.append({
            'name': s.name,
            'overdue_count': overdue_count,
            'late': overdue_count,
            'topics': topics,
        })

    nxt, why = None, 'Add a subject and a topic to plant your first seed.'
    if best:
        _, item, subj, overdue_count, exam_soon, days_to_exam = best
        nxt = {'id': item['id'], 'name': item['name'], 'subject': subj}
        pct = round(item['freshness'] * 100)
        reasons = [f"{item['stage'].capitalize()} at {pct}%"]
        if overdue_count:
            reasons.append(f"{subj} homework is overdue")
        if exam_soon:
            reasons.append(f"{subj} exam is in {days_to_exam} day(s)")
        why = f"{item['name']} ({subj}): " + " and ".join(reasons) + "."

    return {
        'subjects': subjects,
        'health': total / count if count else 1,
        'next': nxt,
        'why': why,
    }


def today_plan(user):
    """Build up to 3 ranked Today items (late tasks, <50% topics, 7-day exams) and weekly progress."""
    today = timezone.localdate()
    items = []

    # 1. Late tasks
    late_tasks = Task.objects.filter(
        user=user, done=False, due_date__lt=today
    ).select_related('subject')
    for task in late_tasks:
        days_late = (today - task.due_date).days
        subj_prefix = f"{task.subject.name}: " if task.subject else ""
        items.append({
            'score': 1.5 + 0.1 * days_late,
            'title': task.title,
            'reason': f"{subj_prefix}Overdue by {days_late} day(s)",
            'start_url': reverse('garden:my_work'),
        })

    # 2. Topics under 50% freshness
    for topic in Topic.objects.filter(subject__user=user).select_related('subject'):
        f = freshness(topic)
        if f < 0.5:
            pct = round(f * 100)
            items.append({
                'score': priority(topic),
                'title': topic.name,
                'reason': f"{topic.subject.name}: {pct}% fresh",
                'start_url': reverse('garden:teach', kwargs={'topic_id': topic.pk}),
            })

    # 3. Subjects with an exam within 7 days
    for subject in Subject.objects.filter(user=user, exam_date__isnull=False).prefetch_related('topics'):
        days_left = (subject.exam_date - today).days
        if 0 <= days_left <= 7:
            first_topic = subject.topics.first()
            start_url = (
                reverse('garden:teach', kwargs={'topic_id': first_topic.pk})
                if first_topic
                else reverse('garden:subjects')
            )
            when_text = "today" if days_left == 0 else f"in {days_left} day(s)"
            items.append({
                'score': 1.2 + (7 - days_left) * 0.05,
                'title': f"{subject.name} Exam Prep",
                'reason': f"Exam {when_text}",
                'start_url': start_url,
            })

    items.sort(key=lambda item: item['score'], reverse=True)

    week_start = today - timedelta(days=6)
    week_minutes = (
        StudyEvent.objects.filter(user=user, created_at__date__gte=week_start)
        .aggregate(total=Sum('minutes'))['total']
        or 0
    )
    tasks_qs = Task.objects.filter(user=user)
    tasks_done = tasks_qs.filter(done=True).count()
    tasks_total = tasks_qs.count()

    return {
        'items': items[:3],
        'week_minutes': week_minutes,
        'tasks_done': tasks_done,
        'tasks_total': tasks_total,
    }
