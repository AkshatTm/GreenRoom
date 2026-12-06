import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase, type AppDatabase } from "@/lib/db";
import { allItemIds, itemIdsForPass } from "@/lib/config";
import { createSessionRepository, type SessionRepository } from "@/lib/session-repository";
import { HttpError, loadSessionDetail, saveFocusForSession, saveReviewForSession } from "@/lib/session-service";
import { createSessionFromUpload } from "@/lib/session-upload";
import { recordingFile } from "@/lib/paths";

let tempDirectory: string;
let database: AppDatabase;
let repo: SessionRepository;

function fullRatings(pass: "audio" | "video" | "both", value: number) {
  return { ratings: Object.fromEntries(itemIdsForPass(pass).map((id) => [id, value])), notes: `notes ${pass}` };
}

function uploadForm(overrides: Record<string, string> = {}): FormData {
  const form = new FormData();
  form.append("recording", new Blob([new Uint8Array([1, 2, 3, 4])], { type: "video/webm" }), "recording.webm");
  const fields: Record<string, string> = {
    topic: "A topic",
    topicCategory: "Technology",
    researchSeconds: "180",
    targetSeconds: "300",
    recordingDurationMs: "125000",
    introMarkMs: "48000",
    conclusionMarkMs: "",
    ...overrides,
  };
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  return form;
}

beforeEach(() => {
  tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "speakmirror-test-"));
  process.env.SPEAKMIRROR_DATA_DIR = tempDirectory;
  database = openDatabase(path.join(tempDirectory, "test.db"));
  repo = createSessionRepository(database);
});

afterEach(() => {
  database.$client.close();
  delete process.env.SPEAKMIRROR_DATA_DIR;
  fs.rmSync(tempDirectory, { recursive: true, force: true });
});

async function createSession() {
  return createSessionFromUpload(repo, uploadForm());
}

describe("session creation", () => {
  it("stores the recording file and session fields", async () => {
    const session = await createSession();
    expect(fs.readFileSync(recordingFile(session.id))).toEqual(Buffer.from([1, 2, 3, 4]));
    expect(session.introMarkMs).toBe(48000);
    expect(session.conclusionMarkMs).toBeNull();
    expect(session.recordingDurationMs).toBe(125000);
    expect(session.status).toBe("recorded");
    expect(session.previousFocus).toBeNull();
  });

  it("numbers sessions incrementally", async () => {
    const first = await createSession();
    const second = await createSession();
    expect(first.sessionNumber).toBe(1);
    expect(second.sessionNumber).toBe(2);
  });

  it("lists sessions newest first", async () => {
    await createSession();
    const second = await createSession();
    expect(repo.listSessions()[0].id).toBe(second.id);
  });

  it("rejects a missing recording", async () => {
    const form = uploadForm();
    form.delete("recording");
    await expect(createSessionFromUpload(repo, form)).rejects.toMatchObject({ status: 400 });
  });

  it("rejects an empty topic", async () => {
    await expect(createSessionFromUpload(repo, uploadForm({ topic: "  " }))).rejects.toMatchObject({ status: 400 });
  });
});

describe("review saving", () => {
  it("saves a pass and reloads ratings and notes", async () => {
    const session = await createSession();
    const body = fullRatings("audio", 1);
    body.ratings.A1 = 2;
    saveReviewForSession(repo, session.id, "audio", body);
    const detail = loadSessionDetail(repo, session.id);
    expect(detail.completedPasses).toEqual(["audio"]);
    expect(detail.reviews[0].ratings).toEqual(body.ratings);
    expect(detail.reviews[0].notes).toBe("notes audio");
    expect(detail.reviews[0].selfScore).toBe(100 - Math.round((100 * 11) / 20));
  });

  it("blocks saving when items are unrated", async () => {
    const session = await createSession();
    const body = fullRatings("audio", 0);
    delete body.ratings.A3;
    delete body.ratings.A7;
    try {
      saveReviewForSession(repo, session.id, "audio", body);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(HttpError);
      expect((error as HttpError).status).toBe(422);
      expect((error as HttpError).details).toEqual({ unrated: ["A3", "A7"] });
    }
    expect(loadSessionDetail(repo, session.id).completedPasses).toEqual([]);
  });

  it("rejects out of range ratings", async () => {
    const session = await createSession();
    const body = fullRatings("audio", 0);
    body.ratings.A1 = 5;
    expect(() => saveReviewForSession(repo, session.id, "audio", body)).toThrowError(/0, 1 or 2/);
  });

  it("enforces pass order", async () => {
    const session = await createSession();
    expect(() => saveReviewForSession(repo, session.id, "video", fullRatings("video", 0))).toThrowError(/earlier passes/);
    saveReviewForSession(repo, session.id, "audio", fullRatings("audio", 0));
    expect(() => saveReviewForSession(repo, session.id, "both", fullRatings("both", 0))).toThrowError(/earlier passes/);
  });

  it("rejects unknown passes and unknown sessions", async () => {
    const session = await createSession();
    expect(() => saveReviewForSession(repo, session.id, "nope", {})).toThrowError(/Unknown pass/);
    expect(() => saveReviewForSession(repo, "missing", "audio", {})).toThrowError(/not found/);
  });

  it("updates an already saved pass instead of duplicating it", async () => {
    const session = await createSession();
    saveReviewForSession(repo, session.id, "audio", fullRatings("audio", 0));
    saveReviewForSession(repo, session.id, "audio", fullRatings("audio", 2));
    const detail = loadSessionDetail(repo, session.id);
    expect(detail.reviews).toHaveLength(1);
    expect(detail.reviews[0].selfScore).toBe(0);
  });

  it("computes the overall score across all 25 items and marks the session reviewed", async () => {
    const session = await createSession();
    saveReviewForSession(repo, session.id, "audio", fullRatings("audio", 2));
    expect(loadSessionDetail(repo, session.id).overallSelfScore).toBeNull();
    saveReviewForSession(repo, session.id, "video", fullRatings("video", 0));
    const detail = saveReviewForSession(repo, session.id, "both", fullRatings("both", 0));
    expect(allItemIds()).toHaveLength(25);
    expect(detail.overallSelfScore).toBe(100 - Math.round((100 * 20) / 50));
    expect(detail.session.status).toBe("reviewed");
  });
});

describe("focus check", () => {
  it("requires all passes first", async () => {
    const session = await createSession();
    expect(() => saveFocusForSession(repo, session.id, { focusDone: true, focusNote: "x" })).toThrowError(/all passes/);
  });

  it("saves the focus answer", async () => {
    const session = await createSession();
    saveReviewForSession(repo, session.id, "audio", fullRatings("audio", 0));
    saveReviewForSession(repo, session.id, "video", fullRatings("video", 0));
    saveReviewForSession(repo, session.id, "both", fullRatings("both", 0));
    const detail = saveFocusForSession(repo, session.id, { focusDone: true, focusNote: "went well" });
    expect(detail.session.focusDone).toBe(true);
    expect(detail.session.focusNote).toBe("went well");
  });
});
