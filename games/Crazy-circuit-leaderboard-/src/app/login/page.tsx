import type { Metadata } from "next";
export const dynamic = "force-dynamic";
import { redirect } from "next/navigation";
import { dbConfigured } from "@/lib/env";
import { currentHost, hostExists } from "@/lib/auth";
import { CircuitBackdrop } from "@/components/brand/circuit-backdrop";
import { Wordmark } from "@/components/brand/logo";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Host sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (!dbConfigured()) redirect("/setup-required");
  const { next } = await searchParams;
  const safeNext = next && next.startsWith("/host") ? next : "/host";
  if (await currentHost()) redirect(safeNext);
  const firstRun = !(await hostExists());
  return (
    <main className="arena-bg relative grid min-h-dvh place-items-center overflow-hidden px-4">
      <CircuitBackdrop intensity={0.6} />
      <div className="glass relative w-full max-w-sm rounded-2xl p-7">
        <Wordmark />
        <h1 className="font-display mt-7 text-xl font-bold">{firstRun ? "Create the host account" : "Host sign in"}</h1>
        <p className="mt-1 text-muted">
          {firstRun
            ? "This is a fresh deployment. The account you create now becomes the host; after that, sign-up closes."
            : "Only hosts can score, shortlist and control the projector."}
        </p>
        <LoginForm next={safeNext} firstRun={firstRun} />
      </div>
    </main>
  );
}
