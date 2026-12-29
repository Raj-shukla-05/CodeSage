from billing.receipts import email_receipt
from shop.db import session


def finish_order(order, now):
    order.paid_at = now
    session.commit()
    email_receipt(order)
