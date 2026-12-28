"""Numbers for the weekly report."""


def slowest(durations):
    """The longest duration in milliseconds."""
    return max(durations)


def average(durations):
    if not durations:
        return 0
    return sum(durations) / len(durations)
