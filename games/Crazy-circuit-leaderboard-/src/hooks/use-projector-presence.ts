"use client";
import { useEffect, useState } from "react";

/** Number of projector screens that checked in during the last ~20 seconds. */
export function useProjectorPresence(competitionId: string | null) {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    if (!competitionId) return;
    let stopped = false;
    const check = async () => {
      try {
        const res = await fetch(`/api/display/presence?c=${competitionId}`, { cache: "no-store" });
        if (!res.ok) return;
        const body = (await res.json()) as { count: number };
        if (!stopped) setCount(body.count);
      } catch {
        // offline: keep the last known value
      }
    };
    void check();
    const t = setInterval(check, 5000);
    return () => {
      stopped = true;
      clearInterval(t);
    };
  }, [competitionId]);
  return count;
}
