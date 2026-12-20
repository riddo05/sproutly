import math
from datetime import timedelta

from django.db.models import Count, Q, Sum
from django.urls import reverse
from django.utils import timezone

from .models import Exam, StudyEvent, Subject, Task, Topic


TEACH_GARDEN_CONFIG = {
    'weekly_focus_target': 120,
    'recency_weights': [1.0, 0.85, 0.7, 0.55, 0.4],  # most recent first, up to 5 Bleep scores
    'weights': {'focus': 0.45, 'teaching': 0.55},
    'input_floor': 0.05,
    'stage_thresholds': [
        (100, 'tree'),
        (50, 'blooming'),
        (20, 'young'),
        (5, 'sprout'),
        (0, 'seed'),
    ],
    'condition_thresholds': [
        (80, 'lush'),
        (55, 'healthy'),
        (30, 'drooping'),
        (0, 'wilting'),
    ],
}


def calculateGarden(focusMinutes, bleepScores, config=TEACH_GARDEN_CONFIG):
    """Pure deterministic function: calculateGarden(focusMinutes, bleepScores) -> {health, stage, ...}.

    No hidden state, no randomness, no clock reads. Identical inputs always yield identical output.
    """
    focus_min = max(0.0, float(focusMinutes or 0.0))
    raw_scores = [max(0.0, min(100.0, float(s))) for s in (bleepScores or []) if s is not None]

    if focus_min == 0.0 and not raw_scores:
        return {
            'health': 0,
            'stage': 'seed',
            'condition': 'wilting',
            'focusMinutes': 0,
            'bleepScores': [],
            'avgScore': 0,
            'sizePoints': 0.0,
            'breakdown': 'Focus 0 min (0%) · Bleep 0% → Health 0 (seed)',
        }

    target = max(1.0, float(config['weekly_focus_target']))
    floor_val = float(config['input_floor'])

    f_raw = min(focus_min / target, 1.0)

    recent_newest = list(reversed(raw_scores[-5:]))
    if recent_newest:
        weights = config['recency_weights'][:len(recent_newest)]
        u_raw = sum((s / 100.0) * w for s, w in zip(recent_newest, weights)) / sum(weights)
    else:
        u_raw = 0.0

    f_eff = max(floor_val, f_raw)
    u_eff = max(floor_val, u_raw)

    w = config['weights']
    health_int = max(0, min(100, round(100.0 * (f_eff ** w['focus']) * (u_eff ** w['teaching']))))

    # Deterministic stage from focusMinutes and bleepScores
    size_points = round(focus_min + sum(20.0 * (s / 100.0) for s in raw_scores), 1)
    plant_stage = 'seed'
    for threshold, label in config['stage_thresholds']:
        if size_points >= threshold:
            plant_stage = label
            break

    condition = 'wilting'
    for threshold, label in config['condition_thresholds']:
        if health_int >= threshold:
            condition = label
            break

    focus_pct = round(f_raw * 100)
    avg_score = round(u_raw * 100)
    focus_int = round(focus_min)
    breakdown = f'Focus {focus_int} min ({focus_pct}%) · Bleep {avg_score}% → Health {health_int} ({plant_stage})'

    return {
        'health': health_int,
        'stage': plant_stage,
        'condition': condition,
        'focusMinutes': focus_int,
        'bleepScores': [round(s) for s in raw_scores],
        'avgScore': avg_score,
        'sizePoints': size_points,
        'breakdown': breakdown,
    }


def _subject_garden_metrics(topics):
    """Gather real StudyEvent focus minutes and Bleep check scores for a subject and run calculateGarden."""
    focus_minutes = 0
    bleep_scores = []

    timeline = []
    for t in topics:
        for ev in topic_events(t):
            timeline.append(ev)
    timeline.sort(key=lambda ev: ev.created_at)

    for ev in timeline:
        if ev.kind == 'focus' and ev.minutes > 0:
            focus_minutes += ev.minutes
        elif ev.kind == 'check' and ev.score is not None:
            bleep_scores.append(ev.score)

    return calculateGarden(focus_minutes, bleep_scores)


