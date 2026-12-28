import logging
from datetime import datetime, timedelta, timezone

from digest.content import build_digest
from digest.db import session
from digest.mail import send_mail
from digest.models import User

DIGEST_EVERY = timedelta(days=7)
log = logging.getLogger(__name__)


def send_due_digests():
    """Runs every hour. Sends the weekly digest to everyone whose last one is a week old."""
    now = datetime.now(timezone.utc)
    due = session.query(User).filter(User.last_digest_at < now - DIGEST_EVERY).all()
    sent = 0
    for user in due:
        user.last_digest_at = now
        session.commit()
        try:
            send_mail(user.email, "Your week", build_digest(user))
            sent += 1
        except Exception:
            log.exception("digest for user %s failed", user.id)
    return sent
