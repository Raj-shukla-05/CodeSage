from sqlalchemy import text

from events.db import engine


class SoldOut(Exception):
    pass


def book_seat(event_id, user_id):
    """Books one seat. Both changes are saved together or not at all."""
    with engine.begin() as conn:
        # The condition is part of the update, so two bookings can't take the same last seat.
        updated = conn.execute(
            text("UPDATE events SET free_seats = free_seats - 1 WHERE id = :id AND free_seats > 0"),
            {"id": event_id},
        )
        if updated.rowcount == 0:
            raise SoldOut(event_id)
        conn.execute(
            text("INSERT INTO bookings (event_id, user_id) VALUES (:event_id, :user_id)"),
            {"event_id": event_id, "user_id": user_id},
        )
