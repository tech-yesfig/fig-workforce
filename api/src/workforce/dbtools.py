"""Database maintenance: apply migrations, show status, and copy all data between databases
(for example from the local SQLite file to the company PostgreSQL server)."""

from __future__ import annotations

from datetime import timezone
from typing import Any

from sqlalchemy import func, select, text
from sqlalchemy.engine import make_url

from .db import Base, Database, schema_revision


def safe_url(url: str) -> str:
    """The URL with its password hidden, for printing."""
    return make_url(url).render_as_string(hide_password=True)


async def upgrade(url: str) -> None:
    db = Database(url)
    try:
        await db.migrate()
        async with db.engine.connect() as conn:
            rev = await conn.run_sync(schema_revision)
        print(f"{safe_url(url)}: schema at revision {rev}")
    finally:
        await db.dispose()


async def status(url: str) -> None:
    db = Database(url)
    try:
        async with db.engine.connect() as conn:
            rev = await conn.run_sync(schema_revision)
            print(f"{safe_url(url)}: schema revision {rev or 'none (run: workforce db upgrade)'}")
            if rev:
                for table in Base.metadata.sorted_tables:
                    n = (await conn.execute(select(func.count()).select_from(table))).scalar()
                    print(f"  {table.name:<16} {n:>8} rows")
    finally:
        await db.dispose()


def _aware(row: dict[str, Any]) -> dict[str, Any]:
    # SQLite hands back naive datetimes; they were written as UTC, so label them UTC for Postgres.
    return {k: (v.replace(tzinfo=timezone.utc) if hasattr(v, "tzinfo") and getattr(v, "tzinfo", 1) is None else v)
            for k, v in row.items()}


async def copy(src_url: str, dst_url: str, batch: int = 500) -> int:
    """Copy every row from src to dst, keeping ids (so the audit hash chain still verifies).
    The destination must be empty; it is migrated first. Returns 0 on success."""
    src, dst = Database(src_url), Database(dst_url)
    try:
        await dst.migrate()
        async with dst.engine.connect() as d:
            busy = [t.name for t in Base.metadata.sorted_tables
                    if (await d.execute(select(func.count()).select_from(t))).scalar()]
        if busy:
            print(f"Refusing to copy: the destination already has data in {', '.join(busy)}.")
            return 2
        counts: dict[str, int] = {}
        async with src.engine.connect() as s, dst.engine.begin() as d:
            for table in Base.metadata.sorted_tables:  # parents before children (foreign keys)
                rows = [_aware(dict(r)) for r in (await s.execute(select(table).order_by(*table.primary_key.columns))).mappings()]
                for i in range(0, len(rows), batch):
                    await d.execute(table.insert(), rows[i:i + batch])
                counts[table.name] = len(rows)
            if dst.engine.dialect.name == "postgresql":
                # Explicit ids were inserted, so move each id sequence past the highest id.
                for table in Base.metadata.sorted_tables:
                    pk = list(table.primary_key.columns)
                    if len(pk) == 1 and pk[0].autoincrement is not False and pk[0].type.python_type is int:
                        await d.execute(text(
                            f"SELECT setval(pg_get_serial_sequence('{table.name}', '{pk[0].name}'), "
                            f"COALESCE(MAX({pk[0].name}), 1), MAX({pk[0].name}) IS NOT NULL) FROM {table.name}"))
        async with dst.engine.connect() as d:
            for table in Base.metadata.sorted_tables:
                n = (await d.execute(select(func.count()).select_from(table))).scalar()
                mark = "ok" if n == counts[table.name] else f"MISMATCH (source {counts[table.name]})"
                print(f"  {table.name:<16} {n:>8} rows  {mark}")
                if n != counts[table.name]:
                    return 1
        print(f"Copied {sum(counts.values())} rows from {safe_url(src_url)} to {safe_url(dst_url)}.")
        return 0
    finally:
        await src.dispose()
        await dst.dispose()
