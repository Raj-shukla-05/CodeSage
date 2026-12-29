from sqlalchemy import Column, Integer

from shop.db import Base


class Wallet(Base):
    __tablename__ = "wallets"
    id = Column(Integer, primary_key=True)
    balance_cents = Column(Integer, nullable=False, default=0)

    def deposit(self, cents):
        self.balance_cents += cents

    def withdraw(self, cents):
        """Returns False, and takes nothing, when the balance is too low."""
        if cents > self.balance_cents:
            return False
        self.balance_cents -= cents
        return True
