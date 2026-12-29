from team.mailer import deliver


def send_invite(member, team):
    """Mails somebody the link to join a team."""
    deliver(member.email, f"Join {team.name}", f"https://app.example/join/{member.invite_token}")
