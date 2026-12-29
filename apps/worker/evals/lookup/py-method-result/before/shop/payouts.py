from shop import bank
from shop.db import session


def pay_out(seller, cents):
    """The caller holds a lock on the seller's wallet."""
    seller.wallet.withdraw(cents)
    session.commit()
    bank.transfer(seller.iban, cents)
