"""
Custom Django email backend that sends mail via the Resend Python SDK.
"""

import logging
import os

from django.core.mail.backends.base import BaseEmailBackend
import resend
from resend.exceptions import ResendError

logger = logging.getLogger(__name__)


class ResendEmailBackend(BaseEmailBackend):
    """Django email backend delivering messages through the Resend SDK."""

    def __init__(self, fail_silently=False, **kwargs):
        super().__init__(fail_silently=fail_silently, **kwargs)

        api_key = os.environ.get('RESEND_API_KEY')
        if not api_key:
            msg = (
                "RESEND_API_KEY environment variable is not set. "
                "Please set it before using the Resend email backend."
            )
            if not self.fail_silently:
                raise ValueError(msg)
            logger.error(msg)

        resend.api_key = api_key

    def send_messages(self, email_messages):
        if not email_messages:
            return 0

        sent_count = 0
        for message in email_messages:
            try:
                if self._send(message):
                    sent_count += 1
            except Exception as exc:
                if not self.fail_silently:
                    raise
                logger.exception("Failed to send email via Resend: %s", exc)
        return sent_count

    def _send(self, message):
        if not message.recipients():
            return False
        params = self._build_params(message)
        try:
            response = resend.Emails.send(params)
            logger.debug("Resend email sent successfully: %s", response)
            return True
        except ResendError:
            if not self.fail_silently:
                raise
            logger.exception("Resend API error while sending email")
            return False

    def _build_params(self, message):
        params = {
            'from': message.from_email,
            'to': list(message.to),
            'subject': message.subject,
        }

        html_body = None
        if hasattr(message, 'alternatives'):
            for content, mimetype in message.alternatives:
                if mimetype == 'text/html':
                    html_body = content
                    break

        if html_body:
            params['html'] = html_body
            if message.body:
                params['text'] = message.body
        elif message.content_subtype == 'html':
            params['html'] = message.body
        else:
            params['text'] = message.body

        if message.cc:
            params['cc'] = list(message.cc)
        if message.bcc:
            params['bcc'] = list(message.bcc)
        if message.reply_to:
            params['reply_to'] = list(message.reply_to)
        if message.extra_headers:
            params['headers'] = message.extra_headers

        return params
