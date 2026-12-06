import { integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  sessionNumber: integer("session_number").notNull(),
  createdAt: text("created_at").notNull(),
  topic: text("topic").notNull(),
  topicCategory: text("topic_category").notNull(),
  researchSeconds: integer("research_seconds").notNull().default(180),
  targetSeconds: integer("target_seconds").notNull().default(300),
  recordingPath: text("recording_path").notNull(),
  recordingDurationMs: integer("recording_duration_ms").notNull(),
  introMarkMs: integer("intro_mark_ms"),
  conclusionMarkMs: integer("conclusion_mark_ms"),
  status: text("status").notNull(),
  previousFocus: text("previous_focus"),
  focusDone: integer("focus_done", { mode: "boolean" }),
  focusNote: text("focus_note"),
  nextFocus: text("next_focus"),
});

export const reviews = sqliteTable(
  "reviews",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id),
    pass: text("pass").notNull(),
    ratingsJson: text("ratings_json").notNull(),
    notes: text("notes").notNull(),
    selfScore: integer("self_score").notNull(),
    completedAt: text("completed_at").notNull(),
  },
  (table) => [uniqueIndex("reviews_session_pass").on(table.sessionId, table.pass)],
);

export const metrics = sqliteTable("metrics", {
  sessionId: text("session_id")
    .primaryKey()
    .references(() => sessions.id),
  metricsJson: text("metrics_json").notNull(),
  asrDevice: text("asr_device").notNull(),
  asrSeconds: real("asr_seconds").notNull(),
});

export type SessionRow = typeof sessions.$inferSelect;
export type ReviewRow = typeof reviews.$inferSelect;
