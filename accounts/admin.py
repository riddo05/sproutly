from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from django.contrib.auth.models import User

from .emails import send_verification_email
from .models import DeletionRequest, Profile, UserSettings


class ProfileInline(admin.StackedInline):
    model = Profile
    can_delete = False


class UserSettingsInline(admin.StackedInline):
    model = UserSettings
    can_delete = False
    classes = ('collapse',)


admin.site.unregister(User)


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    list_display = ('username', 'email', 'is_active', 'is_staff', 'date_joined', 'last_login')
    list_filter = ('is_active', 'is_staff', 'is_superuser')
    list_editable = ('is_active',)
    inlines = (ProfileInline, UserSettingsInline)
    actions = ('activate_users', 'resend_verification_emails')

    @admin.action(description='Activate / mark selected users verified')
    def activate_users(self, request, queryset):
        count = queryset.update(is_active=True)
        self.message_user(request, f"Activated {count} user(s).")

    @admin.action(description='Send verification email to selected unverified users')
    def resend_verification_emails(self, request, queryset):
        sent = 0
        for u in queryset.filter(is_active=False):
            if u.email:
                try:
                    send_verification_email(request, u)
                    sent += 1
                except Exception:
                    pass
        self.message_user(request, f"Sent verification email to {sent} user(s).")


@admin.register(Profile)
class ProfileAdmin(admin.ModelAdmin):
    list_display = ('user', 'display_name', 'study_track', 'daily_study_goal_minutes', 'created_at')
    search_fields = ('user__username', 'display_name', 'study_track')


@admin.register(UserSettings)
class UserSettingsAdmin(admin.ModelAdmin):
    list_display = ('user', 'focus_minutes_default', 'break_minutes_default', 'compact_dashboard', 'updated_at')


@admin.register(DeletionRequest)
class DeletionRequestAdmin(admin.ModelAdmin):
    list_display = ('email', 'status', 'created_at')
    list_filter = ('status',)
