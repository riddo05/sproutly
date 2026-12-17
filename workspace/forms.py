from django import forms
from .models import StudySession, StudyTask, Subject


class SubjectForm(forms.ModelForm):
    class Meta:
        model = Subject
        fields = ['name', 'code', 'color_hex', 'weekly_goal_minutes']
        widgets = {
            'name': forms.TextInput(attrs={'placeholder': 'e.g. Linear Algebra', 'class': 'form-input'}),
            'code': forms.TextInput(attrs={'placeholder': 'MATH 204', 'class': 'form-input'}),
            'color_hex': forms.Select(attrs={'class': 'form-input'}),
            'weekly_goal_minutes': forms.NumberInput(attrs={'min': 30, 'max': 2400, 'step': 30, 'class': 'form-input'}),
        }


class StudyTaskForm(forms.ModelForm):
    class Meta:
        model = StudyTask
        fields = ['title', 'subject', 'due_date', 'priority', 'notes']
        widgets = {
            'title': forms.TextInput(attrs={'placeholder': 'What needs to be studied next?', 'class': 'form-input'}),
            'subject': forms.Select(attrs={'class': 'form-input'}),
            'due_date': forms.DateInput(attrs={'type': 'date', 'class': 'form-input'}),
            'priority': forms.Select(attrs={'class': 'form-input'}),
            'notes': forms.Textarea(attrs={'rows': 2, 'placeholder': 'Optional chapter or key points...', 'class': 'form-input'}),
        }

    def __init__(self, *args, user=None, **kwargs):
        super().__init__(*args, **kwargs)
        if user is not None:
            self.fields['subject'].queryset = Subject.objects.filter(user=user)
        self.fields['subject'].empty_label = 'General / No Subject'


class StudySessionForm(forms.ModelForm):
    class Meta:
        model = StudySession
        fields = ['subject', 'topic', 'duration_minutes', 'focus_rating', 'session_date', 'notes']
        widgets = {
            'subject': forms.Select(attrs={'class': 'form-input'}),
            'topic': forms.TextInput(attrs={'placeholder': 'e.g. Chapter 4 practice problems', 'class': 'form-input'}),
            'duration_minutes': forms.NumberInput(attrs={'min': 1, 'max': 720, 'class': 'form-input'}),
            'focus_rating': forms.Select(
                choices=[('', 'Rate focus (optional)'), (5, '5 — Deep Focus'), (4, '4 — Solid'), (3, '3 — Steady'), (2, '2 — Distracted'), (1, '1 — Tough')],
                attrs={'class': 'form-input'},
            ),
            'session_date': forms.DateInput(attrs={'type': 'date', 'class': 'form-input'}),
            'notes': forms.Textarea(attrs={'rows': 2, 'placeholder': 'Quick takeaway or next step...', 'class': 'form-input'}),
        }

    def __init__(self, *args, user=None, **kwargs):
        super().__init__(*args, **kwargs)
        if user is not None:
            self.fields['subject'].queryset = Subject.objects.filter(user=user)
        self.fields['subject'].empty_label = 'General Study'
        self.fields['session_date'].required = False

    def clean_session_date(self):
        from django.utils import timezone
        return self.cleaned_data.get('session_date') or timezone.localdate()
