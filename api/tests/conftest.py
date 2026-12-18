"""Keep tests independent of the developer's .env and shell (e.g. WORKFORCE_FORCE_MODEL=luna)."""

from __future__ import annotations

import os

import pytest

from pathlib import Path

from workforce.config import Settings

FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture(autouse=True)
def _isolate_env(monkeypatch):
    for key in list(os.environ):
        if key.startswith("WORKFORCE_"):
            monkeypatch.delenv(key)
    monkeypatch.setitem(Settings.model_config, "env_file", None)
    # The engine tests run against the old fixed agents (tests/fixtures). The hiring model has its own tests,
    # which point agents_dir at an empty folder so the registry comes from the database.
    monkeypatch.setenv("WORKFORCE_AGENTS_DIR", str(FIXTURES / "agents"))
    monkeypatch.setenv("WORKFORCE_OFFICE_FILE", str(FIXTURES / "office.yaml"))
    monkeypatch.setenv("WORKFORCE_PLAYBOOKS_FILE", str(FIXTURES / "playbooks.yaml"))
    monkeypatch.setenv("WORKFORCE_EVALS_DIR", str(FIXTURES / "evals"))
