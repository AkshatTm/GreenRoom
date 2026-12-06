import Link from "next/link";
import { Card } from "@/components/ui/card";
import { getDatabase } from "@/lib/db";
import { createSessionRepository } from "@/lib/session-repository";
import { buildSessionSummaries, formatDateTime, formatDurationMs } from "@/lib/session-summaries";

export const dynamic = "force-dynamic";

export default function HistoryPage() {
  const summaries = buildSessionSummaries(createSessionRepository(getDatabase()));

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">History</h1>
      {summaries.length === 0 ? (
        <Card className="text-slate-400">No sessions yet. Start your first one.</Card>
      ) : (
        <table className="w-full text-left text-sm" data-testid="history-table">
          <thead className="text-xs uppercase tracking-widest text-slate-400">
            <tr>
              <th className="py-2">#</th>
              <th>Date</th>
              <th>Topic</th>
              <th>Duration</th>
              <th>Status</th>
              <th>Self-score</th>
            </tr>
          </thead>
          <tbody>
            {summaries.map(({ session, overallSelfScore }) => (
              <tr key={session.id} className="border-t border-slate-800" data-testid="history-row">
                <td className="py-3">{session.sessionNumber}</td>
                <td>{formatDateTime(session.createdAt)}</td>
                <td>
                  <Link className="text-sky-400 hover:underline" href={`/session/${session.id}`}>
                    {session.topic}
                  </Link>
                </td>
                <td>{formatDurationMs(session.recordingDurationMs)}</td>
                <td>{session.status}</td>
                <td>{overallSelfScore === null ? "n/a" : `${overallSelfScore}/100`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
