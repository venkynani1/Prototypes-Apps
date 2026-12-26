import "server-only";
import postgres from "postgres";
import { databaseUrl } from "@/lib/env";
import { createDbClient, type DbClient, type Executor } from "./query";

type Sql = ReturnType<typeof postgres>;
const globalForDb = globalThis as unknown as { __cclSql?: Sql };

/** One small connection pool per server instance (works with Neon's pooler). */
export function sql(): Sql {
  if (!globalForDb.__cclSql) {
    const url = databaseUrl();
    if (!url) throw new Error("DATABASE_NOT_CONFIGURED");
    const local = /localhost|127\.0\.0\.1/.test(url);
    globalForDb.__cclSql = postgres(url, {
      max: Number(process.env.DB_POOL_MAX ?? 5),
      prepare: false, // required for transaction-mode poolers
      ssl: local ? false : "require",
      idle_timeout: 20,
      connect_timeout: 15,
      onnotice: () => {},
    });
  }
  return globalForDb.__cclSql;
}

/**
 * A client whose queries run as the `authenticated` role for `userId`
 * (or as `anon` when null). Row Level Security therefore applies to every
 * query exactly as defined in the migrations.
 */
export function dbAs(userId: string | null): DbClient {
  const exec: Executor = async (text, params) =>
    (await sql().begin(async (tx) => {
      await tx`select set_config('role', ${userId ? "authenticated" : "anon"}, true),
                      set_config('request.jwt.claim.sub', ${userId ?? ""}, true)`;
      return tx.unsafe(text, params as never[]);
    })) as unknown as Record<string, unknown>[];
  return createDbClient(exec);
}
