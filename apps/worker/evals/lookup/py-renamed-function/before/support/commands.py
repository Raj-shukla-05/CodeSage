from billing import receipts
from shop.db import session
from shop.models import Order


def resend_receipt(order_number):
    """Used by the support team when a buyer lost the mail."""
    order = session.query(Order).filter_by(number=order_number).one()
    receipts.send_receipt(order)
