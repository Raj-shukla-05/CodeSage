from pages.db import session
from pages.models import Page
from pages.slug import slugify


def create_page(title, template_path):
    template = open(template_path, encoding="utf-8").read()
    page = Page(title=title, slug=slugify(title) or "page", body=template)
    session.add(page)
    session.commit()
    return page
