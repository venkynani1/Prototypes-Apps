import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { HostFrame } from "@/components/host/host-frame";
import { requireSelectedCompetition } from "@/lib/data/competition";
import { canVisit } from "@/lib/engine/stage";
import { previewFinal } from "@/lib/engine/leaderboard";
import { ResultsWorkspace } from "./results-workspace";

export const metadata: Metadata = { title: "Winner reveal" };

export default async function ResultsPage() {
  const { client, state } = await requireSelectedCompetition("/host/results");
  const c = state.competition;
  if (!canVisit(c.stage, "reveal") || !state.snapshots.shortlist) redirect("/host");

  const ties = state.snapshots.final
    ? []
    : previewFinal({
        finalists: state.snapshots.shortlist.finalists,
        scores: state.scores,
        scoringMode: c.scoring_mode,
        tiebreakers: c.settings.finalTiebreakers,
        resolutions: c.settings.finalTieResolution,
      }).ties.filter((t) => t.resolution === "unresolved");

  return (
    <HostFrame
      client={client}
      state={state}
      current="reveal"
      title={c.stage === "complete" ? "Champions crowned" : "Champion reveal"}
      subtitle="You control every step. Nothing appears on the projector until you click."
    >
      <ResultsWorkspace
        competitionId={c.id}
        competitionName={c.name}
        roundNames={state.roundNames}
        stage={c.stage}
        finalSnapshot={state.snapshots.final ?? null}
        finalists={state.snapshots.shortlist.finalists}
        ties={ties}
        reveal={c.settings.reveal ?? null}
        displayMode={state.display?.mode ?? null}
        replay={state.display?.mode === "champion" ? Number((state.display.payload as { replay?: number }).replay ?? 0) : 0}
      />
    </HostFrame>
  );
}
