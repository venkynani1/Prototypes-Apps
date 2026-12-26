"use client";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff, Flag, Lock, Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Badge, Panel, PanelHeader } from "@/components/ui/panel";
import { ScoreTable } from "@/components/host/score-table";
import { useAction } from "@/hooks/use-action";
import { finishRoundAction, showRoundLiveAction } from "@/app/host/actions";
import { previewFinal } from "@/lib/engine/leaderboard";
import type { FinalTieResolutionMap, RoundStatus, ScoreMap, ScoringMode, ShortlistRow, TiebreakKey } from "@/lib/engine/types";
import { formatScore } from "@/lib/utils";

export function FinalWorkspace(props: {
  competitionId: string;
  status: RoundStatus;
  scoringMode: ScoringMode;
  roundName: string;
  finalists: ShortlistRow[];
  scores: ScoreMap;
  hasFinalSnapshot: boolean;
  tiebreakers?: TiebreakKey[];
  resolutions?: FinalTieResolutionMap;
  displayMode: string | null;
}) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [progress, setProgress] = useState({ entered: 0, total: props.finalists.length, unsaved: 0 });
  const onProgress = useCallback((entered: number, total: number, unsaved: number) => setProgress({ entered, total, unsaved }), []);
  const [showPreview, setShowPreview] = useState(false);
  const completed = props.status === "completed";
  const canComplete = props.status === "open" && progress.entered === progress.total && progress.unsaved === 0;

  const preview = useMemo(
    () =>
      previewFinal({
        finalists: props.finalists,
        scores: props.scores,
        scoringMode: props.scoringMode,
        tiebreakers: props.tiebreakers,
        resolutions: props.resolutions,
        requireComplete: false,
      }),
    [props.finalists, props.scores, props.scoringMode, props.tiebreakers, props.resolutions],
  );

  const rows = props.finalists.map((f, i) => ({
    teamId: f.teamId,
    name: f.name,
    order: i,
    previous: [f.qualifyingTotal],
    value: props.scores[f.teamId]?.[4] ?? null,
  }));

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_420px]">
      <div className="space-y-4">
        <Panel className="flex flex-wrap items-center gap-3 px-5 py-4">
          {!completed ? (
            <>
              <div className="mr-auto">
                <p className="font-display tabular text-xl font-bold">
                  {progress.entered} <span className="text-muted">/ {progress.total} finalists scored</span>
                </p>
                <p className="text-sm text-muted">{progress.unsaved ? `${progress.unsaved} unsaved change(s)` : "All changes saved"}</p>
              </div>
              {props.displayMode !== "final_live" && (
                <Button size="sm" variant="ghost" onClick={() => run("live", () => showRoundLiveAction(props.competitionId, 4), "Projector shows the final in progress")}>
                  <Radio /> Show “final in progress”
                </Button>
              )}
              <ConfirmDialog
                trigger={
                  <Button variant="volt" size="lg" disabled={!canComplete || !!pending}>
                    <Flag /> Complete final round
                  </Button>
                }
                title="Complete the final round?"
                description="All finalist scores are saved permanently and the final round locks. Rankings are calculated but stay hidden — the projector shows that the scores are locked."
                confirmLabel="Complete final round"
                variant="volt"
                onConfirm={async () => {
                  const res = await run("complete", () => finishRoundAction(props.competitionId, 4));
                  if (res) router.refresh();
                  return res !== null;
                }}
              />
            </>
          ) : (
            <>
              <Lock className="size-5 text-spark" />
              <p className="mr-auto text-lg">
                <strong>Final round locked.</strong>{" "}
                {props.hasFinalSnapshot ? "Results are ready to reveal." : "Some positions are tied — resolve them before the reveal."}
              </p>
              <Button asChild variant="gold" size="lg">
                <Link href="/host/results">
                  {props.hasFinalSnapshot ? "Go to winner reveal" : "Resolve ties"} <ArrowRight />
                </Link>
              </Button>
            </>
          )}
        </Panel>

        <ScoreTable
          competitionId={props.competitionId}
          round={4}
          rows={rows}
          previousLabels={["Qualifying"]}
          currentLabel="Final"
          totalLabel={props.scoringMode === "cumulative" ? "Grand total" : undefined}
          locked={completed}
          onProgress={onProgress}
        />
      </div>

      <Panel className="h-fit">
        <PanelHeader
          title="Final rankings preview"
          description="Host only — never shown on the projector."
          actions={
            <Button
              size="sm"
              onClick={() => {
                if (!showPreview) router.refresh();
                setShowPreview((s) => !s);
              }}
            >
              {showPreview ? <EyeOff /> : <Eye />} {showPreview ? "Hide" : "Preview"}
            </Button>
          }
        />
        {showPreview ? (
          <ol className="divide-y divide-line">
            {preview.rows.map((r) => {
              const scored = props.scores[r.teamId]?.[4] !== undefined;
              return (
                <li key={r.teamId} className="flex items-center gap-3 px-5 py-2.5">
                  <span className={`font-display w-7 font-bold ${r.rank === 1 ? "text-gold" : "text-muted"}`}>{r.rank}</span>
                  <span className="flex-1 truncate font-semibold">{r.name}</span>
                  {!scored && <Badge>No score</Badge>}
                  <span className="font-display tabular font-bold text-cyan">{formatScore(r.rankingScore)}</span>
                </li>
              );
            })}
            {preview.ties.filter((t) => t.resolution === "unresolved").length > 0 && (
              <li className="px-5 py-3 text-sm text-volt">Tied positions remain after tie-breakers. You’ll resolve them before the reveal.</li>
            )}
          </ol>
        ) : (
          <p className="px-5 py-4 text-muted">Reflects saved scores. Press Preview to refresh.</p>
        )}
      </Panel>
    </div>
  );
}
