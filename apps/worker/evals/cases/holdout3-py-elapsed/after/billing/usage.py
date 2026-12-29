from decimal import Decimal

from jobs.timing import running_time

PRICE_PER_HOUR = Decimal("0.40")


def usage_cost(jobs):
    """What a customer pays for this month's jobs."""
    total = sum(running_time(job) for job in jobs)
    return (Decimal(total) / 3600 * PRICE_PER_HOUR).quantize(Decimal("0.01"))
