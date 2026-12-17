import json
import os
import urllib.request

# Placeholder prompt — replace with your custom Bleep prompt when ready.
BLEEP_SYSTEM_PROMPT = (
    "You are Bleep, a friendly study buddy. A student is explaining a topic to you. "
    "Respond ONLY with valid JSON: "
    '{"reply": "<short encouraging reply + one follow-up question>", '
    '"score": <integer 0-100>, "missed": ["<missing idea 1>", ...]}.'
)


def _rules_mode(topic, student_text):
    """Fallback scorer that compares the student's text against topic.keywords."""
    text = (student_text or '').strip()
    lowered = text.lower()

    keywords = [k.strip() for k in (topic.keywords or '').split(',') if k.strip()]
    found = [k for k in keywords if k.lower() in lowered]
    missed = [k for k in keywords if k.lower() not in lowered]

    length_points = min(20, len(text.split()))
    if keywords:
        keyword_points = (len(found) / len(keywords)) * 80
    else:
        keyword_points = 60 if text else 0

    score = max(0, min(100, round(keyword_points + length_points)))

    snippet = text[:80] + ('...' if len(text) > 80 else '')
    if not text:
        reply = f"I didn't catch your explanation for {topic.name} yet. Try writing a few sentences!"
    elif missed:
        reply = (
            f'Thanks for explaining "{snippet}"! '
            f'How does "{missed[0]}" fit into {topic.name}?'
        )
    else:
        reply = (
            f'Nice explanation ("{snippet}")! '
            f'You covered all the key ideas for {topic.name}.'
        )

    return {
        'reply': reply,
        'score': score,
        'missed': missed,
        'mode': 'rules',
    }


def _parse_json_reply(raw_text):
    """Safely extract and validate the JSON object returned by the AI."""
    cleaned = raw_text.strip()
    if cleaned.startswith('```'):
        lines = cleaned.splitlines()
        cleaned = '\n'.join(lines[1:-1] if lines[-1].strip().startswith('```') else lines[1:]).strip()

    data = json.loads(cleaned)
    reply = str(data['reply']).strip()
    score = max(0, min(100, int(data['score'])))
    missed = [str(item).strip() for item in data.get('missed', []) if str(item).strip()]
    if not reply:
        raise ValueError('Empty reply')
    return {
        'reply': reply,
        'score': score,
        'missed': missed,
        'mode': 'live',
    }


def ask_bleep(topic, student_text):
    """Ask Bleep to grade the student's explanation. Uses Live AI if ANTHROPIC_API_KEY is set, else rules mode."""
    api_key = os.getenv('ANTHROPIC_API_KEY', '').strip()
    if not api_key:
        return _rules_mode(topic, student_text)

    user_message = (
        f"Topic: {topic.name}\n"
        f"Key concepts: {topic.keywords or 'None listed'}\n"
        f"Student explanation: {student_text}"
    )
    payload = {
        'model': 'claude-3-5-haiku-latest',
        'max_tokens': 300,
        'system': BLEEP_SYSTEM_PROMPT,
        'messages': [{'role': 'user', 'content': user_message}],
    }
    req = urllib.request.Request(
        'https://api.anthropic.com/v1/messages',
        data=json.dumps(payload).encode('utf-8'),
        headers={
            'x-api-key': api_key,
            'anthropic-version': '2023-06-01',
            'content-type': 'application/json',
        },
        method='POST',
    )

    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            body = json.loads(resp.read().decode('utf-8'))
        raw_text = body['content'][0]['text']
        return _parse_json_reply(raw_text)
    except Exception:
        # On any network, API, or JSON parsing error, fall back to rules mode.
        return _rules_mode(topic, student_text)
