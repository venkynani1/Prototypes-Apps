"use client";
import { useState } from "react";
import Link from "next/link";
import { History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { Badge } from "@/components/ui/panel";
import { useAction } from "@/hooks/use-action";
import { reopenRoundAction } from "@/app/host/actions";
import type { RoundNo, RoundStatus } from "@/lib/engine/types";

export function RoundsPanel({
  competitionId,
  rounds,
  downstreamFor,
}: {
  competitionId: string;
  rounds: Array<{ round_no: RoundNo; name: string; status: RoundStatus; progress: string }>;
  /** per round: whether later stages already depend on it */
  downstreamFor: Record<number, boolean>;
}) {
  return (
    <ul className="divide-y divide-line">
      {rounds.map((r) => (
        <li key={r.round_no} className="flex flex-wrap items-center gap-3 py-3">
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              <span className="text-muted">{r.round_no === 4 ? "Final" : `Round ${r.round_no}`} · </span>
              {r.name}
            </p>
            <p className="text-sm text-muted">{r.progress}</p>
          </div>
          <Badge tone={r.status === "completed" ? "spark" : r.status === "open" ? "cyan" : "muted"}>
            {r.status === "completed" ? "Completed" : r.status === "open" ? "Scoring open" : "Locked"}
          </Badge>
          {r.status !== "locked" && (
            <Button asChild size="sm" variant="ghost">
              <Link href={r.round_no === 4 ? "/host/final" : `/host/round/${r.round_no}`}>Open</Link>
            </Button>
          )}
          {r.status === "completed" && (
            <ReopenDialog competitionId={competitionId} round={r.round_no} name={r.name} downstream={!!downstreamFor[r.round_no]} />
          )}
        </li>
      ))}
    </ul>
  );
}

function ReopenDialog({ competitionId, round, name, downstream }: { competitionId: string; round: RoundNo; name: string; downstream: boolean }) {
  const { run } = useAction();
  const [reason, setReason] = useState("");
  const [ack, setAck] = useState(false);
  return (
    <ConfirmDialog
      trigger={
        <Button size="sm" variant="outline">
          <History /> Correct scores
        </Button>
      }
      title={`Reopen ${name}?`}
      description="The round unlocks for corrections. The projector switches to the holding screen and every change is recorded in the audit log."
      confirmLabel={downstream ? "Invalidate later stages and reopen" : "Reopen round"}
      variant="danger"
      confirmDisabled={!reason.trim() || (downstream && !ack)}
      onConfirm={async () => {
        const ok = await run("reopen", () => reopenRoundAction(competitionId, round, downstream, reason), `${name} reopened`);
        return ok !== null;
      }}
    >
      <div className="space-y-3">
        {downstream && (
          <div className="rounded-lg border border-danger/50 bg-danger/10 p-3 text-[15px]">
            <p className="font-semibold text-danger">Later stages already depend on this round.</p>
            <p className="mt-1 text-text/90">
              Reopening will lock all later rounds again and delete their published leaderboards
              {round <= 2 ? ", the finalist shortlist and any final-round scores" : " and the final results"}. Scores already typed for later
              qualifying rounds are kept.
            </p>
            <label className="mt-2 flex items-center gap-2">
              <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="size-4 accent-[var(--danger)]" />
              I understand and want to invalidate later stages
            </label>
          </div>
        )}
        <div className="space-y-1">
          <Label htmlFor={`reason-${round}`}>Reason (kept in the audit log)</Label>
          <Input id={`reason-${round}`} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Judge corrected Team Beta's score" />
        </div>
      </div>
    </ConfirmDialog>
  );
}
