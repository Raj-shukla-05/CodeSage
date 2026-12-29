from sqlalchemy import Column, Integer

from shop.db import Base


class Wallet(Base):
    __tablename__ = "wallets"
    id = Column(Integer, primary_key=True)
    balance_cents = Column(Integer, nullable=False, default=0)

    def deposit(self, cents):
        self.balance_cents += cents

    def withdraw(self, cents):
        """Raises ValueError when the balance is too low."""
        if cents > self.balance_cents:
            raise ValueError("balance too low")
        self.balance_cents -= cents
