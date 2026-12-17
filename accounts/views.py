import logging
import secrets
import time
from datetime import timedelta

from django.contrib import messages
from django.contrib.auth import login, logout as auth_logout
from django.contrib.auth.decorators import login_required
from django.contrib.auth.models import User
from django.core.cache import cache
from django.db import transaction
from django.shortcuts import redirect, render
from django.urls import reverse
from django.utils import timezone
from django.utils.encoding import force_str
from django.utils.http import urlsafe_base64_decode

from .emails import email_verification_token, send_account_deleted_email, send_verification_email
from .forms import EditProfileForm, SignupForm, UserSettingsForm
from .models import Profile, UserSettings

logger = logging.getLogger(__name__)

REAUTH_MAX_AGE_SECONDS = 600


def register(request):
    """Register a new user, send a verification email, and sign them in right away."""
    if request.user.is_authenticated:
        return redirect('workspace:home')

    if request.method == 'POST':
        form = SignupForm(request.POST)
        if form.is_valid():
            user = form.save()
            # Email verification is optional to sign in, so don't block signup if sending fails.
            email_sent = True
            try:
                send_verification_email(request, user)
            except Exception:
                email_sent = False
                logger.exception("Failed to send signup verification email to %s", user.email)

            login(request, user, backend='django.contrib.auth.backends.ModelBackend')
            if email_sent:
                messages.success(
                    request,
                    f"Welcome to Sproutly! A verification email was sent to {user.email}.",
                )
            else:
                messages.success(request, "Welcome to Sproutly! Your account is ready.")
            return redirect('workspace:home')
    else:
        form = SignupForm()
    return render(request, 'accounts/register.html', {'form': form})


def verify_email(request, uidb64, token):
    """Confirm email verification token, activate account, and sign in."""
    try:
        uid = force_str(urlsafe_base64_decode(uidb64))
        user = User.objects.get(pk=uid)
    except (TypeError, ValueError, OverflowError, User.DoesNotExist):
        user = None

    if user is not None and email_verification_token.check_token(user, token):
        if not user.is_active:
            user.is_active = True
            user.save(update_fields=['is_active'])

        Profile.objects.get_or_create(user=user)
        UserSettings.objects.get_or_create(user=user)
        email_already_verified = False
        try:
            from allauth.account.models import EmailAddress
            existing_email = EmailAddress.objects.filter(user=user, email__iexact=user.email).first()
            email_already_verified = bool(existing_email and existing_email.verified)
            EmailAddress.objects.update_or_create(
                user=user,
                email__iexact=user.email,
                defaults={'email': user.email, 'verified': True, 'primary': True},
            )
        except Exception:
            logger.debug("Could not sync allauth EmailAddress for %s", user.username, exc_info=True)

        request.session.pop('pending_verification_email', None)
        login(request, user, backend='django.contrib.auth.backends.ModelBackend')
        if email_already_verified:
            messages.info(request, 'Your email is already verified.')
        else:
            messages.success(request, 'Email verified! Welcome to Sproutly.')
        return redirect('workspace:home')

    messages.error(request, 'The email verification link is invalid or has expired.')
    return redirect('accounts:resend_verification')


def resend_verification(request):
    """Resend an account verification link with a 60s per-email cooldown."""
    if request.user.is_authenticated:
        return redirect('workspace:home')

    initial_email = (
        request.GET.get('email', '').strip()
        or request.session.get('pending_verification_email', '')
    )

    if request.method == 'POST':
        email = request.POST.get('email', '').strip().lower()
        if not email:
            messages.error(request, 'Please enter your email address.')
            return render(request, 'accounts/resend_verification.html', {'email': ''})

        cooldown_key = f'sproutly_resend_cooldown_{email}'
        if cache.get(cooldown_key):
            messages.info(
                request,
                'A verification email was just sent. Please wait a minute before requesting another.',
            )
            return render(request, 'accounts/register_done.html', {'email': email})

        user = User.objects.filter(email__iexact=email).first()
        if user is not None:
            try:
                send_verification_email(request, user)
            except Exception:
                logger.exception("Failed to resend verification email to %s", email)
                messages.error(request, 'Could not send verification email right now. Please try again shortly.')
                return render(request, 'accounts/resend_verification.html', {'email': email})

        cache.set(cooldown_key, True, 60)
        messages.success(
            request,
            "If an unverified account exists for that email, a new verification link has been sent.",
        )
        return render(request, 'accounts/register_done.html', {'email': email})

    return render(request, 'accounts/resend_verification.html', {'email': initial_email})


