import os
from django.core.exceptions import ImproperlyConfigured
from pathlib import Path
from dotenv import load_dotenv
import dj_database_url

BASE_DIR = Path(__file__).resolve().parent.parent

load_dotenv(BASE_DIR / '.env')

DEBUG = os.getenv('DEBUG', 'True').lower() in ('true', '1', 't')

_DEFAULT_DEV_SECRET = 'django-insecure-sproutly-dev-change-in-production'
SECRET_KEY = os.getenv('SECRET_KEY', _DEFAULT_DEV_SECRET if DEBUG else '').strip()
if not DEBUG and (not SECRET_KEY or SECRET_KEY == _DEFAULT_DEV_SECRET):
    raise ImproperlyConfigured('Set a strong SECRET_KEY environment variable when DEBUG=False.')

ALLOWED_HOSTS = [
    h.strip() for h in os.getenv('ALLOWED_HOSTS', '127.0.0.1,localhost').split(',') if h.strip()
]

CSRF_TRUSTED_ORIGINS = [
    o.strip() for o in os.getenv('CSRF_TRUSTED_ORIGINS', '').split(',') if o.strip()
]

INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'django.contrib.sites',
    'allauth',
    'allauth.account',
    'allauth.socialaccount',
    'allauth.socialaccount.providers.google',
    'allauth.socialaccount.providers.github',
    'accounts',
    'workspace',
    'garden',
]

SITE_ID = 1

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
    'allauth.account.middleware.AccountMiddleware',
]

AUTHENTICATION_BACKENDS = [
    'django.contrib.auth.backends.ModelBackend',
    'allauth.account.auth_backends.AuthenticationBackend',
]

ROOT_URLCONF = 'sproutly.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [BASE_DIR / 'templates'],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'sproutly.wsgi.application'
ASGI_APPLICATION = 'sproutly.asgi.application'

TURSO_DATABASE_URL = os.getenv('TURSO_DATABASE_URL', '').strip()
TURSO_AUTH_TOKEN = os.getenv('TURSO_AUTH_TOKEN', '').strip()
DATABASE_URL = os.getenv('DATABASE_URL', '').strip()
if TURSO_DATABASE_URL:
    DATABASES = {
        'default': {
            'ENGINE': 'django_libsql',
            'NAME': TURSO_DATABASE_URL,
            'AUTH_TOKEN': TURSO_AUTH_TOKEN,
        }
    }
elif DATABASE_URL:
    DATABASES = {
        'default': dj_database_url.config(
            default=DATABASE_URL,
            conn_max_age=600,
            conn_health_checks=True,
        )
    }
else:
    DATABASES = {
        'default': {
            'ENGINE': 'django.db.backends.sqlite3',
            'NAME': BASE_DIR / 'db.sqlite3',
        }
    }

AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator'},
]

LANGUAGE_CODE = 'en-us'
TIME_ZONE = 'UTC'
USE_I18N = True
USE_TZ = True

STATIC_URL = '/static/'
STATICFILES_DIRS = [BASE_DIR / 'static']
STATIC_ROOT = BASE_DIR / 'staticfiles'

MEDIA_URL = '/media/'
MEDIA_ROOT = BASE_DIR / 'media'

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

CACHES = {
    'default': {
        'BACKEND': 'django.core.cache.backends.locmem.LocMemCache',
        'LOCATION': 'sproutly-default-cache',
        'TIMEOUT': 3600,
    }
}

# Authentication URLs
LOGIN_URL = '/signin'
LOGIN_REDIRECT_URL = '/today'
LOGOUT_REDIRECT_URL = '/welcome/'

# Email backend: Resend in prod when RESEND_API_KEY is present, console in local dev
RESEND_API_KEY = os.getenv('RESEND_API_KEY', '').strip()
if RESEND_API_KEY:
    EMAIL_BACKEND = 'sproutly.resend_backend.ResendEmailBackend'
else:
    EMAIL_BACKEND = 'django.core.mail.backends.console.EmailBackend'
DEFAULT_FROM_EMAIL = os.getenv('DEFAULT_FROM_EMAIL', 'Sproutly <noreply@sproutly.app>')

# Allauth & OAuth providers (Google + GitHub)
SOCIALACCOUNT_PROVIDERS = {
    'google': {
        'SCOPE': ['profile', 'email'],
        'AUTH_PARAMS': {'access_type': 'online'},
        'APPS': [
            {
                'client_id': os.getenv('GOOGLE_CLIENT_ID', ''),
                'secret': os.getenv('GOOGLE_CLIENT_SECRET', ''),
                'key': '',
            }
        ],
    },
    'github': {
        'SCOPE': ['read:user', 'user:email'],
        'APPS': [
            {
                'client_id': os.getenv('GITHUB_CLIENT_ID', ''),
                'secret': os.getenv('GITHUB_CLIENT_SECRET', ''),
                'key': '',
            }
        ],
    },
}

SOCIALACCOUNT_LOGIN_ON_GET = True
ACCOUNT_LOGIN_METHODS = {'username', 'email'}
ACCOUNT_SIGNUP_FIELDS = ['email*', 'username*']
ACCOUNT_EMAIL_VERIFICATION = 'optional'
SOCIALACCOUNT_EMAIL_VERIFICATION = 'none'

SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
USE_X_FORWARDED_HOST = True

# HTTPS & cookie hardening (driven by USE_HTTPS env var)
USE_HTTPS = os.getenv('USE_HTTPS', 'False').lower() in ('true', '1', 't')
if USE_HTTPS:
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    if not DEBUG:
        SECURE_SSL_REDIRECT = True
        SECURE_HSTS_SECONDS = 31536000
        SECURE_HSTS_INCLUDE_SUBDOMAINS = True
        SECURE_CONTENT_TYPE_NOSNIFF = True

# Structured logging so AI fallbacks & API warnings show up clearly
LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'formatters': {
        'simple': {
            'format': '[{levelname}] {name}: {message}',
            'style': '{',
        },
    },
    'handlers': {
        'console': {
            'class': 'logging.StreamHandler',
            'formatter': 'simple',
        },
    },
    'loggers': {
        'garden': {
            'handlers': ['console'],
            'level': 'INFO',
            'propagate': False,
        },
    },
}


# Workaround for django_libsql bug: Turso /v1/execute expects "float", not "real"
try:
    import django_libsql.base as _libsql_base

    _orig_py_to_turso = _libsql_base._py_value_to_turso_type

    def _patched_py_to_turso(value):
        res = _orig_py_to_turso(value)
        if isinstance(res, dict) and res.get("type") == "real":
            res["type"] = "float"
        return res

    _libsql_base._py_value_to_turso_type = _patched_py_to_turso
except ImportError:
    pass
