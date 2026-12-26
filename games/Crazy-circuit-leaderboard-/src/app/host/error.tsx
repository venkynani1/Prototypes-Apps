"use client";
import { Button } from "@/components/ui/button";

export default function HostError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="arena-bg grid min-h-dvh place-items-center px-4">
      <div className="glass max-w-md rounded-2xl p-6">
        <h1 className="font-display text-xl font-bold">The console lost its connection</h1>
        <p className="mt-2 text-muted">
          Your scores are stored safely in the database. Check the network, then reload this screen.
          {error.digest ? <span className="mt-2 block text-xs">Reference: {error.digest}</span> : null}
        </p>
        <Button variant="primary" className="mt-5" onClick={reset}>
          Reload
        </Button>
      </div>
    </main>
  );
}
