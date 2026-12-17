from django.contrib.auth.models import User
from django.core import mail
from django.test import TestCase
from django.urls import reverse
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode

from .emails import email_verification_token
from .models import Profile, UserSettings


class AccountsAuthTests(TestCase):
    """Verify Sproutly signup, email verification, email/username login, password reset, and deletion."""

    def setUp(self):
        self.user = User.objects.create_user(
            username='student1',
            email='student1@example.com',
            password='StudyPass123!',
            is_active=True,
        )
        Profile.objects.get_or_create(user=self.user)
        UserSettings.objects.get_or_create(user=self.user)

    def test_signup_and_email_verification(self):
        mail.outbox.clear()
        res = self.client.post(reverse('accounts:register'), {
            'username': 'newlearner',
            'email': 'newlearner@example.com',
            'password1': 'StudyPass123!',
            'password2': 'StudyPass123!',
            'agree_to_terms': 'on',
        })
        # User is active and logged in immediately, while verification email is still sent.
        self.assertRedirects(res, reverse('workspace:home'))
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn('Verify your Sproutly account', mail.outbox[0].subject)

        new_user = User.objects.get(username='newlearner')
        self.assertTrue(new_user.is_active)

        # User can log out and log back in before verifying email.
        self.client.logout()
        login_res = self.client.post(reverse('accounts:login'), {
            'username': 'newlearner@example.com',
            'password': 'StudyPass123!',
        })
        self.assertRedirects(login_res, reverse('workspace:home'))

        # Clicking the verification link still works cleanly even after logging in.
        uid = urlsafe_base64_encode(force_bytes(new_user.pk))
        token = email_verification_token.make_token(new_user)
        verify_res = self.client.get(reverse('accounts:verify_email', kwargs={'uidb64': uid, 'token': token}))
        self.assertRedirects(verify_res, reverse('workspace:home'))

    def test_email_login_and_password_reset(self):
        login_res = self.client.post(reverse('accounts:login'), {
            'username': 'student1@example.com',
            'password': 'StudyPass123!',
        })
        self.assertRedirects(login_res, reverse('workspace:home'))

        self.client.logout()
        mail.outbox.clear()
        reset_res = self.client.post(reverse('accounts:password_reset'), {
            'email': 'student1@example.com',
        })
        self.assertRedirects(reset_res, reverse('accounts:password_reset_done'))
        self.assertEqual(len(mail.outbox), 1)

    def test_settings_account_deletion(self):
        self.client.login(username='student1', password='StudyPass123!')
        url = reverse('accounts:delete_account')

        self.client.post(url, {'action': 'verify_password', 'password': 'StudyPass123!'})
        mail.outbox.clear()
        res = self.client.post(url, {'action': 'confirm_delete'})
        self.assertRedirects(res, reverse('accounts:login'), fetch_redirect_response=False)
        self.assertFalse(User.objects.filter(pk=self.user.pk).exists())
        self.assertEqual(len(mail.outbox), 1)
