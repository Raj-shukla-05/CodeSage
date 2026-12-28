"""Numbers for the weekly report."""


def slowest(durations):
    """The longest duration in milliseconds."""
    return max(durations)


def average(durations):
    if not durations:
        return 0
    return sum(durations) / len(durations)


def over_limit(durations, limit):
    """How many requests took longer than the limit, both in milliseconds."""
    return sum(1 for d in durations if d > limit)
