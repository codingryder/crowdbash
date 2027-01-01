"""
One-shot migration runner — applies every backend/migrations/*.sql file
in lexicographic order against the DB pointed to by $DATABASE_URL.

Run from backend/:
    DATABASE_URL='postgresql://user:pw@host/db?sslmode=require' \
        python scripts/apply_migrations.py

Idempotent: every migration uses `IF NOT EXISTS` / `IF EXISTS`, so re-running
on a partially-migrated DB is safe.
"""
import asyncio
import os
import sys
from pathlib import Path

import asyncpg


async def main() -> int:
    url = os.environ.get("DATABASE_URL")
    if not url:
        print("ERROR: DATABASE_URL env var is required", file=sys.stderr)
        return 1

    # asyncpg uses `ssl=require`, not `sslmode=require`. Strip the query so
    # we can pass ssl explicitly.
    bare_url = url.split("?", 1)[0]
    bare_url = bare_url.replace("postgresql+asyncpg://", "postgresql://")
    needs_ssl = "sslmode=require" in url or "neon.tech" in url

    migrations_dir = Path(__file__).resolve().parent.parent / "migrations"
    files = sorted(migrations_dir.glob("*.sql"))
    if not files:
        print(f"ERROR: no .sql files found in {migrations_dir}", file=sys.stderr)
        return 1

    print(f"Applying {len(files)} migration(s) to {bare_url.split('@')[-1]}")
    conn = await asyncpg.connect(bare_url, ssl="require" if needs_ssl else None)
    try:
        for f in files:
            sql = f.read_text()
            print(f"  → {f.name} ({len(sql)} chars)")
            await conn.execute(sql)
        print("All migrations applied.")
    finally:
        await conn.close()
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
