"use client";
import { ScaledCanvas, StageShell } from "@/components/display/stage";
import { DisplayScene, SceneProvider } from "@/components/display/scenes";
import type { DisplayPayload } from "@/lib/display/types";

/** Renders a not-yet-published projector screen so the host can check it first. */
export function ScenePreview({ payload, label = "Preview — not on the projector yet" }: { payload: DisplayPayload; label?: string }) {
  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-volt/40">
      <ScaledCanvas fill="parent">
        <StageShell competitionName={payload.competitionName} reducedMotion>
          <SceneProvider value={{ sound: false, preview: true, seq: 0 }}>
            <DisplayScene payload={payload} />
          </SceneProvider>
        </StageShell>
      </ScaledCanvas>
      <span className="absolute bottom-2 right-2 rounded bg-black/75 px-1.5 py-0.5 text-[11px] font-bold text-volt">{label}</span>
    </div>
  );
}
