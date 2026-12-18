# 14. Database: PostgreSQL on the company VM

Everything the office does is stored in one database: requests and tasks (`tickets`), the
conversation on each request (`ticket_comments`), chats with agents (`chat_messages`), every agent
work session with its full transcript of model turns and tool calls (`runs`), approvals and who
decided them (`approvals`), reports, agent memory, token cost per call (`usage_ledger`) and a
tamper-evident, hash-chained log of every action (`audit_log`).

Local development uses a SQLite file (`data/workforce.db`). Shared use runs on PostgreSQL.

## 1. Create the database and user (on the VM, as the postgres admin)

Use a dedicated login that owns only this database. Never give the app a superuser.

```sql
CREATE ROLE fig_workforce LOGIN PASSWORD 'choose-a-long-random-password';
CREATE DATABASE fig_workforce OWNER fig_workforce ENCODING 'UTF8' TEMPLATE template0;
REVOKE ALL ON DATABASE fig_workforce FROM PUBLIC;
\c fig_workforce
ALTER SCHEMA public OWNER TO fig_workforce;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
```

PostgreSQL 14 or newer is fine.

## 2. Network and encryption

- Allow only the API server (and, during setup, your own IP or VPN) in `pg_hba.conf`, with
  `scram-sha-256`, for example:
  `hostssl  fig_workforce  fig_workforce  203.0.113.10/32  scram-sha-256`
- Turn on TLS (`ssl = on` with a certificate) if the connection crosses any network you do not
  fully control. Prefer a VPN, a private network or an SSH tunnel over opening port 5432 to the internet.
- Firewall port 5432 to those addresses only.

## 3. Point fig-workforce at it

Put the connection string in `fig-workforce/.env` (git-ignored; never paste it in chat or commit it):

```bash
WORKFORCE_DATABASE_URL=postgresql+asyncpg://fig_workforce:PASSWORD@VM_HOST:5432/fig_workforce?ssl=require
```

Drop `?ssl=require` only on a private network or tunnel. If the password has special characters,
URL-encode them (for example `@` becomes `%40`).

## 4. Create the tables and move existing data

From `fig-workforce/api`:

```bash
uv run workforce db upgrade
uv run workforce db copy --from "sqlite+aiosqlite:///../data/workforce.db"
uv run workforce db status
uv run workforce verify-audit
```

- `db upgrade` creates every table (the API also does this on each start, so later schema changes
  apply themselves).
- `db copy` moves everything from the local file, keeping ids, so the audit chain still verifies.
  It refuses to run if the target already has data, so it can never merge or overwrite.
- Stop the API before copying so nothing is written halfway through. Keep `data/workforce.db` as a
  fallback until you are happy.

## 5. Backups and retention

- **Backups:** nightly `pg_dump -Fc fig_workforce` to storage off the VM (for example DigitalOcean
  Spaces, encrypted), keeping 30 days; or continuous archiving with pgBackRest/WAL-G for
  point-in-time restore. Test a restore once a month.
- **Retention:** transcripts in `runs` contain prompts and anything agents read, which can include
  customer data. Agree a retention period (for example 12 months for transcripts, longer for
  `audit_log` and `tickets`) and who may query the database directly.
- **Access:** humans read through the office app; direct SQL access is for the platform owner only.

## 6. Schema changes (developers)

Models live in `api/src/workforce/db.py`. After changing them:

```bash
uv run alembic revision --autogenerate -m "what changed"
```

Review the generated file in `api/src/workforce/migrations/versions/`, commit it, and the next API
start applies it.

## YesFig setup (done 2026-12-14)

- Server: the company VM (`lead-automation`, Debian, PostgreSQL 18). Database `fig_workforce`,
  owned by the login `fig_workforce`; its password is only in `fig-workforce/.env`.
- Port 5432 is not opened for this database. The app reaches it through an SSH tunnel, using the
  existing `pg_hba.conf` rule for 127.0.0.1:

  ```bash
  ssh -N -L 55433:127.0.0.1:5432 -i ~/.ssh/id_rsa_mac jebdomingo@136.117.7.155
  ```

  Keep it open while the API runs (add `-f` to run it in the background). `.env` points at
  `127.0.0.1:55433`. When the API itself moves onto the VM, change the URL to `127.0.0.1:5432` and
  drop the tunnel.
- The local data (44 rows) was copied over and the audit chain verified. `data/workforce.db` is kept
  as a fallback.

## Verified

On 2026-12-14 the full path was run against PostgreSQL 14 (Homebrew) with a copy of the local data:
upgrade, copy (44 rows, all tables), refusal of a second copy, audit-chain verification, then the API
running on PostgreSQL (new request routed by the Front Desk, comment added, new ids continuing after
the copied ones, audit chain still valid).
