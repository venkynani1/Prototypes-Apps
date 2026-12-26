import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { HostFrame } from "@/components/host/host-frame";
import { requireSelectedCompetition } from "@/lib/data/competition";
import { canVisit } from "@/lib/engine/stage";
import { FinalWorkspace } from "./final-workspace";

export const metadata: Metadata = { title: "Final round scoring" };

export default async function FinalPage() {
  const { client, state } = await requireSelectedCompetition("/host/final");
  const c = state.competition;
  if (!canVisit(c.stage, "final") || !state.snapshots.shortlist) redirect("/host");
  const finalists = state.snapshots.shortlist.finalists;
  return (
    <HostFrame
      client={client}
      state={state}
      current="final"
      title={`Final round — ${state.roundNames[4]}`}
      subtitle={
        c.scoring_mode === "cumulative"
          ? "Grand total = round 1 + round 2 + final round. Only shortlisted teams take part."
          : "Finalists start at zero: the final-round score alone decides the ranking."
      }
    >
      <FinalWorkspace
        competitionId={c.id}
        status={state.rounds[4].status}
        scoringMode={c.scoring_mode}
        roundName={state.roundNames[4]}
        finalists={finalists}
        scores={state.scores}
        hasFinalSnapshot={!!state.snapshots.final}
        tiebreakers={c.settings.finalTiebreakers}
        resolutions={c.settings.finalTieResolution}
        displayMode={state.display?.mode ?? null}
      />
    </HostFrame>
  );
}
