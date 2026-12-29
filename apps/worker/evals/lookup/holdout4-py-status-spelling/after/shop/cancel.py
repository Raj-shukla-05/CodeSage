from shop.db import session


def cancel(order, now):
    if order.shipped_at is not None:
        raise ValueError("already shipped")
    order.status = "canceled"
    order.closed_at = now
    session.commit()
