"""Money is kept in cents everywhere."""

import re

_AMOUNT = re.compile(r"(\d{1,9})(?:\.(\d{1,2}))?")


def parse_amount(text: str) -> int:
    """Turns "12", "12.5" or "12.50" into cents. Raises ValueError for anything else."""
    match = _AMOUNT.fullmatch(text.strip())
    if match is None:
        raise ValueError(f"not an amount: {text!r}")
    units, cents = match.groups()
    return int(units) * 100 + int((cents or "").ljust(2, "0"))


def format_amount(cents: int) -> str:
    """The opposite of parse_amount, for amounts of zero or more."""
    return f"{cents // 100}.{cents % 100:02d}"


def split_evenly(cents: int, people: int) -> list[int]:
    """Shares that add up to exactly `cents`; the first ones get the leftover cents."""
    if people < 1:
        raise ValueError("people must be at least 1")
    share, leftover = divmod(cents, people)
    return [share + 1 if i < leftover else share for i in range(people)]
