import path from "node:path";

export function dataDirectory(): string {
  const override = process.env.SPEAKMIRROR_DATA_DIR;
  if (override) return path.resolve(override);
  return path.resolve(process.cwd(), "..", "data");
}

export function databaseFile(): string {
  return path.join(dataDirectory(), "speakmirror.db");
}

export function sessionDirectory(sessionId: string): string {
  return path.join(dataDirectory(), "sessions", sessionId);
}

export function recordingFile(sessionId: string): string {
  return path.join(sessionDirectory(sessionId), "recording.webm");
}

export function relativeRecordingPath(sessionId: string): string {
  return path.posix.join("sessions", sessionId, "recording.webm");
}
