import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "@/components/ui/card";
import { passDefinitions } from "@/lib/config";
import { getDatabase } from "@/lib/db";
import { formatClock } from "@/lib/timer";
import { createSessionRepository } from "@/lib/session-repository";
import { HttpError, loadSessionDetail, type SessionDetail } from "@/lib/session-service";
import { formatDateTime, formatDurationMs } from "@/lib/session-summaries";

export const dynamic = "force-dynamic";

function loadOrNotFound(id: string): SessionDetail {
  try {
    return loadSessionDetail(createSessionRepository(getDatabase()), id);
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) notFound();
    throw error;
  }
}

function formatMark(markMs: number | null): string {
  return markMs === null ? "not marked" : formatClock(markMs / 1000);
}

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detail = loadOrNotFound(id);
  const { session } = detail;
  const reviewComplete = detail.completedPasses.length === passDefinitions.length;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs uppercase tracking-widest text-slate-400">
          Session #{session.sessionNumber} · {formatDateTime(session.createdAt)}
        </p>
        <h1 className="text-2xl font-semibold" data-testid="summary-topic">
          {session.topic}
        </h1>
        <p className="text-sm text-slate-400">{session.topicCategory}</p>
      </div>
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <p className="text-xs text-slate-400">Recording length</p>
          <p className="text-xl">{formatDurationMs(session.recordingDurationMs)}</p>
        </Card>
        <Card>
          <p className="text-xs text-slate-400">Intro ended</p>
          <p className="text-xl" data-testid="summary-intro-mark">
            {formatMark(session.introMarkMs)}
          </p>
        </Card>
        <Card>
          <p className="text-xs text-slate-400">Conclusion started</p>
          <p className="text-xl" data-testid="summary-conclusion-mark">
            {formatMark(session.conclusionMarkMs)}
          </p>
        </Card>
        <Card>
          <p className="text-xs text-slate-400">Overall self-score</p>
          <p className="text-xl" data-testid="summary-overall-score">
            {detail.overallSelfScore === null ? "n/a" : `${detail.overallSelfScore}/100`}
          </p>
        </Card>
      </div>
      <Card className="space-y-3">
        <h2 className="font-semibold">Self-review</h2>
        {passDefinitions.map((definition) => {
          const review = detail.reviews.find((candidate) => candidate.pass === definition.pass);
          return (
            <div key={definition.pass} className="border-t border-slate-800 pt-3">
              <p className="text-sm">
                {definition.title}: {review ? `${review.selfScore}/100` : "not done"}
              </p>
              {review?.notes ? <p className="text-sm text-slate-400">{review.notes}</p> : null}
            </div>
          );
        })}
        {reviewComplete ? null : (
          <Link className="text-sky-400 hover:underline" href={`/session/${session.id}/review`}>
            Continue review
          </Link>
        )}
      </Card>
      <Card className="text-sm text-slate-400">Transcript and metrics arrive in the next milestone.</Card>
    </div>
  );
}
