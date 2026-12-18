"""Runtime settings, read from environment variables (prefix WORKFORCE_) or a .env file."""

from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

from dotenv import dotenv_values
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[3]  # fig-workforce/

# Load fig-workforce/.env (git-ignored) into the process environment, so provider keys such as
# OPENAI_API_KEY and ANTHROPIC_API_KEY are found wherever the command runs from.
# The file wins for provider keys and other non-WORKFORCE_ values, so a stale key exported in a shell
# profile can never replace the project's own. WORKFORCE_* settings set in the shell still win, which lets
# tests and demo runs point at another database or model without editing .env.
for _key, _value in dotenv_values(ROOT / ".env").items():
    if _value is not None and not (_key.startswith("WORKFORCE_") and _key in os.environ):
        os.environ[_key] = _value


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="WORKFORCE_", env_file=ROOT / ".env", extra="ignore")

    # Storage. SQLite for local development; Postgres in staging and production, e.g.
    # postgresql+asyncpg://workforce:secret@db:5432/workforce
    database_url: str = f"sqlite+aiosqlite:///{ROOT / 'data' / 'workforce.db'}"

    # Where agent specs, model routing, knowledge base and evals live (all in git).
    agents_dir: Path = ROOT / "agents"  # agents live in the database; YAML files here are a test-only override
    office_file: Path = ROOT / "config" / "office.yaml"
    models_file: Path = ROOT / "config" / "models.yaml"
    knowledge_dir: Path = ROOT / "knowledge"
    evals_dir: Path = ROOT / "evals"

    # Worker behaviour.
    worker_enabled: bool = True
    max_concurrent_runs: int = 4
    worker_poll_seconds: float = 2.0
    timezone: str = "America/Chicago"

    # Shared bearer token for the dashboard and API. Leave empty only on a laptop.
    # Production puts the app behind SSO (Google Workspace / Cloudflare Access / IAP).
    api_token: str = ""

    # Allowed browser origins for the office UI during development.
    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]

    # Global kill switch: when true, no agent run starts and running loops stop at the next turn.
    kill_switch: bool = False
    # Route every agent to one model alias, e.g. WORKFORCE_FORCE_MODEL=demo for an offline demo.
    force_model: str = ""

    # ---- Login. The office is behind a sign-in; every user is an admin.
    # False only for tests and throwaway demos: then the API is open to anyone who can reach it.
    auth_required: bool = True
    # First account, created at start if no user has this email yet. Later changes to the password
    # here do not overwrite the stored one; use `workforce user reset <email>`.
    admin_email: str = ""
    admin_password: str = ""
    session_hours: int = 12  # signed out after this long without activity
    session_max_days: int = 7  # and at most this long after signing in
    # "auto" marks the session cookie Secure when the request came over https. Set true behind a
    # TLS-terminating proxy that does not forward the scheme.
    cookie_secure: str = "auto"

    # ---- Connections (read-only watchers) and the brain that reacts to what they report.
    # Key that encrypts stored connection credentials (Fernet). Without it, credentials can only be
    # given as "env:NAME" pointers to environment variables.
    secret_key: str = ""
    connections_enabled: bool = True
    # Allow watching addresses on private networks (a staging box, a game served on localhost).
    allow_private_targets: bool = False
    # Folders on this server that "local code" connections may read. Empty = none.
    code_roots: list[Path] = []
    playbooks_file: Path = ROOT / "config" / "playbooks.yaml"
    # Brake on runaway reactions: the brain opens at most this many tickets per hour by itself.
    brain_max_tickets_per_hour: int = 30
    signal_retention_days: int = 90  # quiet signals older than this are deleted
    # Chrome or Chromium binary for playtests (the game lab). Empty = look in the usual places.
    chrome_bin: str = ""
    playtest_dir: Path = ROOT / "data" / "playtests"

    # Agent browsers (Lightpanda). Path to the binary if it is not on PATH or in fig-workforce/.bin/.
    lightpanda_bin: str = ""
    browser_file: Path = ROOT / "config" / "browser.yaml"

    # ---- Hiring and training.
    # Training uploads (files and voice notes) are stored here, one folder per agent and session.
    training_dir: Path = ROOT / "data" / "training"
    # Speech-to-text for voice notes and audio files (OpenAI, interim until the self-hosted model).
    transcribe_model: str = "whisper-1"
    # The Reporter writes the team briefing at these local times every day, in `briefing_timezone`, so the
    # times stay right across daylight saving. Set in .env as e.g. WORKFORCE_BRIEFING_TIMES='["08:00","12:00","17:00"]'.
    briefing_times: list[str] = ["08:00", "12:00", "17:00"]
    briefing_timezone: str = "America/Los_Angeles"
    # A time missed by more than this many minutes (the server was down) is skipped: the next one covers it.
    briefing_late_minutes: int = 120


@lru_cache
def get_settings() -> Settings:
    return Settings()
