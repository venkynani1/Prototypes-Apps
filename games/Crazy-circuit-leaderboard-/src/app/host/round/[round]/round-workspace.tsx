"use client";
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, ChevronLeft, ChevronRight, EyeOff, Flag, LayoutList, MonitorPlay, Radio, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Badge, Panel, PanelHeader } from "@/components/ui/panel";
import { ScoreTable, type ScoreRow } from "@/components/host/score-table";
import { ScenePreview } from "@/components/host/scene-preview";
import { useAction } from "@/hooks/use-action";
import {
  advanceToNextRoundAction,
  beginShortlistAction,
  finishRoundAction,
  publishLeaderboardAction,
  showRoundLiveAction,
  showScreenAction,
} from "@/app/host/actions";
import { base, leaderboardPayload } from "@/lib/display/build";
import { PROJECTOR_PAGE_SIZE } from "@/lib/display/types";
import type { RoundNo, RoundSnapshot, RoundStatus } from "@/lib/engine/types";
import { formatScore } from "@/lib/utils";

export function RoundWorkspace(props: {
  competitionId: string;
  round: 1 | 2;
  rows: ScoreRow[];
  previousLabels: string[];
  roundName: string;
  nextRoundName: string | null;
  status: RoundStatus;
  isActiveStage: boolean;
  snapshot: RoundSnapshot | null;
  showing: { page: number; view: "table" | "podium" } | null;
  displayMode: string | null;
  competitionName: string;
  roundNames: Record<RoundNo, string>;
}) {
  const { competitionId, round, status, snapshot, showing } = props;
  const router = useRouter();
  const { run, pending } = useAction();
  const [progress, setProgress] = useState({ entered: 0, total: props.rows.length, unsaved: 0 });
  const onProgress = useCallback((entered: number, total: number, unsaved: number) => setProgress({ entered, total, unsaved }), []);
  const [previewView, setPreviewView] = useState<"table" | "podium">("table");

  const completed = status === "completed";
  const canFinish = status === "open" && progress.entered === progress.total && progress.unsaved === 0;
  const pages = snapshot ? Math.max(1, Math.ceil(snapshot.rows.length / PROJECTOR_PAGE_SIZE)) : 1;
  const busy = !!pending;

  const publish = (page: number, view: "table" | "podium") =>
    run(`pub-${page}-${view}`, () => publishLeaderboardAction(competitionId, round, page, view), page === 0 && view === "table" && !showing ? `Round ${round} leaderboard is on the projector` : undefined);

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_440px]">
      <div className="space-y-4">
        <Panel className="flex flex-wrap items-center gap-3 px-5 py-4">
          {status === "open" && (
            <>
              <div className="mr-auto">
                <p className="font-display tabular text-xl font-bold">
                  {progress.entered} <span className="text-muted">/ {progress.total} scored</span>
                </p>
                <p className="text-sm text-muted">
                  {progress.unsaved > 0 ? `${progress.unsaved} change${progress.unsaved > 1 ? "s" : ""} not saved yet` : "All changes saved"}
                </p>
              </div>
              {props.displayMode !== "round_live" && (
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => run("live", () => showRoundLiveAction(competitionId, round), "Projector shows the round in progress")}>
                  <Radio /> Show “round in progress”
                </Button>
              )}
              <ConfirmDialog
                trigger={
                  <Button variant="volt" size="lg" disabled={!canFinish || busy} title={!canFinish ? "Every team needs a saved score first" : undefined}>
                    <Flag /> Finish Round {round}
                  </Button>
                }
                title={`Finish Round ${round} — ${props.roundName}?`}
                description="Scores are saved and the round is locked. Rankings are calculated, but nothing appears on the projector until you choose to display the leaderboard."
                confirmLabel={`Finish Round ${round}`}
                variant="volt"
                onConfirm={async () => {
                  const res = await run("finish", () => finishRoundAction(competitionId, round));
                  if (res) router.refresh();
                  return res !== null;
                }}
              />
            </>
          )}

          {completed && (
            <>
              <div className="mr-auto flex items-center gap-2">
                <Badge tone="spark">Round locked</Badge>
                {showing ? <Badge tone="cyan">On projector{pages > 1 ? ` · page ${showing.page + 1} of ${pages}` : ""}</Badge> : <Badge>Not displayed yet</Badge>}
              </div>
              {!showing ? (
                <Button variant="primary" size="lg" disabled={busy || !snapshot} onClick={() => publish(0, previewView)}>
                  <MonitorPlay /> Display Round {round} leaderboard
                </Button>
              ) : (
                <>
                  {showing.view === "table" && pages > 1 && (
                    <div className="flex items-center gap-1">
                      <Button size="icon" disabled={busy || showing.page === 0} onClick={() => publish(showing.page - 1, "table")} aria-label="Previous page">
                        <ChevronLeft />
                      </Button>
                      <Button size="icon" disabled={busy || showing.page >= pages - 1} onClick={() => publish(showing.page + 1, "table")} aria-label="Next page">
                        <ChevronRight />
                      </Button>
                    </div>
                  )}
                  <Button size="sm" disabled={busy} onClick={() => publish(0, showing.view === "table" ? "podium" : "table")}>
                    {showing.view === "table" ? <Trophy /> : <LayoutList />} {showing.view === "table" ? "Show top 3 podium" : "Show full table"}
                  </Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => run("hide", () => showScreenAction(competitionId, "holding"), "Leaderboard hidden")}>
                    <EyeOff /> Hide leaderboard
                  </Button>
                </>
              )}
              {props.isActiveStage &&
                (round === 1 ? (
                  <ConfirmDialog
                    trigger={
                      <Button variant="violet" disabled={busy}>
                        Next: Round {round + 1} <ArrowRight />
                      </Button>
                    }
                    title={`Close the leaderboard and start Round ${round + 1}?`}
                    description={`${props.nextRoundName} opens for scoring and the projector shows that the round is in progress.`}
                    confirmLabel={`Start Round ${round + 1}`}
                    variant="violet"
                    onConfirm={async () => {
                      const ok = await run("next", () => advanceToNextRoundAction(competitionId, 1));
                      if (ok !== null) router.push(`/host/round/${round + 1}`);
                      return ok !== null;
                    }}
                  />
                ) : (
                  <ConfirmDialog
                    trigger={
                      <Button variant="violet" disabled={busy}>
                        Shortlist finalists <ArrowRight />
                      </Button>
                    }
                    title="Move to shortlisting?"
                    description="Qualifying is over — finalists are chosen on the round 2 standings. The projector switches to the shortlisting suspense screen while you choose how many teams advance."
                    confirmLabel="Shortlist finalists"
                    variant="violet"
                    onConfirm={async () => {
                      const ok = await run("shortlist", () => beginShortlistAction(competitionId));
                      if (ok !== null) router.push("/host/shortlist");
                      return ok !== null;
                    }}
                  />
                ))}
            </>
          )}
        </Panel>

        <ScoreTable
          competitionId={competitionId}
          round={round}
          rows={props.rows}
          previousLabels={props.previousLabels}
          currentLabel={`R${round}`}
          totalLabel={round > 1 ? "Total" : undefined}
          locked={completed || status === "locked"}
          onProgress={onProgress}
        />
      </div>

      <div className="space-y-4">
        {completed && snapshot ? (
          <>
            <Panel>
              <PanelHeader
                title={showing ? "Projector check" : "Preview before publishing"}
                actions={
                  !showing && (
                    <div className="flex rounded-lg border border-line p-0.5">
                      {(["table", "podium"] as const).map((v) => (
                        <button
                          key={v}
                          onClick={() => setPreviewView(v)}
                          className={`rounded-md px-2.5 py-1 text-sm font-semibold ${previewView === v ? "bg-cyan/20 text-cyan" : "text-muted"}`}
                        >
                          {v === "table" ? "Table" : "Podium"}
                        </button>
                      ))}
                    </div>
                  )
                }
              />
              <div className="p-4">
                <ScenePreview
                  label={showing ? "Same as projector" : "Preview — not on the projector yet"}
                  payload={{
                    mode: "leaderboard",
                    ...leaderboardPayload(base(props.competitionName, props.roundNames), snapshot, showing?.page ?? 0, showing?.view ?? previewView),
                  }}
                />
              </div>
            </Panel>
            <Panel>
              <PanelHeader title="Standings" description={round === 1 ? "Ranked by round score" : "Ranked by cumulative total"} />
              <ol className="max-h-[50vh] divide-y divide-line overflow-y-auto">
                {snapshot.rows.map((r) => (
                  <li key={r.teamId} className="flex items-center gap-3 px-5 py-2">
                    <span className={`font-display w-8 font-bold ${r.rank <= 3 ? "text-gold" : "text-muted"}`}>{r.rank}</span>
                    <span className="flex-1 truncate font-semibold">{r.name}</span>
                    {r.movement !== null && (
                      <span className={`text-sm font-bold ${r.movement > 0 ? "text-spark" : r.movement < 0 ? "text-danger" : "text-muted"}`}>
                        {r.movement > 0 ? `↑${r.movement}` : r.movement < 0 ? `↓${-r.movement}` : "—"}
                      </span>
                    )}
                    <span className="font-display tabular min-w-16 shrink-0 text-right font-bold text-cyan">{formatScore(r.total)}</span>
                  </li>
                ))}
              </ol>
            </Panel>
          </>
        ) : (
          <Panel className="p-5">
            <h2 className="font-display font-bold">What happens next</h2>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-muted">
              <li>Enter a score for every team. They save automatically.</li>
              <li>Press <strong className="text-text">Finish Round {round}</strong> to lock the round and calculate rankings.</li>
              <li>Preview the leaderboard, then press <strong className="text-text">Display Round {round} leaderboard</strong> when the room is ready.</li>
            </ol>
            <p className="mt-4 text-sm text-muted">The projector never shows scores while you are typing.</p>
          </Panel>
        )}
      </div>
    </div>
  );
}
