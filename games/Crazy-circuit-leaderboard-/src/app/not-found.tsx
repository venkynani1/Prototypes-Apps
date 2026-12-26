import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="arena-bg grid min-h-dvh place-items-center px-4 text-center">
      <div>
        <p className="font-display text-7xl font-black text-cyan glow-cyan">404</p>
        <h1 className="font-display mt-4 text-2xl font-bold">This circuit is open</h1>
        <p className="mt-2 text-muted">The page you’re looking for doesn’t exist.</p>
        <Button asChild variant="primary" className="mt-6">
          <Link href="/">Back to start</Link>
        </Button>
      </div>
    </main>
  );
}
