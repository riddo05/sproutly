from django import forms

from .models import Subject, Task, Topic


class SubjectForm(forms.ModelForm):
    """Plain Django form to add a new subject."""

    class Meta:
        model = Subject
        fields = ['name', 'exam_date']
        widgets = {
            'name': forms.TextInput(attrs={'class': 'form-input', 'placeholder': 'e.g. Biology'}),
            'exam_date': forms.DateInput(attrs={'class': 'form-input', 'type': 'date'}),
        }


class TopicForm(forms.ModelForm):
    """Plain Django form to add a topic to one of the user's subjects."""

    class Meta:
        model = Topic
        fields = ['subject', 'name', 'keywords']
        widgets = {
            'subject': forms.Select(attrs={'class': 'form-input'}),
            'name': forms.TextInput(attrs={'class': 'form-input', 'placeholder': 'e.g. Photosynthesis'}),
            'keywords': forms.Textarea(attrs={
                'class': 'form-input',
                'rows': 2,
                'placeholder': 'chloroplast, chlorophyll, sunlight, glucose',
            }),
        }

    def __init__(self, *args, user=None, **kwargs):
        super().__init__(*args, **kwargs)
        # Only show subjects owned by the logged-in student.
        if user is not None:
            self.fields['subject'].queryset = Subject.objects.filter(user=user)


class TaskForm(forms.ModelForm):
    """Plain Django form to add a homework or study task."""

    class Meta:
        model = Task
        fields = ['title', 'subject', 'topic', 'due_date']
        widgets = {
            'title': forms.TextInput(attrs={'class': 'form-input', 'placeholder': 'e.g. Finish lab worksheet'}),
            'subject': forms.Select(attrs={'class': 'form-input'}),
            'due_date': forms.DateInput(attrs={'class': 'form-input', 'type': 'date'}),
        }

    def __init__(self, *args, user=None, **kwargs):
        super().__init__(*args, **kwargs)
        # Only show subjects owned by the logged-in student.
        if user is not None:
            self.fields['subject'].queryset = Subject.objects.filter(user=user)
        self.fields['subject'].required = False
        self.fields['topic'].required = False
        if user is not None:
            self.fields['topic'].queryset = Topic.objects.filter(subject__user=user)
