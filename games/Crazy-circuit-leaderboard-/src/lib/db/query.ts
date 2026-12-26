/**
 * A small, dependency-free query builder with a supabase-js-like surface
 * (`from().select().eq()…`, `rpc()`), running on any Postgres executor.
 *
 * The executor decides WHO the query runs as: in production every query runs
 * in a transaction as the `authenticated` role with `request.jwt.claim.sub`
 * set to the signed-in host, so the Row Level Security policies and triggers
 * in supabase/migrations enforce access exactly as before.
 */

export type Executor = (sql: string, params: unknown[]) => Promise<Record<string, unknown>[]>;
export interface QueryError {
  message: string;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type QueryResult<T = any> = { data: T; error: QueryError | null };

type Filter = { sql: string; value: unknown };

const q = (ident: string) => `"${ident.replace(/"/g, '""')}"`;
/**
 * Executors receive parameters as plain JS values (objects for jsonb columns).
 * Drivers that can't serialise objects themselves can apply this helper.
 */
export const toParam = (v: unknown) =>
  v !== null && typeof v === "object" && !(v instanceof Date) && !Array.isArray(v) ? JSON.stringify(v) : v;

const COLUMN_LIST = /^\s*(\*|[a-z_][a-z0-9_]*(\s*,\s*[a-z_][a-z0-9_]*)*)\s*$/i;

export class QueryBuilder implements PromiseLike<QueryResult> {
  private op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private cols = "*";
  private rows: Record<string, unknown>[] = [];
  private patch: Record<string, unknown> = {};
  private filters: Filter[] = [];
  private orders: string[] = [];
  private lim: number | null = null;
  private returning = false;
  private singleMode: "one" | "maybe" | null = null;
  private onConflict = "";
  private ignoreDuplicates = false;

  constructor(
    private exec: Executor,
    private table: string,
  ) {
    if (!/^[a-z_][a-z0-9_]*$/.test(table)) throw new Error(`Invalid table name: ${table}`);
  }

  select(cols = "*") {
    if (!COLUMN_LIST.test(cols)) throw new Error(`Invalid column list: ${cols}`);
    this.cols = cols.replace(/\s+/g, "");
    if (this.op !== "select") this.returning = true;
    return this;
  }
  insert(rows: object | object[]) {
    this.op = "insert";
    this.rows = (Array.isArray(rows) ? rows : [rows]) as Record<string, unknown>[];
    return this;
  }
  upsert(rows: object | object[], opts: { onConflict?: string; ignoreDuplicates?: boolean } = {}) {
    this.op = "upsert";
    this.rows = (Array.isArray(rows) ? rows : [rows]) as Record<string, unknown>[];
    this.onConflict = opts.onConflict ?? "";
    this.ignoreDuplicates = !!opts.ignoreDuplicates;
    return this;
  }
  update(patch: object) {
    this.op = "update";
    this.patch = patch as Record<string, unknown>;
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }
  eq(col: string, value: unknown) {
    this.filters.push({ sql: `${q(col)} = $?`, value });
    return this;
  }
  in(col: string, values: unknown[]) {
    this.filters.push({ sql: `${q(col)}::text = any($?::text[])`, value: values.map(String) });
    return this;
  }
  order(col: string, opts: { ascending?: boolean } = {}) {
    this.orders.push(`${q(col)} ${opts.ascending === false ? "desc" : "asc"}`);
    return this;
  }
  limit(n: number) {
    this.lim = Math.max(0, Math.floor(n));
    return this;
  }
  maybeSingle() {
    this.singleMode = "maybe";
    return this;
  }
  single() {
    this.singleMode = "one";
    return this;
  }

  private build(): { sql: string; params: unknown[] } {
    const params: unknown[] = [];
    const p = (v: unknown) => {
      params.push(v);
      return `$${params.length}`;
    };
    const where = () =>
      this.filters.length
        ? " where " +
          this.filters
            .map((f) => {
              params.push(f.value);
              return f.sql.replace("$?", `$${params.length}`);
            })
            .join(" and ")
        : "";
    const ret = this.returning || this.singleMode ? ` returning ${this.cols === "*" ? "*" : this.cols.split(",").map(q).join(", ")}` : "";
    const t = `public.${q(this.table)}`;
    const selectCols = this.cols === "*" ? "*" : this.cols.split(",").map(q).join(", ");

    if (this.op === "select") {
      let sql = `select ${selectCols} from ${t}` + where();
      if (this.orders.length) sql += ` order by ${this.orders.join(", ")}`;
      if (this.lim !== null) sql += ` limit ${this.lim}`;
      return { sql, params };
    }
    if (this.op === "insert" || this.op === "upsert") {
      const cols = Array.from(new Set(this.rows.flatMap((r) => Object.keys(r))));
      const values = this.rows.map((r) => `(${cols.map((c) => (c in r ? p(r[c]) : "default")).join(", ")})`).join(", ");
      let sql = `insert into ${t} (${cols.map(q).join(", ")}) values ${values}`;
      if (this.op === "upsert") {
        const keys = this.onConflict.split(",").map((c) => c.trim()).filter(Boolean);
        const updates = cols.filter((c) => !keys.includes(c));
        sql +=
          this.ignoreDuplicates || updates.length === 0
            ? ` on conflict (${keys.map(q).join(", ")}) do nothing`
            : ` on conflict (${keys.map(q).join(", ")}) do update set ${updates.map((c) => `${q(c)} = excluded.${q(c)}`).join(", ")}`;
      }
      return { sql: sql + ret, params };
    }
    if (this.op === "update") {
      const sets = Object.entries(this.patch).map(([c, v]) => `${q(c)} = ${p(v)}`);
      return { sql: `update ${t} set ${sets.join(", ")}` + where() + ret, params };
    }
    return { sql: `delete from ${t}` + where() + ret, params };
  }

  async run(): Promise<QueryResult> {
    const { sql, params } = this.build();
    try {
      const rows = await this.exec(sql, params);
      if (this.singleMode === "one") {
        if (rows.length !== 1) return { data: null, error: { message: `expected 1 row, got ${rows.length}` } };
        return { data: rows[0], error: null };
      }
      if (this.singleMode === "maybe") return { data: rows[0] ?? null, error: null };
      return { data: this.op === "select" || this.returning ? rows : null, error: null };
    } catch (e) {
      return { data: null, error: { message: (e as Error).message } };
    }
  }

  then<A = QueryResult, B = never>(
    ok?: ((v: QueryResult) => A | PromiseLike<A>) | null,
    fail?: ((r: unknown) => B | PromiseLike<B>) | null,
  ) {
    return this.run().then(ok, fail);
  }
}

export interface DbClient {
  from(table: string): QueryBuilder;
  rpc(fn: string, args: Record<string, unknown>): Promise<QueryResult>;
}

export function createDbClient(exec: Executor): DbClient {
  return {
    from: (table) => new QueryBuilder(exec, table),
    rpc: async (fn, args) => {
      if (!/^[a-z_][a-z0-9_]*$/.test(fn)) return { data: null, error: { message: "Invalid function" } };
      const names = Object.keys(args);
      if (!names.every((n) => /^[a-z_][a-z0-9_]*$/.test(n))) return { data: null, error: { message: "Invalid argument" } };
      const sql = `select public.${q(fn)}(${names.map((n, i) => `${n} => $${i + 1}`).join(", ")}) as result`;
      try {
        const rows = await exec(sql, names.map((n) => args[n]));
        return { data: rows[0]?.result ?? null, error: null };
      } catch (e) {
        return { data: null, error: { message: (e as Error).message } };
      }
    },
  };
}
