from team.mailer import deliver


def email_invite(member, team):
    """Mails somebody the link to join a team."""
    deliver(member.email, f"Join {team.name}", f"https://app.example/join/{member.invite_token}")


# Old name, still used in a few places.
send_invite = email_invite
