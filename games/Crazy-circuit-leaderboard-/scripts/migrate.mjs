/**
 * Applies db/migrations/*.sql to the database before every build.
 *
 * On Vercel with a Neon (or any Postgres) integration, the connection string
 * is injected automatically, so every deployment brings the schema up to date
 * with no manual SQL. Each file runs once (tracked in ccl_schema_migrations)
 * inside a transaction. Without a database URL (e.g. local builds) it skips.
 */
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { randomBytes, scryptSync } from "node:crypto";

// Prefer a direct (unpooled) connection for DDL.
const url =
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.POSTGRES_URL_NON_POOLING ||
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL;

if (!url) {
  console.log("[migrate] No database URL found — skipping migrations.");
  process.exit(0);
}

const local = /localhost|127\.0\.0\.1/.test(url);
const sql = postgres(url, {
  ssl: local ? false : "require",
  max: 1,
  prepare: false,
  onnotice: () => {},
  connect_timeout: 30,
});

const dir = path.join(process.cwd(), "db", "migrations");
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();

try {
  await sql`create table if not exists public.ccl_schema_migrations (
    name text primary key,
    applied_at timestamptz not null default now()
  )`;
  await sql`alter table public.ccl_schema_migrations enable row level security`;

  const done = new Set((await sql`select name from public.ccl_schema_migrations`).map((r) => r.name));
  let applied = 0;
  for (const file of files) {
    if (done.has(file)) continue;
    const body = fs.readFileSync(path.join(dir, file), "utf8");
    await sql.begin(async (tx) => {
      await tx.unsafe(body);
      await tx`insert into public.ccl_schema_migrations (name) values (${file})`;
    });
    console.log(`[migrate] applied ${file}`);
    applied++;
  }
  console.log(applied ? `[migrate] ${applied} migration(s) applied.` : "[migrate] Database is up to date.");

  // Optional: make sure a host account exists with the given password.
  // Set HOST_EMAIL and HOST_PASSWORD as (sensitive) environment variables to
  // create a host or reset its password on the next deploy.
  const hostEmail = process.env.HOST_EMAIL?.trim().toLowerCase();
  const hostPassword = process.env.HOST_PASSWORD;
  if (hostEmail && hostPassword) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(hostEmail) || hostPassword.length < 8) {
      console.warn("[migrate] HOST_EMAIL/HOST_PASSWORD ignored: need a valid email and a password of 8+ characters.");
    } else {
      const salt = randomBytes(16);
      const hash = `scrypt$${salt.toString("base64")}$${scryptSync(hostPassword, salt, 64).toString("base64")}`;
      await sql`insert into auth.users (email, password_hash) values (${hostEmail}, ${hash})
                on conflict (email) do update set password_hash = excluded.password_hash`;
      console.log(`[migrate] Host account ready: ${hostEmail}`);
    }
  }
} catch (e) {
  console.error("[migrate] FAILED:", e.message);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
