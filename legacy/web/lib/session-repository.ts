import { asc, desc, eq, max } from "drizzle-orm";
import type { AppDatabase } from "./db";
import { reviews, sessions, type ReviewRow, type SessionRow } from "./schema";

export type NewSession = {
  id: string;
  topic: string;
  topicCategory: string;
  researchSeconds: number;
  targetSeconds: number;
  recordingPath: string;
  recordingDurationMs: number;
  introMarkMs: number | null;
  conclusionMarkMs: number | null;
};

export type NewReview = {
  sessionId: string;
  pass: string;
  ratingsJson: string;
  notes: string;
  selfScore: number;
};

export type FocusCheck = { focusDone: boolean; focusNote: string };

export function createSessionRepository(db: AppDatabase) {
  return {
    createSession(input: NewSession): SessionRow {
      return db.transaction((tx) => {
        const latest = tx.select({ value: max(sessions.sessionNumber) }).from(sessions).get();
        const sessionNumber = (latest?.value ?? 0) + 1;
        return tx
          .insert(sessions)
          .values({
            ...input,
            sessionNumber,
            createdAt: new Date().toISOString(),
            status: "recorded",
            previousFocus: null,
          })
          .returning()
          .get();
      });
    },

    getSession(id: string): SessionRow | undefined {
      return db.select().from(sessions).where(eq(sessions.id, id)).get();
    },

    listSessions(): SessionRow[] {
      return db.select().from(sessions).orderBy(desc(sessions.createdAt)).all();
    },

    listReviews(sessionId: string): ReviewRow[] {
      return db.select().from(reviews).where(eq(reviews.sessionId, sessionId)).orderBy(asc(reviews.id)).all();
    },

    listAllReviews(): ReviewRow[] {
      return db.select().from(reviews).all();
    },

    getReview(sessionId: string, pass: string): ReviewRow | undefined {
      return this.listReviews(sessionId).find((review) => review.pass === pass);
    },

    saveReview(input: NewReview): ReviewRow {
      const completedAt = new Date().toISOString();
      return db
        .insert(reviews)
        .values({ ...input, completedAt })
        .onConflictDoUpdate({
          target: [reviews.sessionId, reviews.pass],
          set: {
            ratingsJson: input.ratingsJson,
            notes: input.notes,
            selfScore: input.selfScore,
            completedAt,
          },
        })
        .returning()
        .get();
    },

    updateStatus(id: string, status: string): void {
      db.update(sessions).set({ status }).where(eq(sessions.id, id)).run();
    },

    saveFocusCheck(id: string, check: FocusCheck): void {
      db.update(sessions)
        .set({ focusDone: check.focusDone, focusNote: check.focusNote })
        .where(eq(sessions.id, id))
        .run();
    },
  };
}

export type SessionRepository = ReturnType<typeof createSessionRepository>;
