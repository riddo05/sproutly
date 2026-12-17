import os

from django import forms
from django.conf import settings
from django.contrib.auth import authenticate
from django.contrib.auth.forms import AuthenticationForm, PasswordResetForm, UserCreationForm
from django.contrib.auth.models import User
from django.db.models import Q

from .models import Profile, UserSettings


class AllUsersPasswordResetForm(PasswordResetForm):
    """Send password reset links to active users (including OAuth users) with proper site origin."""

    def get_users(self, email):
        return User.objects.filter(email__iexact=email, is_active=True)

    def save(self, **kwargs):
        request = kwargs.get('request')
        site_domain = os.getenv('SITE_DOMAIN', '').strip()
        if not site_domain and request:
            site_domain = request.get_host()
        if not site_domain:
            site_domain = '127.0.0.1:8000'

        if 'USE_HTTPS' in os.environ:
            use_https = os.getenv('USE_HTTPS', 'False').lower() in ('true', '1', 't')
        elif request:
            use_https = request.is_secure()
        else:
            use_https = not settings.DEBUG

        kwargs['domain_override'] = site_domain
        kwargs['use_https'] = use_https
        return super().save(**kwargs)


class SignupForm(UserCreationForm):
    """New student registration form requiring a unique verified email."""

    email = forms.EmailField(required=True)
    agree_to_terms = forms.BooleanField(required=False, initial=True)

    class Meta:
        model = User
        fields = ['username', 'email', 'password1', 'password2']

    def clean_email(self):
        email = self.cleaned_data['email'].strip().lower()
        existing = User.objects.filter(email__iexact=email).first()
        if existing:
            if existing.is_active:
                raise forms.ValidationError("An account with this email address already exists.")
            raise forms.ValidationError(
                "This email is already registered and awaiting verification. Check your inbox or resend the link."
            )
        return email

    def save(self, commit=True):
        user = super().save(commit=False)
        user.email = self.cleaned_data['email']
        # Activate immediately so users do not have to verify email before using Sproutly.
        user.is_active = True
        if commit:
            user.save()
            Profile.objects.get_or_create(user=user)
            UserSettings.objects.get_or_create(user=user)
        return user


class SproutlyAuthenticationForm(AuthenticationForm):
    """Allow login with username or email and detect unverified accounts."""

    error_messages = {
        **AuthenticationForm.error_messages,
        'inactive': (
            "Your email address has not been verified yet. "
            "Please check your inbox for the verification link."
        ),
    }

    def __init__(self, request=None, *args, **kwargs):
        super().__init__(request=request, *args, **kwargs)
        self.unverified_email = None

    def clean(self):
        username = (self.cleaned_data.get('username') or '').strip()
        password = self.cleaned_data.get('password')

        if username and password:
            lookup_username = username
            if '@' in username:
                matched = User.objects.filter(email__iexact=username).order_by('-is_active').first()
                if matched:
                    lookup_username = matched.username

            self.user_cache = authenticate(
                self.request, username=lookup_username, password=password
            )
            if self.user_cache is None:
                candidates = User.objects.filter(
                    Q(username__iexact=username) | Q(email__iexact=username)
                )
                for candidate in candidates:
                    if not candidate.is_active and candidate.check_password(password):
                        self.unverified_email = candidate.email
                        raise forms.ValidationError(
                            self.error_messages['inactive'],
                            code='inactive',
                        )
                raise self.get_invalid_login_error()
            else:
                self.confirm_login_allowed(self.user_cache)

        return self.cleaned_data


class EditProfileForm(forms.ModelForm):
    """Edit profile details & daily study target."""

    email = forms.EmailField(
        required=False,
        widget=forms.EmailInput(attrs={'placeholder': 'you@university.edu', 'class': 'form-input'}),
    )

    class Meta:
        model = Profile
        fields = ['display_name', 'study_track', 'daily_study_goal_minutes', 'location', 'bio', 'avatar_url']
        widgets = {
            'display_name': forms.TextInput(attrs={'placeholder': 'Your name', 'class': 'form-input'}),
            'study_track': forms.TextInput(attrs={'placeholder': 'e.g. CS Major, MCAT, Finals', 'class': 'form-input'}),
            'daily_study_goal_minutes': forms.NumberInput(attrs={'min': 15, 'max': 720, 'step': 15, 'class': 'form-input'}),
            'location': forms.TextInput(attrs={'placeholder': 'City or Campus', 'class': 'form-input'}),
            'bio': forms.Textarea(attrs={'placeholder': 'Your current goals, focus areas, or study routine...', 'rows': 3, 'class': 'form-input'}),
            'avatar_url': forms.URLInput(attrs={'placeholder': 'https://example.com/avatar.jpg', 'class': 'form-input'}),
        }

    def __init__(self, *args, user=None, **kwargs):
        super().__init__(*args, **kwargs)
        self.user = user
        if user:
            self.fields['email'].initial = user.email

    def save(self, commit=True):
        profile = super().save(commit=commit)
        if self.user and 'email' in self.cleaned_data:
            new_email = self.cleaned_data['email'].strip().lower()
            if new_email and new_email != self.user.email:
                self.user.email = new_email
                if commit:
                    self.user.save(update_fields=['email'])
        return profile


class UserSettingsForm(forms.ModelForm):
    """Study timer and interface preference settings."""

    class Meta:
        model = UserSettings
        fields = [
            'focus_minutes_default',
            'break_minutes_default',
            'compact_dashboard',
            'email_notifications_enabled',
        ]
        widgets = {
            'focus_minutes_default': forms.NumberInput(attrs={'min': 5, 'max': 180, 'step': 5, 'class': 'form-input'}),
            'break_minutes_default': forms.NumberInput(attrs={'min': 1, 'max': 60, 'step': 1, 'class': 'form-input'}),
            'compact_dashboard': forms.CheckboxInput(attrs={'class': 'w-4 h-4 accent-[#2E5A44]'}),
            'email_notifications_enabled': forms.CheckboxInput(attrs={'class': 'w-4 h-4 accent-[#2E5A44]'}),
        }
