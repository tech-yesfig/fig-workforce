"""Command line: serve the API, validate agent specs, run evals, verify the audit chain."""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import sys


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="workforce")
    sub = parser.add_subparsers(dest="cmd", required=True)
    serve = sub.add_parser("serve", help="run the API, worker and WebSocket server")
    serve.add_argument("--host", default="127.0.0.1")
    serve.add_argument("--port", type=int, default=8000)
    serve.add_argument("--reload", action="store_true")
    sub.add_parser("validate", help="validate agents/*.yaml, config/office.yaml and config/models.yaml")
    ev = sub.add_parser("eval", help="run golden-task evals (see evals/README.md)")
    ev.add_argument("--agent", action="append", help="agent id (repeatable); default all with eval files")
    ev.add_argument("--model", action="append", help="model alias to test (repeatable); default each agent's primary")
    ev.add_argument("--out", default=None, help="write JSON results here")
    sub.add_parser("verify-audit", help="check the audit log hash chain")
    db = sub.add_parser("db", help="database: apply migrations, show status, copy data between databases")
    dbsub = db.add_subparsers(dest="db_cmd", required=True)
    dbsub.add_parser("upgrade", help="apply migrations to WORKFORCE_DATABASE_URL (the API also does this on start)")
    dbsub.add_parser("status", help="show schema revision and row counts")
    cp = dbsub.add_parser("copy", help="copy all data from another database into WORKFORCE_DATABASE_URL (must be empty)")
    cp.add_argument("--from", dest="src", required=True, help="source URL, e.g. sqlite+aiosqlite:///../data/workforce.db")
    user = sub.add_parser("user", help="accounts that can sign in to the office (everyone is an admin)")
    usub = user.add_subparsers(dest="user_cmd", required=True)
    add = usub.add_parser("add", help="create an account; prints a temporary password once")
    add.add_argument("email")
    add.add_argument("--name", default="")
    reset = usub.add_parser("reset", help="set a new temporary password and sign the person out everywhere")
    reset.add_argument("email")
    usub.add_parser("list", help="list accounts")
    sub.add_parser("secret-key", help="print a new WORKFORCE_SECRET_KEY (encrypts stored connection credentials)")
    args = parser.parse_args(argv)

    if args.cmd == "serve":
        import uvicorn

        uvicorn.run("workforce.main:create_app", factory=True, host=args.host, port=args.port, reload=args.reload)
        return 0
    if args.cmd == "validate":
        return _validate()
    if args.cmd == "eval":
        from .evals import run_evals

        return asyncio.run(run_evals(args.agent, args.model, args.out))
    if args.cmd == "verify-audit":
        return asyncio.run(_verify_audit())
    if args.cmd == "user":
        return asyncio.run(_user(args))
    if args.cmd == "secret-key":
        from .connections.secrets import new_key

        print(new_key())
        return 0
    if args.cmd == "db":
        from . import dbtools
        from .config import get_settings

        url = get_settings().database_url
        if args.db_cmd == "upgrade":
            asyncio.run(dbtools.upgrade(url))
            return 0
        if args.db_cmd == "status":
            asyncio.run(dbtools.status(url))
            return 0
        if args.db_cmd == "copy":
            return asyncio.run(dbtools.copy(args.src, url))
    return 1


def _validate() -> int:
    from .config import get_settings
    from .llm.router import ModelRouter
    from .registry import Registry
    from .runtime.tools import tools_for

    settings = get_settings()
    registry = Registry.load(settings.agents_dir, settings.office_file)
    router = ModelRouter.from_file(settings.models_file)
    models = router.config.get("models", {})
    problems = []
    for spec in registry.agents.values():
        tools_for(spec)
        alias = spec.model.primary or router.default_alias
        if alias not in models:
            problems.append(f"{spec.id}: unknown model alias {alias}")
        else:
            provider = router.config["providers"][models[alias]["provider"]]
            if provider.get("external") and not spec.data_policy.allow_external_llm:
                problems.append(f"{spec.id}: data policy forbids external model {alias}")
    from .brain import load_playbook
    from .connections.catalog import TYPES

    for spec in registry.agents.values():
        for need in spec.needs:
            for t in need.connection:
                if t not in TYPES:
                    problems.append(f"{spec.id}: needs unknown connection type {t}")
    rules = 0
    try:
        rules = len(load_playbook(settings.playbooks_file, registry).rules)
    except Exception as e:  # noqa: BLE001 - show any mistake in the file
        problems.append(f"config/playbooks.yaml: {e}")
    for p in problems:
        print("ERROR", p)
    print(f"{len(registry.agents)} agents, {len(registry.office.departments)} departments, {len(models)} model aliases, "
          f"{rules} reaction rules" + (" — OK" if not problems else ""))
    return 1 if problems else 0


async def _user(args: argparse.Namespace) -> int:
    from sqlalchemy import select

    from . import auth
    from .config import get_settings
    from .db import Database, User

    db = Database(get_settings().database_url)
    await db.create_all()
    try:
        async with db.sessions() as s:
            if args.user_cmd == "list":
                for u in (await s.execute(select(User).order_by(User.id))).scalars():
                    print(f"{u.id:>3}  {u.email}  {u.name}  {'disabled' if u.disabled else 'active'}"
                          f"  last sign-in: {u.last_login_at:%Y-%m-%d %H:%M}" if u.last_login_at else f"{u.id:>3}  {u.email}  {u.name}  "
                          f"{'disabled' if u.disabled else 'active'}  never signed in")
                return 0
            password = auth.generate_password()
            try:
                if args.user_cmd == "add":
                    await auth.create_user(s, args.email, args.name, password, "cli", must_change=True)
                else:
                    user = (await s.execute(select(User).where(User.email == auth.normalize_email(args.email)))).scalar()
                    if user is None:
                        print("No account with that email")
                        return 1
                    user.disabled = False
                    await auth.set_password(s, user, password, "cli", must_change=True)
            except auth.AuthError as e:
                print(e)
                return 1
            await s.commit()
        print(f"Temporary password (shown once; it must be changed at first sign-in): {password}")
        return 0
    finally:
        await db.dispose()


async def _verify_audit() -> int:
    from sqlalchemy import select

    from .config import get_settings
    from .db import AuditLog, Database

    db = Database(get_settings().database_url)
    prev = ""
    async with db.sessions() as s:
        for row in (await s.execute(select(AuditLog).order_by(AuditLog.id))).scalars():
            body = json.dumps({"actor": row.actor, "action": row.action, "target": row.target, "detail": row.detail}, sort_keys=True, default=str)
            if row.prev_hash != prev or hashlib.sha256((prev + body).encode()).hexdigest() != row.hash:
                print(f"BROKEN at audit row {row.id}")
                return 1
            prev = row.hash
    await db.dispose()
    print("audit chain OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
