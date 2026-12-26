import type { Metadata } from "next";
export const dynamic = "force-dynamic";
import { dbConfigured } from "@/lib/env";
import { DisplayClient } from "./display-client";

export const metadata: Metadata = { title: "Projector" };

export default async function DisplayPage({ searchParams }: { searchParams: Promise<{ c?: string; preview?: string }> }) {
  const { c, preview } = await searchParams;
  const competitionId = c && /^[0-9a-f-]{36}$/i.test(c) ? c : null;
  return <DisplayClient configured={dbConfigured()} competitionId={competitionId} preview={preview === "1"} />;
}
