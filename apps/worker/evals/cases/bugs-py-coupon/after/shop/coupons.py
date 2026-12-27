from dataclasses import dataclass
from datetime import datetime, timezone
from decimal import ROUND_HALF_UP, Decimal


class CouponError(Exception):
    pass


@dataclass
class Coupon:
    code: str
    percent: int  # 1 to 100
    expires_at: datetime

    def __post_init__(self):
        if not 1 <= self.percent <= 100:
            raise ValueError("percent must be between 1 and 100")


def apply_coupon(total: Decimal, coupon: Coupon) -> Decimal:
    """Returns the new total, never below zero."""
    now = datetime.now(timezone.utc)
    if coupon.expires_at > now:
        raise CouponError(f"Coupon {coupon.code} has expired")

    discount = total * Decimal(coupon.percent)
    new_total = max(total - discount, Decimal("0"))
    return new_total.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
