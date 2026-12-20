import os
from datetime import timedelta
from unittest.mock import patch

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from .ai import ask_bleep
from .models import Exam, StudyEvent, Subject, Task, TeachAttempt, Topic
from .services import (
    calculateGarden,
    exam_readiness,
    freshness,
    garden_state,
    last_check_score,
    priority,
    record_event,
    stage,
    topic_readiness,
)


class GardenModelsAndSeedTests(TestCase):
    """Verify garden models, admin registration, and the seed command."""

    def test_admin_registration(self):
        for model in (Subject, Topic, Task, TeachAttempt, Exam, StudyEvent):
            self.assertIn(model, admin.site._registry)

    def test_seed_command_creates_sample_data(self):
        call_command('seed')
        User = get_user_model()
        student = User.objects.get(username='student_sam')
        self.assertEqual(student.profile.study_track, 'Grade 10')
        self.assertEqual(Subject.objects.filter(user=student).count(), 5)
        self.assertEqual(Topic.objects.filter(subject__user=student).count(), 15)
        self.assertEqual(Exam.objects.filter(user=student).count(), 2)
        self.assertEqual(Task.objects.filter(user=student).count(), 4)
        overdue_count = Task.objects.filter(
            user=student,
            done=False,
            due_date__lt=timezone.localdate(),
        ).count()
        self.assertEqual(overdue_count, 1)
        self.assertGreater(StudyEvent.objects.filter(user=student).count(), 0)