def record_event(user, kind, topic=None, task=None, minutes=0, score=None):
    """Save a StudyEvent and grow topic.strength from focus time and check scores."""
    if kind == 'focus' and topic is not None and minutes > 0:
        today = timezone.localdate()
        used_today = (
            StudyEvent.objects.filter(
                user=user,
                topic=topic,
                kind='focus',
                created_at__date=today,
            ).aggregate(total=Sum('minutes'))['total']
            or 0
        )
        minutes = max(0, min(minutes, 25 - used_today))

    event = StudyEvent.objects.create(
        user=user,
        kind=kind,
        topic=topic,
        task=task,
        minutes=minutes,
        score=score,
    )
    if topic is not None:
        topic.last_reviewed = event.created_at
        if kind == 'focus' and minutes > 0:
            # Plants grow steadily with focus time logged
            topic.strength = min(14, topic.strength + (minutes / 25.0) * 0.6)
        elif kind == 'check' and score is not None:
            topic.strength = min(14, topic.strength * (1 + score / 150))
        topic.save(update_fields=['last_reviewed', 'strength'])
    return event


def topic_events(topic):
    """Return the topic's events, oldest first.

    Free when the caller loaded them with ``prefetch_related('events')``, one
    query otherwise. The sort happens in Python on purpose: calling
    ``.order_by()`` / ``.filter()`` on the related manager bypasses the prefetch
    cache and runs a fresh query per topic, which is what made the dashboard
    cost 200+ queries.
    """
    return sorted(topic.events.all(), key=lambda ev: (ev.created_at, ev.pk))


def freshness(topic, events=None):
    """Forgetting curve: exp(-days_since_last_event / strength). No events -> 0."""
    if events is None:
        events = topic_events(topic)
    if not events:
        return 0.0
    days = max(0.0, (timezone.now() - events[-1].created_at).total_seconds() / 86400)
    return math.exp(-days / topic.strength)


def last_check_score(topic, events=None):
    """Return the score of the most recent 'check' event for this topic, else None."""
    if events is None:
        events = topic_events(topic)
    for ev in reversed(events):
        if ev.kind == 'check' and ev.score is not None:
            return ev.score
    return None


def topic_readiness(topic, events=None):
    """Readiness (0..1): 0 if never checked, else (last_check_score / 100) * freshness."""
    if events is None:
        events = topic_events(topic)
    score = last_check_score(topic, events)
    if score is None:
        return 0.0
    return (score / 100.0) * freshness(topic, events)


def exam_readiness(exam):
    """Average topic_readiness across all topics in the exam (0 if none)."""
    topics = list(exam.topics.all())
    if not topics:
        return 0.0
    return sum(topic_readiness(t) for t in topics) / len(topics)


def stage(topic, events=None, f=None):
    """Compute garden stage strictly from StudyEvent data (no stored game state).

    seed (no events) -> sprout (has focus event) -> leafy (check >= 50)
    -> bloom (latest check >= 80 and freshness > 0.6)
    -> fruit (two checks >= 70 on different days, at least 3 days apart).
    """
    if events is None:
        events = topic_events(topic)
    if not events:
        return 'seed'

    qualifying_checks = [
        ev for ev in events
        if ev.kind == 'check' and ev.score is not None and ev.score >= 70
    ]
    if len(qualifying_checks) >= 2:
        first_day = timezone.localtime(qualifying_checks[0].created_at).date()
        for ev in qualifying_checks[1:]:
            ev_day = timezone.localtime(ev.created_at).date()
            if (ev_day - first_day).days >= 3:
                return 'fruit'

    checks = [ev for ev in events if ev.kind == 'check' and ev.score is not None]
    latest_check = checks[-1] if checks else None
    if f is None:
        f = freshness(topic, events)

    if latest_check and latest_check.score >= 80 and f > 0.6:
        return 'bloom'

    if any(ev.score >= 50 for ev in checks):
        return 'leafy'

    if any(ev.kind == 'focus' for ev in events):
        return 'sprout'

    return 'seed'


def _days_ago_label(dt):
    days = max(0, (timezone.now() - dt).days)
    if days == 0:
        return 'today'
    if days == 1:
        return '1 day ago'
    return f'{days} days ago'


