from billing.mailer import deliver


def email_receipt(order):
    """Mails the receipt of a paid order to the buyer."""
    body = f"Thank you! You paid {order.total_cents / 100:.2f} for order {order.number}."
    deliver(order.buyer_email, "Your receipt", body)
