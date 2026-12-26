"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, CloudOff, Loader2, Lock, Save, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveScoresAction } from "@/app/host/actions";
import { cn, formatScore } from "@/lib/utils";
import { sumScores } from "@/lib/engine/ranking";

export interface ScoreRow {
  teamId: string;
  name: string;
  order: number;
  /** earlier rounds shown read-only, e.g. [{label:"R1", value: 80}] */
  previous: Array<number | null>;
  value: number | null;
}

type Status = "saved" | "dirty" | "saving" | "error" | "invalid";

interface Props {
  competitionId: string;
  round: 1 | 2 | 3 | 4;
  rows: ScoreRow[];
  previousLabels: string[];
  currentLabel: string;
  totalLabel?: string;
  locked: boolean;
  onProgress?: (entered: number, total: number, unsaved: number) => void;
}

const parse = (raw: string): number | null | "invalid" => {
  const t = raw.trim();
  if (t === "") return null;
  if (!/^[-+]?\d+(\.\d{1,2})?$/.test(t)) return "invalid";
  return Number(t);
};

/**
 * Fast keyboard-first score entry with autosave, explicit save, offline queue
 * and a clear distinction between "missing" (blank) and zero.
 */
export function ScoreTable(props: Props) {
  const { competitionId, round, rows, locked } = props;
  const storageKey = `ccl:pending:${competitionId}:${round}`;
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(rows.map((r) => [r.teamId, r.value === null ? "" : String(r.value)])),
  );
  const [saved, setSaved] = useState<Record<string, number | null>>(() => Object.fromEntries(rows.map((r) => [r.teamId, r.value])));
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"order" | "name" | "total">("order");
  const [online, setOnline] = useState(true);
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef(false);
  const valuesRef = useRef(values);
  const savedRef = useRef(saved);
  useLayoutEffect(() => {
    valuesRef.current = values;
    savedRef.current = saved;
  }, [values, saved]);

  const validate = useCallback(
    (raw: string): string | null => {
      const v = parse(raw);
      if (v === "invalid") return "Numbers only, e.g. 25 or -10 (max 2 decimals)";
      if (v === null) return null;
      if (Math.abs(v) >= 1_000_000_000_000) return "Too large";
      return null;
    },
    [],
  );

  const dirtyIds = useCallback(() => {
    return Object.keys(valuesRef.current).filter((id) => {
      const v = parse(valuesRef.current[id]);
      if (v === "invalid" || validate(valuesRef.current[id])) return false;
      return v !== savedRef.current[id];
    });
  }, [validate]);

  const flush = useCallback(
    async (manual = false) => {
      if (locked) return;
      if (saving.current) {
        if (manual) toast.message("Already saving…");
        return;
      }
      const ids = dirtyIds();
      if (ids.length === 0) {
        if (manual) toast.success("All scores are saved");
        return;
      }
      saving.current = true;
      const batch = ids.map((id) => ({ teamId: id, value: parse(valuesRef.current[id]) as number | null }));
      setStatus((s) => ({ ...s, ...Object.fromEntries(ids.map((id) => [id, "saving" as Status])) }));
      try {
        const res = await saveScoresAction(competitionId, round, batch);
        if (!res.ok) {
          setStatus((s) => ({ ...s, ...Object.fromEntries(ids.map((id) => [id, "error" as Status])) }));
          toast.error(res.error);
        } else {
          setSaved((s) => ({ ...s, ...Object.fromEntries(batch.map((b) => [b.teamId, b.value])) }));
          setStatus((s) => {
            const next = { ...s };
            for (const b of batch) next[b.teamId] = parse(valuesRef.current[b.teamId]) === b.value ? "saved" : "dirty";
            return next;
          });
          try {
            localStorage.removeItem(storageKey);
          } catch {}
          if (manual) toast.success("Scores saved");
        }
      } catch {
        // network failure: keep the values locally and retry when back online
        setStatus((s) => ({ ...s, ...Object.fromEntries(ids.map((id) => [id, "error" as Status])) }));
        try {
          localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(ids.map((id) => [id, valuesRef.current[id]]))));
        } catch {}
        if (manual) toast.error("You're offline. Scores are kept on this device and will save when the connection returns.");
      } finally {
        saving.current = false;
      }
    },
    [competitionId, round, locked, dirtyIds, storageKey],
  );

  const setRawValue = (teamId: string, next: string, kick: () => void) => {
    setValues((all) => ({ ...all, [teamId]: next }));
    setStatus((st) => ({ ...st, [teamId]: "dirty" }));
    kick();
  };

  const schedule = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => flush(false), 700);
  }, [flush]);
  const setRaw = (teamId: string, next: string) => setRawValue(teamId, next, schedule);

  // Recover unsaved scores after a refresh / crash, and retry on reconnect.
  useEffect(() => {
    try {
      const pending = JSON.parse(localStorage.getItem(storageKey) ?? "null") as Record<string, string> | null;
      if (pending && !locked) {
        // Restoring from localStorage (an external store) after hydration.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setValues((v) => ({ ...v, ...pending }));
        setStatus((s) => ({ ...s, ...Object.fromEntries(Object.keys(pending).map((id) => [id, "dirty" as Status])) }));
        toast.message("Restored scores that hadn't been saved yet — saving now.");
        setTimeout(() => flush(false), 300);
      }
    } catch {}
    const on = () => {
      setOnline(true);
      flush(false);
    };
    const off = () => setOnline(false);
    setOnline(navigator.onLine);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyIds().length) {
        try {
          localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(dirtyIds().map((id) => [id, valuesRef.current[id]]))));
        } catch {}
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      window.removeEventListener("beforeunload", beforeUnload);
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ctrl/Cmd + S saves
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        flush(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flush]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = rows.filter((r) => !q || r.name.toLowerCase().includes(q));
    const total = (r: ScoreRow) => {
      const v = parse(values[r.teamId] ?? "");
      return sumScores([...r.previous, typeof v === "number" ? v : null]);
    };
    return [...list].sort((a, b) =>
      sort === "name" ? a.name.localeCompare(b.name) : sort === "total" ? total(b) - total(a) : a.order - b.order,
    );
  }, [rows, query, sort, values]);

  const entered = rows.filter((r) => {
    const v = parse(values[r.teamId] ?? "");
    return typeof v === "number" && !validate(values[r.teamId]);
  }).length;
  const unsaved = rows.filter((r) => {
    const raw = values[r.teamId] ?? "";
    const v = parse(raw);
    return v !== "invalid" && !validate(raw) && v !== saved[r.teamId];
  }).length;
  const invalid = rows.filter((r) => validate(values[r.teamId] ?? "")).length;
  const { onProgress } = props;
  useEffect(() => {
    onProgress?.(entered, rows.length, unsaved + invalid);
  }, [entered, rows.length, unsaved, invalid, onProgress]);

  const focusOffset = (teamId: string, delta: number) => {
    const idx = visible.findIndex((r) => r.teamId === teamId);
    const next = visible[idx + delta];
    if (next) {
      const el = inputs.current[next.teamId];
      el?.focus();
      el?.select();
    }
  };

  return (
    <div className="glass overflow-hidden rounded-2xl">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <div className="relative min-w-[12rem] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input placeholder="Find a team" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" aria-label="Search teams" />
        </div>
        <label className="flex items-center gap-2 text-sm text-muted">
          Sort
          <select
            className="h-10 rounded-lg border border-line bg-panel-solid px-2 text-[15px] text-text"
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
          >
            <option value="order">Registration order</option>
            <option value="name">Team name</option>
            <option value="total">Running total</option>
          </select>
        </label>
        {!online && (
          <span className="inline-flex items-center gap-1.5 text-sm text-volt">
            <CloudOff className="size-4" /> Offline — saving locally
          </span>
        )}
        {!locked && (
          <Button variant="primary" onClick={() => flush(true)} disabled={unsaved === 0}>
            <Save /> Save scores{unsaved ? ` (${unsaved})` : ""}
          </Button>
        )}
      </div>

      <div className="h-1.5 bg-white/5" role="progressbar" aria-valuemin={0} aria-valuemax={rows.length} aria-valuenow={entered} aria-label="Scores entered">
        <div className="h-full bg-cyan shadow-[0_0_10px_var(--cyan)] transition-all" style={{ width: `${(entered / Math.max(rows.length, 1)) * 100}%` }} />
      </div>

      <div className="max-h-[65vh] overflow-auto">
        <table className="w-full min-w-[520px] border-collapse text-[16px]">
          <thead className="sticky top-0 z-10 bg-panel-solid/95 backdrop-blur">
            <tr className="text-left text-sm text-muted">
              <th className="w-12 px-4 py-2.5 font-semibold">#</th>
              <th className="px-2 py-2.5 font-semibold">Team</th>
              {props.previousLabels.map((l) => (
                <th key={l} className="px-2 py-2.5 text-right font-semibold">{l}</th>
              ))}
              <th className="w-40 px-2 py-2.5 text-right font-semibold text-cyan">{props.currentLabel}</th>
              {props.totalLabel && <th className="px-2 py-2.5 text-right font-semibold">{props.totalLabel}</th>}
              <th className="w-28 px-4 py-2.5 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => {
              const raw = values[r.teamId] ?? "";
              const err = validate(raw);
              const v = parse(raw);
              const st: Status | "missing" = err ? "invalid" : status[r.teamId] ?? (raw.trim() === "" ? "missing" : v === saved[r.teamId] ? "saved" : "dirty");
              const shownStatus = st === "saved" && raw.trim() === "" ? "missing" : st;
              const total = sumScores([...r.previous, typeof v === "number" ? v : null]);
              return (
                <tr key={r.teamId} className="border-t border-line/70 hover:bg-white/[0.02]">
                  <td className="font-display tabular px-4 py-1.5 text-sm text-muted">{r.order + 1}</td>
                  <td className="max-w-[16rem] truncate px-2 py-1.5 font-semibold">{r.name}</td>
                  {r.previous.map((p, i) => (
                    <td key={i} className="tabular px-2 py-1.5 text-right text-muted">{formatScore(p)}</td>
                  ))}
                  <td className="px-2 py-1.5 text-right">
                    {locked ? (
                      <span className="font-display tabular font-bold">{formatScore(saved[r.teamId])}</span>
                    ) : (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          tabIndex={-1}
                          aria-label={`Make ${r.name}'s score negative or positive`}
                          title="Switch between plus and minus"
                          onClick={() => {
                            const cur = raw.trim();
                            setRaw(r.teamId, cur.startsWith("-") ? cur.slice(1) : `-${cur.replace(/^\+/, "")}`);
                            inputs.current[r.teamId]?.focus();
                          }}
                          className="font-display grid h-10 w-9 place-items-center rounded-lg border border-line text-lg font-bold text-muted hover:border-cyan/60 hover:text-cyan"
                        >
                          ±
                        </button>
                        <input
                          ref={(el) => {
                            inputs.current[r.teamId] = el;
                          }}
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          aria-label={`${props.currentLabel} score for ${r.name}`}
                          aria-invalid={!!err}
                          placeholder="—"
                          title="Any number, positive or negative"
                          value={raw}
                          onChange={(e) => {
                            setRaw(r.teamId, e.target.value.replace(/[^\d.+\-]/g, ""));
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === "ArrowDown") {
                              e.preventDefault();
                              focusOffset(r.teamId, 1);
                            } else if (e.key === "ArrowUp") {
                              e.preventDefault();
                              focusOffset(r.teamId, -1);
                            }
                          }}
                          onBlur={() => schedule()}
                          className={cn(
                            "score-input font-display tabular h-10 w-32 rounded-lg border bg-[#0a1230] px-3 text-right text-lg font-bold focus:outline-none focus:ring-2",
                            err ? "border-danger text-danger focus:ring-danger/40" : "border-line focus:border-cyan focus:ring-cyan/30",
                            raw.trim() === "" && "border-dashed",
                          )}
                        />
                      </div>
                    )}
                    {err && <p className="mt-0.5 text-xs text-danger">{err}</p>}
                  </td>
                  {props.totalLabel && <td className="font-display tabular px-2 py-1.5 text-right font-bold text-cyan">{formatScore(total)}</td>}
                  <td className="px-4 py-1.5">
                    <StatusChip status={locked ? "locked" : shownStatus} />
                  </td>
                </tr>
              );
            })}
            {visible.length === 0 && (
              <tr>
                <td colSpan={5 + props.previousLabels.length} className="px-4 py-8 text-center text-muted">
                  No team matches “{query}”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {!locked && (
        <p className="border-t border-line px-4 py-2 text-sm text-muted">
          Enter or ↓ moves to the next team · ↑ goes back · Ctrl/⌘ + S saves · type - or tap ± for minus points · no upper limit · blank means “no score yet”, 0 is a real score
        </p>
      )}
    </div>
  );
}

function StatusChip({ status }: { status: Status | "missing" | "locked" }) {
  const map = {
    saved: { icon: <Check className="size-3.5" />, text: "Saved", cls: "text-spark" },
    dirty: { icon: <span className="size-2 rounded-full bg-volt" />, text: "Unsaved", cls: "text-volt" },
    saving: { icon: <Loader2 className="size-3.5 animate-spin" />, text: "Saving", cls: "text-cyan" },
    error: { icon: <AlertTriangle className="size-3.5" />, text: "Retry", cls: "text-danger" },
    invalid: { icon: <AlertTriangle className="size-3.5" />, text: "Invalid", cls: "text-danger" },
    missing: { icon: <span className="size-2 rounded-full border border-muted" />, text: "Missing", cls: "text-muted" },
    locked: { icon: <Lock className="size-3.5" />, text: "Locked", cls: "text-muted" },
  } as const;
  const m = map[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-sm font-semibold", m.cls)}>
      {m.icon}
      {m.text}
    </span>
  );
}
