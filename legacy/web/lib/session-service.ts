import { z } from "zod";
import { allItemIds, isPassId, itemIdsForPass, passOrder, type PassId } from "./config";
import { isPassUnlocked } from "./review-flow";
import type { SessionRepository } from "./session-repository";
import { findUnrated, isValidRating, mergeRatings, pickRatingsFor, selfScore, type Ratings } from "./scoring";
import type { ReviewRow, SessionRow } from "./schema";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

const reviewBodySchema = z.object({
  ratings: z.record(z.string(), z.number()),
  notes: z.string().max(10000),
});

export type ReviewView = {
  pass: PassId;
  ratings: Ratings;
  notes: string;
  selfScore: number;
  completedAt: string;
};

export type SessionDetail = {
  session: SessionRow;
  reviews: ReviewView[];
  completedPasses: PassId[];
  overallSelfScore: number | null;
};

export function toReviewView(row: ReviewRow): ReviewView {
  return {
    pass: row.pass as PassId,
    ratings: JSON.parse(row.ratingsJson) as Ratings,
    notes: row.notes,
    selfScore: row.selfScore,
    completedAt: row.completedAt,
  };
}

export function computeOverallScore(reviewViews: ReviewView[]): number | null {
  if (reviewViews.length < passOrder.length) return null;
  const merged = mergeRatings(reviewViews.map((view) => view.ratings));
  return selfScore(merged, allItemIds());
}

export function loadSessionDetail(repo: SessionRepository, sessionId: string): SessionDetail {
  const session = repo.getSession(sessionId);
  if (!session) throw new HttpError(404, "Session not found");
  const reviewViews = repo.listReviews(sessionId).map(toReviewView);
  return {
    session,
    reviews: reviewViews,
    completedPasses: passOrder.filter((pass) => reviewViews.some((view) => view.pass === pass)),
    overallSelfScore: computeOverallScore(reviewViews),
  };
}

export function saveReviewForSession(
  repo: SessionRepository,
  sessionId: string,
  passValue: string,
  body: unknown,
): SessionDetail {
  if (!isPassId(passValue)) throw new HttpError(400, "Unknown pass");
  const pass = passValue;
  const detail = loadSessionDetail(repo, sessionId);
  if (!isPassUnlocked(pass, detail.completedPasses)) {
    throw new HttpError(409, "Complete the earlier passes first");
  }
  const parsed = reviewBodySchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, "Invalid review body");
  const itemIds = itemIdsForPass(pass);
  const ratings = pickRatingsFor(itemIds, parsed.data.ratings);
  if (!Object.values(ratings).every(isValidRating)) throw new HttpError(400, "Ratings must be 0, 1 or 2");
  const unrated = findUnrated(itemIds, ratings);
  if (unrated.length > 0) throw new HttpError(422, "Rate every item before saving", { unrated });
  repo.saveReview({
    sessionId,
    pass,
    ratingsJson: JSON.stringify(ratings),
    notes: parsed.data.notes,
    selfScore: selfScore(ratings, itemIds),
  });
  const updated = loadSessionDetail(repo, sessionId);
  if (updated.completedPasses.length === passOrder.length) repo.updateStatus(sessionId, "reviewed");
  return loadSessionDetail(repo, sessionId);
}

const focusBodySchema = z.object({
  focusDone: z.boolean(),
  focusNote: z.string().max(5000),
});

export function saveFocusForSession(repo: SessionRepository, sessionId: string, body: unknown): SessionDetail {
  const detail = loadSessionDetail(repo, sessionId);
  if (detail.completedPasses.length < passOrder.length) {
    throw new HttpError(409, "Complete all passes first");
  }
  const parsed = focusBodySchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, "Invalid focus body");
  repo.saveFocusCheck(sessionId, parsed.data);
  return loadSessionDetail(repo, sessionId);
}
