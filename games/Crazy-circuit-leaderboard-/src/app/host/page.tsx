import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, Crown, Plus } from "lucide-react";
import { HostFrame } from "@/components/host/host-frame";
import { Button } from "@/components/ui/button";
import { Badge, Panel, PanelHeader } from "@/components/ui/panel";
import { ProjectorPreview } from "@/components/host/projector-preview";
import { ProjectorControls, TimerControl } from "@/components/host/dashboard/projector-controls";
import { RoundsPanel } from "@/components/host/dashboard/rounds-panel";
import { DemoButton, ExportButtons, ManagePanel } from "@/components/host/dashboard/manage-panel";
import {
  getSelectedCompetitionId,
  listCompetitions,
  loadCompetitionState,
  requireHost,
  type CompetitionState,
} from "@/lib/data/competition";
import { missingScores, previewFinal } from "@/lib/engine/leaderboard";
import { rankEntries, sumScores } from "@/lib/engine/ranking";
import type { RoundNo, Stage } from "@/lib/engine/types";
import { stageLabel } from "@/lib/engine/stage";
import { formatScore } from "@/lib/utils";

export const metadata: Metadata = { title: "Host dashboard" };

const NEXT_STEP: Record<Stage, { label: string; href: string; hint: string }> = {
  setup: { label: "Finish setup and start", href: "/host/setup", hint: "Check team names and round settings, then start the competition." },
  round1: { label: "Score round 1", href: "/host/round/1", hint: "Enter scores, finish the round, then display the leaderboard." },
  round2: { label: "Score round 2", href: "/host/round/2", hint: "Scores add to round 1. Finish, display the leaderboard, then shortlist the finalists." },
  round3: { label: "Shortlist finalists", href: "/host/shortlist", hint: "Shortlist the finalists." },
  shortlist: { label: "Shortlist finalists", href: "/host/shortlist", hint: "Choose how many teams advance, confirm, then reveal them." },
  final: { label: "Score the final round", href: "/host/final", hint: "Only finalists play. Results stay hidden until you reveal them." },
  reveal: { label: "Reveal the champion", href: "/host/results", hint: "Results are locked. Run the countdown and the podium reveal." },
  complete: { label: "View final results", href: "/host/results", hint: "The champion has been crowned. Export results or replay the celebration." },
};

function activeRound(stage: Stage): RoundNo | null {
  if (stage === "round1") return 1;
  if (stage === "round2") return 2;
  if (stage === "final") return 4;
  return null;
}

function leader(s: CompetitionState): { name: string; score: number; basis: string } | null {
  const fin = s.snapshots.final;
  if (fin) return { name: fin.rows[0].name, score: fin.rows[0].rankingScore, basis: "Final ranking" };
  if (s.competition.stage === "final" && s.snapshots.shortlist) {
    const p = previewFinal({
      finalists: s.snapshots.shortlist.finalists,
      scores: s.scores,
      scoringMode: s.competition.scoring_mode,
      requireComplete: false,
    });
    return p.rows[0] ? { name: p.rows[0].name, score: p.rows[0].rankingScore, basis: "Final round (live)" } : null;
  }
  if (s.teams.length === 0) return null;
  const totals = s.teams.map((t) => ({ t, total: sumScores([1, 2].map((r) => s.scores[t.id]?.[r as RoundNo])) }));
  if (totals.every((x) => x.total === 0) && Object.keys(s.scores).length === 0) return null;
  const ranked = rankEntries(totals, { id: (x) => x.t.id, name: (x) => x.t.name, score: (x) => x.total });
  const tied = ranked.filter((r) => r.rank === 1).length;
  return {
    name: ranked[0].item.t.name + (tied > 1 ? ` +${tied - 1} tied` : ""),
    score: ranked[0].item.total,
    basis: "Cumulative (live, host only)",
  };
}

