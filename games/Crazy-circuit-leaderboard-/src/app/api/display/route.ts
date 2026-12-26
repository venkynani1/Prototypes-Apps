import { NextResponse, type NextRequest } from "next/server";
import { dbConfigured } from "@/lib/env";
import { dbAs, sql } from "@/lib/db/server";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Public, read-only projector feed. Runs as the `anon` database role, which
 * can read nothing but display_state (only what the host has published).
 */
export async function GET(req: NextRequest) {
  if (!dbConfigured()) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  const c = req.nextUrl.searchParams.get("c");
  const clientId = req.nextUrl.searchParams.get("client");
  if (c && !UUID.test(c)) return NextResponse.json({ error: "invalid" }, { status: 400 });

  const anon = dbAs(null);
  let query = anon.from("display_state").select("competition_id,mode,payload,timer,settings,seq,updated_at");
  query = c ? query.eq("competition_id", c) : query.order("updated_at", { ascending: false }).limit(1);
  const { data, error } = await query.maybeSingle();
  if (error) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  if (!data) return NextResponse.json({ state: null }, { headers: { "Cache-Control": "no-store" } });

  if (clientId && /^[A-Za-z0-9-]{8,64}$/.test(clientId)) {
    // Heartbeat for the host's "projector connected" indicator (throttled to one write per 5s).
    await sql()`
      insert into public.projector_heartbeats (competition_id, client_id, seen_at)
      values (${data.competition_id as string}, ${clientId}, now())
      on conflict (competition_id, client_id) do update set seen_at = excluded.seen_at
      where projector_heartbeats.seen_at < now() - interval '5 seconds'`.catch(() => {});
  }

  return NextResponse.json({ state: data }, { headers: { "Cache-Control": "no-store" } });
}
