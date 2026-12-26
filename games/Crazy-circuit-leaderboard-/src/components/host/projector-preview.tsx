"use client";
import { useEffect, useRef, useState } from "react";

/** A live, scaled-down copy of the projector exactly as the audience sees it. */
export function ProjectorPreview({ competitionId, className = "" }: { competitionId: string; className?: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.3);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / 1920));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={wrap} className={`relative aspect-video w-full overflow-hidden rounded-xl border border-line bg-black ${className}`}>
      <iframe
        title="Projector preview"
        src={`/display?c=${competitionId}&preview=1`}
        className="pointer-events-none absolute left-0 top-0 origin-top-left border-0"
        style={{ width: 1920, height: 1080, transform: `scale(${scale})` }}
        tabIndex={-1}
      />
      <span className="absolute bottom-2 right-2 rounded bg-black/75 px-1.5 py-0.5 text-[11px] font-bold text-spark">Live projector</span>
    </div>
  );
}
