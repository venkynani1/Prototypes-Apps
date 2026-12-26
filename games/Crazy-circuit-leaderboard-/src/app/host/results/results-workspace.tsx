"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Crown, Download, ImageDown, Play, RefreshCcw, Repeat, Scale, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Badge, Panel, PanelHeader } from "@/components/ui/panel";
import { ScenePreview } from "@/components/host/scene-preview";
import { ExportButtons } from "@/components/host/dashboard/manage-panel";
import { LogoMark } from "@/components/brand/logo";
import { useAction } from "@/hooks/use-action";
import {
  advanceFinalRevealAction,
  replayCelebrationAction,
  resolveFinalTiesAction,
  revealChampionAction,
  startFinalRevealAction,
} from "@/app/host/actions";
import type { FinalTieGroup } from "@/lib/engine/leaderboard";
import { championRows, FINAL_REVEAL_MODES, finalRevealOrder, finalRevealSteps, type FinalRevealMode } from "@/lib/engine/reveal";
import type { FinalSnapshot, FinalTieResolutionMap, RoundNo, ShortlistRow, Stage } from "@/lib/engine/types";
import { base, championPayload, finalRevealPayload } from "@/lib/display/build";
import type { DisplayPayload } from "@/lib/display/types";
import { cn, formatScore } from "@/lib/utils";

interface Props {
  competitionId: string;
  competitionName: string;
  roundNames: Record<RoundNo, string>;
  stage: Stage;
  finalSnapshot: FinalSnapshot | null;
  finalists: ShortlistRow[];
  ties: FinalTieGroup[];
  reveal: { mode: FinalRevealMode; stepIndex: number; championRevealed?: boolean } | null;
  displayMode: string | null;
  replay: number;
}

export function ResultsWorkspace(props: Props) {
  if (!props.finalSnapshot) return <TieResolver {...props} />;
  return <RevealConsole {...props} finalSnapshot={props.finalSnapshot} />;
}

// ---------------------------------------------------------------------------

