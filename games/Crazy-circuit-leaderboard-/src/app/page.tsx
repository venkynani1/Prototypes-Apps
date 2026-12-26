import Link from "next/link";
import { MonitorPlay, LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CircuitBackdrop } from "@/components/brand/circuit-backdrop";
import { Wordmark } from "@/components/brand/logo";
import { LiveShuffle } from "@/components/landing/live-shuffle";
import { DEFAULT_ROUND_NAMES } from "@/lib/engine/types";

const FLOW = [
  { title: "Register teams", body: "Enter how many teams are playing, then name them. 2 to 150 teams." },
  { title: DEFAULT_ROUND_NAMES[1], body: "Type scores, finish the round, then put the leaderboard on the big screen." },
  { title: DEFAULT_ROUND_NAMES[2], body: "Scores add up. The projector shows who climbed and who slipped." },
  { title: "Shortlist", body: "Pick how many advance on the round 2 standings. Ties at the cutoff are never decided silently." },
  { title: DEFAULT_ROUND_NAMES[4], body: "The final round. Only finalists play, and results stay locked until you reveal them." },
  { title: "Champion reveal", body: "Countdown, podium, then the champion — at your pace, one click at a time." },
];

export default function LandingPage() {
  return (
    <main className="arena-bg relative min-h-dvh overflow-hidden">
      <CircuitBackdrop />
      <div className="relative mx-auto flex max-w-6xl flex-col px-5 pb-20 pt-6 sm:px-8">
        <header className="flex items-center justify-between">
          <Wordmark />
          <nav className="flex items-center gap-2">
            <Button asChild variant="ghost" size="sm">
              <Link href="/display">Projector</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/login">Host sign in</Link>
            </Button>
          </nav>
        </header>

        <section className="mt-16 grid items-center gap-12 lg:mt-24 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <h1 className="font-display text-[clamp(2.6rem,7vw,5.2rem)] font-black leading-[0.95] tracking-tight">
              <span className="block text-text">Every point</span>
              <span className="block text-cyan glow-cyan">changes</span>
              <span className="block text-text">everything.</span>
            </h1>
            <p className="mt-6 max-w-[34rem] text-xl text-muted">
              Run a live four-stage competition from one screen: score two qualifying rounds, shortlist the finalists, run the final round and reveal
              your champion on the projector — no spreadsheets, no slides, no maths on the night.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild variant="primary" size="lg">
                <Link href="/login">
                  <LogIn /> Open host console
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg">
                <Link href="/display">
                  <MonitorPlay /> Launch projector view
                </Link>
              </Button>
            </div>
          </div>
          <div className="flex justify-center lg:justify-end">
            <LiveShuffle />
          </div>
        </section>

        <section className="mt-28" aria-labelledby="flow-title">
          <h2 id="flow-title" className="font-display text-2xl font-bold">
            How a show runs
          </h2>
          <p className="mt-2 max-w-xl text-muted">Six stages, always in this order. Nothing reaches the projector until you publish it.</p>
          <ol className="mt-8 grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
            {FLOW.map((s, i) => (
              <li key={s.title} className="bg-deep/95 p-5">
                <span className="font-display text-sm font-bold text-violet">{i + 1}</span>
                <h3 className="mt-1 text-xl font-bold">{s.title}</h3>
                <p className="mt-1 text-[15px] text-muted">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </main>
  );
}
