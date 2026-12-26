"use client";
import { useEffect, useRef, useState } from "react";
import { MotionConfig } from "motion/react";
import { CircuitBackdrop } from "@/components/brand/circuit-backdrop";
import { Wordmark } from "@/components/brand/logo";
import type { TimerState } from "@/lib/display/types";

export const CANVAS_W = 1920;
export const CANVAS_H = 1080;

/**
 * Renders children on a fixed 1920×1080 canvas scaled to fit its container.
 * The layout is identical on any projector, LED wall or host preview.
 */
export function ScaledCanvas({ children, fill = "viewport" }: { children: React.ReactNode; fill?: "viewport" | "parent" }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setScale(Math.min(w / CANVAS_W, h / CANVAS_H));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className={fill === "viewport" ? "projector-stage relative bg-void" : "relative h-full w-full overflow-hidden bg-void"}>
      <div
        className="absolute left-1/2 top-1/2"
        style={{ width: CANVAS_W, height: CANVAS_H, transform: `translate(-50%, -50%) scale(${scale})`, opacity: scale ? 1 : 0 }}
      >
        {children}
      </div>
    </div>
  );
}

export function StageShell({
  competitionName,
  reducedMotion,
  timer,
  children,
  showBrand = true,
}: {
  competitionName?: string;
  reducedMotion?: boolean;
  timer?: TimerState;
  children: React.ReactNode;
  showBrand?: boolean;
}) {
  return (
    <MotionConfig reducedMotion={reducedMotion ? "always" : "user"}>
      <div
        data-reduced-motion={reducedMotion ? "true" : "false"}
        className="arena-bg relative h-full w-full overflow-hidden text-text"
        style={{ fontSize: 28 }}
      >
        <CircuitBackdrop intensity={0.8} />
        {showBrand && (
          <div className="absolute left-14 top-10 z-10 flex items-center gap-6">
            <Wordmark className="scale-[1.6] origin-left" />
            {competitionName ? <span className="ml-28 text-[26px] font-semibold text-muted">{competitionName}</span> : null}
          </div>
        )}
        {timer?.visible && <TimerBadge timer={timer} />}
        <div className="relative z-[1] h-full w-full">{children}</div>
      </div>
    </MotionConfig>
  );
}

function TimerBadge({ timer }: { timer: TimerState }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!timer.running) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [timer.running]);
  const ms = timer.running && timer.endsAt ? Math.max(0, Date.parse(timer.endsAt) - now) : timer.remainingMs ?? 0;
  const secs = Math.ceil(ms / 1000);
  const mm = Math.floor(secs / 60);
  const ss = String(secs % 60).padStart(2, "0");
  const urgent = secs <= 10;
  return (
    <div
      className={`absolute right-14 top-9 z-20 rounded-2xl border px-7 py-3 text-right backdrop-blur ${
        urgent ? "border-danger bg-danger/15" : "border-cyan/50 bg-deep/70"
      }`}
    >
      {timer.label ? <p className="text-[22px] font-semibold text-muted">{timer.label}</p> : null}
      <p className={`font-display tabular text-[64px] font-black leading-none ${urgent ? "text-danger" : "text-cyan glow-cyan"}`}>
        {mm}:{ss}
      </p>
    </div>
  );
}
