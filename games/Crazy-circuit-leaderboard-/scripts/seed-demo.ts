/**
 * Seed a demo competition (20 teams, three completed rounds, five finalists,
 * final scores entered, champion ready to reveal).
 *
 *   npm run seed:demo
 *
 * Env (.env.local is loaded automatically):
 *   DATABASE_URL                          – Postgres connection string (Neon etc.)
 *   DEMO_HOST_EMAIL, DEMO_HOST_PASSWORD   – host account that will own the demo
 *                                           (created if it doesn't exist yet)
 *
 * The demo is always a NEW competition flagged as demo; existing competitions are never touched.
 */
import { config } from "dotenv";
import postgres from "postgres";
import { randomBytes, scryptSync } from "node:crypto";
import { createDbClient } from "../src/lib/db/query";
import { createDemoCompetition } from "../src/lib/data/demo";

config({ path: ".env.local" });
config();

async function main() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.DATABASE_URL_UNPOOLED;
  const email = process.env.DEMO_HOST_EMAIL?.trim().toLowerCase();
  const password = process.env.DEMO_HOST_PASSWORD;
  if (!url || !email || !password) throw new Error("Set DATABASE_URL, DEMO_HOST_EMAIL and DEMO_HOST_PASSWORD.");

  const sql = postgres(url, { max: 1, prepare: false, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : "require", onnotice: () => {} });
  try {
    let [user] = await sql`select id from auth.users where email = ${email}`;
    if (!user) {
      const salt = randomBytes(16);
      const hash = scryptSync(password, salt, 64);
      [user] = await sql`insert into auth.users (email, password_hash)
        values (${email}, ${`scrypt$${salt.toString("base64")}$${hash.toString("base64")}`}) returning id`;
      console.log(`Created host ${email}.`);
    }
    const userId = user.id as string;
    const client = createDbClient(
      async (text, params) =>
        (await sql.begin(async (tx) => {
          await tx`select set_config('role', 'authenticated', true), set_config('request.jwt.claim.sub', ${userId}, true)`;
          return tx.unsafe(text, params as never[]);
        })) as unknown as Record<string, unknown>[],
    );
    const id = await createDemoCompetition({ client, userId });
    console.log(`Demo competition created: ${id}`);
    console.log(`Projector URL: /display?c=${id}`);
  } finally {
    await sql.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
