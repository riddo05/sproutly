"""Query-budget guards.

The garden endpoints must cost the same number of SQL queries no matter how many
topics a student has. If someone reintroduces a per-topic query (an .order_by()
or .filter() on topic.events, a Task COUNT inside a loop...) these fail.
"""
from datetime import timedelta

from django.contrib.auth.models import User
from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from .models import Exam, Subject, Task, Topic
from .services import record_event

ENDPOINTS = [
    '/api/dashboard/',
    '/api/garden/',
    '/api/subjects/',
    '/api/progress/',
    '/api/readiness',
    '/api/tonight?minutes=60',
]


def seed_student(user, n_topics):
    today = timezone.localdate()
    subject = Subject.objects.create(user=user, name='Biology', exam_date=today + timedelta(days=3))
    Task.objects.create(user=user, subject=subject, title='Late', due_date=today - timedelta(days=2))
    topics = []
    for i in range(n_topics):
        topic = Topic.objects.create(subject=subject, name=f'Topic {i}', keywords='a,b')
        record_event(user, 'focus', topic=topic, minutes=10)
        record_event(user, 'check', topic=topic, score=60 + i % 40)
        topics.append(topic)
    exam = Exam.objects.create(user=user, subject=subject, name='Midterm', date=today + timedelta(days=3))
    exam.topics.set(topics)


class QueryBudgetTests(TestCase):
    def _queries(self, url):
        self.client.get(url)  # warm-up (session, content types)
        with CaptureQueriesContext(connection) as ctx:
            response = self.client.get(url)
        self.assertEqual(response.status_code, 200, url)
        return len(ctx)

    def test_query_count_is_constant_in_number_of_topics(self):
        small = User.objects.create_user('small', 's@example.com', 'pw12345678')
        large = User.objects.create_user('large', 'l@example.com', 'pw12345678')
        seed_student(small, 3)
        seed_student(large, 30)

        for url in ENDPOINTS:
            self.client.force_login(small)
            n_small = self._queries(url)
            self.client.force_login(large)
            n_large = self._queries(url)
            self.assertEqual(
                n_small, n_large,
                f'{url}: {n_small} queries for 3 topics but {n_large} for 30 (N+1 regression)',
            )
            self.assertLessEqual(n_large, 20, f'{url} used {n_large} queries')
