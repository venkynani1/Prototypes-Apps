"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, FastForward, Pause, Play, Sparkles, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { Badge, Panel, PanelHeader } from "@/components/ui/panel";
import { ScenePreview } from "@/components/host/scene-preview";
import { useAction } from "@/hooks/use-action";
import {
  advanceFinalistRevealAction,
  confirmShortlistAction,
  revealAllFinalistsAction,
  startFinalistRevealAction,
  startFinalRoundAction,
} from "@/app/host/actions";
import { previewShortlist } from "@/lib/engine/leaderboard";
import { finalistRevealOrder } from "@/lib/engine/reveal";
import { base, finalistRevealPayload } from "@/lib/display/build";
import type { RoundNo, ScoreMap, ShortlistSnapshot, Stage, TeamInput, TiebreakKey } from "@/lib/engine/types";
import { cn, formatScore, ordinal } from "@/lib/utils";

export function ShortlistWorkspace(props: {
  competitionId: string;
  competitionName: string;
  stage: Stage;
  teams: TeamInput[];
  scores: ScoreMap;
  roundNames: Record<RoundNo, string>;
  defaultTiebreakers: TiebreakKey[];
  shortlist: ShortlistSnapshot | null;
  revealed: number;
  revealStarted: boolean;
  displayMode: string | null;
}) {
  return props.shortlist ? <RevealPanel {...props} shortlist={props.shortlist} /> : <SelectPanel {...props} />;
}

