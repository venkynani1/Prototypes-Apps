import { NextResponse, type NextRequest } from "next/server";
import { dbConfigured } from "@/lib/env";
import { currentHost } from "@/lib/auth";
import { sql } from "@/lib/db/server";

export const dynamic = "force-dynamic";

/** Host-only: how many projector screens checked in during the last 20 seconds. */
export async function GET(req: NextRequest) {
  if (!dbConfigured()) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  const user = await currentHost();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const c = req.nextUrl.searchParams.get("c") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(c)) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const rows = await sql()`
    select count(*)::int as n
    from public.projector_heartbeats h
    join public.competitions c on c.id = h.competition_id
    where h.competition_id = ${c} and c.owner_id = ${user.id}
      and h.seen_at > now() - interval '20 seconds'`;
  return NextResponse.json({ count: rows[0]?.n ?? 0 }, { headers: { "Cache-Control": "no-store" } });
}
