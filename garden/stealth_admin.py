import hashlib
import hmac
import html
import os
import time
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db import connection
from django.db.models import Avg
from django.http import HttpResponse, HttpResponseRedirect
from django.utils import timezone
from django.views.decorators.http import require_http_methods

from .models import Topic, Task, TeachAttempt

User = get_user_model()
ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
WINDOW_SECONDS = 20
GATE_PASS_SECONDS = 600


def _gate_secret():
    raw = os.environ.get("SPROUTLY_ADMIN_GATE_SECRET") or settings.SECRET_KEY
    return hashlib.sha256(f"sproutly-stealth-gate-v1:{raw}".encode("utf-8")).digest()


def current_gate_token(offset_windows=0):
    win = int(time.time() // WINDOW_SECONDS) + offset_windows
    digest = hmac.new(_gate_secret(), str(win).encode("ascii"), hashlib.sha256).digest()
    num = int.from_bytes(digest[:8], "big")
    out = []
    for _ in range(8):
        num, rem = divmod(num, 62)
        out.append(ALPHABET[rem])
    return "".join(out)


def _valid_gate_token(token):
    t = (token or "").strip()
    if len(t) != 8:
        return False
    return hmac.compare_digest(t, current_gate_token(0))


def _parse_list(name):
    raw = os.environ.get(name, "")
    return [x.strip().lower() for x in raw.split(",") if x.strip()]


def _in_list(email, items):
    e = (email or "").strip().lower()
    if not e:
        return False
    ok = False
    for c in items:
        if hmac.compare_digest(e, c):
            ok = True
    return ok


def _role_for(user):
    if not user or not getattr(user, "is_authenticated", False) or not getattr(user, "is_active", False):
        return None
    em = (getattr(user, "email", "") or "").strip().lower()
    if _in_list(em, _parse_list("SPROUTLY_ADMIN_OWNERS")):
        return "owner"
    if _in_list(em, _parse_list("SPROUTLY_ADMIN_MODERATORS")):
        return "moderator"
    if _in_list(em, _parse_list("SPROUTLY_ADMIN_VIEWERS")):
        return "viewer"
    return None


def _stealth_headers(resp):
    resp["X-Robots-Tag"] = "noindex, nofollow, noarchive"
    resp["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
    resp["X-Content-Type-Options"] = "nosniff"
    resp["X-Frame-Options"] = "DENY"
    resp["Referrer-Policy"] = "no-referrer"
    return resp


def _stealth_404():
    return _stealth_headers(HttpResponse("Not Found", status=404, content_type="text/plain; charset=utf-8"))


@require_http_methods(["GET"])
def stealth_gate_entry(request, token):
    if not _valid_gate_token(token):
        return _stealth_404()
    if not _role_for(request.user):
        return _stealth_404()
    request.session["sproutly_ops_gate_exp"] = int(time.time()) + GATE_PASS_SECONDS
    return _stealth_headers(HttpResponseRedirect("/admin/overview"))


@require_http_methods(["GET"])
def stealth_admin_view(request, section="overview"):
    role = _role_for(request.user)
    if not role:
        return _stealth_404()

    rl_key = f"stealth_admin_rl:{request.user.pk}"
    hits = cache.get(rl_key, 0) + 1
    cache.set(rl_key, hits, timeout=60)
    if hits > 60:
        return _stealth_404()

    if section not in ("overview", "users", "content", "ops"):
        return _stealth_404()

    t0 = time.perf_counter()
    with connection.cursor() as cur:
        cur.execute("SELECT 1")
        cur.fetchone()
    db_ms = round((time.perf_counter() - t0) * 1000, 1)

    week_ago = timezone.now() - timedelta(days=7)
    total_users = User.objects.count()
    new_users = User.objects.filter(date_joined__gte=week_ago).count()
    total_topics = Topic.objects.count()
    total_tasks = Task.objects.count()
    attempts = TeachAttempt.objects.all()
    total_attempts = attempts.count()
    live_count = attempts.filter(mode="live").count() if hasattr(TeachAttempt, "mode") else 0
    live_pct = round((live_count / total_attempts) * 100) if total_attempts else 0
    avg_score = round(float(attempts.aggregate(avg=Avg("score")).get("avg") or 0), 1)
    secs_left = WINDOW_SECONDS - (int(time.time()) % WINDOW_SECONDS)

    owners = _parse_list("SPROUTLY_ADMIN_OWNERS")
    mods = _parse_list("SPROUTLY_ADMIN_MODERATORS")
    viewers = _parse_list("SPROUTLY_ADMIN_VIEWERS")

    nav_items = [("overview", "Overview"), ("users", "Users"), ("content", "Content"), ("ops", "Ops")]
    nav_html = "".join(
        f'<a class="nav-btn" href="/admin/{k}" {"aria-current=\"page\"" if k == section else ""}>{label}</a>'
        for k, label in nav_items
    )

    if section == "overview":
        title, route, cta = "Overview", "/admin/overview", '<a class="cta" href="/admin/overview">Refresh</a>'
        body_html = f"""
        <div class="kpis">
          <div class="card"><div class="k-label">Accounts</div><div class="k-val">{total_users}</div><div class="k-note">+{new_users} last 7d</div></div>
          <div class="card"><div class="k-label">Topics</div><div class="k-val">{total_topics}</div><div class="k-note">{total_tasks} tasks</div></div>
          <div class="card"><div class="k-label">Bleep live</div><div class="k-val">{live_pct}%</div><div class="k-note">{total_attempts} attempts · {avg_score} avg</div></div>
          <div class="card"><div class="k-label">DB latency</div><div class="k-val">{db_ms} ms</div><div class="k-note">{html.escape(connection.vendor)}</div></div>
        </div>
        <div class="pane">
          <div class="kv-row"><span>Rotating gate</span><span class="mono">Disabled (allowlist + session active)</span></div>
          <div class="kv-row"><span>Allowlist enforcement</span><span class="mono">hmac.compare_digest · server-gated</span></div>
          <div class="kv-row"><span>Public JS references</span><span class="mono">0 bytes (removed from Vite bundle)</span></div>
          <div class="kv-row"><span>Unauthorized response</span><span class="mono">HTTP 404 plain text</span></div>
        </div>"""
    elif section == "users":
        title, route, cta = "Users", "/admin/users", '<a class="cta" href="/admin/users">Sync</a>'
        rows = []
        for u in User.objects.all().order_by("-date_joined")[:80]:
            em = (u.email or u.username or "").lower()
            rname = "owner" if em in owners else ("moderator" if em in mods else ("viewer" if em in viewers else "user"))
            pill_cls = "accent" if rname == "owner" else ""
            state_cls = "ok" if u.is_active else ""
            state_lbl = "active" if u.is_active else "disabled"
            t_count = Topic.objects.filter(subject__user=u).count()
            rows.append(
                f'<tr><td class="primary">{html.escape(em)}</td>'
                f'<td><span class="pill {pill_cls}">{rname}</span></td>'
                f'<td class="right mono">{t_count}</td>'
                f'<td><span class="pill {state_cls}">{state_lbl}</span></td></tr>'
            )
        body_html = f'<div class="pane"><table><thead><tr><th>Account</th><th>Role</th><th class="right">Topics</th><th>State</th></tr></thead><tbody>{"".join(rows)}</tbody></table></div>'
    elif section == "content":
        title, route, cta = "Content", "/admin/content", '<a class="cta" href="/api/export/?format=json">Export</a>'
        rows = []
        for t in Topic.objects.select_related("subject").order_by("-id")[:80]:
            t_qs = Task.objects.filter(topic=t)
            done = t_qs.filter(done=True).count()
            tot = t_qs.count()
            fresh = round((getattr(t, "freshness", 0) or 0) * 100)
            subj = html.escape(t.subject.name if t.subject else "")
            rows.append(
                f'<tr><td class="primary">{html.escape(t.name)}</td>'
                f'<td>{subj}</td>'
                f'<td class="right mono">{fresh}%</td>'
                f'<td class="right mono">{done}/{tot}</td></tr>'
            )
        body_html = f'<div class="pane"><table><thead><tr><th>Topic</th><th>Subject</th><th class="right">Fresh</th><th class="right">Tasks</th></tr></thead><tbody>{"".join(rows)}</tbody></table></div>'
    else:
        title, route, cta = "Ops", "/admin/ops", '<a class="cta" href="/admin/ops">Check DB</a>'
        body_html = f"""
        <div class="pane">
          <div class="kv-row"><span>Database engine</span><span class="mono">{html.escape(connection.vendor)} ({db_ms} ms)</span></div>
          <div class="kv-row"><span>Gate rotation</span><span class="mono">Disabled (allowlist + session active)</span></div>
          <div class="kv-row"><span>Owner allowlist count</span><span class="mono">{len(owners)}</span></div>
          <div class="kv-row"><span>Moderator allowlist count</span><span class="mono">{len(mods)}</span></div>
          <div class="kv-row"><span>Viewer allowlist count</span><span class="mono">{len(viewers)}</span></div>
          <div class="kv-row"><span>Cache control</span><span class="mono">no-store, private</span></div>
        </div>"""

    actor = html.escape(request.user.email or request.user.username)
    page = f"""<!doctype html>
<html lang="en" data-theme="day">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, nofollow, noarchive" />
<title>Sproutly — {route}</title>
<style>
:root{{--bg:#fdfdfd;--surface:#f6f6f7;--raised:#eeeef0;--fg:#111113;--fg-2:#51545a;--fg-3:#62666d;--line:rgb(0 0 0/.06);--line-strong:rgb(0 0 0/.12);--cta:#111113;--on-cta:#fdfdfd;--accent:#cff846;--on-accent:#0a0a0a;--accent-ink:#486300;--success:#007531;--font-sans:"Geist","Inter",ui-sans-serif,system-ui,sans-serif;--font-mono:"Geist Mono","JetBrains Mono",ui-monospace,Menlo,monospace}}
*{{box-sizing:border-box;margin:0;padding:0}}
html,body{{height:100dvh;overflow:hidden;background:var(--bg);color:var(--fg-2);font:400 14px/1.5 var(--font-sans);-webkit-font-smoothing:antialiased}}
.shell{{height:100dvh;display:grid;grid-template-columns:204px 1fr;overflow:hidden}}
aside{{background:var(--surface);border-right:1px solid var(--line);padding:20px 12px;display:flex;flex-direction:column;gap:4px}}
.brand{{display:flex;align-items:center;gap:9px;padding:0 10px 20px;color:var(--fg);font-weight:500;font-size:14px;letter-spacing:-.02em}}
.dot{{width:7px;height:7px;border-radius:999px;background:var(--accent);border:1px solid rgb(0 0 0/.14)}}
.nav-btn{{height:36px;padding:0 10px;border-radius:8px;border:1px solid transparent;color:var(--fg-2);font:500 13px/1 var(--font-sans);text-decoration:none;display:flex;align-items:center}}
.nav-btn:hover{{background:var(--raised);color:var(--fg)}}
.nav-btn[aria-current="page"]{{background:var(--bg);color:var(--fg);border-color:var(--line-strong)}}
.foot{{margin-top:auto;padding:12px 10px 0;border-top:1px solid var(--line);font:400 11px/1.45 var(--font-mono);color:var(--fg-3)}}
.foot strong{{color:var(--fg);font-weight:500;display:block;overflow:hidden;text-overflow:ellipsis}}
.foot span{{color:var(--accent-ink)}}
main{{height:100dvh;display:flex;flex-direction:column;overflow:hidden}}
header{{height:60px;flex:0 0 auto;border-bottom:1px solid var(--line);padding:0 32px;display:flex;align-items:center;justify-content:space-between}}
h1{{font-size:16px;font-weight:500;letter-spacing:-.02em;color:var(--fg)}}
.route{{font:400 12px/1 var(--font-mono);color:var(--fg-3);margin-left:12px}}
.cta{{height:32px;padding:0 14px;border-radius:8px;background:var(--cta);color:var(--on-cta);font:500 13px/1 var(--font-sans);text-decoration:none;display:inline-flex;align-items:center}}
.canvas{{flex:1 1 auto;min-height:0;padding:28px 32px;display:flex;flex-direction:column;gap:20px;overflow:hidden}}
.kpis{{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}}
.card{{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:18px 20px}}
.k-label{{font:500 11px/1.2 var(--font-mono);letter-spacing:.06em;text-transform:uppercase;color:var(--fg-3)}}
.k-val{{font-size:28px;font-weight:500;letter-spacing:-.03em;color:var(--fg);font-variant-numeric:tabular-nums;margin-top:8px;line-height:1.05}}
.k-note{{font-size:12px;color:var(--fg-3);margin-top:6px}}
.pane{{flex:1 1 auto;min-height:0;border:1px solid var(--line);border-radius:16px;overflow-y:auto;background:var(--bg)}}
table{{width:100%;border-collapse:collapse}}
th{{text-align:left;padding:12px 20px;font:500 11px/1 var(--font-mono);letter-spacing:.05em;text-transform:uppercase;color:var(--fg-3);border-bottom:1px solid var(--line);position:sticky;top:0;background:var(--bg)}}
td{{padding:13px 20px;border-bottom:1px solid var(--line);font-size:13px;color:var(--fg-2)}}
tr:last-child td{{border-bottom:0}}
.primary{{color:var(--fg);font-weight:500}}
.mono{{font-family:var(--font-mono);font-size:12px;font-variant-numeric:tabular-nums}}
.right{{text-align:right}}
.pill{{display:inline-flex;align-items:center;height:20px;padding:0 7px;border-radius:4px;font:500 10px/1 var(--font-mono);letter-spacing:.05em;text-transform:uppercase;background:var(--raised);color:var(--fg-2)}}
.pill.accent{{background:var(--accent);color:var(--on-accent)}}
.pill.ok{{color:var(--success);background:rgb(0 117 49/.07)}}
.kv-row{{display:flex;justify-content:space-between;align-items:center;padding:14px 20px;border-bottom:1px solid var(--line);font-size:13px}}
.kv-row:last-child{{border-bottom:0}}
</style>
</head>
<body>
<div class="shell">
  <aside>
    <div class="brand"><span class="dot"></span>Sproutly</div>
    {nav_html}
    <div class="foot"><strong>{actor}</strong><span>{role.upper()} · ALLOWLIST</span></div>
  </aside>
  <main>
    <header><div><h1>{title}<span class="route">{route}</span></h1></div>{cta}</header>
    <div class="canvas">{body_html}</div>
  </main>
</div>
</body>
</html>"""
    return _stealth_headers(HttpResponse(page, content_type="text/html; charset=utf-8"))
