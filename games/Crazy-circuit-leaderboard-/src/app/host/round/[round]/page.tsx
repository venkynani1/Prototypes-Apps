import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { HostFrame } from "@/components/host/host-frame";
import { requireSelectedCompetition } from "@/lib/data/competition";
import { canVisit, stageForRound } from "@/lib/engine/stage";
import type { RoundNo } from "@/lib/engine/types";
import { RoundWorkspace } from "./round-workspace";

export async function generateMetadata({ params }: { params: Promise<{ round: string }> }): Promise<Metadata> {
  const { round } = await params;
  return { title: `Round ${round} scoring` };
}

export default async function RoundPage({ params }: { params: Promise<{ round: string }> }) {
  const { round: raw } = await params;
  const round = Number(raw);
  if (round !== 1 && round !== 2) notFound();
  const { client, state } = await requireSelectedCompetition(`/host/round/${round}`);
  const stage = stageForRound(round as RoundNo);
  if (!canVisit(state.competition.stage, stage)) redirect("/host");

  const c = state.competition;
  const prevRounds = ([1, 2] as RoundNo[]).filter((r) => r < round);
  const rows = state.teams.map((t) => ({
    teamId: t.id,
    name: t.name,
    order: t.order,
    previous: prevRounds.map((r) => state.scores[t.id]?.[r] ?? null),
    value: state.scores[t.id]?.[round as RoundNo] ?? null,
  }));
  const snapshot = state.snapshots[`round${round}` as "round1" | "round2"] ?? null;
  const d = state.display;
  const showing =
    d?.mode === "leaderboard" && (d.payload as { roundNo?: number }).roundNo === round
      ? { page: Number((d.payload as { page?: number }).page ?? 0), view: ((d.payload as { view?: string }).view ?? "table") as "table" | "podium" }
      : null;

  return (
    <HostFrame
      client={client}
      state={state}
      current={stage}
      title={`Round ${round} — ${state.roundNames[round as RoundNo]}`}
      subtitle={
        state.rounds[round as RoundNo].status === "completed"
          ? "Round locked. Display the leaderboard when you're ready, then move on."
          : round === 1
            ? "Enter every team's score. Blank means not scored yet; 0 is a real score."
            : "Enter this round's scores. Totals add up across rounds and are visible only to you."
      }
    >
      <RoundWorkspace
        competitionId={c.id}
        round={round}
        rows={rows}
        previousLabels={prevRounds.map((r) => `R${r}`)}
        roundName={state.roundNames[round as RoundNo]}
        nextRoundName={round === 1 ? state.roundNames[2] : null}
        status={state.rounds[round as RoundNo].status}
        isActiveStage={c.stage === stage}
        snapshot={snapshot}
        showing={showing}
        displayMode={d?.mode ?? null}
        competitionName={c.name}
        roundNames={state.roundNames}
      />
    </HostFrame>
  );
}
