import { afterAll, beforeAll, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import postgres from "postgres";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createDbClient } from "@/lib/db/query";
import * as ops from "@/lib/data/ops";
import { createDemoCompetition } from "@/lib/data/demo";

/**
 * Exercises the exact production path: scripts/migrate.mjs over the wire,
 * then postgres.js with per-transaction role switching (as in
 * src/lib/db/server.ts) against a real Postgres wire-protocol server.
 */
const PORT = 5600 + Math.floor(Math.random() * 300);
const URL = `postgres://postgres:x@127.0.0.1:${PORT}/postgres`;
let server: PGLiteSocketServer;
let sql: ReturnType<typeof postgres>;

beforeAll(async () => {
  const db = await PGlite.create();
  server = new PGLiteSocketServer({ db, port: PORT, host: "127.0.0.1" });
  await server.start();
  const env = { ...process.env, DATABASE_URL_UNPOOLED: URL };
  // async: the in-process database server must keep serving while the child runs
  const run = promisify(execFile);
  const first = await run("node", ["scripts/migrate.mjs"], { env });
  expect(first.stdout).toContain("applied");
  const second = await run("node", ["scripts/migrate.mjs"], { env });
  expect(second.stdout).toContain("up to date");
  sql = postgres(URL, { max: 1, prepare: false, ssl: false, onnotice: () => {} });
}, 60_000);

afterAll(async () => {
  await sql?.end();
  await server?.stop();
});

const dbAs = (userId: string | null) =>
  createDbClient(
    async (text, params) =>
      (await sql.begin(async (tx) => {
        await tx`select set_config('role', ${userId ? "authenticated" : "anon"}, true),
                        set_config('request.jwt.claim.sub', ${userId ?? ""}, true)`;
        return tx.unsafe(text, params as never[]);
      })) as unknown as Record<string, unknown>[],
  );

it("runs a whole competition through the production driver with RLS", async () => {
  const [u] = await sql`insert into auth.users (email, password_hash) values ('host@test.dev', 'x') returning id`;
  const db = { client: dbAs(u.id as string), userId: u.id as string };
  const id = await createDemoCompetition(db);

  const s = await ops.loadState(db, id);
  expect(s.competition.stage).toBe("reveal");
  expect(s.snapshots.final!.rows[0].name).toBe("Team Voltage");
  expect(typeof s.snapshots.round1).toBe("object"); // jsonb round-trips as objects

  const anon = dbAs(null);
  const d = await anon.from("display_state").select("competition_id,mode").eq("competition_id", id).maybeSingle();
  expect(d.data?.mode).toBe("final_suspense");
  expect((await anon.from("teams").select("id")).error).toBeTruthy();
  expect((await anon.from("scores").select("value")).error).toBeTruthy();

  const [other] = await sql`insert into auth.users (email, password_hash) values ('other@test.dev', 'x') returning id`;
  const intruder = dbAs(other.id as string);
  expect((await intruder.from("competitions").select("id")).data).toEqual([]);

  await ops.reopenRound(db, id, 2, true, "driver test");
  expect((await ops.loadState(db, id)).competition.stage).toBe("round2");
}, 60_000);
