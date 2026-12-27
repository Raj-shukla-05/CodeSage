import json

from reports.cache import cache
from reports.models import Report

CACHE_SECONDS = 600


def _visible_rows(report, viewer):
    """Managers see every row, everyone else only their own."""
    if viewer.is_manager:
        return report.rows
    return [row for row in report.rows if row.owner_id == viewer.id]


def render_report(report_id, viewer):
    cache_key = f"report:{report_id}"
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    report = Report.get(report_id)
    rows = _visible_rows(report, viewer)
    body = json.dumps({"title": report.title, "rows": [row.as_dict() for row in rows]})
    cache.set(cache_key, body, timeout=CACHE_SECONDS)
    return body
