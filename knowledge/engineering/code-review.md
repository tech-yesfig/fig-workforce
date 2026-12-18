# Code review guidelines

Owner: Tech lead. Last reviewed: 2026-12-13. Status: draft.

## What to check, in order
1. Correctness: logic errors, edge cases, off-by-one, null/undefined handling, race conditions.
2. Security: injection (SQL, shell, HTML), secrets in code, missing auth or permission checks, unsafe deserialisation, SSRF, insecure defaults.
3. Data: migrations that lose data, missing indexes on new queries, personal data in logs.
4. Tests: changed behaviour without tests; tests that do not assert anything.
5. Maintainability: only when it causes real risk. Skip style nits that a linter would catch.

## Output format
Numbered findings, most severe first: location, problem, why it matters, concrete fix.
Then a risk rating (low / medium / high) and what the human reviewer must look at.
"No issues found" is a valid review.

## Stacks in use
Next.js / React / TypeScript, Python (FastAPI, uv), Godot 4 (GDScript), Phaser 3, Expo / React Native, Postgres.
