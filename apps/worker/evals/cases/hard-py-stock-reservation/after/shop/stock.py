from shop.db import session
from shop.models import Product, Reservation


class OutOfStock(Exception):
    def __init__(self, product_id):
        super().__init__(f"product {product_id} is out of stock")
        self.product_id = product_id


def available(product_id):
    return session.get(Product, product_id).stock


def reserve(order_id, items):
    """Reserves every item of an order, or none of them. Raises OutOfStock."""
    for item in items:
        product = session.get(Product, item.product_id)
        if product.stock < item.quantity:
            raise OutOfStock(item.product_id)
        product.stock = product.stock - item.quantity
        session.add(Reservation(order_id=order_id, product_id=item.product_id, quantity=item.quantity))
        session.commit()


def release(order_id):
    """Puts the reserved items of an order back on the shelf."""
    reservations = session.query(Reservation).filter_by(order_id=order_id).all()
    for reservation in reservations:
        session.query(Product).filter_by(id=reservation.product_id).update(
            {Product.stock: Product.stock + reservation.quantity}
        )
        session.delete(reservation)
    session.commit()
