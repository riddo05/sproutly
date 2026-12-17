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
from .models import StudyEvent, Subject, Task, TeachAttempt, Topic
from .services import freshness, priority, record_event


class GardenModelsAndSeedTests(TestCase):
    """Verify garden models, admin registration, and the seed command."""

    def test_admin_registration(self):
        for model in (Subject, Topic, Task, TeachAttempt):
            self.assertIn(model, admin.site._registry)

    def test_seed_command_creates_sample_data(self):
        call_command('seed')
        User = get_user_model()
        student = User.objects.get(username='student_sam')
        self.assertEqual(Subject.objects.filter(user=student).count(), 3)
        self.assertEqual(Topic.objects.filter(subject__user=student).count(), 7)
        self.assertEqual(Task.objects.filter(user=student).count(), 4)
        overdue_count = Task.objects.filter(
            user=student,
            done=False,
            due_date__lt=timezone.localdate(),
        ).count()
        self.assertGreaterEqual(overdue_count, 1)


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

        # Garden page renders with json_script data, Study Next button, freshness, stage, and overdue_count
        res = self.client.get(reverse('garden:garden'))
        self.assertEqual(res.status_code, 200)
        self.assertContains(res, 'garden-data')
        self.assertContains(res, 'Study Next')
        self.assertContains(res, 'Photosynthesis')
        subj_state = res.context['state']['subjects'][0]
        self.assertEqual(subj_state['overdue_count'], 1)
        self.assertIn('freshness', subj_state['topics'][0])
        self.assertEqual(subj_state['topics'][0]['stage'], 'wilting')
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
        self.assertEqual(StudyEvent.objects.filter(topic=topic, kind='teach').count(), 1)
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

        with patch.dict(os.environ, {'ANTHROPIC_API_KEY': ''}):
            res = ask_bleep(topic, 'Plants absorb sunlight inside the chloroplast.')
        self.assertEqual(res['mode'], 'rules')
        self.assertGreater(res['score'], 0)
        self.assertEqual(res['missed'], ['glucose'])
        self.assertIn('glucose', res['reply'])
        self.assertIn('Plants absorb sunlight', res['reply'])

        # Falls back to rules mode if Live AI raises an error
        with patch.dict(os.environ, {'ANTHROPIC_API_KEY': 'fake-key'}), \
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
            last_reviewed=timezone.now(),
        )
        wilting_topic = Topic.objects.create(
            subject=subject,
            name='WWI Causes',
            strength=1.0,
            last_reviewed=timezone.now() - timedelta(days=5),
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
        record_event(self.user, t1, kind='focus', minutes=30)
        StudyEvent.objects.filter(topic=t1).update(created_at=timezone.now() - timedelta(days=4))

        home_res = self.client.get(reverse('workspace:home'))
        self.assertEqual(home_res.status_code, 200)
        self.assertEqual(len(home_res.context['today_items']), 3)
        self.assertEqual(home_res.context['week_minutes'], 30)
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

    def test_record_event_and_freshness_from_latest_event(self):
        subject = Subject.objects.create(user=self.user, name='Physics')
        topic = Topic.objects.create(
            subject=subject,
            name='Optics',
            strength=2.0,
            last_reviewed=timezone.now() - timedelta(days=10),
        )
        # Before any StudyEvent, freshness uses topic.last_reviewed (very low)
        self.assertLess(freshness(topic), 0.1)

        # Recording a teach event grows strength and resets freshness near 1.0
        event = record_event(self.user, topic, kind='teach', score=60)
        self.assertEqual(event.kind, 'teach')
        topic.refresh_from_db()
        self.assertAlmostEqual(topic.strength, 4.0, places=2)
        self.assertGreater(freshness(topic), 0.95)

        # Shifting the latest event back by 4 days drops freshness to ~e^-1 (~0.368)
        StudyEvent.objects.filter(pk=event.pk).update(created_at=timezone.now() - timedelta(days=4))
        self.assertAlmostEqual(freshness(topic), 0.368, places=2)
