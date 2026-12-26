"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Download, FlaskConical, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import {
  createDemoAction,
  deleteCompetitionAction,
  resetCompetitionAction,
  setArchivedAction,
} from "@/app/host/actions";

export function ExportButtons({ competitionId, hasShortlist }: { competitionId: string; hasShortlist: boolean }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button asChild size="sm">
        <a href={`/api/export/${competitionId}?type=full`} download>
          <Download /> Complete results CSV
        </a>
      </Button>
      {hasShortlist ? (
        <Button asChild size="sm">
          <a href={`/api/export/${competitionId}?type=finalists`} download>
            <Download /> Finalist results CSV
          </a>
        </Button>
      ) : (
        <Button size="sm" disabled title="Available after the shortlist is confirmed">
          <Download /> Finalist results CSV
        </Button>
      )}
    </div>
  );
}

export function ManagePanel({ competitionId, name, archived }: { competitionId: string; name: string; archived: boolean }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [confirmName, setConfirmName] = useState("");
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        size="sm"
        disabled={!!pending}
        onClick={() => run("archive", () => setArchivedAction(competitionId, !archived), archived ? "Restored from archive" : "Archived")}
      >
        {archived ? <ArchiveRestore /> : <Archive />} {archived ? "Unarchive" : "Archive"}
      </Button>
      <ConfirmDialog
        trigger={
          <Button size="sm" variant="outline">
            <RotateCcw /> Reset competition
          </Button>
        }
        title="Reset this competition?"
        description="All scores, leaderboards, finalists and reveal progress are deleted. Teams and settings stay. This can't be undone."
        confirmLabel="Reset everything"
        variant="danger"
        onConfirm={async () => (await run("reset", () => resetCompetitionAction(competitionId), "Competition reset")) !== null}
      />
      <ConfirmDialog
        trigger={
          <Button size="sm" variant="ghost" className="text-danger hover:text-danger">
            <Trash2 /> Delete
          </Button>
        }
        title="Delete this competition permanently?"
        description="Teams, scores, results and the audit log are removed for good."
        confirmLabel="Delete competition"
        variant="danger"
        confirmDisabled={confirmName.trim() !== name.trim()}
        onConfirm={async () => {
          const ok = await run("delete", () => deleteCompetitionAction(competitionId, confirmName), "Competition deleted");
          if (ok !== null) router.push("/host");
          return ok !== null;
        }}
      >
        <div className="space-y-1">
          <Label htmlFor="confirm-name">Type the competition name to confirm</Label>
          <Input id="confirm-name" value={confirmName} onChange={(e) => setConfirmName(e.target.value)} placeholder={name} />
        </div>
      </ConfirmDialog>
    </div>
  );
}

export function DemoButton({ variant = "violet" }: { variant?: "violet" | "outline" }) {
  const router = useRouter();
  const { run, isPending } = useAction();
  return (
    <Button
      variant={variant}
      disabled={isPending("demo")}
      onClick={async () => {
        const id = await run("demo", () => createDemoAction(), "Demo competition ready — try the reveal");
        if (id) router.push("/host");
      }}
    >
      <FlaskConical /> {isPending("demo") ? "Building demo…" : "Create demo competition"}
    </Button>
  );
}
