from teams.db import session
from teams.models import Member

PAGE_SIZE = 50


def list_members(team_id, page=1):
    query = session.query(Member).filter_by(team_id=team_id)
    total = query.count()
    rows = query.order_by(Member.name, Member.id).offset((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).all()
    return rows, total
