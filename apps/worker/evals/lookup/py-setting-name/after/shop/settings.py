import os

DATABASE_URL = os.environ["DATABASE_URL"]
MAIL_HOST = os.environ.get("MAIL_HOST", "localhost")
MAIL_FROM = os.environ.get("MAIL_FROM", "shop@example.com")
