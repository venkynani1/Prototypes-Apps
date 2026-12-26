import { HostTopbar } from "./host-topbar";
import { StageTracker } from "./stage-tracker";
import { listCompetitions, type CompetitionState } from "@/lib/data/competition";
import type { Stage } from "@/lib/engine/types";
import type { DbClient } from "@/lib/db/query";
import { Badge } from "@/components/ui/panel";
import { stageLabel } from "@/lib/engine/stage";

/** Shared chrome for every host page: top bar, progress tracker, page title. */
export async function HostFrame({
  client,
  state,
  current,
  title,
  subtitle,
  actions,
  children,
}: {
  client: DbClient;
  state: CompetitionState | null;
  current?: Stage;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const competitions = await listCompetitions(client);
  const d = state?.display;
  return (
    <div className="arena-bg min-h-dvh">
      <HostTopbar
        competitions={competitions}
        selectedId={state?.competition.id ?? null}
        held={!!d?.held}
        displayMode={d?.mode ?? null}
      />
      <main className="mx-auto max-w-[1400px] px-4 pb-24 pt-5 sm:px-6">
        {state && (
          <div className="mb-5">
            <StageTracker stage={state.competition.stage} current={current} />
          </div>
        )}
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            {state && (
              <div className="mb-1 flex flex-wrap items-center gap-2 text-[15px] text-muted">
                <span className="truncate font-semibold text-text/80">{state.competition.name}</span>
                {state.competition.is_demo && <Badge tone="violet">Demo</Badge>}
                <Badge tone="cyan">{stageLabel[state.competition.stage]}</Badge>
              </div>
            )}
            <h1 className="font-display text-2xl font-black sm:text-3xl">{title}</h1>
            {subtitle ? <p className="mt-1 max-w-3xl text-muted">{subtitle}</p> : null}
          </div>
          {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
        </div>
        {children}
      </main>
    </div>
  );
}
