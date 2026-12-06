import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";
import { databaseFile } from "./paths";

export type AppDatabase = BetterSQLite3Database<typeof schema> & { $client: Database.Database };

const bootstrapStatements = [
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    session_number INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    topic TEXT NOT NULL,
    topic_category TEXT NOT NULL,
    research_seconds INTEGER NOT NULL DEFAULT 180,
    target_seconds INTEGER NOT NULL DEFAULT 300,
    recording_path TEXT NOT NULL,
    recording_duration_ms INTEGER NOT NULL,
    intro_mark_ms INTEGER,
    conclusion_mark_ms INTEGER,
    status TEXT NOT NULL,
    previous_focus TEXT,
    focus_done INTEGER,
    focus_note TEXT,
    next_focus TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL REFERENCES sessions(id),
    pass TEXT NOT NULL,
    ratings_json TEXT NOT NULL,
    notes TEXT NOT NULL,
    self_score INTEGER NOT NULL,
    completed_at TEXT NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS reviews_session_pass ON reviews (session_id, pass)`,
  `CREATE TABLE IF NOT EXISTS metrics (
    session_id TEXT PRIMARY KEY REFERENCES sessions(id),
    metrics_json TEXT NOT NULL,
    asr_device TEXT NOT NULL,
    asr_seconds REAL NOT NULL
  )`,
];

export function openDatabase(filePath: string): AppDatabase {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const connection = new Database(filePath);
  connection.pragma("journal_mode = WAL");
  connection.pragma("foreign_keys = ON");
  for (const statement of bootstrapStatements) connection.exec(statement);
  return drizzle(connection, { schema });
}

const globalCache = globalThis as unknown as { speakMirrorDatabase?: AppDatabase };

export function getDatabase(): AppDatabase {
  if (!globalCache.speakMirrorDatabase) {
    globalCache.speakMirrorDatabase = openDatabase(databaseFile());
  }
  return globalCache.speakMirrorDatabase;
}
