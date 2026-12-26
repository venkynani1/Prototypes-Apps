import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { DbClient } from "@/lib/db/query";
import { dbAs } from "@/lib/db/server";
import { dbConfigured } from "@/lib/env";
import { currentHost, type HostUser } from "@/lib/auth";
import { loadCompetitionState, type CompetitionRow } from "./load";

export * from "./load";

export const SELECTED_COOKIE = "ccl_cid";

export interface HostContext {
  client: DbClient;
  user: HostUser;
}

/** Resolve the signed-in host or redirect to /login. */
export async function requireHost(nextPath = "/host"): Promise<HostContext> {
  if (!dbConfigured()) redirect("/setup-required");
  const user = await currentHost();
  if (!user) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  return { client: dbAs(user.id), user };
}

export async function listCompetitions(client: DbClient) {
  const { data, error } = await client
    .from("competitions")
    .select("id,name,stage,is_demo,archived,created_at,updated_at")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Array<Pick<CompetitionRow, "id" | "name" | "stage" | "is_demo" | "archived" | "created_at" | "updated_at">>;
}

export async function getSelectedCompetitionId(client: DbClient): Promise<string | null> {
  const store = await cookies();
  const id = store.get(SELECTED_COOKIE)?.value;
  if (id && /^[0-9a-f-]{36}$/i.test(id)) {
    const { data } = await client.from("competitions").select("id").eq("id", id).maybeSingle();
    if (data) return data.id as string;
  }
  // Fall back to the most recent non-archived competition.
  const { data } = await client
    .from("competitions")
    .select("id")
    .eq("archived", false)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

/** Load the host's currently selected competition, or redirect to the dashboard. */
export async function requireSelectedCompetition(nextPath: string) {
  const ctx = await requireHost(nextPath);
  const id = await getSelectedCompetitionId(ctx.client);
  if (!id) redirect("/host?empty=1");
  const state = await loadCompetitionState(ctx.client, id);
  if (!state) redirect("/host");
  return { ...ctx, state };
}
