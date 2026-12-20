#!/usr/bin/env python3
"""Backup user data to JSON, run pending Django migrations, and verify row counts."""
import datetime as dt
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKUP_DIR = ROOT / "backups"
BACKUP_DIR.mkdir(exist_ok=True)

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "sproutly.settings")
sys.path.insert(0, str(ROOT))

import django  # noqa: E402
django.setup()

from django.contrib.auth import get_user_model  # noqa: E402
from garden.models import Subject, Topic, Task  # noqa: E402

def counts():
    User = get_user_model()
    return {
        "users": User.objects.count(),
        "subjects": Subject.objects.count(),
        "topics": Topic.objects.count(),
        "tasks": Task.objects.count(),
    }

def main():
    before = counts()
    print(f"Before migrate: {before}")

    ts = dt.datetime.now().strftime("%Y%m%d_%H%M%S")
    backup_file = BACKUP_DIR / f"sproutly_backup_{ts}.json"
    print(f"Backing up database to {backup_file} ...")
    res = subprocess.run(
        [
            sys.executable,
            str(ROOT / "manage.py"),
            "dumpdata",
            "--natural-foreign",
            "--natural-primary",
            "--exclude", "contenttypes",
            "--exclude", "auth.permission",
            "--output", str(backup_file),
        ],
        cwd=str(ROOT),
    )
    if res.returncode != 0:
        raise SystemExit("ABORTED: Backup failed. No migrations were applied.")
    print(f"OK: Backup saved ({backup_file.stat().st_size:,} bytes)")

    print("Checking pending migrations ...")
    subprocess.run([sys.executable, str(ROOT / "manage.py"), "migrate", "--plan"], cwd=str(ROOT), check=True)

    print("Applying migrations safely ...")
    subprocess.run([sys.executable, str(ROOT / "manage.py"), "migrate", "--noinput"], cwd=str(ROOT), check=True)

    after = counts()
    print(f"After migrate:  {after}")
    for key, prev in before.items():
        if after[key] < prev:
            raise SystemExit(f"WARNING: {key} dropped from {prev} to {after[key]}! Backup is at {backup_file}")

    print("DONE: Migrations complete and all user data counts preserved.")

if __name__ == "__main__":
    main()
