from shop.db import session
from shop.models import Order
from shop.payments import PaymentFailed, charge


def checkout(cart, customer):
    order = Order(customer_id=customer.id, total=cart.total)
    session.add(order)
    session.commit()

    charge(customer, order.total)
    order.status = "paid"
    session.commit()
    return order
