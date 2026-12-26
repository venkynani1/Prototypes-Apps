"use client";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDown, ArrowUp, Minus, Zap } from "lucide-react";
import type {
  ChampionPayload,
  DisplayPayload,
  FinalistRevealPayload,
  FinalRevealPayload,
  LeaderboardPayload,
  PublicFinalRow,
  PublicLeaderboardRow,
} from "@/lib/display/types";
import { cn, formatScore, ordinal } from "@/lib/utils";
import { CountUp } from "./count-up";
import { confettiBurst, sfx } from "./fx";

// ---------------------------------------------------------------------------
// Context: sound + preview flags shared by all scenes
// ---------------------------------------------------------------------------

interface SceneEnv {
  sound: boolean;
  preview: boolean;
  /** changes whenever the host publishes; used to replay entry animations */
  seq: number;
}
const SceneCtx = createContext<SceneEnv>({ sound: false, preview: false, seq: 0 });
export const SceneProvider = SceneCtx.Provider;
const useScene = () => useContext(SceneCtx);

function useSfx() {
  const { sound, preview } = useScene();
  return useMemo(
    () => ({
      play: (name: keyof typeof sfx) => {
        if (sound && !preview) sfx[name]();
      },
      confetti: (kind: "small" | "champion") => {
        if (!preview) void confettiBurst(kind);
      },
    }),
    [sound, preview],
  );
}

/** Shrink very long scores (no upper limit) so they always fit their column. */
function fit(value: number, base: number): React.CSSProperties {
  const len = formatScore(value).length;
  const size = len <= 5 ? base : len <= 7 ? base * 0.8 : len <= 10 ? base * 0.62 : base * 0.48;
  return { fontSize: Math.round(size) };
}

const medal = (rank: number) =>
  rank === 1 ? "gold" : rank === 2 ? "silver" : rank === 3 ? "bronze" : null;
const medalText = { gold: "text-gold", silver: "text-silver", bronze: "text-bronze" } as const;
const medalBorder = {
  gold: "border-gold/70 bg-gradient-to-r from-gold/20 via-gold/5 to-transparent shadow-[0_0_40px_-10px_rgba(246,196,83,.8)]",
  silver: "border-silver/50 bg-gradient-to-r from-silver/15 to-transparent",
  bronze: "border-bronze/60 bg-gradient-to-r from-bronze/15 to-transparent",
} as const;

// ---------------------------------------------------------------------------
// Scene switcher
// ---------------------------------------------------------------------------

export function DisplayScene({ payload }: { payload: DisplayPayload }) {
  const { seq } = useScene();
  const key = payload.mode === "leaderboard" ? `lb-${payload.roundNo}-${payload.page}-${payload.view}` : payload.mode === "champion" ? `ch-${payload.replay}` : payload.mode;
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={key}
        className="absolute inset-0"
        initial={{ opacity: 0, filter: "blur(8px)" }}
        animate={{ opacity: 1, filter: "blur(0px)" }}
        exit={{ opacity: 0, filter: "blur(8px)" }}
        transition={{ duration: 0.5 }}
        data-seq={seq}
      >
        {renderScene(payload)}
      </motion.div>
    </AnimatePresence>
  );
}

