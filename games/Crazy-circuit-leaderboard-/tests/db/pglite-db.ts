/**
 * Test database: PGlite (real Postgres in WASM) with the real migrations, and
 * a DbClient whose queries run as `authenticated`/`anon` with the host's id —
 * the same thing src/lib/db/server.ts does against Neon in production.
 */
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";
import { createDbClient, toParam, type DbClient } from "@/lib/db/query";

export async function createTestDatabase() {
  const db = new PGlite();
  const dir = path.join(process.cwd(), "db", "migrations");
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(fs.readFileSync(path.join(dir, f), "utf8"));
  }
  return db;
}

export async function addUser(db: PGlite, id: string) {
  await db.query(`insert into auth.users (id, email, password_hash) values ($1, $2, 'test')`, [id, `${id.slice(0, 8)}@test.dev`]);
}

let queue: Promise<unknown> = Promise.resolve();

/** A client acting as the given host (or anon when null). Queries are serialised. */
export function clientFor(db: PGlite, userId: string | null): DbClient {
  return createDbClient(async (sql, params) => {
    const run = queue.then(async () =>
      db.transaction(async (tx) => {
        await tx.query(`select set_config('role', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [
          userId ? "authenticated" : "anon",
          userId ?? "",
        ]);
        const r = await tx.query(sql, params.map(toParam));
        return r.rows as Record<string, unknown>[];
      }),
    );
    queue = run.catch(() => undefined);
    return run;
  });
}
