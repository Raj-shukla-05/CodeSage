from billing.receipts import send_receipt
from shop.db import session


def finish_order(order, now):
    order.paid_at = now
    session.commit()
    send_receipt(order)
