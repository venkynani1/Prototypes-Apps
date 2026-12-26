import { cn } from "@/lib/utils";

/** Bolt-in-a-chip mark + wordmark. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={cn("size-9", className)} aria-hidden>
      <rect x="6" y="6" width="28" height="28" rx="6" fill="none" stroke="var(--cyan)" strokeWidth="2" />
      {[12, 20, 28].map((p) => (
        <g key={p} stroke="var(--cyan)" strokeWidth="2" strokeLinecap="round">
          <path d={`M${p} 6V1`} />
          <path d={`M${p} 34V39`} />
          <path d={`M6 ${p}H1`} />
          <path d={`M34 ${p}H39`} />
        </g>
      ))}
      <path d="M22 10 L14 22 H20 L18 30 L26 18 H20 Z" fill="var(--volt)" />
    </svg>
  );
}

export function Wordmark({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className="font-display leading-none">
        <span className="block text-[15px] font-black tracking-[0.08em] text-text">CRAZY CIRCUIT</span>
        {!compact && <span className="block text-[10px] font-bold tracking-[0.32em] text-cyan">LEADERBOARD</span>}
      </span>
    </span>
  );
}