def logout_view(request):
    """Log out user and clear session."""
    auth_logout(request)
    messages.info(request, 'You have been signed out.')
    return redirect('accounts:login')


@login_required
def profile(request):
    """Render student profile overview."""
    profile_obj, _ = Profile.objects.get_or_create(user=request.user)
    return render(request, 'accounts/profile.html', {
        'profile_user': request.user,
        'profile': profile_obj,
    })


@login_required
def edit_profile(request):
    """Edit student profile details and study target."""
    profile_obj, _ = Profile.objects.get_or_create(user=request.user)
    if request.method == 'POST':
        form = EditProfileForm(request.POST, instance=profile_obj, user=request.user)
        if form.is_valid():
            form.save()
            messages.success(request, 'Your profile has been updated.')
            return redirect('accounts:profile')
    else:
        form = EditProfileForm(instance=profile_obj, user=request.user)
    return render(request, 'accounts/edit_profile.html', {'form': form, 'profile': profile_obj})


@login_required
def settings_view(request):
    """Edit timer and notification preferences."""
    settings_obj, _ = UserSettings.objects.get_or_create(user=request.user)
    profile_obj, _ = Profile.objects.get_or_create(user=request.user)
    if request.method == 'POST':
        form = UserSettingsForm(request.POST, instance=settings_obj)
        if form.is_valid():
            form.save()
            messages.success(request, 'Your settings have been saved.')
            return redirect('accounts:settings')
    else:
        form = UserSettingsForm(instance=settings_obj)
    return render(request, 'accounts/settings.html', {
        'form': form,
        'profile': profile_obj,
        'settings_obj': settings_obj,
    })


@login_required
def delete_account(request):
    """Two-step verified account deletion from Settings."""
    user = request.user
    has_password = user.has_usable_password()

    if request.method == 'GET' and request.GET.get('start_google_reauth') == '1':
        request.session['delete_reauth_nonce'] = secrets.token_urlsafe(16)
        next_path = reverse('accounts:delete_account') + '?google_reauth=1'
        return redirect(f"/accounts/google/login/?process=login&next={next_path}")

    if request.method == 'GET' and request.GET.get('google_reauth') == '1':
        nonce = request.session.pop('delete_reauth_nonce', None)
        if nonce and user.last_login and (timezone.now() - user.last_login) <= timedelta(minutes=2):
            request.session['reauth_for_delete_at'] = time.time()
            return redirect('accounts:delete_account')

    reauth_at = request.session.get('reauth_for_delete_at')
    reauth_valid = bool(reauth_at and (time.time() - float(reauth_at)) <= REAUTH_MAX_AGE_SECONDS)
    error_message = None

    if request.method == 'POST':
        action = request.POST.get('action', '')
        if action == 'verify_password':
            password = request.POST.get('password', '')
            if has_password and user.check_password(password):
                request.session['reauth_for_delete_at'] = time.time()
                reauth_valid = True
            else:
                error_message = 'Incorrect password. Please try again.'
        elif action == 'confirm_delete':
            if not reauth_valid:
                error_message = 'Please re-authenticate before confirming account deletion.'
            else:
                email, username = user.email, user.username
                with transaction.atomic():
                    user.delete()
                if email:
                    try:
                        send_account_deleted_email(email, username)
                    except Exception:
                        logger.exception("Failed to send deletion confirmation to %s", email)
                auth_logout(request)
                messages.info(request, 'Your Sproutly account has been permanently deleted.')
                return redirect('accounts:login')

    return render(request, 'accounts/delete_account.html', {
        'step': 'confirm' if reauth_valid else 'reauth',
        'has_password': has_password,
        'error_message': error_message,
    })
