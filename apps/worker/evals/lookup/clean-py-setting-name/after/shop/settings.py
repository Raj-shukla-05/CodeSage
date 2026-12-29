import os

DATABASE_URL = os.environ["DATABASE_URL"]
# SMTP_HOST is the old name; existing servers still set it.
MAIL_HOST = os.environ.get("MAIL_HOST") or os.environ.get("SMTP_HOST", "localhost")
MAIL_FROM = os.environ.get("MAIL_FROM", "shop@example.com")
