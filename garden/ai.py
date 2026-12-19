import json
import logging
import os
import urllib.request

logger = logging.getLogger(__name__)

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
        'provider': 'rules',
    }


def _parse_json_reply(raw_text, mode='live', provider='anthropic'):
    """Safely extract and validate the JSON object returned by the AI."""
    cleaned = raw_text.strip()
    if cleaned.startswith('```'):
        lines = cleaned.splitlines()
        cleaned = '\n'.join(lines[1:-1] if lines[-1].strip().startswith('```') else lines[1:]).strip()

    # Handle models that wrap JSON with a short preamble/postamble
    start = cleaned.find('{')
    end = cleaned.rfind('}')
    if start != -1 and end != -1 and end > start:
        cleaned = cleaned[start:end + 1]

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
        'mode': mode,
        'provider': provider,
    }


def _ask_openai_compatible(url, model, api_key, user_message):
    """Call an OpenAI-compatible endpoint (e.g. Qwen 2.5 hosted on Kaggle via ngrok/Cloudflare/vLLM/Ollama)."""
    headers = {
        'Content-Type': 'application/json',
        'User-Agent': 'Sproutly-Bleep/1.0',
        'ngrok-skip-browser-warning': 'true',
    }
    if api_key:
        headers['Authorization'] = f'Bearer {api_key}'

    payload = {
        'model': model,
        'messages': [
            {'role': 'system', 'content': BLEEP_SYSTEM_PROMPT},
            {'role': 'user', 'content': user_message},
        ],
        'temperature': 0.3,
        'max_tokens': 800,
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode('utf-8'),
        headers=headers,
        method='POST',
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        body = json.loads(resp.read().decode('utf-8'))

    raw_text = body['choices'][0]['message']['content']
    lowered_url = url.lower()
    if 'groq.com' in lowered_url:
        provider = 'groq'
    elif 'openrouter.ai' in lowered_url:
        provider = 'openrouter'
    elif '127.0.0.1' in lowered_url or 'localhost' in lowered_url:
        provider = 'local'
    else:
        provider = 'custom'
    return _parse_json_reply(raw_text, mode='live', provider=provider)


def _ask_anthropic(api_key, user_message):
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
    with urllib.request.urlopen(req, timeout=15) as resp:
        body = json.loads(resp.read().decode('utf-8'))
    raw_text = body['content'][0]['text']
    return _parse_json_reply(raw_text, mode='live')


def ask_bleep(topic, student_text):
    """Ask Bleep to grade the student's explanation.

    Priority:
      1. BLEEP_API_URL (Kaggle / Qwen 2.5 OpenAI-compatible endpoint)
      2. ANTHROPIC_API_KEY (Claude Haiku)
      3. Local keyword/rules fallback
    """
    user_message = (
        f"Topic: {topic.name}\n"
        f"Key concepts: {topic.keywords or 'None listed'}\n"
        f"Student explanation: {student_text}"
    )

    bleep_url = os.getenv('BLEEP_API_URL', '').strip()
    if bleep_url:
        model = os.getenv('BLEEP_MODEL', 'Qwen/Qwen2.5-3B-Instruct').strip()
        api_key = os.getenv('BLEEP_API_KEY', '').strip()
        try:
            return _ask_openai_compatible(bleep_url, model, api_key, user_message)
        except Exception as exc:
            logger.warning('Bleep OpenAI-compatible request failed (%s); falling back.', exc)

    anthropic_key = os.getenv('ANTHROPIC_API_KEY', '').strip()
    if anthropic_key:
        try:
            return _ask_anthropic(anthropic_key, user_message)
        except Exception as exc:
            logger.warning('Bleep Anthropic request failed (%s); falling back to rules.', exc)

    return _rules_mode(topic, student_text)
