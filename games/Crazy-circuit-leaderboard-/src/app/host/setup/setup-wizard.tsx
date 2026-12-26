"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, ClipboardPaste, Play, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Panel } from "@/components/ui/panel";
import { ConfirmDialog, Dialog, DialogContent } from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";
import { createCompetitionAction, startCompetitionAction, updateSetupAction } from "@/app/host/actions";
import { DEFAULT_ROUND_NAMES, type RoundNo, type ScoringMode, type TiebreakKey } from "@/lib/engine/types";
import { cn } from "@/lib/utils";

export interface WizardInitial {
  id: string | null;
  name: string;
  teams: Array<{ id?: string; name: string }>;
  roundNames: Record<RoundNo, string>;
  scoringMode: ScoringMode;
  shortlistTiebreakers: TiebreakKey[];
}

type TeamRow = { key: string; id?: string; name: string };
let keySeq = 0;
const newKey = () => `k${++keySeq}`;

const STEPS = ["Teams", "Rounds", "Scoring", "Review"] as const;

export function SetupWizard({ initial }: { initial: WizardInitial }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [step, setStep] = useState(0);
  const [id, setId] = useState(initial.id);
  const [name, setName] = useState(initial.name);
  const [count, setCount] = useState(initial.teams.length ? String(initial.teams.length) : "");
  const [teams, setTeams] = useState<TeamRow[]>(initial.teams.map((t) => ({ ...t, key: newKey() })));
  const [roundNames, setRoundNames] = useState(initial.roundNames);
  const [scoringMode, setScoringMode] = useState<ScoringMode>(initial.scoringMode);
  const [tiebreakers, setTiebreakers] = useState<TiebreakKey[]>(initial.shortlistTiebreakers);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [startOpen, setStartOpen] = useState(false);

  const generate = (n: number) => {
    const target = Math.max(0, Math.min(150, Math.floor(n)));
    setTeams((prev) => {
      if (target <= prev.length) return prev.slice(0, target);
      const extra = Array.from({ length: target - prev.length }, (_, i) => ({ key: newKey(), name: `Team ${prev.length + i + 1}` }));
      return [...prev, ...extra];
    });
  };

  const problems = useMemo(() => {
    const byName = new Map<string, number>();
    teams.forEach((t) => {
      const k = t.name.trim().toLowerCase();
      if (k) byName.set(k, (byName.get(k) ?? 0) + 1);
    });
    const perRow = teams.map((t) => {
      const n = t.name.trim();
      if (!n) return "Name required";
      if (n.length > 60) return "Max 60 characters";
      if ((byName.get(n.toLowerCase()) ?? 0) > 1) return "Duplicate name";
      return null;
    });
    const global: string[] = [];
    if (teams.length < 2) global.push("At least 2 teams are needed.");
    if (teams.length > 150) global.push("At most 150 teams are supported.");
    if (perRow.some(Boolean)) global.push("Fix the highlighted team names.");
    if (!name.trim()) global.push("Give the competition a name.");
    return { perRow, global };
  }, [teams, name]);

  const payload = () => ({
    name,
    teams: teams.map((t) => ({ id: t.id, name: t.name })),
    roundNames,
    scoringMode,
    shortlistTiebreakers: tiebreakers,
  });

  const save = async (): Promise<string | null> => {
    if (problems.global.length) {
      toast.error(problems.global[0]);
      return null;
    }
    if (id) {
      const ok = await run("save", () => updateSetupAction(id, payload()), "Configuration saved");
      if (ok === null) return null;
      router.refresh();
      return id;
    }
    const created = await run("save", () => createCompetitionAction(payload()), "Competition created");
    if (!created) return null;
    setId(created);
    router.replace("/host/setup");
    return created;
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[220px_1fr]">
      <ol className="flex gap-2 overflow-x-auto lg:flex-col" aria-label="Setup steps">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button
              type="button"
              onClick={() => setStep(i)}
              aria-current={step === i ? "step" : undefined}
              className={cn(
                "flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left",
                step === i ? "border-cyan bg-cyan/10" : "border-line hover:border-cyan/40",
              )}
            >
              <span className={cn("font-display grid size-7 place-items-center rounded-full text-sm font-bold", step === i ? "bg-cyan text-void" : "bg-white/5 text-muted")}>
                {i + 1}
              </span>
              <span className="font-semibold">{s}</span>
            </button>
          </li>
        ))}
      </ol>

      <Panel className="p-5 sm:p-6">
        {step === 0 && (
          <section className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-[1fr_260px]">
              <div className="space-y-1.5">
                <Label htmlFor="comp-name">Competition name</Label>
                <Input id="comp-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="team-count">How many teams are participating?</Label>
                <div className="flex gap-2">
                  <Input
                    id="team-count"
                    type="number"
                    min={2}
                    max={150}
                    inputMode="numeric"
                    value={count}
                    onChange={(e) => setCount(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") generate(Number(count));
                    }}
                  />
                  <Button variant="primary" onClick={() => generate(Number(count))} disabled={!count || Number(count) < 2 || Number(count) > 150}>
                    Generate
                  </Button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-muted">
                {teams.length} team{teams.length === 1 ? "" : "s"} · rename any team below
              </p>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => setPasteOpen(true)}>
                  <ClipboardPaste /> Paste names
                </Button>
                <Button
                  size="sm"
                  disabled={teams.length >= 150}
                  onClick={() => {
                    setTeams((t) => [...t, { key: newKey(), name: `Team ${t.length + 1}` }]);
                    setCount(String(teams.length + 1));
                  }}
                >
                  <Plus /> Add team
                </Button>
              </div>
            </div>

            {teams.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line p-8 text-center text-muted">
                Enter the number of teams and press Generate — or paste a list of names.
              </p>
            ) : (
              <ol className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {teams.map((t, i) => (
                  <li key={t.key} className="flex items-start gap-2">
                    <span className="font-display tabular mt-2.5 w-8 shrink-0 text-right text-sm text-muted">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <Input
                        aria-label={`Team ${i + 1} name`}
                        value={t.name}
                        maxLength={60}
                        aria-invalid={!!problems.perRow[i]}
                        className={cn(problems.perRow[i] && "border-danger focus:border-danger focus:ring-danger/30")}
                        onChange={(e) => setTeams((all) => all.map((x) => (x.key === t.key ? { ...x, name: e.target.value } : x)))}
                      />
                      {problems.perRow[i] && <p className="mt-0.5 text-sm text-danger">{problems.perRow[i]}</p>}
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Remove ${t.name || `team ${i + 1}`}`}
                      onClick={() => {
                        setTeams((all) => all.filter((x) => x.key !== t.key));
                        setCount(String(teams.length - 1));
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                ))}
              </ol>
            )}
          </section>
        )}

        {step === 1 && (
          <section className="space-y-5">
            <p className="text-muted">Two qualifying rounds, then the final round for shortlisted teams. These names appear on every screen, leaderboard and export.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              {([1, 2, 4] as RoundNo[]).map((r) => (
                <div key={r} className="space-y-1.5">
                  <Label htmlFor={`round-${r}`}>{r === 4 ? "Final round" : `Round ${r}`}</Label>
                  <Input
                    id={`round-${r}`}
                    value={roundNames[r]}
                    maxLength={80}
                    placeholder={DEFAULT_ROUND_NAMES[r]}
                    onChange={(e) => setRoundNames((n) => ({ ...n, [r]: e.target.value }))}
                  />
                </div>
              ))}
            </div>
            <Button size="sm" variant="ghost" onClick={() => setRoundNames(DEFAULT_ROUND_NAMES)}>
              Restore official names
            </Button>
            <p className="rounded-lg border border-line px-4 py-3 text-[15px] text-muted">
              <span className="font-semibold text-text">Scores are open:</span> any number, plus or minus, with no upper limit
              (e.g. 150, 0, -25, 12.5). Minus points simply reduce a team&apos;s total.
            </p>
          </section>
        )}

        {step === 2 && (
          <section className="space-y-6">
            <fieldset className="space-y-3">
              <legend className="font-display font-bold">Final round scoring</legend>
              {(
                [
                  ["cumulative", "Cumulative (recommended)", "Grand total = round 1 + round 2 + final round."],
                  ["reset", "Finalists start at zero", "Only the final-round score decides the final ranking."],
                ] as const
              ).map(([value, label, hint]) => (
                <label
                  key={value}
                  className={cn("flex cursor-pointer gap-3 rounded-xl border p-4", scoringMode === value ? "border-cyan bg-cyan/10" : "border-line")}
                >
                  <input type="radio" name="mode" className="mt-1 size-4 accent-[var(--cyan)]" checked={scoringMode === value} onChange={() => setScoringMode(value)} />
                  <span>
                    <span className="block font-semibold">{label}</span>
                    <span className="text-muted">{hint}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <fieldset className="space-y-2">
              <legend className="font-display font-bold">Shortlist tie-breakers</legend>
              <p className="text-muted">When teams tie on the qualifying total at the cutoff, compare these round scores in order. If they still tie, you decide.</p>
              <ol className="space-y-2">
                {tiebreakers.map((k, i) => (
                  <li key={k} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2">
                    <span className="font-display w-5 text-sm text-violet">{i + 1}</span>
                    <span className="flex-1">Higher {roundNames[Number(k.slice(1)) as RoundNo]} score</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={i === 0}
                      aria-label="Move up"
                      onClick={() => setTiebreakers((t) => { const n = [...t]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })}
                    >
                      ↑
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={i === tiebreakers.length - 1}
                      aria-label="Move down"
                      onClick={() => setTiebreakers((t) => { const n = [...t]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; return n; })}
                    >
                      ↓
                    </Button>
                  </li>
                ))}
              </ol>
              <p className="text-sm text-muted">
                Final-round ties use the final score first ({scoringMode === "cumulative" ? "then round 2, then round 1" : "then qualifying total, round 2, round 1"}); an unbreakable
                tie asks you to order the teams or share the position.
              </p>
            </fieldset>
          </section>
        )}

        {step === 3 && (
          <section className="space-y-5">
            <dl className="grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-sm text-muted">Competition</dt>
                <dd className="text-lg font-semibold">{name || "—"}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Teams</dt>
                <dd className="text-lg font-semibold">{teams.length}</dd>
              </div>
              {([1, 2, 4] as RoundNo[]).map((r) => (
                <div key={r}>
                  <dt className="text-sm text-muted">{r === 4 ? "Final round" : `Round ${r}`}</dt>
                  <dd className="text-lg font-semibold">{roundNames[r] || DEFAULT_ROUND_NAMES[r]}</dd>
                </div>
              ))}
              <div>
                <dt className="text-sm text-muted">Scores</dt>
                <dd className="text-lg font-semibold">Any number, plus or minus, no limit</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Final scoring</dt>
                <dd className="text-lg font-semibold">{scoringMode === "cumulative" ? "Cumulative" : "Finalists start at zero"}</dd>
              </div>
            </dl>
            {problems.global.length > 0 ? (
              <ul className="space-y-1 rounded-lg border border-danger/50 bg-danger/10 p-3 text-danger">
                {problems.global.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            ) : (
              <p className="rounded-lg border border-spark/40 bg-spark/10 p-3 text-spark">Everything checks out. Save, then start when the room is ready.</p>
            )}
          </section>
        )}

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
          <Button variant="ghost" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
            <ArrowLeft /> Back
          </Button>
          <div className="flex flex-wrap gap-2">
            <Button onClick={save} disabled={!!pending}>
              <Save /> {pending === "save" ? "Saving…" : id ? "Save configuration" : "Save teams"}
            </Button>
            {step < STEPS.length - 1 ? (
              <Button variant="primary" onClick={() => setStep((s) => s + 1)}>
                Next <ArrowRight />
              </Button>
            ) : (
              <Button variant="volt" disabled={!!pending || problems.global.length > 0} onClick={() => setStartOpen(true)}>
                <Play /> Start competition
              </Button>
            )}
          </div>
        </div>
      </Panel>

      <ConfirmDialog
        open={startOpen}
        onOpenChange={setStartOpen}
        title="Start the competition?"
        description={`Teams and rules lock once you start. ${roundNames[1]} opens for scoring and the projector shows the opening screen.`}
        confirmLabel="Start competition"
        variant="volt"
        onConfirm={async () => {
          const cid = await save();
          if (!cid) return false;
          const ok = await run("start", () => startCompetitionAction(cid), "Competition started");
          if (ok === null) return false;
          router.push("/host/round/1");
        }}
      />

      <Dialog open={pasteOpen} onOpenChange={setPasteOpen}>
        <DialogContent title="Paste team names" description="One team per line. This replaces the current list.">
          <textarea
            className="h-56 w-full rounded-lg border border-line bg-[#0a1230] p-3 text-[16px] focus:border-cyan focus:outline-none"
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={"Team Alpha\nTeam Beta\nTeam Gamma"}
          />
          <div className="mt-4 flex justify-end">
            <Button
              variant="primary"
              onClick={() => {
                const names = pasteText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 150);
                const existing = teams;
                setTeams(names.map((n, i) => ({ key: newKey(), id: existing[i]?.id, name: n })));
                setCount(String(names.length));
                setPasteOpen(false);
              }}
            >
              Use {pasteText.split(/\r?\n/).filter((s) => s.trim()).length} names
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
