"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { createFirstHostAction, signInAction } from "./actions";

export function LoginForm({ next, firstRun = false }: { next: string; firstRun?: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="mt-6 space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          const res = firstRun ? await createFirstHostAction(email, password) : await signInAction(email, password);
          if (!res.ok) {
            setError(res.error);
            setBusy(false);
            return;
          }
          router.replace(next);
          router.refresh();
        } catch {
          setError("Couldn't reach the server. Check the connection and try again.");
          setBusy(false);
        }
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="email">Email</Label>
        <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          type="password"
          autoComplete={firstRun ? "new-password" : "current-password"}
          minLength={firstRun ? 10 : undefined}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>
      {error ? (
        <p role="alert" className="rounded-lg border border-danger/50 bg-danger/10 px-3 py-2 text-[15px] text-danger">
          {error}
        </p>
      ) : null}
      <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>
        {busy ? (firstRun ? "Creating account…" : "Signing in…") : firstRun ? "Create host account" : "Sign in"}
      </Button>
      <p className="text-sm text-muted">
        {firstRun ? "At least 10 characters. Keep it safe — there is no public sign-up." : "Forgot the password? See “Host accounts” in the README."}
      </p>
    </form>
  );
}