function SelectPanel(props: Parameters<typeof ShortlistWorkspace>[0]) {
  const router = useRouter();
  const { run } = useAction();
  const max = props.teams.length - 1;
  const [count, setCount] = useState(String(Math.min(5, max)));
  const [tiebreakers, setTiebreakers] = useState<TiebreakKey[]>(props.defaultTiebreakers);
  const [picks, setPicks] = useState<string[]>([]);
  const n = Number(count);
  const validCount = Number.isInteger(n) && n >= 1 && n <= max;
  const readOnly = props.stage !== "shortlist";

  const preview = useMemo(() => {
    if (!validCount) return null;
    try {
      return previewShortlist({ teams: props.teams, scores: props.scores, decision: { count: n, tiebreakers } });
    } catch {
      return null;
    }
  }, [validCount, n, tiebreakers, props.teams, props.scores]);

  // Reset picks whenever the tie changes
  const tieKey = preview?.cutoffTie?.groupKey ?? "";
  const [pickedFor, setPickedFor] = useState(tieKey);
  if (pickedFor !== tieKey) {
    setPickedFor(tieKey);
    setPicks([]);
  }

  const tie = preview?.cutoffTie ?? null;
  const ready = !!preview && (!tie || picks.length === tie.slots);
  const name = (r: RoundNo) => props.roundNames[r];

  return (
    <div className="grid gap-5 xl:grid-cols-[360px_1fr]">
      <div className="space-y-4">
        <Panel className="space-y-4 p-5">
          <div className="space-y-1.5">
            <Label htmlFor="finalists">How many teams should qualify for the final round?</Label>
            <Input
              id="finalists"
              type="number"
              min={1}
              max={max}
              inputMode="numeric"
              value={count}
              onChange={(e) => setCount(e.target.value)}
              aria-invalid={!validCount}
              className="font-display h-14 text-2xl font-bold"
              disabled={readOnly}
            />
            <p className={cn("text-sm", validCount ? "text-muted" : "text-danger")}>
              {validCount ? `${n} of ${props.teams.length} teams advance.` : `Enter a number from 1 to ${max}.`}
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold text-muted">Tie-breakers at the cutoff</p>
            <ol className="mt-2 space-y-1.5">
              {tiebreakers.map((k, i) => (
                <li key={k} className="flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-[15px]">
                  <span className="font-display w-4 text-violet">{i + 1}</span>
                  <span className="flex-1">Higher {name(Number(k.slice(1)) as RoundNo)}</span>
                  <button
                    className="px-1 text-muted disabled:opacity-30"
                    disabled={i === 0 || readOnly}
                    aria-label="Move up"
                    onClick={() => setTiebreakers((t) => { const x = [...t]; [x[i - 1], x[i]] = [x[i], x[i - 1]]; return x; })}
                  >
                    ↑
                  </button>
                </li>
              ))}
              <li className="px-3 text-sm text-muted">Still tied? You choose who advances.</li>
            </ol>
          </div>
          {tie && (
            <div className="rounded-xl border border-volt/60 bg-volt/10 p-3">
              <p className="font-semibold text-volt">
                Tie at the cutoff: choose {tie.slots} of {tie.teamIds.length}
              </p>
              <p className="mt-1 text-sm text-text/80">These teams are identical on the total and every tie-breaker. The app will not pick for you.</p>
              <ul className="mt-2 space-y-1">
                {tie.teamIds.map((id) => {
                  const t = props.teams.find((x) => x.id === id)!;
                  const checked = picks.includes(id);
                  return (
                    <li key={id}>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          className="size-4 accent-[var(--volt)]"
                          checked={checked}
                          disabled={!checked && picks.length >= tie.slots}
                          onChange={(e) => setPicks((p) => (e.target.checked ? [...p, id] : p.filter((x) => x !== id)))}
                        />
                        {t.name}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {readOnly ? (
            <p className="text-sm text-muted">Shortlisting opens after Round 2 is finished and you choose “Shortlist finalists”.</p>
          ) : (
            <ConfirmDialog
              trigger={
                <Button variant="volt" size="lg" className="w-full" disabled={!ready}>
                  <CheckCircle2 /> Confirm {validCount ? n : ""} finalists
                </Button>
              }
              title="Confirm the finalists?"
              description="The shortlist is locked. Only these teams can score in the final round. The projector doesn't change until you reveal them."
              confirmLabel="Confirm shortlist"
              variant="volt"
              onConfirm={async () => {
                const ok = await run("confirm", () => confirmShortlistAction(props.competitionId, { count: n, tiebreakers, picks: tie ? picks : undefined }), "Finalists confirmed");
                if (ok !== null) router.refresh();
                return ok !== null;
              }}
            >
              <ol className="max-h-64 space-y-1 overflow-y-auto">
                {preview?.rows
                  .filter((r) => r.qualified || picks.includes(r.teamId))
                  .map((r) => (
                    <li key={r.teamId} className="flex justify-between gap-3 rounded-lg bg-white/5 px-3 py-1.5">
                      <span>
                        <span className="text-muted">{r.qualifyingRank}.</span> {r.name}
                      </span>
                      <span className="font-display tabular text-cyan">{formatScore(r.qualifyingTotal)}</span>
                    </li>
                  ))}
              </ol>
            </ConfirmDialog>
          )}
        </Panel>
      </div>

      <Panel>
        <PanelHeader title="Qualification preview" description="Visible to you only. Updates as you change the number of finalists." />
        <div className="max-h-[70vh] overflow-auto">
          <table className="w-full min-w-[560px] text-[16px]">
            <thead className="sticky top-0 bg-panel-solid/95 text-left text-sm text-muted">
              <tr>
                <th className="px-5 py-2.5">Rank</th>
                <th className="px-2 py-2.5">Team</th>
                <th className="px-2 py-2.5 text-right">R1</th>
                <th className="px-2 py-2.5 text-right">R2</th>
                <th className="px-2 py-2.5 text-right">Qualifying total</th>
                <th className="px-5 py-2.5">Result</th>
              </tr>
            </thead>
            <tbody>
              {(preview?.rows ?? []).map((r, i, all) => {
                const qualified = r.qualified || picks.includes(r.teamId);
                const lastQualified = qualified && !(all[i + 1] && (all[i + 1].qualified || picks.includes(all[i + 1].teamId)));
                return (
                  <tr key={r.teamId} className={cn("border-t border-line/60", qualified && "bg-spark/[0.05]", lastQualified && "border-b-2 border-b-spark/60")}>
                    <td className="font-display px-5 py-2 font-bold text-muted">{r.qualifyingRank}</td>
                    <td className="px-2 py-2 font-semibold">{r.name}</td>
                    <td className="tabular px-2 py-2 text-right text-muted">{formatScore(r.r1)}</td>
                    <td className="tabular px-2 py-2 text-right text-muted">{formatScore(r.r2)}</td>
                    <td className="font-display tabular px-2 py-2 text-right font-bold text-cyan">{formatScore(r.qualifyingTotal)}</td>
                    <td className="px-5 py-2">
                      {r.inCutoffTie && !picks.includes(r.teamId) ? (
                        <Badge tone="volt">Tied at cutoff</Badge>
                      ) : qualified ? (
                        <Badge tone="spark">Qualified</Badge>
                      ) : (
                        <span className="text-sm text-muted">Does not advance</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!preview && <p className="p-6 text-muted">Enter a valid number of finalists to see the preview.</p>}
        </div>
      </Panel>
    </div>
  );
}

function RevealPanel(props: Parameters<typeof ShortlistWorkspace>[0] & { shortlist: ShortlistSnapshot }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const order = finalistRevealOrder(props.shortlist);
  const [revealed, setRevealed] = useState(props.revealed);
  const [seenServer, setSeenServer] = useState(props.revealed);
  if (props.revealed !== seenServer) {
    setSeenServer(props.revealed);
    setRevealed(props.revealed);
  }
  const [autoOn, setAuto] = useState(false);
  const [interval, setIntervalSecs] = useState("6");

  const onScreen = props.displayMode === "finalist_reveal";
  const allDone = revealed >= order.length;
  const auto = autoOn && !allDone;

  const next = async () => {
    const r = await run("next", () => advanceFinalistRevealAction(props.competitionId, revealed));
    if (r !== null) setRevealed(r);
  };

  useEffect(() => {
    if (!auto || !onScreen || allDone) return;
    const t = setTimeout(next, Math.max(3, Number(interval) || 6) * 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, onScreen, allDone, revealed, interval]);

  // Space / → reveals the next finalist while this page is focused
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input,textarea,select,button")) return;
      if ((e.key === " " || e.key === "ArrowRight") && onScreen && !allDone) {
        e.preventDefault();
        void next();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onScreen, allDone, revealed]);

  const nextTeam = order[revealed];
  const payload = { mode: "finalist_reveal" as const, ...finalistRevealPayload(base(props.competitionName, props.roundNames), props.shortlist, revealed) };

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_480px]">
      <div className="space-y-4">
        <Panel className="flex flex-wrap items-center gap-3 p-5">
          <Users className="size-6 text-spark" />
          <p className="mr-auto text-lg">
            <strong>{order.length} finalists</strong> confirmed{onScreen ? ` · ${revealed} revealed on the projector` : ""}
          </p>
          {!onScreen ? (
            <ConfirmDialog
              trigger={
                <Button variant="primary" size="lg">
                  <Sparkles /> Reveal finalists
                </Button>
              }
              title="Start the finalist reveal?"
              description="The projector switches to the finalist reveal. Teams appear one by one, from the last qualifier up to the top seed."
              confirmLabel="Start reveal"
              onConfirm={async () => {
                const ok = await run("start", () => startFinalistRevealAction(props.competitionId));
                if (ok !== null) {
                  setRevealed(0);
                  router.refresh();
                }
                return ok !== null;
              }}
            />
          ) : (
            <>
              <Button variant="volt" size="lg" disabled={allDone || pending === "next"} onClick={next}>
                <Play /> {allDone ? "All finalists revealed" : `Reveal next (${revealed + 1}/${order.length})`}
              </Button>
              <Button disabled={allDone} onClick={() => setAuto((a) => !a)}>
                {auto ? <Pause /> : <Play />} {auto ? "Pause auto" : "Auto reveal"}
              </Button>
              <label className="flex items-center gap-1 text-sm text-muted">
                every
                <Input className="h-9 w-14" inputMode="numeric" value={interval} onChange={(e) => setIntervalSecs(e.target.value.replace(/\D/g, ""))} aria-label="Seconds between reveals" />s
              </label>
              <Button variant="ghost" disabled={allDone} onClick={() => run("all", () => revealAllFinalistsAction(props.competitionId)).then((r) => r !== null && router.refresh())}>
                <FastForward /> Reveal all
              </Button>
            </>
          )}
        </Panel>

        <Panel>
          <PanelHeader title="Reveal order" description="Host view — the next team is highlighted. The audience only sees revealed teams." />
          <ol className="divide-y divide-line">
            {order.map((f, i) => (
              <li key={f.teamId} className={cn("flex items-center gap-4 px-5 py-2.5", i < revealed && "opacity-60", i === revealed && onScreen && "bg-volt/10")}>
                <span className="font-display w-8 text-sm text-muted">{i + 1}</span>
                <span className="flex-1 font-semibold">{f.name}</span>
                <span className="text-sm text-muted">{ordinal(f.qualifyingRank)} qualifier</span>
                <span className="font-display tabular min-w-16 shrink-0 text-right font-bold text-cyan">{formatScore(f.qualifyingTotal)}</span>
                {i < revealed ? <Badge tone="spark">Revealed</Badge> : i === revealed && onScreen ? <Badge tone="volt">Next</Badge> : <Badge>Hidden</Badge>}
              </li>
            ))}
          </ol>
        </Panel>
      </div>

      <div className="space-y-4">
        <Panel>
          <PanelHeader title={onScreen ? "On the projector" : "Preview"} description={nextTeam && onScreen ? `Next up: ${nextTeam.name}` : undefined} />
          <div className="p-4">
            <ScenePreview payload={payload} label={onScreen ? "Same as projector" : "Preview — not on the projector yet"} />
          </div>
        </Panel>
        {props.stage === "shortlist" && (
          <Panel className="p-5">
            <h2 className="font-display font-bold">{props.roundNames[4]}</h2>
            <p className="mt-1 text-muted">Start the final round when the finalists have been announced.</p>
            <ConfirmDialog
              trigger={
                <Button variant="violet" size="lg" className="mt-4 w-full">
                  Start {props.roundNames[4]} <ArrowRight />
                </Button>
              }
              title={`Start the ${props.roundNames[4]}?`}
              description="Final-round scoring opens for the shortlisted teams and the projector shows the final round in progress."
              confirmLabel="Start final round"
              variant="violet"
              onConfirm={async () => {
                const ok = await run("final", () => startFinalRoundAction(props.competitionId));
                if (ok !== null) router.push("/host/final");
                return ok !== null;
              }}
            />
          </Panel>
        )}
      </div>
    </div>
  );
}
