import re


def slugify(title):
    """Only used when a page is created; saved addresses never change."""
    return re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")
