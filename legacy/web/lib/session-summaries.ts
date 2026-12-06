import type { SessionRow } from "./schema";
import type { SessionRepository } from "./session-repository";
import { computeOverallScore, toReviewView } from "./session-service";

export type SessionSummary = {
  session: SessionRow;
  overallSelfScore: number | null;
  reviewedPasses: number;
};

export function buildSessionSummaries(repo: SessionRepository): SessionSummary[] {
  const reviewsBySession = new Map<string, ReturnType<typeof toReviewView>[]>();
  for (const row of repo.listAllReviews()) {
    const list = reviewsBySession.get(row.sessionId) ?? [];
    list.push(toReviewView(row));
    reviewsBySession.set(row.sessionId, list);
  }
  return repo.listSessions().map((session) => {
    const views = reviewsBySession.get(session.id) ?? [];
    return { session, overallSelfScore: computeOverallScore(views), reviewedPasses: views.length };
  });
}

export function formatDateTime(isoString: string): string {
  return new Date(isoString).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
}

export function formatDurationMs(durationMs: number): string {
  const totalSeconds = Math.round(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}
