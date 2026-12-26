"use client";
import { useEffect, useState } from "react";
import { motion, LayoutGroup, useReducedMotion } from "motion/react";
import { ArrowDown, ArrowUp, Minus } from "lucide-react";

const ROUNDS: Array<Record<string, number>> = [
  { "Neon Ninjas": 74, "Circuit Breakers": 95, "Team Voltage": 82, "Byte Brigade": 69, "Quantum Sparks": 88 },
  { "Neon Ninjas": 170, "Circuit Breakers": 173, "Team Voltage": 173, "Byte Brigade": 157, "Quantum Sparks": 172 },
  { "Neon Ninjas": 255, "Circuit Breakers": 263, "Team Voltage": 261, "Byte Brigade": 254, "Quantum Sparks": 251 },
];
const LABELS = ["Doodle Decode", "Convince the Captain", "Order of Minds (final)"];

function ranked(i: number) {
  return Object.entries(ROUNDS[i]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** The hero: a real cumulative leaderboard re-ordering itself round by round. */
export function LiveShuffle() {
  const [round, setRound] = useState(0);
  const reduce = useReducedMotion();
  useEffect(() => {
    const t = setInterval(() => setRound((r) => (r + 1) % ROUNDS.length), 3200);
    return () => clearInterval(t);
  }, []);
  const rows = ranked(round);
  const prev = round === 0 ? null : ranked(round - 1).map(([n]) => n);

  return (
    <div className="glass relative w-full max-w-md overflow-hidden rounded-2xl p-4 shadow-[0_0_80px_-20px_rgba(34,230,255,.6)]">
      <div className="mb-3 flex items-baseline justify-between px-1">
        <span className="font-display text-xs font-bold text-cyan">Round {round + 1}</span>
        <span className="text-sm text-muted">{LABELS[round]}</span>
      </div>
      <LayoutGroup>
        <ol className="space-y-2">
          {rows.map(([name, total], i) => {
            const before = prev ? prev.indexOf(name) : -1;
            const move = before < 0 ? 0 : before - i;
            return (
              <motion.li
                layout={!reduce}
                transition={{ type: "spring", stiffness: 260, damping: 28 }}
                key={name}
                className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 ${
                  i === 0 ? "border-gold/60 bg-gold/10" : "border-line bg-white/[0.03]"
                }`}
              >
                <span className={`font-display w-6 text-center text-lg font-black ${i === 0 ? "text-gold" : "text-muted"}`}>{i + 1}</span>
                <span className="flex-1 truncate text-lg font-semibold">{name}</span>
                <span className="w-9 text-sm">
                  {round === 0 ? null : move > 0 ? (
                    <span className="flex items-center text-spark"><ArrowUp className="size-3.5" />{move}</span>
                  ) : move < 0 ? (
                    <span className="flex items-center text-danger"><ArrowDown className="size-3.5" />{-move}</span>
                  ) : (
                    <Minus className="size-3.5 text-muted" />
                  )}
                </span>
                <span className="font-display tabular w-14 text-right text-lg font-bold text-cyan">{total}</span>
              </motion.li>
            );
          })}
        </ol>
      </LayoutGroup>
    </div>
  );
}
