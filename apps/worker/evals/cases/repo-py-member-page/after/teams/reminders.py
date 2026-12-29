from teams.mail import send_mail
from teams.members import list_members


def send_reminders(team):
    """Tells every member about the next meeting."""
    for member in list_members(team.id):
        send_mail(member.email, "Next meeting", team.meeting_text)
