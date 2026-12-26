import Link from "next/link";
import { Check, Lock } from "lucide-react";
import { TRACKER_STEPS, trackerState } from "@/lib/engine/stage";
import type { Stage } from "@/lib/engine/types";
import { cn } from "@/lib/utils";

export function StageTracker({ stage, current }: { stage: Stage; current?: Stage }) {
  return (
    <nav aria-label="Competition progress" className="overflow-x-auto">
      <ol className="flex min-w-max items-center gap-1">
        {TRACKER_STEPS.map((step, i) => {
          const state = trackerState(stage, step.stage);
          const here = current === step.stage;
          const inner = (
            <span
              className={cn(
                "flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[13px] font-bold tracking-wide transition-colors",
                state === "completed" && "border-spark/40 bg-spark/10 text-spark",
                state === "active" && "border-cyan bg-cyan/15 text-cyan shadow-[0_0_18px_-6px_rgba(34,230,255,.9)]",
                state === "locked" && "border-line text-muted/60",
                here && "ring-2 ring-volt/70",
              )}
            >
              {state === "completed" ? <Check className="size-3.5" /> : state === "locked" ? <Lock className="size-3" /> : <span className="size-2 rounded-full bg-cyan" />}
              {step.key}
            </span>
          );
          return (
            <li key={step.key} className="flex items-center gap-1">
              {state === "locked" ? (
                <span aria-disabled title="Locked until earlier stages are complete">{inner}</span>
              ) : (
                <Link href={step.href} aria-current={here ? "step" : undefined}>
                  {inner}
                </Link>
              )}
              {i < TRACKER_STEPS.length - 1 && <span className={cn("h-px w-3", state === "completed" ? "bg-spark/60" : "bg-line")} />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
