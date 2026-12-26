"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Maximize, Volume2 } from "lucide-react";
import { ScaledCanvas, StageShell } from "@/components/display/stage";
import { DisplayScene, SceneProvider } from "@/components/display/scenes";
import { audioReady, unlockAudio } from "@/components/display/fx";
import { toDisplayPayload, type DisplayStateRow } from "@/lib/display/types";
import { DEFAULT_ROUND_NAMES } from "@/lib/engine/types";

const POLL_MS = 1200;

function newClientId() {
  try {
    return crypto.randomUUID();
  } catch {
    return `p-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
  }
}

/**
 * Public, read-only projector. It polls /api/display, which only ever returns
 * `display_state` — nothing but what the host has explicitly published.
 * After a refresh or a network drop it simply picks up the current state.
 */
export function DisplayClient({
  configured,
  competitionId,
  preview,
}: {
  configured: boolean;
  competitionId: string | null;
  preview: boolean;
}) {
  const [row, setRow] = useState<DisplayStateRow | null>(null);
  const [status, setStatus] = useState<"connecting" | "live" | "offline" | "missing">("connecting");
  const [chrome, setChrome] = useState(true);
  const [soundReady, setSoundReady] = useState(false);
  const clientId = useRef<string | null>(null);
  const lastKey = useRef("");

  const fetchState = useCallback(async () => {
    if (!configured) return;
    clientId.current ??= newClientId();
    const params = new URLSearchParams();
    if (competitionId) params.set("c", competitionId);
    if (!preview) params.set("client", clientId.current);
    try {
      const res = await fetch(`/api/display?${params}`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as { state: DisplayStateRow | null };
      if (!body.state) {
        setStatus("missing");
        return;
      }
      const next = body.state;
      // Only re-render when something actually changed.
      const key = `${next.seq}|${next.updated_at}|${JSON.stringify(next.timer)}|${JSON.stringify(next.settings)}`;
      if (key !== lastKey.current) {
        lastKey.current = key;
        setRow((cur) => (cur && Number(cur.seq) > Number(next.seq) ? cur : next));
      }
      setStatus("live");
    } catch {
      setStatus("offline");
    }
  }, [configured, competitionId, preview]);

  // Poll for the published state; recover immediately on reconnect / tab wake.
  useEffect(() => {
    if (!configured) return;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const loop = async () => {
      await fetchState();
      if (!stopped) timer = setTimeout(loop, document.hidden ? POLL_MS * 4 : POLL_MS);
    };
    void loop();
    const onWake = () => void fetchState();
    window.addEventListener("online", onWake);
    document.addEventListener("visibilitychange", onWake);
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("online", onWake);
      document.removeEventListener("visibilitychange", onWake);
    };
  }, [configured, fetchState]);

  // Auto-hide the cursor and controls
  useEffect(() => {
    if (preview) return;
    let t: ReturnType<typeof setTimeout>;
    const wake = () => {
      setChrome(true);
      clearTimeout(t);
      t = setTimeout(() => setChrome(false), 2500);
    };
    wake();
    window.addEventListener("mousemove", wake);
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "f") toggleFullscreen();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener("mousemove", wake);
      window.removeEventListener("keydown", onKey);
    };
  }, [preview]);

  const payload = row
    ? toDisplayPayload(row)
    : ({ mode: "welcome", competitionName: "Crazy Circuit", roundNames: DEFAULT_ROUND_NAMES } as const);
  const wantsSound = !!row?.settings?.sound && !preview;

  return (
    <div className={chrome || preview ? "" : "cursor-none"}>
      <ScaledCanvas fill="viewport">
        <StageShell
          competitionName={payload.mode === "welcome" ? undefined : payload.competitionName}
          reducedMotion={!!row?.settings?.reducedMotion}
          timer={row?.timer}
        >
          <SceneProvider value={{ sound: wantsSound && soundReady, preview, seq: Number(row?.seq ?? 0) }}>
            {!configured ? (
              <Notice title="Projector not configured" body="Add the Supabase environment variables and redeploy." />
            ) : status === "missing" ? (
              <Notice title="Waiting for the host" body="No competition has been published to this screen yet." />
            ) : (
              <DisplayScene payload={payload} />
            )}
          </SceneProvider>
        </StageShell>
      </ScaledCanvas>

      {!preview && (
        <div
          className={`fixed bottom-4 right-4 z-50 flex items-center gap-2 transition-opacity duration-500 ${chrome ? "opacity-100" : "pointer-events-none opacity-0"}`}
        >
          <span className={`rounded-full px-3 py-1 text-sm font-bold ${status === "live" ? "bg-spark/20 text-spark" : "bg-danger/20 text-danger"}`}>
            {status === "live" ? "Live" : status === "connecting" ? "Connecting…" : status === "missing" ? "Waiting" : "Reconnecting…"}
          </span>
          {wantsSound && !soundReady && (
            <button
              className="flex items-center gap-2 rounded-lg border border-volt/60 bg-void/80 px-3 py-2 text-sm font-bold text-volt"
              onClick={() => {
                unlockAudio();
                setTimeout(() => setSoundReady(audioReady()), 50);
              }}
            >
              <Volume2 className="size-4" /> Enable sound
            </button>
          )}
          <button
            className="flex items-center gap-2 rounded-lg border border-line bg-void/80 px-3 py-2 text-sm font-bold text-text"
            onClick={toggleFullscreen}
          >
            <Maximize className="size-4" /> Full screen (F)
          </button>
        </div>
      )}
    </div>
  );
}

function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.().catch(() => {});
}

function Notice({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center text-center">
      <h1 className="font-display text-[96px] font-black glow-cyan">{title}</h1>
      <p className="mt-6 text-[40px] text-muted">{body}</p>
    </div>
  );
}
