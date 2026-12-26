"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { EyeOff, LogOut, MonitorPlay, MonitorUp, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/brand/logo";
import { useAction } from "@/hooks/use-action";
import { useProjectorPresence } from "@/hooks/use-projector-presence";
import {
  emergencyHideAction,
  restoreDisplayAction,
  selectCompetitionAction,
  signOutAction,
} from "@/app/host/actions";
import { cn } from "@/lib/utils";

export interface CompetitionOption {
  id: string;
  name: string;
  is_demo: boolean;
  archived: boolean;
}

export function HostTopbar({
  competitions,
  selectedId,
  held,
  displayMode,
}: {
  competitions: CompetitionOption[];
  selectedId: string | null;
  held: boolean;
  displayMode: string | null;
}) {
  const router = useRouter();
  const { run, isPending } = useAction();
  const projectors = useProjectorPresence(selectedId);
  const isHidden = displayMode === "holding";

  useEffect(() => {
    if (!selectedId) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("input,textarea,select,[contenteditable]")) return;
      if (e.shiftKey && e.key.toLowerCase() === "h") {
        e.preventDefault();
        run("hide", () => emergencyHideAction(selectedId), "Projector hidden");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId, run]);

  const visible = competitions.filter((c) => !c.archived || c.id === selectedId);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-void/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
        <Link href="/host" aria-label="Host dashboard">
          <Wordmark compact />
        </Link>

        {visible.length > 0 && (
          <label className="flex min-w-0 items-center gap-2">
            <span className="sr-only">Competition</span>
            <select
              className="h-9 max-w-[16rem] truncate rounded-lg border border-line bg-panel-solid px-2 text-[15px] font-semibold"
              value={selectedId ?? ""}
              onChange={async (e) => {
                const ok = await run("select", () => selectCompetitionAction(e.target.value));
                if (ok !== null) router.push("/host");
              }}
            >
              {visible.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.is_demo ? "[Demo] " : ""}
                  {c.name}
                  {c.archived ? " (archived)" : ""}
                </option>
              ))}
            </select>
          </label>
        )}
        <Button asChild variant="ghost" size="sm">
          <Link href="/host/setup?new=1">
            <Plus /> New
          </Link>
        </Button>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {selectedId && (
            <>
              <span
                className={cn(
                  "hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold sm:inline-flex",
                  projectors ? "border-spark/50 text-spark" : "border-line text-muted",
                )}
                title="Projector screens connected right now"
              >
                <span className={cn("size-2 rounded-full", projectors ? "bg-spark shadow-[0_0_8px_var(--spark)]" : "bg-muted/50")} />
                {projectors === null ? "Checking projector…" : projectors === 0 ? "No projector connected" : `${projectors} projector${projectors > 1 ? "s" : ""} live`}
              </span>
              <Button asChild variant="outline" size="sm">
                <a href={`/display?c=${selectedId}`} target="_blank" rel="noreferrer">
                  <MonitorPlay /> Open projector
                </a>
              </Button>
              {isHidden && held ? (
                <Button
                  variant="success"
                  size="sm"
                  disabled={isPending("restore")}
                  onClick={() => run("restore", () => restoreDisplayAction(selectedId), "Projector restored")}
                >
                  <MonitorUp /> Restore screen
                </Button>
              ) : (
                <Button
                  variant="danger"
                  size="sm"
                  disabled={isPending("hide") || isHidden}
                  title="Instantly switch the projector to a neutral holding screen (Shift+H)"
                  onClick={() => run("hide", () => emergencyHideAction(selectedId), "Projector hidden")}
                >
                  <EyeOff /> {isHidden ? "Projector hidden" : "Emergency hide"}
                </Button>
              )}
            </>
          )}
          <form action={signOutAction}>
            <Button variant="ghost" size="sm" type="submit" aria-label="Sign out">
              <LogOut />
            </Button>
          </form>
        </div>
      </div>
    </header>
  );
}
