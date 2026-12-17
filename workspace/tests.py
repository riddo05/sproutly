from django.contrib.auth.models import User
from django.test import TestCase
from django.urls import reverse

from .models import StudySession, StudyTask, Subject


class WorkspaceDashboardTests(TestCase):
    """Tests for Sproutly Smart Study Space dashboard, subjects, tasks, and focus sessions."""

    def setUp(self):
        self.user = User.objects.create_user(
            username='scholar',
            email='scholar@example.com',
            password='StudyPass123!',
            is_active=True,
        )

    def test_guest_home_and_signed_in_today_home(self):
        home_res = self.client.get(reverse('workspace:home'))
        self.assertEqual(home_res.status_code, 200)
        self.assertContains(home_res, 'Sproutly')
        self.assertContains(home_res, 'calm workspace for focused study')

        self.client.login(username='scholar', password='StudyPass123!')
        signed_in_res = self.client.get(reverse('workspace:home'))
        self.assertEqual(signed_in_res.status_code, 200)
        self.assertContains(signed_in_res, 'Today')
        self.assertContains(signed_in_res, 'Your Study Garden')
