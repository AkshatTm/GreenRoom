import Link from "next/link";
import { Card } from "@/components/ui/card";
import { getDatabase } from "@/lib/db";
import { createSessionRepository } from "@/lib/session-repository";
import { buildSessionSummaries, formatDateTime } from "@/lib/session-summaries";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const [latest] = buildSessionSummaries(createSessionRepository(getDatabase()));

  return (
    <div className="space-y-8">
      <div className="space-y-4 py-8 text-center">
        <h1 className="text-4xl font-semibold">Practice speaking. Review honestly.</h1>
        <Link
          href="/session/new"
          className="inline-block rounded-lg bg-sky-500 px-6 py-3 font-medium text-slate-950 hover:bg-sky-400"
        >
          Start session
        </Link>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <p className="text-xs uppercase tracking-widest text-slate-400">Streak</p>
          <p className="mt-2 text-lg text-slate-300" data-testid="home-streak">
            Coming in a later milestone
          </p>
        </Card>
        <Card>
          <p className="text-xs uppercase tracking-widest text-slate-400">Last session score</p>
          <p className="mt-2 text-lg" data-testid="home-last-score">
            {latest?.overallSelfScore != null ? `${latest.overallSelfScore}/100` : "n/a"}
          </p>
          {latest ? <p className="text-xs text-slate-500">{formatDateTime(latest.session.createdAt)}</p> : null}
        </Card>
        <Card>
          <p className="text-xs uppercase tracking-widest text-slate-400">Yesterday&apos;s focus</p>
          <p className="mt-2 text-lg text-slate-300" data-testid="home-focus">
            No previous focus
          </p>
        </Card>
      </div>
    </div>
  );
}
