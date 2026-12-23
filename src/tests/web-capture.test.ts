import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { input, installFakes, liveTracks, load, media, startLive, streams } from "./web-fakes";

beforeEach(installFakes);
afterEach(() => vi.unstubAllGlobals());

function gate() {
  let open!: () => void;
  media.gate = new Promise<void>((resolve) => (open = resolve));
  return open;
}

describe("web capture", () => {
  it("sends preview frames and releases the camera on stop", async () => {
    const api = await load();
    const onFrame = vi.fn();
    await api.startPreview(onFrame);
    await vi.waitFor(() => expect(onFrame).toHaveBeenCalled());
    await api.stopPreview();
    expect(liveTracks()).toEqual([]);
  });

  it("stops a stream that arrives after stopPreview", async () => {
    const api = await load();
    const open = gate();
    const onFrame = vi.fn();
    const starting = api.startPreview(onFrame);
    await api.stopPreview();
    open();
    await starting;
    expect(streams).toHaveLength(1);
    expect(liveTracks()).toEqual([]);
    expect(onFrame).not.toHaveBeenCalled();
  });

  it("reports mic level in dBFS and releases the microphone", async () => {
    const api = await load();
    const onLevel = vi.fn();
    await api.startMicMeter(onLevel);
    await vi.waitFor(() => expect(onLevel).toHaveBeenCalled());
    expect(onLevel.mock.calls[0][0].dbfs).toBeCloseTo(-20, 3);
    await api.stopMicMeter();
    expect(liveTracks()).toEqual([]);
  });

  it("does not record if stopped while the camera is still opening", async () => {
    const api = await load();
    const open = gate();
    const starting = api.startRecording(() => {});
    await expect(api.stopRecording(input)).rejects.toThrow(/nothing was recorded/i);
    open();
    await starting;
    expect(liveTracks()).toEqual([]);
  });

  it("records straight after stopPreview", async () => {
    const api = await load();
    await api.startPreview(() => {});
    void api.stopPreview();
    await startLive(api);
    expect(liveTracks()).toHaveLength(2);
  });

  it("stops at the cap, reports it, and still saves", async () => {
    const api = await load();
    const events = await startLive(api, 0.05);
    await vi.waitFor(() => expect(events[0]?.reason).toBe("cap"));
    expect(events[0].durationMs).toBeGreaterThan(0);
    expect(liveTracks()).toEqual([]);
    const id = await api.stopRecording(input);
    expect((await api.getSession(id)).recordingDurationMs).toBeGreaterThan(0);
  });

  it("treats a cap of 0 as no cap", async () => {
    const api = await load();
    const events = await startLive(api, 0);
    await new Promise((r) => setTimeout(r, 30));
    expect(events).toEqual([]);
  });

  it("saves the take after a disconnect", async () => {
    const api = await load();
    const events = await startLive(api);
    streams.at(-1)!.tracks[0].unplug();
    await vi.waitFor(() => expect(events[0]?.reason).toBe("disconnected"));
    expect(events[0].durationMs).toBeGreaterThan(0);
    expect(liveTracks()).toEqual([]);
    const id = await api.stopRecording(input);
    expect((await api.getSession(id)).recordingAbsPath).toMatch(/^blob:/);
  });

  it("keeps marks measured from recording start and real peaks", async () => {
    const api = await load();
    await startLive(api);
    await new Promise((r) => setTimeout(r, 20));
    const intro = await api.markHotkey("intro");
    await new Promise((r) => setTimeout(r, 20));
    const conclusion = await api.markHotkey("conclusion");
    const stages: string[] = [];
    const id = await api.stopRecording(input, (e) => stages.push(e.stage));
    const session = await api.getSession(id);
    expect(intro).toBeGreaterThanOrEqual(10);
    expect(conclusion).toBeGreaterThan(intro);
    expect(session.introMarkMs).toBe(intro);
    expect(session.conclusionMarkMs).toBe(conclusion);
    expect(session.marksInvalid).toBe(false);
    expect(session.peaks).toHaveLength(2000);
    expect(session.peaks[0]).toEqual([-0.5, 0.5]);
    expect(stages).toEqual(["finalising", "extracting_audio", "building_waveform", "done"]);
  });

  it("saves even when the audio cannot be decoded", async () => {
    const api = await load();
    media.decodeFails = true;
    await startLive(api);
    const id = await api.stopRecording(input);
    expect((await api.getSession(id)).peaks).toEqual([]);
  });

  it("keeps the take for a retry when storage is full", async () => {
    const api = await load();
    await startLive(api);
    const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    await expect(api.stopRecording(input)).rejects.toThrow(/storage is full/i);
    put.mockRestore();
    expect(await api.stopRecording(input)).toBeTruthy();
  });

  it.each([
    ["NotAllowedError", /access was denied/i],
    ["NotFoundError", /plug one in/i],
    ["NotReadableError", /busy.*close other/i],
  ])("explains %s in plain English", async (name, message) => {
    const api = await load();
    media.error = name;
    await expect(api.startPreview(() => {})).rejects.toThrow(message);
  });

  it("explains an insecure page and a missing recorder", async () => {
    const api = await load();
    vi.stubGlobal("MediaRecorder", undefined);
    await expect(api.listDevices()).rejects.toThrow(/can't record video/i);
    vi.stubGlobal("window", { isSecureContext: false });
    await expect(api.listDevices()).rejects.toThrow(/https/);
  });
});
