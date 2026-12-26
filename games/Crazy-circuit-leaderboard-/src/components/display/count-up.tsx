"use client";
import { useEffect, useState } from "react";
import { animate, useReducedMotion } from "motion/react";
import { formatScore } from "@/lib/utils";

/** Smoothly counts a score up from zero; jumps straight to the value for reduced motion. */
export function CountUp({ value, duration = 1.2, delay = 0, className }: { value: number; duration?: number; delay?: number; className?: string }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const controls = animate(0, value, {
      duration: reduce ? 0 : duration,
      delay: reduce ? 0 : delay,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setShown(Number.isInteger(value) ? Math.round(v) : Math.round(v * 100) / 100),
      onComplete: () => setShown(value),
    });
    return () => controls.stop();
  }, [value, duration, delay, reduce]);
  return <span className={className}>{formatScore(shown)}</span>;
}
