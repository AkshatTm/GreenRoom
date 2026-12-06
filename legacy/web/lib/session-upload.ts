import fs from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { HttpError } from "./session-service";
import { recordingFile, relativeRecordingPath, sessionDirectory } from "./paths";
import type { SessionRepository } from "./session-repository";
import type { SessionRow } from "./schema";

const optionalMark = z.preprocess(
  (value) => (value === "" || value === null || value === undefined ? null : Number(value)),
  z.number().int().nonnegative().nullable(),
);

const uploadFieldsSchema = z.object({
  topic: z.string().trim().min(1).max(500),
  topicCategory: z.string().trim().min(1).max(100),
  researchSeconds: z.coerce.number().int().positive(),
  targetSeconds: z.coerce.number().int().positive(),
  recordingDurationMs: z.coerce.number().int().nonnegative(),
  introMarkMs: optionalMark,
  conclusionMarkMs: optionalMark,
});

export async function createSessionFromUpload(
  repo: SessionRepository,
  formData: FormData,
): Promise<SessionRow> {
  const recording = formData.get("recording");
  if (!(recording instanceof Blob) || recording.size === 0) {
    throw new HttpError(400, "Recording is missing");
  }
  const parsed = uploadFieldsSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) throw new HttpError(400, "Invalid session fields");
  const id = randomUUID();
  await writeRecording(id, recording);
  return repo.createSession({
    id,
    ...parsed.data,
    recordingPath: relativeRecordingPath(id),
  });
}

async function writeRecording(sessionId: string, recording: Blob): Promise<void> {
  await fs.promises.mkdir(sessionDirectory(sessionId), { recursive: true });
  const source = Readable.fromWeb(recording.stream() as Parameters<typeof Readable.fromWeb>[0]);
  await pipeline(source, fs.createWriteStream(recordingFile(sessionId)));
}