def topic_evidence(topic, events=None, st=None, f=None):
    """Build a one-sentence evidence string from real StudyEvent numbers."""
    if events is None:
        events = topic_events(topic)
    if f is None:
        f = freshness(topic, events)
    if st is None:
        st = stage(topic, events, f)
    checks = [ev for ev in events if ev.kind == 'check' and ev.score is not None]
    latest_check = checks[-1] if checks else None
    pct = round(f * 100)

    if st == 'seed':
        return 'No study events yet; complete a focus session to sprout this plant.'
    if st == 'sprout':
        focus_events = [ev for ev in events if ev.kind == 'focus']
        last_focus = focus_events[-1] if focus_events else events[-1]
        return f'Focused {_days_ago_label(last_focus.created_at)}; score 50%+ on a check to grow leaves.'
    if st == 'leafy':
        score = latest_check.score if latest_check else 0
        when = _days_ago_label(latest_check.created_at) if latest_check else 'recently'
        if score >= 80 and f <= 0.6:
            return f'Last check {score}% ({when}, {pct}% fresh); review again to pass 60% freshness and bloom.'
        return f'Last check {score}% ({when}); score 80%+ while above 60% fresh to bloom.'
    if st == 'bloom':
        score = latest_check.score if latest_check else 0
        when = _days_ago_label(latest_check.created_at) if latest_check else 'recently'
        return f'Last check {score}% ({when}, {pct}% fresh); score 70%+ again at least 3 days later for fruit.'

    # fruit
    qualifying = [ev for ev in checks if ev.score >= 70]
    span = (
        timezone.localtime(qualifying[-1].created_at).date()
        - timezone.localtime(qualifying[0].created_at).date()
    ).days if len(qualifying) >= 2 else 3
    score = latest_check.score if latest_check else 70
    when = _days_ago_label(latest_check.created_at) if latest_check else 'recently'
    return f'Last check {score}% ({when}, {pct}% fresh); bearing fruit from 70%+ checks {span} days apart.'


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


def _overdue_by_subject(user, today):
    """{subject_id: overdue task count} in one grouped query."""
    rows = (
        Task.objects.filter(user=user, done=False, due_date__lt=today, subject__isnull=False)
        .values('subject_id')
        .annotate(n=Count('id'))
        .order_by()
    )
    return {row['subject_id']: row['n'] for row in rows}


def priority(topic, f=None, overdue=None, events=None):
    """Study Next score for a topic. Plain maths, not AI.

    Pass ``f`` / ``overdue`` when the caller already has them (garden_state does)
    to avoid a freshness lookup and a Task COUNT query per topic.
    """
    today = timezone.localdate()
    subject = topic.subject
    if f is None:
        f = freshness(topic, events)
    if overdue is None:
        overdue = Task.objects.filter(
            user_id=subject.user_id,
            subject=subject,
            done=False,
            due_date__lt=today,
        ).count()
    exam_soon = bool(subject.exam_date) and 0 <= (subject.exam_date - today).days <= 7
    return (1 - f) + 0.15 * overdue + (0.3 if exam_soon else 0)


def _garden_journal(user, today, topics=None):
    """Build real milestone entries from StudyEvent and Task history (no stored game state)."""
    entries = []
    if topics is None:
        topics = Topic.objects.filter(subject__user=user).select_related('subject').prefetch_related('events')

    first_fruit = None
    comebacks = []

    for t in topics:
        events = topic_events(t)
        if not events:
            continue

        # 1. First fruit milestone
        checks_70 = [
            ev for ev in events
            if ev.kind == 'check' and ev.score is not None and ev.score >= 70
        ]
        if len(checks_70) >= 2:
            d0 = timezone.localtime(checks_70[0].created_at).date()
            for ev in checks_70[1:]:
                d1 = timezone.localtime(ev.created_at).date()
                if (d1 - d0).days >= 3:
                    if first_fruit is None or ev.created_at < first_fruit['ts']:
                        first_fruit = {
                            'ts': ev.created_at,
                            'kind': 'first_fruit',
                            'title': 'First fruit',
                            'detail': f'{t.name} ({t.subject.name}) reached fruit stage.',
                            'date': d1.isoformat(),
                        }
                    break

        # 2. Comeback from under 30% freshness to over 70%
        prev_ev = None
        for ev in events:
            if prev_ev is not None:
                gap_days = (ev.created_at - prev_ev.created_at).total_seconds() / 86400
                prior_fresh = math.exp(-gap_days / max(0.5, t.strength))
                if prior_fresh < 0.30 and (ev.kind == 'focus' or (ev.kind == 'check' and (ev.score or 0) >= 70)):
                    now_f = freshness(t, events)
                    if now_f > 0.70 or (ev.kind == 'check' and (ev.score or 0) >= 70):
                        comebacks.append({
                            'ts': ev.created_at,
                            'kind': 'comeback',
                            'title': 'Garden comeback',
                            'detail': f'{t.name} ({t.subject.name}) bounced back from under 30% freshness.',
                            'date': timezone.localtime(ev.created_at).date().isoformat(),
                        })
                        break
            prev_ev = ev

    if first_fruit:
        entries.append({k: v for k, v in first_fruit.items() if k != 'ts'})
    for cb in sorted(comebacks, key=lambda x: x['ts'], reverse=True)[:3]:
        entries.append({k: v for k, v in cb.items() if k != 'ts'})

    # 3. Weed-free week
    overdue_now = Task.objects.filter(user=user, done=False, due_date__lt=today).exists()
    has_tasks = Task.objects.filter(user=user).exists()
    if has_tasks and not overdue_now:
        entries.append({
            'kind': 'weed_free_week',
            'title': 'Weed-free week',
            'detail': 'Zero overdue tasks in your garden right now.',
            'date': today.isoformat(),
        })

    return entries


