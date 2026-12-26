import { Wordmark } from "@/components/brand/logo";

export const metadata = { title: "Configuration required" };

export default function SetupRequired() {
  return (
    <main className="arena-bg grid min-h-dvh place-items-center px-4">
      <div className="glass w-full max-w-xl rounded-2xl p-7">
        <Wordmark />
        <h1 className="font-display mt-6 text-xl font-bold">Connect a database to continue</h1>
        <p className="mt-2 text-muted">
          Scores and the live projector need a Postgres database. On Vercel open this project →{" "}
          <strong className="text-text">Storage → Create Database → Neon</strong> (the Free plan is enough), connect it to the project, then
          redeploy. The tables are created automatically during the build.
        </p>
        <p className="mt-4 text-muted">Running locally? Put a connection string in <code className="text-cyan">.env.local</code>:</p>
        <pre className="mt-2 overflow-x-auto rounded-lg border border-line bg-black/40 p-4 text-sm text-cyan">
{`DATABASE_URL=postgres://user:password@host/db?sslmode=require`}
        </pre>
      </div>
    </main>
  );
}