function TieResolver({ competitionId, finalists, ties }: Props) {
  const router = useRouter();
  const { run } = useAction();
  const name = (id: string) => finalists.find((f) => f.teamId === id)?.name ?? id;
  const [choices, setChoices] = useState<Record<string, { mode: "manual" | "shared"; order: string[] }>>(() =>
    Object.fromEntries(ties.map((t) => [t.groupKey, { mode: "manual", order: [...t.teamIds] }])),
  );
  if (ties.length === 0) {
    return (
      <Panel className="p-6">
        <p className="text-muted">Complete the final round to calculate the results.</p>
      </Panel>
    );
  }
  return (
    <div className="max-w-3xl space-y-4">
      <Panel className="border-volt/50 p-5">
        <div className="flex gap-3">
          <Scale className="size-6 shrink-0 text-volt" />
          <div>
            <h2 className="font-display font-bold">Some positions are still tied</h2>
            <p className="mt-1 text-muted">
              These teams match on the ranking score and every tie-breaker. The champion is never chosen at random — decide how each tie should be shown.
            </p>
          </div>
        </div>
      </Panel>
      {ties.map((t) => {
        const c = choices[t.groupKey];
        return (
          <Panel key={t.groupKey} className="p-5">
            <p className="font-display font-bold">
              Tied for position {t.rank}
              {t.rank === 1 ? " — the championship" : ""}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant={c.mode === "manual" ? "primary" : "outline"} onClick={() => setChoices((x) => ({ ...x, [t.groupKey]: { ...c, mode: "manual" } }))}>
                Set the order myself
              </Button>
              <Button size="sm" variant={c.mode === "shared" ? "primary" : "outline"} onClick={() => setChoices((x) => ({ ...x, [t.groupKey]: { ...c, mode: "shared" } }))}>
                Share the position
              </Button>
            </div>
            <ol className="mt-3 space-y-1.5">
              {c.order.map((id, i) => (
                <li key={id} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2">
                  <span className="font-display w-8 font-bold text-muted">{c.mode === "shared" ? t.rank : t.rank + i}</span>
                  <span className="flex-1 font-semibold">{name(id)}</span>
                  {c.mode === "manual" && (
                    <>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Move up"
                        disabled={i === 0}
                        onClick={() => setChoices((x) => { const o = [...c.order]; [o[i - 1], o[i]] = [o[i], o[i - 1]]; return { ...x, [t.groupKey]: { ...c, order: o } }; })}
                      >
                        <ArrowUp />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Move down"
                        disabled={i === c.order.length - 1}
                        onClick={() => setChoices((x) => { const o = [...c.order]; [o[i + 1], o[i]] = [o[i], o[i + 1]]; return { ...x, [t.groupKey]: { ...c, order: o } }; })}
                      >
                        <ArrowDown />
                      </Button>
                    </>
                  )}
                </li>
              ))}
            </ol>
          </Panel>
        );
      })}
      <ConfirmDialog
        trigger={
          <Button variant="volt" size="lg">
            Confirm tie decisions
          </Button>
        }
        title="Lock these tie decisions?"
        description="The final ranking is calculated with your decisions and recorded in the audit log."
        confirmLabel="Confirm"
        variant="volt"
        onConfirm={async () => {
          const map: FinalTieResolutionMap = Object.fromEntries(
            Object.entries(choices).map(([k, v]) => [k, v.mode === "shared" ? { mode: "shared" } : { mode: "manual", order: v.order }]),
          );
          const ok = await run("ties", () => resolveFinalTiesAction(competitionId, map), "Final results are ready");
          if (ok !== null) router.refresh();
          return ok !== null;
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------

function RevealConsole(props: Props & { finalSnapshot: FinalSnapshot }) {
  const { competitionId, finalSnapshot: snap, reveal } = props;
  const router = useRouter();
  const { run, pending } = useAction();
  const [mode, setMode] = useState<FinalRevealMode>(reveal?.mode ?? "one_by_one");
  const serverStep = reveal?.stepIndex ?? -1;
  const [step, setStep] = useState(serverStep);
  const [seenServerStep, setSeenServerStep] = useState(serverStep);
  if (serverStep !== seenServerStep) {
    // the server is the source of truth whenever it reports a new step
    setSeenServerStep(serverStep);
    setStep(serverStep);
  }

  const started = !!reveal;
  const activeMode = reveal?.mode ?? mode;
  const steps = finalRevealSteps(snap, activeMode);
  const stepsDone = step >= steps.length - 1;
  const champions = championRows(snap);
  const championShown = !!reveal?.championRevealed;
  const order = finalRevealOrder(snap).filter((r) => r.rank !== 1);
  const revealedCount = step < 0 ? 0 : steps[step] ?? 0;
  const nextBatch = !stepsDone ? order.slice(revealedCount, steps[step + 1]) : [];

  const next = async () => {
    const r = await run("next", () => advanceFinalRevealAction(competitionId, step));
    if (r !== null) setStep(r);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input,textarea,select")) return;
      if (e.shiftKey && e.key.toLowerCase() === "n" && started && !stepsDone) {
        e.preventDefault();
        void next();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, stepsDone, step]);

  const b = base(props.competitionName, props.roundNames);
  const previewPayload: DisplayPayload = championShown
    ? { mode: "champion", ...championPayload(b, snap, props.replay) }
    : { mode: "final_reveal", ...finalRevealPayload(b, snap, activeMode, started ? step : -1) };

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_520px]">
      <div className="space-y-4">
        {!started ? (
          <Panel className="p-5">
            <h2 className="font-display text-lg font-bold">How should the final leaderboard be revealed?</h2>
            <div className="mt-4 grid gap-2 sm:grid-cols-3">
              {FINAL_REVEAL_MODES.map((m) => (
                <label key={m.value} className={cn("cursor-pointer rounded-xl border p-4", mode === m.value ? "border-cyan bg-cyan/10" : "border-line")}>
                  <input type="radio" name="reveal-mode" className="sr-only" checked={mode === m.value} onChange={() => setMode(m.value)} />
                  <span className="block font-semibold">{m.label}</span>
                  <span className="text-sm text-muted">{m.hint}</span>
                </label>
              ))}
            </div>
            <p className="mt-3 text-sm text-muted">In every mode the champion stays hidden until you press Reveal champion.</p>
            <ConfirmDialog
              trigger={
                <Button variant="primary" size="xl" className="mt-5">
                  <Sparkles /> Reveal final leaderboard
                </Button>
              }
              title="Start the grand reveal?"
              description="The projector plays the suspense sequence — “The circuit is complete… The scores are locked… Who will rule the circuit?” — and a 5-second countdown. Then you reveal positions at your own pace."
              confirmLabel="Start the reveal"
              onConfirm={async () => {
                const ok = await run("start", () => startFinalRevealAction(competitionId, mode));
                if (ok !== null) router.refresh();
                return ok !== null;
              }}
            />
          </Panel>
        ) : (
          <Panel className="space-y-4 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="cyan">{FINAL_REVEAL_MODES.find((m) => m.value === activeMode)?.label}</Badge>
              <Badge tone={championShown ? "gold" : "muted"}>{championShown ? "Champion revealed" : `${revealedCount} of ${order.length} positions revealed`}</Badge>
            </div>
            {!championShown && (
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="volt" size="lg" disabled={stepsDone || !!pending} onClick={next}>
                  <Play /> {step < 0 ? "Start the rankings" : "Reveal next"}
                </Button>
                <ConfirmDialog
                  trigger={
                    <Button variant="gold" size="xl" disabled={!stepsDone || !!pending}>
                      <Crown /> Reveal champion
                    </Button>
                  }
                  title={champions.length > 1 ? "Reveal the co-champions?" : "Reveal the champion?"}
                  description="The full-screen celebration plays on the projector with confetti and the trophy."
                  confirmLabel={champions.length > 1 ? "Reveal co-champions" : "Reveal champion"}
                  variant="gold"
                  onConfirm={async () => {
                    const ok = await run("champion", () => revealChampionAction(competitionId));
                    if (ok !== null) router.refresh();
                    return ok !== null;
                  }}
                />
              </div>
            )}
            {!championShown && (
              <p className="text-[15px] text-muted">
                {stepsDone
                  ? "Every other position is on screen. The champion is next."
                  : nextBatch.length
                    ? `Next on screen: ${nextBatch.map((r) => `${r.name} (${r.rank})`).join(", ")}`
                    : ""}{" "}
                <span className="text-muted/70">Shortcut: Shift + N</span>
              </p>
            )}
            {championShown && (
              <div className="flex flex-wrap gap-2">
                <Button variant="gold" onClick={() => run("replay", () => replayCelebrationAction(competitionId), "Celebration replaying")}>
                  <Repeat /> Replay celebration
                </Button>
                <ConfirmDialog
                  trigger={
                    <Button>
                      <RefreshCcw /> Replay whole reveal
                    </Button>
                  }
                  title="Replay the reveal from the start?"
                  description="The projector goes back to the suspense sequence. Results don't change."
                  confirmLabel="Replay reveal"
                  onConfirm={async () => {
                    const ok = await run("restart", () => startFinalRevealAction(competitionId, activeMode));
                    if (ok !== null) router.refresh();
                    return ok !== null;
                  }}
                />
              </div>
            )}
          </Panel>
        )}

        <Panel>
          <PanelHeader title="Final standings" description="Host view. Rows highlight once they're on the projector." />
          <table className="w-full text-[16px]">
            <thead className="text-left text-sm text-muted">
              <tr>
                <th className="px-5 py-2">Rank</th>
                <th className="px-2 py-2">Team</th>
                <th className="px-2 py-2 text-right">Qualifying</th>
                <th className="px-2 py-2 text-right">Final</th>
                <th className="px-5 py-2 text-right">{snap.scoringMode === "cumulative" ? "Grand total" : "Ranking score"}</th>
              </tr>
            </thead>
            <tbody>
              {snap.rows.map((r) => {
                const onScreen = r.rank === 1 ? championShown : order.slice(0, revealedCount).some((x) => x.teamId === r.teamId) || championShown;
                return (
                  <tr key={r.teamId} className={cn("border-t border-line/60", onScreen && "bg-spark/[0.06]")}>
                    <td className={cn("font-display px-5 py-2 font-bold", r.rank === 1 ? "text-gold" : r.rank === 2 ? "text-silver" : r.rank === 3 ? "text-bronze" : "text-muted")}>{r.rank}</td>
                    <td className="px-2 py-2 font-semibold">{r.name}</td>
                    <td className="tabular px-2 py-2 text-right text-muted">{formatScore(r.qualifyingTotal)}</td>
                    <td className="tabular px-2 py-2 text-right text-muted">{formatScore(r.finalScore)}</td>
                    <td className="font-display tabular px-5 py-2 text-right font-bold text-cyan">{formatScore(r.rankingScore)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>

        <Panel>
          <PanelHeader title="Export results" />
          <div className="flex flex-wrap gap-2 p-5">
            <ExportButtons competitionId={competitionId} hasShortlist />
            <LeaderboardPng snap={snap} competitionName={props.competitionName} roundName={props.roundNames[4]} />
          </div>
        </Panel>
      </div>

      <Panel className="h-fit">
        <PanelHeader title={started ? "On the projector" : "Preview"} />
        <div className="p-4">
          <ScenePreview payload={previewPayload} label={started ? "Same as projector" : "Preview — not on the projector yet"} />
        </div>
      </Panel>
    </div>
  );
}

// ---------------------------------------------------------------------------

function LeaderboardPng({ snap, competitionName, roundName }: { snap: FinalSnapshot; competitionName: string; roundName: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button
        size="sm"
        disabled={busy}
        onClick={async () => {
          if (!ref.current) return;
          setBusy(true);
          try {
            const { toPng } = await import("html-to-image");
            const url = await toPng(ref.current, { pixelRatio: 2, backgroundColor: "#060a19", cacheBust: true });
            const a = document.createElement("a");
            a.href = url;
            a.download = `${competitionName.replace(/[^\w-]+/g, "-").toLowerCase()}-final-leaderboard.png`;
            a.click();
          } catch {
            toast.error("Couldn't create the image. Try again or use the CSV export.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? <Download /> : <ImageDown />} Leaderboard PNG
      </Button>
      {/* Off-screen export card */}
      <div aria-hidden className="pointer-events-none fixed -left-[4000px] top-0">
        <div ref={ref} style={{ width: 1200 }} className="arena-bg p-12 text-text">
          <div className="flex items-center gap-4">
            <LogoMark className="size-14" />
            <div>
              <p className="font-display text-3xl font-black">CRAZY CIRCUIT LEADERBOARD</p>
              <p className="text-xl text-muted">{competitionName} · {roundName} final standings</p>
            </div>
          </div>
          <ol className="mt-10 space-y-3">
            {snap.rows.map((r) => (
              <li
                key={r.teamId}
                className={cn(
                  "flex items-center gap-6 rounded-2xl border px-6 py-4",
                  r.rank === 1 ? "border-gold bg-gold/15" : r.rank === 2 ? "border-silver/60 bg-silver/10" : r.rank === 3 ? "border-bronze/60 bg-bronze/10" : "border-line bg-deep",
                )}
              >
                <span className={cn("font-display w-12 text-3xl font-black", r.rank === 1 ? "text-gold" : "text-muted")}>{r.rank}</span>
                <span className="flex-1 text-3xl font-bold">{r.name}</span>
                <span className="text-xl text-muted">
                  {formatScore(r.qualifyingTotal)} + {formatScore(r.finalScore)}
                </span>
                <span className="font-display w-40 text-right text-4xl font-black text-cyan">{formatScore(r.rankingScore)}</span>
              </li>
            ))}
          </ol>
          <p className="mt-8 text-lg text-muted">Every point changes everything.</p>
        </div>
      </div>
    </>
  );
}
