import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { HostFrame } from "@/components/host/host-frame";
import { requireSelectedCompetition } from "@/lib/data/competition";
import { canVisit } from "@/lib/engine/stage";
import { DEFAULT_SHORTLIST_TIEBREAKERS } from "@/lib/engine/leaderboard";
import { ShortlistWorkspace } from "./shortlist-workspace";

export const metadata: Metadata = { title: "Shortlist finalists" };

export default async function ShortlistPage() {
  const { client, state } = await requireSelectedCompetition("/host/shortlist");
  if (!canVisit(state.competition.stage, "shortlist")) redirect("/host");
  const c = state.competition;
  return (
    <HostFrame
      client={client}
      state={state}
      current="shortlist"
      title="Shortlist finalists"
      subtitle={`Finalists are chosen on the cumulative total after round 2 (${state.roundNames[1]} + ${state.roundNames[2]}).`}
    >
      <ShortlistWorkspace
        competitionId={c.id}
        competitionName={c.name}
        stage={c.stage}
        teams={state.teams}
        scores={state.scores}
        roundNames={state.roundNames}
        defaultTiebreakers={(c.settings.shortlistTiebreakers ?? DEFAULT_SHORTLIST_TIEBREAKERS).filter((k) => k === "r1" || k === "r2")}
        shortlist={state.snapshots.shortlist ?? null}
        revealed={c.settings.finalistReveal?.revealed ?? 0}
        revealStarted={!!c.settings.finalistReveal?.started}
        displayMode={state.display?.mode ?? null}
      />
    </HostFrame>
  );
}