def garden_state(user):
    """Return the student's garden state calculated from real subjects, topics, and tasks.

    Query budget is constant in the number of topics: subjects, topics, events,
    TeachAttempts, one grouped overdue count, the weekly strip and the journal checks.
    """
    from .models import TeachAttempt

    now = timezone.now()
    today = timezone.localdate()
    subjects, total_health, count, best = [], 0, 0, None

    subject_rows = list(Subject.objects.filter(user=user).prefetch_related('topics__events', 'topics__tasks'))
    overdue_map = _overdue_by_subject(user, today)
    all_topics = [t for s in subject_rows for t in s.topics.all()]
    topic_ids = [t.id for t in all_topics]

    attempts_by_topic = {}
    if topic_ids:
        for att in TeachAttempt.objects.filter(topic_id__in=topic_ids).order_by('created_at'):
            attempts_by_topic.setdefault(att.topic_id, []).append(att)

    for s in subject_rows:
        overdue_count = overdue_map.get(s.id, 0)
        days_to_exam = (s.exam_date - today).days if s.exam_date else None
        exam_soon = days_to_exam is not None and 0 <= days_to_exam <= 7
        subj_topics = list(s.topics.all()[:5])  # up to 5 plants fit per soil bed
        subj_metrics = _subject_garden_metrics(list(s.topics.all()))
        topics = []

        for t in subj_topics:
            events = topic_events(t)
            f_events = freshness(t, events)
            t_tasks = list(t.tasks.all())
            t_total = len(t_tasks)
            t_done = sum(1 for tk in t_tasks if tk.done)
            if t_total > 0:
                pct_val = round((t_done / t_total) * 100.0, 1)
                f = round(t_done / t_total, 3) if t_done > 0 else f_events
                if t_done == 0:
                    st = stage(t, events, f_events)
                elif pct_val < 35:
                    st = 'sprout'
                elif pct_val < 70:
                    st = 'leafy'
                elif t_done < t_total:
                    st = 'bloom'
                else:
                    st = 'fruit'
                ev_text = f"{t_done}/{t_total} tasks taught ({round(pct_val)}% grown)"
            else:
                f = f_events
                st = stage(t, events, f_events)
                ev_text = topic_evidence(t, events, st, f_events)
            t_focus = sum(ev.minutes for ev in events if ev.kind == 'focus' and ev.minutes > 0)
            t_scores = [ev.score for ev in events if ev.kind == 'check' and ev.score is not None]
            t_calc = calculateGarden(t_focus, t_scores)
            total_health += t_calc['health'] / 100.0
            count += 1
            item = {
                'id': t.id,
                'name': t.name,
                'freshness': round(f, 3),
                'fresh': round(f, 3),
                'growth_pct': round(f * 100, 1),
                'stage': t_calc['stage'],
                'topic_stage': st,
                'health': t_calc['health'],
                'sizePoints': t_calc['sizePoints'],
                'condition': t_calc['condition'],
                'focusMinutes': t_calc['focusMinutes'],
                'bleepScores': t_calc['bleepScores'],
                'breakdown': t_calc['breakdown'],
                'evidence': ev_text,
                'strength': round(t.strength, 2),
            }
            topics.append(item)
            p = priority(t, f=f, overdue=overdue_count)
            if best is None or p > best[0]:
                best = (p, item, s.name, overdue_count, exam_soon, days_to_exam)

        subjects.append({
            'id': s.id,
            'name': s.name,
            'overdue_count': overdue_count,
            'late': overdue_count,
            'health': subj_metrics['health'],
            'sizePoints': subj_metrics['sizePoints'],
            'stage': subj_metrics['stage'],
            'condition': subj_metrics['condition'],
            'focusMinutes': subj_metrics['focusMinutes'],
            'bleepScores': subj_metrics['bleepScores'],
            'breakdown': subj_metrics['breakdown'],
            'topics': topics,
        })

    overall_breakdown = subjects[0]['breakdown'] if len(subjects) == 1 else (
        f"Average Health {round((total_health / count) * 100) if count else 100} across {len(subjects)} subject(s)"
    )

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

    # Days tended this week (last 7 days including today)
    week_days = [today - timedelta(days=i) for i in range(6, -1, -1)]
    tended_dates = set(
        StudyEvent.objects.filter(user=user, created_at__date__gte=week_days[0])
        .values_list('created_at__date', flat=True)
    )
    days_tended = [
        {
            'date': d.isoformat(),
            'label': d.strftime('%a')[0],
            'tended': d in tended_dates,
        }
        for d in week_days
    ]

    return {
        'subjects': subjects,
        'health': total_health / count if count else 1,
        'breakdown': overall_breakdown,
        'next': nxt,
        'why': why,
        'days_tended': days_tended,
        'journal': _garden_journal(user, today, topics=all_topics),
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
            'start_url': '/work',
            'action_view': 'work',
            'topic_id': None,
        })

    # 2. Topics under 50% freshness
    overdue_map = _overdue_by_subject(user, today)
    for topic in Topic.objects.filter(subject__user=user).select_related('subject').prefetch_related('events'):
        f = freshness(topic)
        if f < 0.5:
            pct = round(f * 100)
            items.append({
                'score': priority(topic, f=f, overdue=overdue_map.get(topic.subject_id, 0)),
                'title': topic.name,
                'reason': f"{topic.subject.name}: {pct}% fresh",
                'start_url': f'/teach?topic={topic.pk}',
                'action_view': 'teach',
                'topic_id': topic.id,
            })

    # 3. Subjects with an exam within 7 days
    for subject in Subject.objects.filter(user=user, exam_date__isnull=False).prefetch_related('topics'):
        days_left = (subject.exam_date - today).days
        if 0 <= days_left <= 7:
            first_topic = subject.topics.first()
            start_url = (
                f'/teach?topic={first_topic.pk}'
                if first_topic
                else '/subjects'
            )
            when_text = "today" if days_left == 0 else f"in {days_left} day(s)"
            items.append({
                'score': 1.2 + (7 - days_left) * 0.05,
                'title': f"{subject.name} Exam Prep",
                'reason': f"Exam {when_text}",
                'start_url': start_url,
                'action_view': 'teach' if first_topic else 'subjects',
                'topic_id': first_topic.id if first_topic else None,
            })

    items.sort(key=lambda item: item['score'], reverse=True)

    return {'items': items[:3], **today_stats(user)}


