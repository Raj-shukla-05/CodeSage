from team import invites


def remind(member):
    invites.send_invite(member, member.team)
