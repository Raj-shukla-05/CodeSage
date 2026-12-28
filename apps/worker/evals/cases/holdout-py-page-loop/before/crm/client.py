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
