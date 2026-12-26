import { NextResponse, type NextRequest } from "next/server";
import { loadCompetitionState } from "@/lib/data/load";
import { buildResultsCsv } from "@/lib/engine/export";
import { dbConfigured } from "@/lib/env";
import { currentHost } from "@/lib/auth";
import { dbAs } from "@/lib/db/server";

/** CSV exports. Authorised by the host session; RLS limits data to their own competitions. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  if (!dbConfigured()) return NextResponse.json({ error: "Database is not configured" }, { status: 503 });
  const user = await currentHost();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

  const state = await loadCompetitionState(dbAs(user.id), id);
  if (!state) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const type = req.nextUrl.searchParams.get("type") === "finalists" ? "finalists" : "full";
  if (type === "finalists" && !state.snapshots.shortlist) {
    return NextResponse.json({ error: "Finalists have not been confirmed yet" }, { status: 409 });
  }
  const csv = buildResultsCsv({
    teams: state.teams,
    scores: state.scores,
    shortlist: state.snapshots.shortlist ?? null,
    final: state.snapshots.final ?? null,
    roundNames: state.roundNames,
    finalistsOnly: type === "finalists",
  });
  const slug = state.competition.name.replace(/[^\w-]+/g, "-").replace(/-+/g, "-").toLowerCase().slice(0, 60) || "competition";
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slug}-${type === "finalists" ? "finalist" : "complete"}-results.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
