import type { Metadata } from "next";
import Link from "next/link";
import { HostFrame } from "@/components/host/host-frame";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { getSelectedCompetitionId, loadCompetitionState, requireHost } from "@/lib/data/competition";
import { DEFAULT_ROUND_NAMES } from "@/lib/engine/types";
import { SetupWizard, type WizardInitial } from "./setup-wizard";

export const metadata: Metadata = { title: "Competition setup" };

export default async function SetupPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const { client } = await requireHost("/host/setup");
  const { new: isNew } = await searchParams;
  const id = isNew ? null : await getSelectedCompetitionId(client);
  const state = id ? await loadCompetitionState(client, id) : null;

  if (state && state.competition.stage !== "setup") {
    return (
      <HostFrame client={client} state={state} current="setup" title="Setup is locked" subtitle="Teams and rules can't change once the competition has started.">
        <Panel className="max-w-3xl p-6">
          <h2 className="font-display font-bold">{state.teams.length} teams</h2>
          <ul className="mt-3 columns-2 gap-6 text-[16px] sm:columns-3">
            {state.teams.map((t) => (
              <li key={t.id} className="truncate py-0.5">{t.name}</li>
            ))}
          </ul>
          <dl className="mt-5 grid gap-2 text-[16px] sm:grid-cols-2">
            {([1, 2, 4] as const).map((r) => (
              <div key={r}>
                <dt className="text-sm text-muted">{r === 4 ? "Final round" : `Round ${r}`}</dt>
                <dd className="font-semibold">{state.roundNames[r]}</dd>
              </div>
            ))}
            <div>
              <dt className="text-sm text-muted">Scoring</dt>
              <dd className="font-semibold">
                {state.competition.scoring_mode === "cumulative" ? "Cumulative (final adds to qualifying total)" : "Finalists restart at zero"} · any
                score, plus or minus, no limit
              </dd>
            </div>
          </dl>
          <div className="mt-6 flex gap-2">
            <Button asChild variant="primary">
              <Link href="/host">Back to dashboard</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/host/setup?new=1">Create another competition</Link>
            </Button>
          </div>
        </Panel>
      </HostFrame>
    );
  }

  const initial: WizardInitial = state
    ? {
        id: state.competition.id,
        name: state.competition.name,
        teams: state.teams.map((t) => ({ id: t.id, name: t.name })),
        roundNames: state.roundNames,
        scoringMode: state.competition.scoring_mode,
        shortlistTiebreakers: (state.competition.settings.shortlistTiebreakers ?? ["r2", "r1"]).filter((k) => k !== "r3"),
      }
    : {
        id: null,
        name: "Crazy Circuit",
        teams: [],
        roundNames: DEFAULT_ROUND_NAMES,
        scoringMode: "cumulative",
        shortlistTiebreakers: ["r2", "r1"],
      };

  return (
    <HostFrame
      client={client}
      state={state}
      current="setup"
      title={state ? "Competition setup" : "New competition"}
      subtitle="Register teams, confirm the round names and choose how points add up."
    >
      <SetupWizard initial={initial} />
    </HostFrame>
  );
}