def today_stats(user):
    """Weekly minutes and task totals (2 queries). Shared by the template and API dashboards."""
    today = timezone.localdate()
    week_start = today - timedelta(days=6)
    week_minutes = (
        StudyEvent.objects.filter(user=user, created_at__date__gte=week_start)
        .aggregate(total=Sum('minutes'))['total']
        or 0
    )
    counts = Task.objects.filter(user=user, topic__isnull=False).aggregate(
        total=Count('id'),
        done=Count('id', filter=Q(done=True)),
    )
    return {
        'week_minutes': week_minutes,
        'tasks_done': counts['done'],
        'tasks_total': counts['total'],
    }


def tonight_plan(user, minutes=60):
    """Build a capped study plan for tonight from overdue tasks and upcoming exam topics."""
    if minutes not in (30, 60, 90):
        minutes = 60

    today = timezone.localdate()
    candidates = []

    # 1. Overdue unfinished tasks first
    overdue_tasks = (
        Task.objects.filter(user=user, done=False, due_date__lt=today)
        .select_related('subject')
        .order_by('due_date', 'id')
    )
    for task in overdue_tasks:
        days_late = (today - task.due_date).days
        est_minutes = getattr(task, 'estimated_minutes', None) or 20
        subj_name = task.subject.name if task.subject else None
        reason = f"Overdue by {days_late} day(s)" + (f" ({subj_name})" if subj_name else "")
        candidates.append({
            'type': 'task',
            'id': task.id,
            'title': task.title,
            'subject': subj_name,
            'minutes': est_minutes,
            'reason': reason,
        })

    # 2 & 3. Topics of the nearest exam, then the next exam (never-checked first, then lowest readiness)
    seen_topic_ids = set()
    upcoming_exams = (
        Exam.objects.filter(user=user, date__gte=today)
        .select_related('subject')
        .prefetch_related('topics__events', 'topics__tasks')
        .order_by('date', 'id')
    )
    for exam in upcoming_exams:
        days_left = (exam.date - today).days
        exam_topics = []
        for topic in exam.topics.all():
            if topic.id in seen_topic_ids:
                continue
            events = topic_events(topic)
            score = last_check_score(topic, events)
            readiness = topic_readiness(topic, events)
            exam_topics.append((0 if score is None else 1, readiness, topic.id, topic, score))

        exam_topics.sort(key=lambda row: (row[0], row[1], row[2]))

        for _, readiness, topic_id, topic, score in exam_topics:
            seen_topic_ids.add(topic_id)
            when_str = "today" if days_left == 0 else f"{days_left} days"
            if score is None:
                reason = f"Not checked yet and on {exam.name} ({when_str})"
            else:
                reason = f"Readiness {round(readiness * 100)}% and on {exam.name} ({when_str})"
            candidates.append({
                'type': 'topic',
                'id': topic.id,
                'title': topic.name,
                'subject': exam.subject.name,
                'minutes': 30,  # 25 min focus + 5 min check
                'reason': reason,
            })

    # Fill items until minutes are used up (maximum 4 items)
    selected = []
    used_minutes = 0
    for item in candidates:
        if len(selected) >= 4:
            break
        if used_minutes + item['minutes'] <= minutes:
            selected.append(item)
            used_minutes += item['minutes']

    return {'minutes': minutes, 'items': selected}


