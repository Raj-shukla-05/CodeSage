from ledger.transfers import move
from orders.db import session


def mark_delivered(order, now):
    if order.delivered_at is not None:
        return
    order.delivered_at = now
    # Same session: both are saved or neither is.
    move(order.buyer.account, order.seller.account, order.total)
    session.commit()
