from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.utils import timezone

from accounts.models import Profile, UserSettings
from garden.models import Exam, StudyEvent, Subject, Task, Topic
from garden.services import record_event


class Command(BaseCommand):
    help = 'Seed a Grade 10 sample student with 5 subjects, 3 topics each, 2 exams, 4 tasks, and study events.'

    def handle(self, *args, **options):
        User = get_user_model()
        now = timezone.now()
        today = timezone.localdate()

        # 1. Sample Grade 10 student user (safe sample data only)
        student, created = User.objects.get_or_create(
            username='student_sam',
            defaults={'email': 'sam@example.com', 'is_active': True},
        )
        if created:
            student.set_password('sproutly123')
            student.save()
        elif not student.is_active:
            student.is_active = True
            student.save(update_fields=['is_active'])

        Profile.objects.update_or_create(
            user=student,
            defaults={'display_name': 'Sam (Grade 10)', 'study_track': 'Grade 10'},
        )
        UserSettings.objects.get_or_create(user=student)

        # Clear existing seeded garden data for this user so re-running seed stays clean
        StudyEvent.objects.filter(user=student).delete()
        Exam.objects.filter(user=student).delete()
        Task.objects.filter(user=student).delete()
        Subject.objects.filter(user=student).delete()

        # 2. 5 subjects with 3 topics each (15 topics total)
        curriculum = [
            {
                'name': 'Maths',
                'exam_date': today + timedelta(days=6),
                'topics': [
                    ('Quadratic Equations', 'discriminant, vertex, roots, factoring, parabola', 2.5, 0, 85),
                    ('Trigonometry', 'sine, cosine, tangent, unit circle, hypotenuse', 2.0, 2, 70),
                    ('Probability', 'sample space, independent, conditional, outcome', 2.0, None, None),
                ],
            },
            {
                'name': 'Biology',
                'exam_date': today + timedelta(days=12),
                'topics': [
                    ('Photosynthesis', 'chloroplast, chlorophyll, sunlight, glucose, stomata', 2.4, 1, 90),
                    ('Cell Division', 'mitosis, meiosis, chromosomes, spindle, cytokinesis', 2.0, 4, None),
                    ('Genetics', 'allele, dominant, recessive, Punnett square, phenotype', 2.0, None, None),
                ],
            },
            {
                'name': 'History',
                'exam_date': None,
                'topics': [
                    ('Industrial Revolution', 'steam engine, factories, urbanization, coal, textiles', 2.2, 1, 75),
                    ('World War I Causes', 'alliances, nationalism, imperialism, assassination', 2.0, None, None),
                    ('Treaty of Versailles', 'reparations, League of Nations, borders, disarmament', 2.0, None, None),
                ],
            },
            {
                'name': 'Physics',
                'exam_date': None,
                'topics': [
                    ('Kinematics', 'velocity, acceleration, displacement, time, graph', 2.0, 0, 80),
                    ('Newtons Laws', 'inertia, force, mass, acceleration, reaction', 2.0, None, None),
                    ('Work and Energy', 'kinetic, potential, joules, conservation, power', 2.0, None, None),
                ],
            },
            {
                'name': 'English',
                'exam_date': None,
                'topics': [
                    ('Persuasive Essays', 'thesis, evidence, counterargument, rhetoric, tone', 2.0, 3, 65),
                    ('Poetic Devices', 'metaphor, simile, alliteration, imagery, stanza', 2.0, None, None),
                    ('Shakespearean Drama', 'soliloquy, tragedy, foil, dramatic irony, iambic', 2.0, None, None),
                ],
            },
        ]

        subjects_by_name = {}
        for subj_data in curriculum:
            subject = Subject.objects.create(
                user=student,
                name=subj_data['name'],
                exam_date=subj_data['exam_date'],
            )
            subjects_by_name[subject.name] = subject

            for name, keywords, strength, days_ago, check_score in subj_data['topics']:
                topic = Topic.objects.create(
                    subject=subject,
                    name=name,
                    keywords=keywords,
                    strength=strength,
                )
                # Leave some topics untouched (no StudyEvent -> freshness 0)
                if days_ago is not None:
                    if check_score is not None:
                        ev = record_event(student, 'check', topic=topic, score=check_score)
                    else:
                        ev = record_event(student, 'focus', topic=topic, minutes=25)
                    if days_ago > 0:
                        shifted = now - timedelta(days=days_ago)
                        StudyEvent.objects.filter(pk=ev.pk).update(created_at=shifted)
                        Topic.objects.filter(pk=topic.pk).update(last_reviewed=shifted)

        # 3. 2 exams: one in 6 days, one in 12 days
        maths_exam = Exam.objects.create(
            user=student,
            subject=subjects_by_name['Maths'],
            name='Grade 10 Maths Midterm',
            date=today + timedelta(days=6),
        )
        maths_exam.topics.set(subjects_by_name['Maths'].topics.all())

        bio_exam = Exam.objects.create(
            user=student,
            subject=subjects_by_name['Biology'],
            name='Biology Unit Test',
            date=today + timedelta(days=12),
        )
        bio_exam.topics.set(subjects_by_name['Biology'].topics.all())

        # 4. 4 tasks (one overdue)
        Task.objects.create(
            user=student,
            subject=subjects_by_name['Maths'],
            title='Finish quadratic practice sheet',
            due_date=today - timedelta(days=2),  # overdue
            done=False,
        )
        Task.objects.create(
            user=student,
            subject=subjects_by_name['Biology'],
            title='Label chloroplast diagram',
            due_date=today + timedelta(days=2),
            done=False,
        )
        Task.objects.create(
            user=student,
            subject=subjects_by_name['Physics'],
            title='Solve kinematics worksheet',
            due_date=today + timedelta(days=4),
            done=False,
        )
        Task.objects.create(
            user=student,
            subject=subjects_by_name['English'],
            title='Submit essay outline',
            due_date=today - timedelta(days=1),
            done=True,
        )

        self.stdout.write(
            self.style.SUCCESS(
                'Seeded Grade 10 student "student_sam" (password: sproutly123) with 5 subjects, 15 topics, 2 exams, 4 tasks, and study events.'
            )
        )
