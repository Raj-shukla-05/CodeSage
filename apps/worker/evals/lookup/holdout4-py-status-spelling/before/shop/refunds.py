from shop import payments
from shop.db import session
from shop.models import Order


def refund_cancelled_orders(now):
    """Runs every hour, one at a time."""
    orders = session.query(Order).filter(Order.status == "cancelled", Order.refunded_at.is_(None)).all()
    for order in orders:
        payments.refund(order.payment_id, idempotency_key=f"refund-{order.id}")
        order.refunded_at = now
        session.commit()
