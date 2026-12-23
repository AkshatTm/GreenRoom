import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloads, installFakes, load, record, reviewAll } from "./web-fakes";

beforeEach(installFakes);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function reload() {
  vi.resetModules();
  return load();
}

describe("web data", () => {
  it("survives a reload", async () => {
    const api = await load();
    await api.saveSettings({ resolution: "1080p" });
    const offered = (await api.getTopicState()).offered!.topic.id;
    const id = await record(api);
    const next = await reload();
    expect((await next.getSettings()).resolution).toBe("1080p");
    expect((await next.listSessions()).map((s) => s.id)).toEqual([id]);
    const session = await next.getSession(id);
    expect(session.plannedTechniques).toEqual(["KWA", "PEEP"]);
    expect(next.resolveMediaUrl(session.recordingAbsPath)).toMatch(/^blob:/);
    expect(offered).toBeTruthy();
  });

  it("keeps the offered topic across reloads and limits skips", async () => {
    const api = await load();
    await api.saveSettings({ maxTopicSkips: 2 });
    const first = (await api.getTopicState()).offered!;
    expect((await (await reload()).getTopicState()).offered!.topic.id).toBe(first.topic.id);
    const second = (await api.drawTopic(null, true)).offered!;
    expect(second.topic.id).not.toBe(first.topic.id);
    expect((await api.drawTopic("Technology", true)).offered!.skipsLeft).toBe(0);
    await expect(api.drawTopic(null, true)).rejects.toThrow(/no topic skips left/i);
  });

  it("uses a bank topic once per cycle, then starts the next cycle", async () => {
    const api = await load();
    const total = (await api.getTopicState()).total;
    const inCategory = (await api.getTopicState()).perCategory[0];
    for (let i = 0; i < inCategory.total; i += 1) {
      const state = await api.drawTopic(inCategory.category, false);
      const topic = state.offered!.topic;
      await record(api, { topicSource: "bank", topicId: topic.id, topicCategory: topic.category });
    }
    const drained = await api.drawTopic(inCategory.category, false);
    expect(drained.offered).toBeNull();
    expect(drained.filteredPoolEmpty).toBe(true);
    expect(drained.done).toBe(inCategory.total);
    expect(drained.total).toBe(total);
    expect(drained.cycle).toBe(1);
  });

  it("walks a session from processed to reviewed to exported", async () => {
    const api = await load();
    const id = await record(api);
    let session = await api.getSession(id);
    expect(session.status).toBe("processed");
    expect(session.job).toBeNull();
    const url = session.recordingAbsPath;
    await expect(api.getResults(id)).rejects.toMatchObject({ code: "locked" });
    await expect(api.saveReview(id, "video", {}, [], {})).rejects.toThrow(/earlier passes/i);
    await reviewAll(api, id);
    session = await api.getSession(id);
    expect(session.recordingAbsPath).toBe(url);
    expect(session.transcriptRevealedAt).not.toBeNull();
    expect(session.overallSelfScore).toBe(100);
    await expect(api.saveReview(id, "audio", {}, [], {})).rejects.toThrow(/locked/i);
    await expect(api.getResults(id)).rejects.toMatchObject({ code: "desktop_only" });
    expect((await api.saveFocusCheck(id, "skipped", "")).status).toBe("reviewed");

    const report = await api.buildReport(id);
    expect(report).toContain("desktop app");
    expect(report).toContain('"wpm": null');
    expect(report).toContain("pass score 100/100");
    await api.saveEvaluatorPack(id);
    expect(downloads).toHaveLength(2);
    expect((await api.getSession(id)).status).toBe("exported");

    const progress = await api.getProgress();
    expect(progress.points[0]).toMatchObject({
      selfScore: 100,
      queenPct: 100,
      wpmOverall: null,
      timekeeperTotal: null,
    });
  });

  it("copies the report and marks the session exported", async () => {
    const api = await load();
    const writeText = vi.fn<(report: string) => Promise<void>>();
    Object.assign(navigator, { clipboard: { writeText } });
    const id = await record(api);
    await api.copyReport(id);
    expect(writeText.mock.calls[0][0]).toContain("Session #1");
    expect((await api.getSession(id)).status).toBe("exported");
  });

  it("deletes the session and its recording", async () => {
    const api = await load();
    const id = await record(api);
    await api.deleteSession(id);
    expect(await api.listSessions()).toEqual([]);
    const db = await new Promise<IDBDatabase>((resolve) => {
      const open = indexedDB.open("greenroom");
      open.onsuccess = () => resolve(open.result);
    });
    const count = await new Promise<number>((resolve) => {
      const request = db.transaction("recordings").objectStore("recordings").count();
      request.onsuccess = () => resolve(request.result);
    });
    db.close();
    expect(count).toBe(0);
  });

  it("counts a streak across local dates, including just after midnight", async () => {
    const api = await load();
    vi.useFakeTimers({ toFake: ["Date"] });
    for (const day of [28, 29, 30]) {
      vi.setSystemTime(new Date(2026, 10, day, 23, 55));
      await record(api);
    }
    vi.setSystemTime(new Date(2026, 11, 1, 0, 5));
    expect((await api.getProgress()).streakDays).toBe(3);
    expect((await api.listSessions())[0].localDate).toBe("2026-11-30");
    vi.setSystemTime(new Date(2026, 11, 2, 0, 5));
    expect((await api.getProgress()).streakDays).toBe(0);
  });
});
