from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ('garden', '0005_subject_target_grade'),
    ]

    operations = [
        migrations.AddField(
            model_name='task',
            name='topic',
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.CASCADE,
                related_name='tasks',
                to='garden.topic',
            ),
        ),
    ]
