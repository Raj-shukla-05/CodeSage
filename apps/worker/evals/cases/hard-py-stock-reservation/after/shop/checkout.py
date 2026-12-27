from shop.db import session
from shop.models import Order
from shop.payments import PaymentFailed, charge
from shop.stock import OutOfStock, release, reserve


def checkout(cart, customer):
    order = Order(customer_id=customer.id, total=cart.total)
    session.add(order)
    session.commit()

    try:
        reserve(cart.items, order.id)
    except OutOfStock:
        order.status = "rejected"
        session.commit()
        raise

    try:
        charge(customer, order.total)
    except PaymentFailed:
        release(order.id)
        order.status = "payment_failed"
        session.commit()
        raise

    order.status = "paid"
    session.commit()
    return order
