from ledger.models import Entry
from orders.db import session


def move(target, source, amount):
    """Books an amount from one account to another. The caller commits."""
    if amount <= 0:
        raise ValueError("amount must be positive")
    session.add(Entry(account_id=source.id, amount=-amount))
    session.add(Entry(account_id=target.id, amount=amount))
