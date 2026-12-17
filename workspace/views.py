from django.shortcuts import render


def home(request):
    """Public landing page for guests; Today + Garden home page for signed-in students."""
    if request.user.is_authenticated:
        from garden.views import home_today
        return home_today(request)
    return render(request, 'workspace/home.html')
