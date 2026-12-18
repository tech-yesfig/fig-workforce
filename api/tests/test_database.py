"""Migrations and the data-copy command (SQLite here; the same code was checked on PostgreSQL)."""

from __future__ import annotations

from sqlalchemy import select

from workforce import dbtools
from workforce.db import Database, Ticket, audit, schema_revision


async def _rev(db: Database) -> str | None:
    async with db.engine.connect() as conn:
        return await conn.run_sync(schema_revision)


async def test_database_made_before_migrations_is_adopted(tmp_path):
    from alembic import command
    from sqlalchemy import text

    from workforce.db import _alembic_config

    db = Database(f"sqlite+aiosqlite:///{tmp_path / 'old.db'}")
    async with db.engine.begin() as conn:  # a database as it was before Alembic: the baseline tables, no version table
        await conn.run_sync(lambda c: command.upgrade(_alembic_config(c), "0001"))
        await conn.execute(text("DROP TABLE alembic_version"))
    await db.migrate()
    assert await _rev(db) == "0003"
    async with db.sessions() as s:  # later migrations ran on top: the new column and tables are there
        s.add(Ticket(title="From a signal", assignee="EXE-00", created_by="brain", untrusted=True))
        await s.commit()
    await db.migrate()  # idempotent
    await db.dispose()


async def test_copy_keeps_ids_and_refuses_non_empty_target(tmp_path):
    src_url = f"sqlite+aiosqlite:///{tmp_path / 'src.db'}"
    dst_url = f"sqlite+aiosqlite:///{tmp_path / 'dst.db'}"
    src = Database(src_url)
    await src.migrate()
    async with src.sessions() as s:
        s.add(Ticket(id=7, title="Duplicated vendor charge", assignee="FIN-02", created_by="human:jeb"))
        await audit(s, "human:jeb", "ticket.create", "ticket:7")
        await s.commit()
    await src.dispose()

    assert await dbtools.copy(src_url, dst_url) == 0
    dst = Database(dst_url)
    async with dst.sessions() as s:
        assert (await s.execute(select(Ticket.id, Ticket.title))).one() == (7, "Duplicated vendor charge")
    await dst.dispose()
    assert await dbtools.copy(src_url, dst_url) == 2  # never merges into a database that has data
