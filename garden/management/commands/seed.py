from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.utils import timezone

from accounts.models import Profile, UserSettings
from garden.models import Subject, Task, Topic


class Command(BaseCommand):
    help = 'Seed the database with a sample student, subjects, topics, and tasks.'

    def handle(self, *args, **options):
        User = get_user_model()
        now = timezone.now()
        today = timezone.localdate()

        # 1. Sample student user (safe sample data only)
        student, created = User.objects.get_or_create(
            username='student_sam',
            defaults={
                'email': 'sam@example.com',
                'is_active': True,
            },
        )
        if created:
            student.set_password('sproutly123')
            student.save()
        elif not student.is_active:
            student.is_active = True
            student.save(update_fields=['is_active'])

        Profile.objects.get_or_create(user=student, defaults={'display_name': 'Sam (Sample)'})
        UserSettings.objects.get_or_create(user=student)

        # 2. Sample subjects and topics with varied last_reviewed dates
        sample_curriculum = [
            {
                'name': 'Maths',
                'exam_date': today + timedelta(days=14),
                'topics': [
                    {
                        'name': 'Quadratic Equations',
                        'keywords': 'discriminant, vertex, roots, factoring, parabola',
                        'strength': 3.0,
                        'days_ago': 1,
                    },
                    {
                        'name': 'Derivatives',
                        'keywords': 'slope, chain rule, power rule, tangent, rate of change',
                        'strength': 1.8,
                        'days_ago': 5,
                    },
                    {
                        'name': 'Probability',
                        'keywords': 'sample space, independent, conditional, Bayes, outcome',
                        'strength': 1.2,
                        'days_ago': 9,
                    },
                ],
            },
            {
                'name': 'Biology',
                'exam_date': today + timedelta(days=21),
                'topics': [
                    {
                        'name': 'Photosynthesis',
                        'keywords': 'chloroplast, chlorophyll, sunlight, glucose, stomata',
                        'strength': 2.5,
                        'days_ago': 2,
                    },
                    {
                        'name': 'Cell Division',
                        'keywords': 'mitosis, meiosis, chromosomes, spindle, cytokinesis',
                        'strength': 1.5,
                        'days_ago': 7,
                    },
                ],
            },
            {
                'name': 'History',
                'exam_date': today + timedelta(days=10),
                'topics': [
                    {
                        'name': 'Industrial Revolution',
                        'keywords': 'steam engine, factories, urbanization, coal, textiles',
                        'strength': 2.2,
                        'days_ago': 3,
                    },
                    {
                        'name': 'World War I Causes',
                        'keywords': 'alliances, nationalism, imperialism, assassination, mobilization',
                        'strength': 1.0,
                        'days_ago': 12,
                    },
                ],
            },
        ]

        subjects_by_name = {}
        for subject_data in sample_curriculum:
            subject, _ = Subject.objects.update_or_create(
                user=student,
                name=subject_data['name'],
                defaults={'exam_date': subject_data['exam_date']},
            )
            subjects_by_name[subject.name] = subject

            for topic_data in subject_data['topics']:
                Topic.objects.update_or_create(
                    subject=subject,
                    name=topic_data['name'],
                    defaults={
                        'keywords': topic_data['keywords'],
                        'strength': topic_data['strength'],
                        'last_reviewed': now - timedelta(days=topic_data['days_ago']),
                    },
                )

        # 3. Sample tasks (including one overdue)
        sample_tasks = [
            {
                'title': 'Finish Maths quadratic worksheet',
                'subject': subjects_by_name['Maths'],
                'due_date': today - timedelta(days=2),  # Overdue
                'done': False,
            },
            {
                'title': 'Label chloroplast diagram',
                'subject': subjects_by_name['Biology'],
                'due_date': today + timedelta(days=2),
                'done': False,
            },
            {
                'title': 'Outline Industrial Revolution essay',
                'subject': subjects_by_name['History'],
                'due_date': today + timedelta(days=4),
                'done': False,
            },
            {
                'title': 'Review WWI timeline notes',
                'subject': subjects_by_name['History'],
                'due_date': today - timedelta(days=1),
                'done': True,
            },
        ]

        for task_data in sample_tasks:
            Task.objects.update_or_create(
                user=student,
                title=task_data['title'],
                defaults={
                    'subject': task_data['subject'],
                    'due_date': task_data['due_date'],
                    'done': task_data['done'],
                },
            )

        self.stdout.write(
            self.style.SUCCESS(
                'Seeded sample user "student_sam" (password: sproutly123) with 3 subjects, 7 topics, and 4 tasks.'
            )
        )