def focus_leaderboard(current_user, period='weekly'):
    """Rank active students by total focus minutes for daily, weekly, or all_time."""
    from django.contrib.auth import get_user_model
    from django.db.models import Q

    if period not in ('daily', 'weekly', 'all_time'):
        period = 'weekly'

    today = timezone.localdate()
    event_filter = Q(garden_events__kind='focus')
    if period == 'daily':
        event_filter &= Q(garden_events__created_at__date=today)
    elif period == 'weekly':
        event_filter &= Q(garden_events__created_at__date__gte=today - timedelta(days=6))

    User = get_user_model()
    rows = (
        User.objects.filter(is_active=True)
        .select_related('profile')
        .annotate(total_minutes=Sum('garden_events__minutes', filter=event_filter))
    )

    ranked = []
    for u in rows:
        mins = u.total_minutes or 0
        profile = getattr(u, 'profile', None)
        label = (profile.display_name if profile and profile.display_name else u.username)
        ranked.append({
            'user_id': u.id,
            'username': u.username,
            'display_name': label,
            'minutes': mins,
            'is_current_user': u.id == current_user.id,
        })

    ranked.sort(key=lambda r: (-r['minutes'], r['username'].lower()))

    entries = []
    current_user_rank = None
    for idx, row in enumerate(ranked, start=1):
        entry = {
            'rank': idx,
            'display_name': row['display_name'],
            'username': row['username'],
            'minutes': row['minutes'],
            'is_current_user': row['is_current_user'],
        }
        if row['is_current_user']:
            current_user_rank = idx
        entries.append(entry)

    return {
        'period': period,
        'current_user_rank': current_user_rank,
        'entries': entries[:20],
    }
