import requests

BASE_URL = "https://crm.example.com/api"


def get_page(token, page):
    """One page of contacts. Pages are numbered from 1 to total_pages."""
    response = requests.get(
        f"{BASE_URL}/contacts",
        params={"page": page},
        headers={"Authorization": f"Bearer {token}"},
        timeout=10,
    )
    response.raise_for_status()
    return response.json()


def all_contacts(token):
    """Every contact, from all pages."""
    first = get_page(token, 1)
    contacts = list(first["contacts"])
    for page in range(2, first["total_pages"]):
        contacts.extend(get_page(token, page)["contacts"])
    return contacts
