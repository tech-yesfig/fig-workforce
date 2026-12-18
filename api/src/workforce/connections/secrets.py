"""Connection credentials at rest.

Two ways to give a connection its credential:
- paste it once in the office: it is encrypted with Fernet (key WORKFORCE_SECRET_KEY) and stored;
- write "env:NAME": only the pointer is stored and the value is read from the environment (.env).

The API never sends a stored credential back; the office only learns whether one is set.
"""

from __future__ import annotations

import os
import re

from cryptography.fernet import Fernet, InvalidToken

_ENV = re.compile(r"^env:([A-Za-z_][A-Za-z0-9_]{0,63})$")


class SecretError(ValueError):
    """Shown to the admin; never contains the secret."""


def new_key() -> str:
    return Fernet.generate_key().decode()


def seal(value: str, key: str) -> str:
    """Turn what the admin typed into what is stored."""
    value = value.strip()
    if not value:
        return ""
    if _ENV.match(value):
        return value
    if value.startswith("env:"):
        raise SecretError("An environment pointer looks like env:GITHUB_TOKEN (letters, digits, underscore)")
    if not key:
        raise SecretError("WORKFORCE_SECRET_KEY is not set, so credentials cannot be stored. "
                          "Put the credential in .env and enter it here as env:NAME.")
    try:
        return "enc:" + Fernet(key.encode()).encrypt(value.encode()).decode()
    except (ValueError, TypeError) as e:
        raise SecretError("WORKFORCE_SECRET_KEY is not a valid key") from e


def reveal(stored: str, key: str) -> str:
    """The credential for use in a request. Stays in memory only."""
    if not stored:
        return ""
    m = _ENV.match(stored)
    if m:
        value = os.environ.get(m.group(1), "").strip()
        if not value:
            raise SecretError(f"Environment variable {m.group(1)} is empty or not set")
        return value
    if stored.startswith("enc:"):
        if not key:
            raise SecretError("WORKFORCE_SECRET_KEY is not set, so the stored credential cannot be read")
        try:
            return Fernet(key.encode()).decrypt(stored[4:].encode()).decode()
        except (InvalidToken, ValueError, TypeError) as e:
            raise SecretError("The stored credential cannot be decrypted (was WORKFORCE_SECRET_KEY changed?). "
                              "Enter it again.") from e
    raise SecretError("The stored credential is in an unknown format; enter it again")


def describe(stored: str) -> str:
    """What the office may show: none | env:NAME | stored."""
    if not stored:
        return "none"
    return stored if _ENV.match(stored) else "stored"


def scrub(text: str, *secrets: str) -> str:
    """Remove credentials from an error message before it is stored or shown."""
    for s in secrets:
        if s and len(s) >= 4:
            text = text.replace(s, "•••")
    return text
