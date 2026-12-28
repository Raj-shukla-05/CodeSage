from teams.db import session
from teams.models import Invite


def find_invite(code):
    return session.query(Invite).filter_by(code=code).one_or_none()
