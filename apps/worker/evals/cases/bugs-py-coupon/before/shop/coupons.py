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
