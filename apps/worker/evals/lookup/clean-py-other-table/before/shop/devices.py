from shop.db import engine
from sqlalchemy import text


def touch_device(device_id):
    with engine.begin() as connection:
        connection.execute(text("UPDATE devices SET last_seen = now() WHERE id = :id"), {"id": device_id})
