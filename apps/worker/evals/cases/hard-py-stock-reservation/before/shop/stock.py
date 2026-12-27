from shop.db import session
from shop.models import Product


def available(product_id):
    return session.get(Product, product_id).stock
