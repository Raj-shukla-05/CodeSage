from orders.db import session


def mark_delivered(order, now):
    order.delivered_at = now
    session.commit()
