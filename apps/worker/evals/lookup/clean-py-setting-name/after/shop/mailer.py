import smtplib

from shop.settings import MAIL_FROM, MAIL_HOST


def send(message):
    message["From"] = MAIL_FROM
    with smtplib.SMTP(MAIL_HOST, timeout=10) as smtp:
        smtp.send_message(message)