class GardenPagesTests(TestCase):
    """Verify login protection, Subjects page, My Work page, and Home instructions."""

    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(
            username='gardener',
            email='gardener@example.com',
            password='StudyPass123!',
            is_active=True,
        )

    def test_pages_require_login(self):
        for url_name in ('garden:subjects', 'garden:my_work'):
            res = self.client.get(reverse(url_name))
            self.assertEqual(res.status_code, 302)
            self.assertIn(reverse('accounts:login'), res.url)

    def test_home_shows_how_to_use_box(self):
        res = self.client.get(reverse('workspace:home'))
        self.assertEqual(res.status_code, 200)
        self.assertContains(res, 'How to use Sproutly')

    def test_subjects_page_lists_and_adds_subject_and_topic(self):
        self.client.login(username='gardener', password='StudyPass123!')
        url = reverse('garden:subjects')

        # Add a subject
        res = self.client.post(url, {
            'action': 'add_subject',
            'name': 'Physics',
            'exam_date': '2026-12-30',
        })
        self.assertRedirects(res, url)
        subject = Subject.objects.get(user=self.user, name='Physics')

        # Add a topic to that subject
        res = self.client.post(url, {
            'action': 'add_topic',
            'subject': subject.pk,
            'name': 'Kinematics',
            'keywords': 'velocity, acceleration, displacement',
        })
        self.assertRedirects(res, url)

        page = self.client.get(url)
        self.assertContains(page, 'Physics')
        self.assertContains(page, 'Kinematics')
        self.assertContains(page, 'velocity, acceleration, displacement')

    def test_my_work_page_sorting_overdue_and_toggle(self):
        self.client.login(username='gardener', password='StudyPass123!')
        today = timezone.localdate()
        subject = Subject.objects.create(user=self.user, name='Chemistry')

        # Create tasks out of order: later task first, overdue task second
        Task.objects.create(
            user=self.user,
            subject=subject,
            title='Future Lab',
            due_date=today + timedelta(days=3),
            done=False,
        )
        overdue_task = Task.objects.create(
            user=self.user,
            subject=subject,
            title='Past Worksheet',
            due_date=today - timedelta(days=2),
            done=False,
        )

        url = reverse('garden:my_work')
        res = self.client.get(url)
        self.assertContains(res, 'OVERDUE')
        content = res.content.decode()
        self.assertLess(content.index('Past Worksheet'), content.index('Future Lab'))

        # Add a task via the form
        add_res = self.client.post(url, {
            'title': 'Read Chapter 4',
            'subject': subject.pk,
            'due_date': (today + timedelta(days=1)).isoformat(),
        })
        self.assertRedirects(add_res, url)
        self.assertTrue(Task.objects.filter(user=self.user, title='Read Chapter 4').exists())

        # Toggle overdue task to done -> OVERDUE label disappears
        toggle_res = self.client.post(reverse('garden:toggle_task', kwargs={'pk': overdue_task.pk}))
        self.assertRedirects(toggle_res, url)
        overdue_task.refresh_from_db()
        self.assertTrue(overdue_task.done)
        after_res = self.client.get(url)
        self.assertNotContains(after_res, 'OVERDUE')

    def test_garden_view_next_day_and_teach_pop(self):
        self.client.login(username='gardener', password='StudyPass123!')
        subject = Subject.objects.create(user=self.user, name='Biology')
        topic = Topic.objects.create(
            subject=subject,
            name='Photosynthesis',
            strength=2.0,
            last_reviewed=timezone.now() - timedelta(days=2),
        )
        Task.objects.create(
            user=self.user,
            subject=subject,
            title='Lab report',
            due_date=timezone.localdate() - timedelta(days=1),
            done=False,
        )

        # Seed a StudyEvent 2 days ago so freshness is ~exp(-1) -> wilting
        ev = record_event(self.user, 'focus', topic=topic, minutes=20)
        StudyEvent.objects.filter(pk=ev.pk).update(created_at=timezone.now() - timedelta(days=2))

        # Garden page renders with json_script data, Study Next button, freshness, stage, and overdue_count
        res = self.client.get(reverse('garden:garden'))
        self.assertEqual(res.status_code, 200)
        self.assertContains(res, 'garden-data')
        self.assertContains(res, 'Study Next')
        self.assertContains(res, 'Photosynthesis')
        subj_state = res.context['state']['subjects'][0]
        self.assertEqual(subj_state['overdue_count'], 1)
        self.assertIn('freshness', subj_state['topics'][0])
        self.assertIn('evidence', subj_state['topics'][0])
        self.assertEqual(subj_state['topics'][0]['topic_stage'], 'sprout')
        self.assertIn('Biology homework is overdue', res.context['state']['why'])

        # Priority formula includes +0.15 per overdue task and +0.3 if exam within 7 days
        expected_base = (1 - freshness(topic)) + 0.15
        self.assertAlmostEqual(priority(topic), expected_base, places=3)
        subject.exam_date = timezone.localdate() + timedelta(days=3)
        subject.save()
        self.assertAlmostEqual(priority(topic), expected_base + 0.3, places=3)

        # +1 day demo button ages topics and redirects to garden
        old_reviewed = topic.last_reviewed
        next_res = self.client.post(reverse('garden:next_day'))
        self.assertRedirects(next_res, reverse('garden:garden'))
        topic.refresh_from_db()
        self.assertLess(topic.last_reviewed, old_reviewed)

        # Teach page calls ask_bleep, saves TeachAttempt, updates topic, and sets pop_id
        topic.keywords = 'chloroplast, sunlight, glucose'
        topic.save()
        with patch.dict(os.environ, {'BLEEP_API_URL': '', 'ANTHROPIC_API_KEY': ''}):
            teach_res = self.client.post(reverse('garden:teach', kwargs={'topic_id': topic.pk}), {
                'topic_id': topic.pk,
                'student_text': 'Plants use chloroplast in leaves to make energy from light.',
            })
        self.assertEqual(teach_res.status_code, 200)
        self.assertContains(teach_res, 'Rules mode')
        self.assertContains(teach_res, 'AI can make mistakes - check important facts with your textbook or teacher.')
        self.assertContains(teach_res, 'sunlight')
        self.assertContains(teach_res, reverse('garden:garden'))
        self.assertEqual(TeachAttempt.objects.filter(topic=topic).count(), 1)
        self.assertEqual(StudyEvent.objects.filter(topic=topic, kind='check').count(), 1)
        self.assertEqual(self.client.session.get('pop_id'), topic.pk)

        # Garden page pops pop_id on visit
        after_garden = self.client.get(reverse('garden:garden'))
        self.assertEqual(after_garden.context['pop_id'], topic.pk)

    def test_ask_bleep_rules_mode_and_fallback(self):
        subject = Subject.objects.create(user=self.user, name='Biology')
        topic = Topic.objects.create(
            subject=subject,
            name='Photosynthesis',
            keywords='chloroplast, sunlight, glucose',
        )

        with patch.dict(os.environ, {'BLEEP_API_URL': '', 'ANTHROPIC_API_KEY': ''}):
            res = ask_bleep(topic, 'Plants absorb sunlight inside the chloroplast.')
        self.assertEqual(res['mode'], 'rules')
        self.assertGreater(res['score'], 0)
        self.assertEqual(res['missed'], ['glucose'])
        self.assertIn('glucose', res['reply'])
        self.assertIn('Plants absorb sunlight', res['reply'])

        # Falls back to rules mode if Live AI raises an error
        with patch.dict(os.environ, {'BLEEP_API_URL': '', 'ANTHROPIC_API_KEY': 'fake-key'}), \
             patch('garden.ai.urllib.request.urlopen', side_effect=OSError('network error')):
            fallback_res = ask_bleep(topic, 'Only sunlight is mentioned here.')
        self.assertEqual(fallback_res['mode'], 'rules')
        self.assertEqual(fallback_res['missed'], ['chloroplast', 'glucose'])

    def test_progress_page_metrics_and_weak_plants(self):
        self.client.login(username='gardener', password='StudyPass123!')
        subject = Subject.objects.create(user=self.user, name='History')
        fresh_topic = Topic.objects.create(
            subject=subject,
            name='Industrial Revolution',
            strength=10.0,
        )
        record_event(self.user, 'focus', topic=fresh_topic, minutes=15)
        wilting_topic = Topic.objects.create(
            subject=subject,
            name='WWI Causes',
            strength=1.0,
        )
        Task.objects.create(user=self.user, subject=subject, title='Task 1', done=True)
        Task.objects.create(user=self.user, subject=subject, title='Task 2', done=False)

        TeachAttempt.objects.create(topic=fresh_topic, text='a', score=60)
        TeachAttempt.objects.create(topic=fresh_topic, text='b', score=90)
        TeachAttempt.objects.create(topic=wilting_topic, text='c', score=50)

        res = self.client.get(reverse('garden:progress'))
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.context['tasks_done'], 1)
        self.assertEqual(res.context['tasks_total'], 2)
        self.assertEqual(res.context['teach_attempts_count'], 3)
        self.assertEqual(res.context['avg_best_score'], 70)  # (90 + 50) / 2
        self.assertContains(res, 'WWI Causes')
        self.assertNotContains(res, 'Industrial Revolution')

    def test_today_home_page_and_sample_footer_present(self):
        login_page = self.client.get(reverse('accounts:login'))
        self.assertContains(login_page, 'Sample data only')

        self.client.login(username='gardener', password='StudyPass123!')
        subject = Subject.objects.create(
            user=self.user,
            name='Maths',
            exam_date=timezone.localdate() + timedelta(days=3),
        )
        t1 = Topic.objects.create(
            subject=subject,
            name='Derivatives',
            strength=1.0,
            last_reviewed=timezone.now() - timedelta(days=4),
        )
        Topic.objects.create(
            subject=subject,
            name='Integrals',
            strength=1.0,
            last_reviewed=timezone.now() - timedelta(days=3),
        )
        Task.objects.create(
            user=self.user,
            subject=subject,
            title='Finish problem set',
            due_date=timezone.localdate() - timedelta(days=1),
            done=False,
        )
        Task.objects.create(user=self.user, subject=subject, title='Done task', done=True)
        record_event(self.user, 'focus', topic=t1, minutes=30)
        StudyEvent.objects.filter(topic=t1).update(created_at=timezone.now() - timedelta(days=4))

        home_res = self.client.get(reverse('workspace:home'))
        self.assertEqual(home_res.status_code, 200)
        self.assertEqual(len(home_res.context['today_items']), 3)
        self.assertEqual(home_res.context['week_minutes'], 25)
        self.assertEqual(home_res.context['tasks_done'], 1)
        self.assertEqual(home_res.context['tasks_total'], 2)
        self.assertContains(home_res, 'Finish problem set')
        self.assertContains(home_res, 'Your Study Garden')
        self.assertContains(home_res, 'Demo tools:')
        self.assertContains(home_res, '+1 day')
        self.assertContains(home_res, 'Sample data only')

    def test_focus_page_logs_event_and_redirects_to_teach_check(self):
        self.client.login(username='gardener', password='StudyPass123!')
        subject = Subject.objects.create(user=self.user, name='Biology')
        topic = Topic.objects.create(subject=subject, name='Mitosis', strength=2.0)

        get_res = self.client.get(reverse('garden:focus', kwargs={'topic_id': topic.pk}))
        self.assertEqual(get_res.status_code, 200)
        self.assertContains(get_res, 'visibilitychange')
        self.assertContains(get_res, 'Mitosis')

        post_res = self.client.post(reverse('garden:focus', kwargs={'topic_id': topic.pk}), {
            'topic_id': topic.pk,
            'focused_seconds': '125',
        })
        expected_url = reverse('garden:teach', kwargs={'topic_id': topic.pk}) + '?check=2min'
        self.assertRedirects(post_res, expected_url)

        event = StudyEvent.objects.get(user=self.user, topic=topic, kind='focus')
        self.assertEqual(event.minutes, 2)

    def test_record_event_and_readiness_maths(self):
        subject = Subject.objects.create(user=self.user, name='Physics')
        topic = Topic.objects.create(subject=subject, name='Optics', strength=2.0)
        empty_topic = Topic.objects.create(subject=subject, name='Waves', strength=2.0)

        # No events -> freshness 0, last_check_score None, topic_readiness 0
        self.assertEqual(freshness(topic), 0.0)
        self.assertIsNone(last_check_score(topic))
        self.assertEqual(topic_readiness(topic), 0.0)

        # Focus event gives freshness > 0, but never checked -> topic_readiness still 0
        record_event(self.user, 'focus', topic=topic, minutes=20)
        self.assertGreater(freshness(topic), 0.95)
        self.assertIsNone(last_check_score(topic))
        self.assertEqual(topic_readiness(topic), 0.0)

        # Recording a check event grows strength (from 2.48 -> 3.47) and sets last_check_score & topic_readiness
        event = record_event(self.user, 'check', topic=topic, score=60)
        self.assertEqual(event.kind, 'check')
        topic.refresh_from_db()
        self.assertAlmostEqual(topic.strength, 3.472, places=2)
        self.assertEqual(last_check_score(topic), 60)
        self.assertAlmostEqual(topic_readiness(topic), 0.60, places=2)

        # Shifting all events for this topic back by 3.472 days drops freshness to ~e^-1 (~0.368)
        StudyEvent.objects.filter(topic=topic).update(created_at=timezone.now() - timedelta(days=3.472))
        self.assertAlmostEqual(freshness(topic), 0.368, places=2)
        self.assertAlmostEqual(topic_readiness(topic), 0.60 * 0.368, places=2)

        # Exam readiness: 0 when no topics, average topic_readiness when topics exist
        exam = Exam.objects.create(
            user=self.user,
            subject=subject,
            name='Physics Midterm',
            date=timezone.localdate() + timedelta(days=6),
        )
        self.assertEqual(exam_readiness(exam), 0.0)
        exam.topics.add(topic, empty_topic)
        expected_exam_readiness = (topic_readiness(topic) + 0.0) / 2
        self.assertAlmostEqual(exam_readiness(exam), expected_exam_readiness, places=4)

    def test_api_readiness_and_tonight_ordering_and_minutes(self):
        # Unauthenticated requests return 401 JSON
        self.assertEqual(self.client.get('/api/readiness').status_code, 401)
        self.assertEqual(self.client.get('/api/tonight?minutes=60').status_code, 401)

        self.client.login(username='gardener', password='StudyPass123!')
        today = timezone.localdate()

        bio = Subject.objects.create(user=self.user, name='Biology')
        maths = Subject.objects.create(user=self.user, name='Maths')

        # Nearest exam (6 days): one checked topic, one never-checked topic
        t_checked = Topic.objects.create(subject=bio, name='Photosynthesis', strength=2.0)
        record_event(self.user, 'check', topic=t_checked, score=80)
        t_unchecked = Topic.objects.create(subject=bio, name='Cell Division', strength=2.0)

        # Next exam (12 days): one topic
        t_next_exam = Topic.objects.create(subject=maths, name='Quadratics', strength=2.0)

        bio_exam = Exam.objects.create(
            user=self.user, subject=bio, name="Friday's Biology mock", date=today + timedelta(days=6)
        )
        bio_exam.topics.add(t_checked, t_unchecked)

        maths_exam = Exam.objects.create(
            user=self.user, subject=maths, name='Maths Midterm', date=today + timedelta(days=12)
        )
        maths_exam.topics.add(t_next_exam)

        # Overdue task (20 min)
        Task.objects.create(
            user=self.user,
            subject=bio,
            title='Lab worksheet',
            due_date=today - timedelta(days=1),
            done=False,
        )

        # 1) /api/readiness
        readiness_res = self.client.get('/api/readiness')
        self.assertEqual(readiness_res.status_code, 200)
        exams_data = readiness_res.json()['exams']
        self.assertEqual(len(exams_data), 2)
        self.assertEqual(exams_data[0]['name'], "Friday's Biology mock")
        self.assertEqual(exams_data[0]['days_left'], 6)
        topics_by_name = {t['name']: t for t in exams_data[0]['topics']}
        self.assertTrue(topics_by_name['Photosynthesis']['checked'])
        self.assertFalse(topics_by_name['Cell Division']['checked'])

        # 2) /api/tonight?minutes=30 -> only the 20-min overdue task fits (20 + 30 > 30)
        res_30 = self.client.get('/api/tonight?minutes=30')
        self.assertEqual(res_30.status_code, 200)
        data_30 = res_30.json()
        self.assertEqual(data_30['minutes'], 30)
        self.assertEqual([i['title'] for i in data_30['items']], ['Lab worksheet'])

        # 3) /api/tonight?minutes=60 -> task (20) + never-checked nearest-exam topic (30) = 50 <= 60
        res_60 = self.client.get('/api/tonight?minutes=60')
        data_60 = res_60.json()
        self.assertEqual(
            [i['title'] for i in data_60['items']],
            ['Lab worksheet', 'Cell Division'],
        )
        self.assertIn('Not checked yet', data_60['items'][1]['reason'])

        # 4) /api/tonight?minutes=90 -> task (20) + Cell Division (30) + Photosynthesis (30) = 80 <= 90
        res_90 = self.client.get('/api/tonight?minutes=90')
        data_90 = res_90.json()
        self.assertEqual(
            [i['title'] for i in data_90['items']],
            ['Lab worksheet', 'Cell Division', 'Photosynthesis'],
        )
        self.assertLessEqual(sum(i['minutes'] for i in data_90['items']), 90)
        self.assertLessEqual(len(data_90['items']), 4)

    def test_stage_progression_focus_cap_and_api_garden(self):
        self.client.login(username='gardener', password='StudyPass123!')
        subject = Subject.objects.create(user=self.user, name='Chemistry')
        topic = Topic.objects.create(subject=subject, name='Acids & Bases', strength=2.0)

        # 1) seed (no events)
        self.assertEqual(stage(topic), 'seed')

        # 2) sprout (has a focus event) + focus cap at 25 min/topic/day
        ev1 = record_event(self.user, 'focus', topic=topic, minutes=20)
        ev2 = record_event(self.user, 'focus', topic=topic, minutes=15)
        self.assertEqual(ev1.minutes, 20)
        self.assertEqual(ev2.minutes, 5)  # capped at 25 total today
        self.assertEqual(stage(topic), 'sprout')

        # 3) leafy (check score >= 50)
        record_event(self.user, 'check', topic=topic, score=55)
        self.assertEqual(stage(topic), 'leafy')

        # 4) bloom (latest check >= 80 and freshness > 0.6)
        c1 = record_event(self.user, 'check', topic=topic, score=85)
        self.assertEqual(stage(topic), 'bloom')

        # 5) fruit (two checks >= 70 on different days, at least 3 days apart)
        StudyEvent.objects.filter(pk=c1.pk).update(created_at=timezone.now() - timedelta(days=4))
        record_event(self.user, 'check', topic=topic, score=75)
        self.assertEqual(stage(topic), 'fruit')

        # /api/garden exposes stage, evidence, days_tended, and journal
        res = self.client.get('/api/garden/')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        topic_payload = data['subjects'][0]['topics'][0]
        self.assertEqual(topic_payload['topic_stage'], 'fruit')
        self.assertIn(topic_payload['stage'], ('seed', 'sprout', 'young', 'blooming', 'tree'))
        self.assertIn('bearing fruit', topic_payload['evidence'])
        self.assertIn('breakdown', data['subjects'][0])
        self.assertEqual(len(data['days_tended']), 7)
        self.assertTrue(any(j['kind'] == 'first_fruit' for j in data['journal']))

    def test_api_ranking_daily_weekly_all_time(self):
        self.assertEqual(self.client.get('/api/ranking/').status_code, 401)

        User = get_user_model()
        peer = User.objects.create_user(
            username='peer_alex',
            email='alex@example.com',
            password='StudyPass123!',
            is_active=True,
        )
        subj_me = Subject.objects.create(user=self.user, name='Biology')
        topic_me = Topic.objects.create(subject=subj_me, name='Cells')
        subj_peer = Subject.objects.create(user=peer, name='Maths')
        topic_peer = Topic.objects.create(subject=subj_peer, name='Algebra')
        topic_peer2 = Topic.objects.create(subject=subj_peer, name='Geometry')

        # Today: gardener logs 20m, peer logs 10m
        record_event(self.user, 'focus', topic=topic_me, minutes=20)
        record_event(peer, 'focus', topic=topic_peer, minutes=10)

        # 4 days ago (this week, not today): peer logs 25m on another topic
        ev_week = record_event(peer, 'focus', topic=topic_peer2, minutes=25)
        StudyEvent.objects.filter(pk=ev_week.pk).update(created_at=timezone.now() - timedelta(days=4))

        # 20 days ago (all time, not this week): gardener logs 25m
        topic_me2 = Topic.objects.create(subject=subj_me, name='Genetics')
        ev_old = record_event(self.user, 'focus', topic=topic_me2, minutes=25)
        StudyEvent.objects.filter(pk=ev_old.pk).update(created_at=timezone.now() - timedelta(days=20))

        self.client.login(username='gardener', password='StudyPass123!')

        # Daily: gardener (20m) > peer (10m)
        daily = self.client.get('/api/ranking/?period=daily').json()
        self.assertEqual(daily['entries'][0]['username'], 'gardener')
        self.assertEqual(daily['entries'][0]['minutes'], 20)
        self.assertEqual(daily['current_user_rank'], 1)

        # Weekly: peer (35m) > gardener (20m)
        weekly = self.client.get('/api/ranking/?period=weekly').json()
        self.assertEqual(weekly['entries'][0]['username'], 'peer_alex')
        self.assertEqual(weekly['entries'][0]['minutes'], 35)
        self.assertEqual(weekly['current_user_rank'], 2)

        # All time: gardener (45m) > peer (35m)
        all_time = self.client.get('/api/ranking/?period=all_time').json()
        self.assertEqual(all_time['entries'][0]['username'], 'gardener')
        self.assertEqual(all_time['entries'][0]['minutes'], 45)
        self.assertEqual(all_time['current_user_rank'], 1)

    def test_calculate_garden_deterministic_and_inputs(self):
        # 1. Identical inputs give identical output across 10 calls
        first = calculateGarden(45, [70, 85])
        for _ in range(10):
            self.assertEqual(calculateGarden(45, [70, 85]), first)

        # 2. Zero data gives a seed with health 0
        zero = calculateGarden(0, [])
        self.assertEqual(zero['stage'], 'seed')
        self.assertEqual(zero['health'], 0)

        # 3. Changing the Bleep score changes the result
        low_score = calculateGarden(45, [30])
        high_score = calculateGarden(45, [90])
        self.assertNotEqual(low_score['health'], high_score['health'])
        self.assertLess(low_score['health'], high_score['health'])

        # 4. Changing focus time changes the result
        low_focus = calculateGarden(10, [80])
        high_focus = calculateGarden(100, [80])
        self.assertNotEqual(low_focus['health'], high_focus['health'])
        self.assertLess(low_focus['health'], high_focus['health'])
        self.assertNotEqual(low_focus['stage'], high_focus['stage'])
