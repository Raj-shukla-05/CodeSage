from shop.db import engine
from sqlalchemy import text


def touch_user(user_id):
    """Called on every signed-in request."""
    with engine.begin() as connection:
        connection.execute(text("UPDATE users SET last_seen = now() WHERE id = :id"), {"id": user_id})
