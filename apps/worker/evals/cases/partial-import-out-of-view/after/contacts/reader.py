"""Reads contacts from a JSON file."""

import json
import re

MAX_NAME_LENGTH = 80


class ContactError(Exception):
    pass


def load(path):
    with open(path, encoding="utf-8") as handle:
        return json.load(handle)


def clean_name(value):
    name = " ".join(value.split())
    return name[:MAX_NAME_LENGTH]


def clean_email(value):
    return value.strip().lower()


def to_contact(raw):
    return {
        "name": clean_name(raw["name"]),
        "email": clean_email(raw["email"]),
    }


def clean_phone(value):
    """Keeps the digits and a leading plus sign."""
    return re.sub(r"(?!^\+)\D", "", value.strip())
