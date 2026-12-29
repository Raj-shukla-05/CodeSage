import smtplib
from email.message import EmailMessage

from shop.settings import SMTP_HOST


def deliver(to, subject, body):
    message = EmailMessage()
    message["To"] = to
    message["From"] = "shop@example.com"
    message["Subject"] = subject
    message.set_content(body)
    with smtplib.SMTP(SMTP_HOST, timeout=10) as smtp:
        smtp.send_message(message)
