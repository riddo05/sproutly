import os

from django.conf import settings
from django.contrib.auth.tokens import PasswordResetTokenGenerator
from django.core.mail import EmailMultiAlternatives
from django.template.loader import render_to_string
from django.urls import reverse
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode


def build_site_origin(request=None):
    """Resolve scheme://domain consistently across dev and production."""
    site_domain = os.getenv('SITE_DOMAIN', '').strip()
    if not site_domain and request is not None:
        site_domain = request.get_host()
    if not site_domain:
        site_domain = '127.0.0.1:8000'

    if 'USE_HTTPS' in os.environ:
        use_https = os.getenv('USE_HTTPS', 'False').lower() in ('true', '1', 't')
    elif request is not None:
        use_https = request.is_secure()
    else:
        use_https = not settings.DEBUG

    scheme = 'https' if use_https else 'http'
    return f"{scheme}://{site_domain}"


class EmailVerificationTokenGenerator(PasswordResetTokenGenerator):
    """Token generator for email verification that stays valid across logins."""

    def _make_hash_value(self, user, timestamp):
        return f"{user.pk}{user.email}{timestamp}"


email_verification_token = EmailVerificationTokenGenerator()


def build_verification_url(user, request=None):
    """Build an absolute verification link for the given user."""
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    token = email_verification_token.make_token(user)
    path = reverse('accounts:verify_email', kwargs={'uidb64': uid, 'token': token})
    return f"{build_site_origin(request)}{path}"


def send_verification_email(request, user):
    """Send an account activation email (plain text + HTML)."""
    verify_url = build_verification_url(user, request=request)
    context = {'user': user, 'verify_url': verify_url}
    subject = "Verify your Sproutly account"
    text_body = render_to_string('accounts/verification_email.txt', context)
    html_body = render_to_string('accounts/verification_email.html', context)

    from_email = getattr(settings, 'DEFAULT_FROM_EMAIL', 'Sproutly <noreply@sproutly.app>')
    msg = EmailMultiAlternatives(
        subject=subject,
        body=text_body,
        from_email=from_email,
        to=[user.email],
    )
    msg.attach_alternative(html_body, 'text/html')
    msg.send(fail_silently=False)


def send_account_deleted_email(email, username):
    """Send confirmation email after permanent account deletion."""
    if not email:
        return
    subject = "Your Sproutly account has been deleted"
    text_body = (
        f"Hello {username},\n\n"
        "Your Sproutly account and all associated subjects, tasks, study sessions, "
        "and profile data have been permanently deleted.\n\n"
        "— Sproutly"
    )
    from_email = getattr(settings, 'DEFAULT_FROM_EMAIL', 'Sproutly <noreply@sproutly.app>')
    msg = EmailMultiAlternatives(
        subject=subject,
        body=text_body,
        from_email=from_email,
        to=[email],
    )
    msg.send(fail_silently=False)