function renderScene(p: DisplayPayload) {
  switch (p.mode) {
    case "welcome":
      return <TitleCard title={p.competitionName || "Crazy Circuit"} kicker="Welcome to" line="Every point changes everything." big />;
    case "starting":
      return (
        <TitleCard
          kicker="The circuit is live"
          title="Let the competition begin"
          line={`${p.teamCount} teams · first up: ${p.roundNames[1]}`}
          pulse
        />
      );
    case "round_live":
      return (
        <TitleCard
          kicker={p.roundNo === 4 ? "Final round" : `Round ${p.roundNo}`}
          title={p.roundNames[p.roundNo]}
          line="Round in progress · scores are being recorded"
          pulse
        />
      );
    case "holding":
      return <TitleCard title="Stand by" line="We'll be right back." kicker={p.competitionName} />;
    case "shortlist_suspense":
      return <ShortlistSuspense teamCount={p.teamCount} />;
    case "final_live":
      return (
        <TitleCard
          kicker={`${p.finalistCount ?? ""} finalists`.trim()}
          title={p.roundNames[4]}
          line="The final round is under way"
          pulse
        />
      );
    case "final_suspense":
      return <TitleCard kicker={p.roundNames[4]} title="The scores are locked." line="The final leaderboard will be revealed shortly." pulse />;
    case "leaderboard":
      return p.view === "podium" ? <PodiumScene p={p} /> : <LeaderboardScene p={p} />;
    case "finalist_reveal":
      return <FinalistRevealScene p={p} />;
    case "final_reveal":
      return p.phase === "suspense" ? <FinalSuspense /> : <FinalRankingScene p={p} />;
    case "champion":
      return <ChampionScene p={p} />;
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Simple title cards
// ---------------------------------------------------------------------------

function TitleCard({ kicker, title, line, big, pulse }: { kicker?: string; title: string; line?: string; big?: boolean; pulse?: boolean }) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-40 text-center">
      {kicker ? (
        <motion.p initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="font-display text-[34px] font-bold text-violet glow-violet">
          {kicker}
        </motion.p>
      ) : null}
      <motion.h1
        initial={{ opacity: 0, scale: 0.92 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 0.25, type: "spring", stiffness: 120, damping: 16 }}
        className={cn("font-display mt-6 font-black leading-[1.02] text-text glow-cyan", big ? "text-[150px]" : "text-[118px]")}
      >
        {title}
      </motion.h1>
      {line ? (
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }} className="mt-10 text-[40px] font-semibold text-muted">
          {line}
        </motion.p>
      ) : null}
      {pulse && (
        <div className="mt-16 flex gap-4" aria-hidden>
          {[0, 1, 2, 3, 4].map((i) => (
            <motion.span
              key={i}
              className="h-3 w-16 rounded-full bg-cyan"
              animate={{ opacity: [0.15, 1, 0.15] }}
              transition={{ duration: 1.6, repeat: Infinity, delay: i * 0.18 }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Qualifying leaderboards
// ---------------------------------------------------------------------------

function Movement({ m }: { m: number | null }) {
  return (
    <span className="inline-flex w-full items-center justify-end">
      <MovementInner m={m} />
    </span>
  );
}

function MovementInner({ m }: { m: number | null }) {
  if (m === null) return <span className="text-muted/40">·</span>;
  if (m > 0)
    return (
      <span className="inline-flex items-center gap-1 text-spark">
        <ArrowUp className="size-8" strokeWidth={3} />
        {m}
      </span>
    );
  if (m < 0)
    return (
      <span className="inline-flex items-center gap-1 text-danger">
        <ArrowDown className="size-8" strokeWidth={3} />
        {-m}
      </span>
    );
  return <Minus className="size-8 text-muted" strokeWidth={3} />;
}

function LeaderboardScene({ p }: { p: LeaderboardPayload }) {
  const { play } = useSfx();
  const pages = Math.max(1, Math.ceil(p.rows.length / p.pageSize));
  const rows = p.rows.slice(p.page * p.pageSize, (p.page + 1) * p.pageSize);
  const rounds = [1, 2].filter((r) => r <= p.roundNo) as Array<1 | 2>;
  useEffect(() => {
    play("reveal");
  }, [play]);
  const grid = `120px minmax(0,1fr) ${rounds.map(() => "minmax(150px,auto)").join(" ")} minmax(220px,auto) 150px`;

  return (
    <div className="flex h-full flex-col px-16 pb-10 pt-32">
      <div className="flex items-end justify-between">
        <div>
          <p className="font-display text-[28px] font-bold text-violet">Round {p.roundNo} complete</p>
          <h1 className="font-display text-[60px] font-black leading-tight text-text">{p.roundNames[p.roundNo]}</h1>
        </div>
        <p className="pb-3 text-[30px] font-semibold text-muted">{p.roundNo === 1 ? "Standings" : "Cumulative standings"}</p>
      </div>

      <div className="mt-4 grid items-center px-6 pb-2 text-[22px] font-bold text-muted" style={{ gridTemplateColumns: grid }}>
        <span>Pos</span>
        <span>Team</span>
        {rounds.map((r) => (
          <span key={r} className="truncate text-right" title={p.roundNames[r]}>
            R{r}
          </span>
        ))}
        <span className="text-right text-cyan">Total</span>
        <span className="text-right">{p.roundNo > 1 ? "Move" : ""}</span>
      </div>

      <ol className="flex flex-col gap-2">
        {rows.map((r, i) => {
          const m = medal(r.rank);
          return (
            <motion.li
              key={r.teamId}
              initial={{ opacity: 0, x: -80 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.15 + i * 0.09, type: "spring", stiffness: 140, damping: 20 }}
              className={cn("relative grid h-[60px] items-center overflow-hidden rounded-2xl border bg-deep/95 px-6", m ? medalBorder[m] : "border-line")}
              style={{ gridTemplateColumns: grid }}
            >
              <motion.span
                aria-hidden
                className="absolute inset-y-0 left-0 w-1.5 bg-cyan shadow-[0_0_18px_var(--cyan)]"
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ delay: 0.2 + i * 0.09, duration: 0.4 }}
              />
              <span className={cn("font-display text-[38px] font-black", m ? medalText[m] : "text-muted")}>{r.rank}</span>
              <span className="truncate pr-6 text-[38px] font-bold">{r.name}</span>
              {rounds.map((rn) => (
                <span key={rn} className="tabular text-right text-[30px] text-muted">
                  {formatScore(r[`r${rn}` as "r1" | "r2"])}
                </span>
              ))}
              <span className="font-display tabular text-right font-black text-cyan glow-cyan" style={fit(r.total, 44)}>
                <CountUp value={r.total} delay={0.3 + i * 0.09} />
              </span>
              <span className="text-right text-[30px] font-bold">{p.roundNo > 1 ? <Movement m={r.movement} /> : null}</span>
            </motion.li>
          );
        })}
      </ol>

      {pages > 1 && (
        <p className="mt-auto pt-3 text-center text-[24px] font-semibold text-muted">
          Positions {p.page * p.pageSize + 1}–{Math.min((p.page + 1) * p.pageSize, p.rows.length)} of {p.rows.length}
        </p>
      )}
    </div>
  );
}

function PodiumScene({ p }: { p: LeaderboardPayload }) {
  const { play, confetti } = useSfx();
  useEffect(() => {
    play("fanfare");
    const t = setTimeout(() => confetti("small"), 1500);
    return () => clearTimeout(t);
  }, [play, confetti]);
  const byRank = (rank: number) => p.rows.filter((r) => r.rank === rank);
  // Group top three positions (ties share a step).
  const steps: Array<{ rank: number; rows: PublicLeaderboardRow[] }> = [];
  for (const r of p.rows) {
    if (r.rank > 3) break;
    if (!steps.find((s) => s.rank === r.rank)) steps.push({ rank: r.rank, rows: byRank(r.rank) });
  }
  const order = [steps[1], steps[0], steps[2]].filter(Boolean);
  const height: Record<number, number> = { 1: 300, 2: 220, 3: 160 };
  return (
    <div className="flex h-full flex-col items-center px-20 pb-0 pt-32">
      <p className="font-display text-[30px] font-bold text-violet">After round {p.roundNo}</p>
      <h1 className="font-display text-[64px] font-black">{p.roundNames[p.roundNo]} — top three</h1>
      <div className="mt-auto flex items-end gap-10">
        {order.map((s) => {
          const m = medal(s.rank)!;
          return (
            <motion.div
              key={s.rank}
              className="flex w-[480px] flex-col items-center"
              initial={{ opacity: 0, y: 120 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: s.rank === 1 ? 1.2 : s.rank === 2 ? 0.7 : 0.2, type: "spring", stiffness: 90, damping: 16 }}
            >
              {s.rows.map((r) => (
                <div key={r.teamId} className="mb-2 text-center">
                  <p className={cn("font-display font-black leading-tight", s.rows.length > 1 ? "text-[34px]" : "text-[44px]", medalText[m])}>{r.name}</p>
                  <p className="font-display tabular text-[32px] font-bold text-cyan">{formatScore(r.total)}</p>
                </div>
              ))}
              <div
                className={cn(
                  "mt-4 flex w-full items-start justify-center rounded-t-3xl border-x border-t pt-6",
                  m === "gold" && "border-gold/70 bg-gradient-to-b from-gold/40 to-gold/5",
                  m === "silver" && "border-silver/60 bg-gradient-to-b from-silver/30 to-silver/5",
                  m === "bronze" && "border-bronze/60 bg-gradient-to-b from-bronze/30 to-bronze/5",
                )}
                style={{ height: height[s.rank] ?? 200 }}
              >
                <span className={cn("font-display text-[96px] font-black leading-none", medalText[m])}>{s.rank}</span>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shortlisting & finalist reveal
// ---------------------------------------------------------------------------

function ShortlistSuspense({ teamCount }: { teamCount?: number }) {
  return (
    <div className="flex h-full flex-col items-center justify-center text-center">
      <p className="font-display text-[34px] font-bold text-violet">Qualifying is over</p>
      <h1 className="font-display mt-6 text-[120px] font-black leading-none glow-cyan">Who makes the final?</h1>
      <p className="mt-8 text-[38px] text-muted">{teamCount ? `${teamCount} teams. Only a few will advance.` : "Only a few will advance."}</p>
      <div className="relative mt-20 h-2 w-[1100px] overflow-hidden rounded-full bg-white/5" aria-hidden>
        <motion.div
          className="absolute inset-y-0 w-64 rounded-full bg-gradient-to-r from-transparent via-cyan to-transparent"
          animate={{ x: [-260, 1100] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
        />
      </div>
    </div>
  );
}

function FinalistRevealScene({ p }: { p: FinalistRevealPayload }) {
  const { play, confetti } = useSfx();
  const latest = p.revealed.at(-1);
  const done = p.revealed.length === p.total && p.total > 0;
  useEffect(() => {
    if (latest) play("qualify");
    if (done) confetti("champion");
  }, [latest?.teamId, done, play, confetti, latest]);

  const slots = Array.from({ length: p.total }, (_, i) => p.revealed[i] ?? null);
  const compact = p.total > 12;
  const visibleSlots = compact ? slots.filter(Boolean).slice(-12) : slots;

  return (
    <div className="flex h-full flex-col px-20 pb-14 pt-36">
      <div className="flex items-end justify-between">
        <div>
          <p className="font-display text-[30px] font-bold text-violet">Finalist reveal</p>
          <h1 className="font-display text-[68px] font-black">Through to the {p.roundNames[4]}</h1>
        </div>
        <p className="font-display tabular pb-3 text-[40px] font-bold text-cyan">
          {p.revealed.length} / {p.total}
        </p>
      </div>

      <div className="mt-8 grid flex-1 grid-cols-[1fr_760px] gap-12">
        <div className="flex flex-col items-center justify-center rounded-3xl border border-line bg-deep/90">
          <AnimatePresence mode="wait">
            {latest ? (
              <motion.div
                key={latest.teamId}
                initial={{ opacity: 0, scale: 0.6, rotateX: 50 }}
                animate={{ opacity: 1, scale: 1, rotateX: 0 }}
                exit={{ opacity: 0, y: -40 }}
                transition={{ type: "spring", stiffness: 120, damping: 14 }}
                className="px-12 text-center"
              >
                <p className="text-[34px] font-semibold text-muted">Qualified in {ordinal(latest.qualifyingRank)} place</p>
                <p className="font-display mt-4 text-[110px] font-black leading-[1.05] text-text glow-cyan">{latest.name}</p>
                <motion.span
                  initial={{ opacity: 0, scale: 2 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.5, type: "spring", stiffness: 200, damping: 12 }}
                  className="font-display mt-10 inline-flex items-center gap-3 rounded-full border-2 border-spark bg-spark/15 px-10 py-3 text-[44px] font-black text-spark shadow-[0_0_50px_-5px_var(--spark)]"
                >
                  <Zap className="size-11" /> Qualified
                </motion.span>
              </motion.div>
            ) : (
              <motion.div key="wait" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center">
                <p className="font-display text-[64px] font-black text-muted">{p.total} spots in the final</p>
                <p className="mt-6 text-[36px] text-muted">Revealed from the last qualifier to the top seed</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <ol className="flex flex-col justify-center gap-3">
          {visibleSlots.map((r, i) => (
            <li
              key={r?.teamId ?? `slot-${i}`}
              className={cn(
                "flex h-[60px] items-center gap-5 rounded-2xl border px-6 transition-colors",
                r ? "border-spark/50 bg-[#0b2a2a]" : "border-dashed border-line bg-deep/90",
              )}
            >
              <span className="font-display w-16 text-[28px] font-black text-muted">{r ? `#${r.qualifyingRank}` : "?"}</span>
              <span className={cn("flex-1 truncate text-[34px] font-bold", !r && "text-muted/40")}>{r ? r.name : "Awaiting reveal"}</span>
              {r && <span className="font-display tabular text-[30px] font-bold text-cyan">{formatScore(r.qualifyingTotal)}</span>}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Grand finale reveal
// ---------------------------------------------------------------------------

const SUSPENSE_LINES = ["The circuit is complete.", "The scores are locked.", "Who will rule the circuit?"];

function FinalSuspense() {
  const { play } = useSfx();
  const [t, setT] = useState(0); // tick every 100ms
  useEffect(() => {
    const start = Date.now();
    const id = setInterval(() => setT(Math.floor((Date.now() - start) / 100)), 100);
    return () => clearInterval(id);
  }, []);
  const lineIdx = t < 22 ? 0 : t < 44 ? 1 : t < 66 ? 2 : -1;
  const count = t >= 66 && t < 116 ? 5 - Math.floor((t - 66) / 10) : null;
  const finished = t >= 116;
  useEffect(() => {
    if (count !== null) play(count === 1 ? "go" : "tick");
  }, [count, play]);
  useEffect(() => {
    if (lineIdx === 2) play("drumroll");
  }, [lineIdx, play]);

  return (
    <div className="flex h-full items-center justify-center text-center">
      <AnimatePresence mode="wait">
        {lineIdx >= 0 && (
          <motion.h1
            key={`line-${lineIdx}`}
            initial={{ opacity: 0, letterSpacing: "0.3em", filter: "blur(10px)" }}
            animate={{ opacity: 1, letterSpacing: "0.02em", filter: "blur(0px)" }}
            exit={{ opacity: 0, scale: 1.1 }}
            transition={{ duration: 0.9 }}
            className={cn("font-display px-24 text-[118px] font-black uppercase leading-tight", lineIdx === 2 ? "text-gold-metal" : "text-text glow-cyan")}
          >
            {SUSPENSE_LINES[lineIdx]}
          </motion.h1>
        )}
        {count !== null && (
          <motion.span
            key={`count-${count}`}
            initial={{ opacity: 0, scale: 2.4 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.4 }}
            transition={{ duration: 0.45 }}
            className="font-display text-[420px] font-black leading-none text-volt"
            style={{ textShadow: "0 0 80px rgba(255,225,77,.7)" }}
          >
            {count}
          </motion.span>
        )}
        {finished && (
          <motion.div key="ready" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center">
            <p className="font-display text-[44px] font-bold text-violet">The final leaderboard</p>
            <p className="font-display mt-4 text-[96px] font-black glow-cyan">is coming online…</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function FinalRankingScene({ p }: { p: FinalRevealPayload }) {
  const { play } = useSfx();
  const latest = p.revealed.at(-1);
  useEffect(() => {
    if (latest) play(latest.rank <= 3 ? "fanfare" : "reveal");
  }, [latest?.teamId, latest, play]);

  // Show positions top-down: champion slot(s) hidden at the top, then revealed rows.
  const hidden = p.total - p.revealed.length - p.championCount; // not-yet-revealed non-champion rows
  const revealedTopDown = [...p.revealed].reverse();
  const maxRows = 9;
  const shown = revealedTopDown.slice(0, Math.max(0, maxRows - Math.min(hidden, 3) - 1));
  const scoreLabel = p.scoringMode === "cumulative" ? "Grand total" : "Final score";

  return (
    <div className="flex h-full flex-col px-20 pb-12 pt-36">
      <div className="flex items-end justify-between">
        <div>
          <p className="font-display text-[30px] font-bold text-violet">{p.roundNames[4]}</p>
          <h1 className="font-display text-[68px] font-black">Final leaderboard</h1>
        </div>
        <p className="pb-3 text-[28px] font-semibold text-muted">{scoreLabel}</p>
      </div>
      <ol className="mt-8 flex flex-1 flex-col gap-3">
        {Array.from({ length: p.championCount }).map((_, i) => (
          <li
            key={`champ-${i}`}
            className="flex h-[92px] items-center gap-6 rounded-2xl border-2 border-gold/70 bg-gold/10 px-8 shadow-[0_0_60px_-12px_rgba(246,196,83,.9)]"
          >
            <span className="font-display w-24 text-[48px] font-black text-gold">1</span>
            <span className="font-display flex-1 text-[48px] font-black text-gold-metal">Champion — still locked</span>
            <motion.span animate={{ opacity: [0.3, 1, 0.3] }} transition={{ duration: 1.4, repeat: Infinity }} className="font-display text-[56px] font-black text-gold">
              ?
            </motion.span>
          </li>
        ))}
        {hidden > 0 && (
          <li className="flex h-[64px] items-center justify-center rounded-2xl border border-dashed border-line text-[30px] font-semibold text-muted">
            {hidden} position{hidden > 1 ? "s" : ""} still to be revealed
          </li>
        )}
        <AnimatePresence initial={false}>
          {shown.map((r) => (
            <FinalRowCard key={r.teamId} r={r} isNew={r.teamId === latest?.teamId} />
          ))}
        </AnimatePresence>
        {revealedTopDown.length > shown.length && (
          <li className="text-center text-[24px] text-muted">+{revealedTopDown.length - shown.length} more revealed below</li>
        )}
      </ol>
    </div>
  );
}

function FinalRowCard({ r, isNew }: { r: PublicFinalRow; isNew: boolean }) {
  const m = medal(r.rank);
  return (
    <motion.li
      layout
      initial={{ opacity: 0, x: 200, scale: 0.95 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 110, damping: 18 }}
      className={cn(
        "relative flex items-center gap-6 overflow-hidden rounded-2xl border px-8",
        m ? `h-[84px] bg-deep/95 ${medalBorder[m]}` : "h-[66px] border-line bg-deep/95",
        isNew && !m && "border-cyan shadow-[0_0_40px_-10px_var(--cyan)]",
      )}
    >
      <span className={cn("font-display w-24 font-black", m ? `${medalText[m]} text-[46px]` : "text-[36px] text-muted")}>{r.rank}</span>
      <span className={cn("flex-1 truncate font-bold", m ? "text-[44px]" : "text-[36px]")}>{r.name}</span>
      {m && <span className={cn("font-display text-[26px] font-bold", medalText[m])}>{m === "silver" ? "Silver" : m === "bronze" ? "Bronze" : "Gold"}</span>}
      <span className="font-display tabular min-w-56 text-right font-black text-cyan glow-cyan" style={fit(r.rankingScore, 46)}>
        {isNew ? <CountUp value={r.rankingScore} /> : formatScore(r.rankingScore)}
      </span>
    </motion.li>
  );
}

// ---------------------------------------------------------------------------
// Champion
// ---------------------------------------------------------------------------

function Trophy() {
  return (
    <svg viewBox="0 0 200 220" className="h-[340px] w-[310px]" aria-hidden>
      <defs>
        <linearGradient id="gold-g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff3c4" />
          <stop offset="0.45" stopColor="#f6c453" />
          <stop offset="0.8" stopColor="#b9822a" />
          <stop offset="1" stopColor="#ffe7a3" />
        </linearGradient>
        <filter id="tglow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="6" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <g filter="url(#tglow)">
        <path d="M50 20 H150 V70 C150 108 128 132 100 136 C72 132 50 108 50 70 Z" fill="url(#gold-g)" />
        <path d="M50 34 H22 C22 70 36 88 58 92" fill="none" stroke="url(#gold-g)" strokeWidth="10" strokeLinecap="round" />
        <path d="M150 34 H178 C178 70 164 88 142 92" fill="none" stroke="url(#gold-g)" strokeWidth="10" strokeLinecap="round" />
        <rect x="88" y="134" width="24" height="34" fill="url(#gold-g)" />
        <rect x="60" y="168" width="80" height="16" rx="4" fill="url(#gold-g)" />
        <rect x="48" y="184" width="104" height="24" rx="6" fill="url(#gold-g)" />
        <path d="M104 44 L86 76 H100 L94 104 L116 66 H102 Z" fill="#060a19" opacity="0.75" />
      </g>
    </svg>
  );
}

function ChampionScene({ p }: { p: ChampionPayload }) {
  const { play, confetti } = useSfx();
  useEffect(() => {
    play("fanfare");
    const a = setTimeout(() => confetti("champion"), 900);
    const b = setTimeout(() => confetti("champion"), 4200);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [play, confetti, p.replay]);
  const multi = p.champions.length > 1;
  const score = p.champions[0]?.rankingScore ?? 0;
  return (
    <div className="relative flex h-full flex-col items-center justify-center text-center">
      <motion.div
        aria-hidden
        className="absolute left-1/2 top-1/2 size-[1400px] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{ background: "conic-gradient(from 0deg, transparent, rgba(246,196,83,.25), transparent 30%, rgba(34,230,255,.18), transparent 60%, rgba(164,107,255,.2), transparent)" }}
        animate={{ rotate: 360 }}
        transition={{ duration: 24, repeat: Infinity, ease: "linear" }}
      />
      <motion.p
        initial={{ opacity: 0, y: -30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="font-display relative text-[46px] font-black tracking-[0.18em] text-gold glow-gold"
      >
        CRAZY CIRCUIT {multi ? "CO-CHAMPIONS" : "CHAMPIONS"}
      </motion.p>
      <motion.div
        className="relative mt-6"
        initial={{ scale: 0, rotate: -20 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ delay: 0.5, type: "spring", stiffness: 120, damping: 10 }}
      >
        <Trophy />
      </motion.div>
      <div className="relative mt-4 space-y-2">
        {p.champions.map((c, i) => (
          <motion.h1
            key={c.teamId}
            initial={{ opacity: 0, scale: 0.5, filter: "blur(16px)" }}
            animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
            transition={{ delay: 1.1 + i * 0.3, type: "spring", stiffness: 100, damping: 12 }}
            className={cn("font-display font-black leading-[1.02] text-gold-metal", multi ? "text-[96px]" : "text-[140px]")}
          >
            {c.name}
          </motion.h1>
        ))}
      </div>
      <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.8 }} className="relative mt-8 text-[36px] font-semibold text-muted">
        {p.scoringMode === "cumulative" ? "Grand total" : "Final score"}{" "}
        <span className="font-display tabular ml-3 text-[64px] font-black text-cyan glow-cyan">
          <CountUp value={score} delay={1.9} duration={2} />
        </span>
      </motion.p>
    </div>
  );
}