export default async function HostDashboard() {
  const { client } = await requireHost("/host");
  const id = await getSelectedCompetitionId(client);
  const state = id ? await loadCompetitionState(client, id) : null;

  if (!state) {
    const all = await listCompetitions(client);
    return (
      <HostFrame client={client} state={null} title="Welcome, host" subtitle="Create a competition to get started, or build a demo to rehearse the whole show.">
        <Panel className="max-w-2xl p-6">
          <h2 className="font-display text-lg font-bold">Start a new competition</h2>
          <p className="mt-1 text-muted">You’ll enter the number of teams, their names, and confirm the round names and scoring rules.</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Button asChild variant="primary" size="lg">
              <Link href="/host/setup?new=1">
                <Plus /> Create competition
              </Link>
            </Button>
            <DemoButton variant="outline" />
          </div>
          {all.length > 0 && <p className="mt-4 text-sm text-muted">Archived competitions can be picked from the selector at the top.</p>}
        </Panel>
      </HostFrame>
    );
  }

  const c = state.competition;
  const round = activeRound(c.stage);
  const eligible = round === 4 ? state.teams.filter((t) => state.finalistIds.includes(t.id)) : state.teams;
  const entered = round ? eligible.length - missingScores(eligible, state.scores, round).length : null;
  const completed = ([1, 2, 4] as RoundNo[]).filter((r) => state.rounds[r].status === "completed").length;
  const lead = leader(state);
  const next = NEXT_STEP[c.stage];

  const { data: actions } = await client
    .from("host_actions")
    .select("id,action,details,created_at")
    .eq("competition_id", c.id)
    .order("created_at", { ascending: false })
    .limit(12);

  const downstreamFor: Record<number, boolean> = {};
  for (const r of [1, 2, 4] as RoundNo[]) {
    downstreamFor[r] =
      ([1, 2, 4] as RoundNo[]).some((x) => x > r && state.rounds[x].status !== "locked") ||
      (r <= 2 && state.finalistIds.length > 0) ||
      c.stage === "complete";
  }

  const readouts = [
    { label: "Teams registered", value: String(state.teams.length) },
    { label: "Current stage", value: round ? (round === 4 ? state.roundNames[4] : state.roundNames[round]) : stageLabel[c.stage] },
    { label: "Rounds completed", value: `${completed} / 3` },
    { label: "Finalists", value: c.finalist_count ? String(c.finalist_count) : "—" },
    { label: "Scores entered", value: round && entered !== null ? `${entered} / ${eligible.length}` : "—" },
  ];

  return (
    <HostFrame
      client={client}
      state={state}
      title="Command center"
      subtitle={next.hint}
      actions={
        <Button asChild variant="primary" size="lg">
          <Link href={next.href}>
            {next.label} <ArrowRight />
          </Link>
        </Button>
      }
    >
      <div className="grid gap-5 xl:grid-cols-[1.35fr_1fr]">
        <div className="space-y-5">
          <Panel>
            <dl className="grid grid-cols-2 divide-line sm:grid-cols-5 sm:divide-x">
              {readouts.map((r) => (
                <div key={r.label} className="px-5 py-4">
                  <dt className="text-sm text-muted">{r.label}</dt>
                  <dd className="font-display tabular mt-1 text-xl font-bold">{r.value}</dd>
                </div>
              ))}
            </dl>
            {round && entered !== null && (
              <div className="h-1.5 bg-white/5">
                <div className="h-full bg-cyan shadow-[0_0_12px_var(--cyan)] transition-all" style={{ width: `${(entered / Math.max(1, eligible.length)) * 100}%` }} />
              </div>
            )}
          </Panel>

          <Panel className="flex flex-wrap items-center gap-4 p-5">
            <Crown className="size-8 text-gold" />
            <div className="min-w-0 flex-1">
              <p className="text-sm text-muted">Current leader · visible to you only</p>
              <p className="font-display truncate text-xl font-bold">{lead ? lead.name : "No scores yet"}</p>
              {lead && <p className="text-sm text-muted">{lead.basis}</p>}
            </div>
            {lead && <span className="font-display tabular text-3xl font-black text-gold">{formatScore(lead.score)}</span>}
          </Panel>

          <Panel>
            <PanelHeader title="Rounds" description="Status of each round. Completed rounds can be reopened for audited corrections." />
            <div className="px-5">
              <RoundsPanel
                competitionId={c.id}
                downstreamFor={downstreamFor}
                rounds={([1, 2, 4] as RoundNo[]).map((r) => {
                  const teams = r === 4 ? state.teams.filter((t) => state.finalistIds.includes(t.id)) : state.teams;
                  const done = teams.length - missingScores(teams, state.scores, r).length;
                  return {
                    round_no: r,
                    name: state.roundNames[r],
                    status: state.rounds[r].status,
                    progress: r === 4 && teams.length === 0 ? "Finalists not selected yet" : `${done} of ${teams.length} scores entered`,
                  };
                })}
              />
            </div>
          </Panel>

          <Panel>
            <PanelHeader title="Exports & management" />
            <div className="space-y-4 p-5">
              <ExportButtons competitionId={c.id} hasShortlist={!!state.snapshots.shortlist} />
              <ManagePanel competitionId={c.id} name={c.name} archived={c.archived} />
              <div className="border-t border-line pt-4">
                <p className="mb-2 text-sm text-muted">Rehearse before the event without touching this competition:</p>
                <DemoButton variant="outline" />
              </div>
            </div>
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel>
            <PanelHeader title="Projector" description="Exactly what the audience sees right now." />
            <div className="space-y-4 p-5">
              <ProjectorPreview competitionId={c.id} />
              <ProjectorControls competitionId={c.id} mode={state.display?.mode ?? null} settings={state.display?.settings ?? {}} />
            </div>
          </Panel>
          <Panel>
            <PanelHeader title="Countdown timer" description="Shown in the corner of the projector." />
            <div className="p-5">
              <TimerControl competitionId={c.id} timer={state.display?.timer ?? {}} />
            </div>
          </Panel>
          <Panel>
            <PanelHeader title="Activity log" description="Every host action is recorded." />
            <ol className="max-h-80 divide-y divide-line overflow-y-auto px-5">
              {(actions ?? []).map((a: Record<string, unknown>) => (
                <li key={a.id as number} className="flex items-baseline justify-between gap-3 py-2 text-[15px]">
                  <span className="min-w-0">
                    <Badge tone={String(a.action).includes("corrected") || String(a.action).includes("reopened") ? "volt" : "muted"}>{a.action as string}</Badge>
                    {(a.details as { reason?: string })?.reason ? <span className="ml-2 text-muted">“{(a.details as { reason: string }).reason}”</span> : null}
                  </span>
                  <time className="shrink-0 text-xs text-muted" dateTime={a.created_at as string}>
                    {new Date(a.created_at as string).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </time>
                </li>
              ))}
              {(actions ?? []).length === 0 && <li className="py-3 text-muted">Nothing yet.</li>}
            </ol>
          </Panel>
        </div>
      </div>
    </HostFrame>
  );
}
