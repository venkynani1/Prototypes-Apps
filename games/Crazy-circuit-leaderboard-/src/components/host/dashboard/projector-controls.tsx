"use client";
import { MonitorDot, PauseCircle, PlayCircle, RotateCcw, Timer, Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useAction } from "@/hooks/use-action";
import { displaySettingsAction, showScreenAction, timerAction } from "@/app/host/actions";
import type { DisplaySettings, TimerState } from "@/lib/display/types";

const MODE_LABEL: Record<string, string> = {
  welcome: "Welcome screen",
  starting: "Competition starting",
  round_live: "Round in progress",
  leaderboard: "Leaderboard",
  holding: "Holding screen",
  shortlist_suspense: "Shortlisting suspense",
  finalist_reveal: "Finalist reveal",
  final_live: "Final round in progress",
  final_suspense: "Results locked (suspense)",
  final_reveal: "Final leaderboard reveal",
  champion: "Champion celebration",
};

export function projectorModeLabel(mode: string | null | undefined) {
  return mode ? MODE_LABEL[mode] ?? mode : "Not set";
}

export function ProjectorControls({
  competitionId,
  mode,
  settings,
}: {
  competitionId: string;
  mode: string | null;
  settings: DisplaySettings;
}) {
  const { run, pending } = useAction();
  const [s, setS] = useState<DisplaySettings>(settings);
  const update = (patch: DisplaySettings) => {
    const next = { ...s, ...patch };
    setS(next);
    run("settings", () => displaySettingsAction(competitionId, next));
  };
  return (
    <div className="space-y-4">
      <p className="flex items-center gap-2 text-[15px]">
        <MonitorDot className="size-4 text-cyan" /> On screen now: <strong className="text-text">{projectorModeLabel(mode)}</strong>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={!!pending} onClick={() => run("welcome", () => showScreenAction(competitionId, "welcome"), "Welcome screen is live")}>
          Show welcome
        </Button>
        <Button size="sm" disabled={!!pending} onClick={() => run("holding", () => showScreenAction(competitionId, "holding"), "Holding screen is live")}>
          Show holding screen
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2">
          <span className="text-[15px]">Reduced motion on projector</span>
          <Switch checked={!!s.reducedMotion} onCheckedChange={(v) => update({ reducedMotion: v })} />
        </label>
        <label className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2">
          <span className="text-[15px]">Sound effects</span>
          <Switch checked={!!s.sound} onCheckedChange={(v) => update({ sound: v })} />
        </label>
      </div>
    </div>
  );
}

export function TimerControl({ competitionId, timer }: { competitionId: string; timer: TimerState }) {
  const { run, pending } = useAction();
  const [t, setT] = useState<TimerState>(timer);
  const [minutes, setMinutes] = useState("5");
  const [seconds, setSeconds] = useState("0");
  const [label, setLabel] = useState(timer.label ?? "");
  const act = async (a: "start" | "pause" | "resume" | "reset" | "hide" | "show") => {
    const secs = Number(minutes || 0) * 60 + Number(seconds || 0);
    const res = await run(`timer-${a}`, () => timerAction(competitionId, a, a === "start" ? { seconds: secs, label } : {}));
    if (res) setT(res);
  };
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[1fr_5rem_5rem] gap-2">
        <div className="space-y-1">
          <Label htmlFor="timer-label">Label</Label>
          <Input id="timer-label" placeholder="e.g. Doodle time" value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="timer-min">Min</Label>
          <Input id="timer-min" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ""))} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="timer-sec">Sec</Label>
          <Input id="timer-sec" inputMode="numeric" value={seconds} onChange={(e) => setSeconds(e.target.value.replace(/\D/g, "").slice(0, 2))} />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="primary" disabled={!!pending} onClick={() => act("start")}>
          <Timer /> Start timer
        </Button>
        {t.running ? (
          <Button size="sm" disabled={!!pending} onClick={() => act("pause")}>
            <PauseCircle /> Pause
          </Button>
        ) : (
          <Button size="sm" disabled={!!pending || !(t.remainingMs ?? 0)} onClick={() => act("resume")}>
            <PlayCircle /> Resume
          </Button>
        )}
        <Button size="sm" disabled={!!pending} onClick={() => act("reset")}>
          <RotateCcw /> Reset
        </Button>
        {t.visible ? (
          <Button size="sm" variant="ghost" disabled={!!pending} onClick={() => act("hide")}>
            <EyeOff /> Hide on projector
          </Button>
        ) : (
          <Button size="sm" variant="ghost" disabled={!!pending} onClick={() => act("show")}>
            <Eye /> Show on projector
          </Button>
        )}
      </div>
    </div>
  );
}
