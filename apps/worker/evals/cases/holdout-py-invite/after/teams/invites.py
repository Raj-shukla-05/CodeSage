from teams.db import session
from teams.models import Invite, Member


class InviteError(Exception):
    pass


def find_invite(code):
    return session.query(Invite).filter_by(code=code).one_or_none()


def accept_invite(code, user_id):
    """Adds the user to the team. An invite works for at most max_uses people."""
    invite = find_invite(code)
    if invite is None:
        raise InviteError("unknown invite")
    if invite.uses >= invite.max_uses:
        raise InviteError("this invite has been used up")

    invite.uses = invite.uses + 1
    session.add(Member(team_id=invite.team_id, user_id=user_id))
    session.commit()
    return invite.team_id
