from teams.db import session
from teams.models import Member


def list_members(team_id):
    return session.query(Member).filter_by(team_id=team_id).order_by(Member.name).all()
