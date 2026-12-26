import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Runs the real migrations (db/migrations) inside PGlite — Postgres compiled
 * to WASM — exactly as they run on Neon/any Postgres, then checks Row Level
 * Security, score validation and the idempotent state transitions.
 */
const MIGRATIONS = path.join(process.cwd(), "db", "migrations");
const U1 = "11111111-1111-1111-1111-111111111111";
const U2 = "22222222-2222-2222-2222-222222222222";

describe("database schema & RLS", () => {
  it("enforces ownership, score rules and round transitions", async () => {
    const db = new PGlite();
    for (const f of fs.readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
      await db.exec(fs.readFileSync(path.join(MIGRATIONS, f), "utf8"));
    }
    // Running every migration a second time must be harmless.
    for (const f of fs.readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
      await db.exec(fs.readFileSync(path.join(MIGRATIONS, f), "utf8"));
    }
    await db.exec(`insert into auth.users (id, email, password_hash) values ('${U1}', 'a@x.io', 'x'), ('${U2}', 'b@x.io', 'x')`);

    const failures: string[] = [];
    const as = async (uid: string | null, sql: string, params?: unknown[]) => {
      await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${uid ? "authenticated" : "anon"};`);
      try {
        return await db.query<Record<string, any>>(sql, params);
      } finally {
        await db.exec("reset role");
      }
    };
    const expectErr = async (label: string, p: Promise<unknown>, code: string) => {
      try {
        await p;
        failures.push(`${label}: expected error ${code}`);
      } catch (e) {
        if (!String((e as Error).message).includes(code)) failures.push(`${label}: got ${(e as Error).message}`);
      }
    };
    const ok = (label: string, cond: boolean) => {
      if (!cond) failures.push(label);
    };

    const c = (await as(U1, `insert into competitions (name) values ('Test') returning id`)).rows[0].id;
    await as(U1, `insert into rounds (competition_id, round_no, name) values ($1,1,'Doodle Decode'),($1,2,'Convince the Captain'),($1,3,'Order of Minds'),($1,4,'Grand Finale')`, [c]);
    const teams: string[] = [];
    for (const n of ["A", "B", "C", "D"]) teams.push((await as(U1, `insert into teams (competition_id, name, sort_order) values ($1,$2,0) returning id`, [c, "Team " + n])).rows[0].id);
    await expectErr("duplicate team name", as(U1, `insert into teams (competition_id, name) values ($1,'team a ')`, [c]), "duplicate");
    await as(U1, `insert into display_state (competition_id) values ($1)`, [c]);

    // Other host can't see
    ok("other host sees nothing", (await as(U2, `select * from competitions`)).rows.length === 0);
    await expectErr("anon cannot read auth.users", as(null, `select * from auth.users`), "permission denied");
    await expectErr("host cannot read auth.sessions", as(U1, `select * from auth.sessions`), "permission denied");
    ok("anon sees no teams", await as(null, `select * from teams`).then(r => r.rows.length === 0).catch(() => true));
    ok("anon reads display", (await as(null, `select * from display_state`)).rows.length === 1);
    await expectErr("anon cannot write display", as(null, `update display_state set mode='x' returning *`).then(r => { if (!r.rows.length) throw new Error("blocked (0 rows)"); }), "");

    // scoring before open
    await expectErr("score while locked", as(U1, `insert into scores (competition_id, team_id, round_no, value) values ($1,$2,1,10)`, [c, teams[0]]), "ROUND_NOT_OPEN");
    await as(U1, `update competitions set stage='round1' where id=$1`, [c]);
    await as(U1, `update rounds set status='open' where competition_id=$1 and round_no=1`, [c]);
    await expectErr("team add after start", as(U1, `insert into teams (competition_id, name) values ($1,'Late')`, [c]), "TEAMS_LOCKED");
    // Open scoring: large and negative values are accepted
    await as(U1, `insert into scores (competition_id, team_id, round_no, value) values ($1,$2,1,123456789.5)`, [c, teams[0]]);
    await as(U1, `update scores set value = -40 where team_id = $1 and round_no = 1`, [teams[0]]);
    ok("negative stored", (await as(U1, `select value::float8 v from scores where team_id = $1`, [teams[0]])).rows[0].v === -40);
    await as(U1, `delete from scores where team_id = $1 and round_no = 1`, [teams[0]]);
    for (const [i, t] of teams.entries()) if (i < 3) await as(U1, `insert into scores (competition_id, team_id, round_no, value) values ($1,$2,1,$3)`, [c, t, 10 * (i + 1)]);
    await expectErr("complete with missing", as(U1, `select ccl_complete_round($1,1)`, [c]), "MISSING_SCORES");
    await as(U1, `insert into scores (competition_id, team_id, round_no, value) values ($1,$2,1,0)`, [c, teams[3]]);
    ok("complete ok", (await as(U1, `select ccl_complete_round($1,1) r`, [c])).rows[0].r === "ok");
    ok("complete idempotent", (await as(U1, `select ccl_complete_round($1,1) r`, [c])).rows[0].r === "already");
    await expectErr("edit after lock", as(U1, `update scores set value=5 where team_id=$1 and round_no=1`, [teams[0]]), "ROUND_NOT_OPEN");
    await expectErr("other host complete", as(U2, `select ccl_complete_round($1,1)`, [c]), "NOT_FOUND");
    await as(U1, `insert into leaderboard_snapshots (competition_id, kind, payload) values ($1,'round1','{}')`, [c]);

    // open round 2, reopen round 1 requires invalidate
    await as(U1, `update competitions set stage='round2' where id=$1`, [c]);
    await as(U1, `update rounds set status='open' where competition_id=$1 and round_no=2`, [c]);
    await expectErr("reopen without invalidate", as(U1, `select ccl_reopen_round($1,1,false,'typo')`, [c]), "DOWNSTREAM_FINALIZED");
    await expectErr("reopen without reason", as(U1, `select ccl_reopen_round($1,1,true,'')`, [c]), "REASON_REQUIRED");
    ok("reopen invalidate", (await as(U1, `select ccl_reopen_round($1,1,true,'typo') r`, [c])).rows[0].r === "ok");
    const st = (await as(U1, `select stage from competitions where id=$1`, [c])).rows[0].stage;
    ok("stage back to round1: " + st, st === "round1");
    ok("snapshot removed", (await as(U1, `select count(*)::int n from leaderboard_snapshots where competition_id=$1`, [c])).rows[0].n === 0);
    ok("round2 locked", (await as(U1, `select status from rounds where competition_id=$1 and round_no=2`, [c])).rows[0].status === "locked");
    ok("display holding", (await as(U1, `select mode from display_state where competition_id=$1`, [c])).rows[0].mode === "holding");

    // final round finalist guard
    await as(U1, `select ccl_complete_round($1,1)`, [c]);
    await db.exec(`update rounds set status='open' where round_no=4`);
    await expectErr("non-finalist final score", as(U1, `insert into scores (competition_id, team_id, round_no, value) values ($1,$2,4,10)`, [c, teams[0]]), "NOT_A_FINALIST");

    ok("reset", (await as(U1, `select ccl_reset_competition($1) r`, [c])).rows[0].r === "ok");
    ok("scores wiped", (await as(U1, `select count(*)::int n from scores`)).rows[0].n === 0);
    ok("audit rows", (await as(U1, `select count(*)::int n from host_actions where competition_id=$1`, [c])).rows[0].n >= 4);
    await as(U1, `delete from competitions where id=$1`, [c]);
    ok("cascade delete", (await as(U1, `select count(*)::int n from teams`)).rows[0].n === 0);

    expect(failures).toEqual([]);
  });
});
