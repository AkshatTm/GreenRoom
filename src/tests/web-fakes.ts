import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { vi } from "vitest";
import { itemIdsForPass, passOrder } from "@/lib/config";
import type { GreenRoomApi, RecordingStopInput, RecordingStoppedEvent } from "@/api/types";

export class FakeTrack {
  stopped = false;
  onended: (() => void) | null = null;
  constructor(
    readonly kind: "video" | "audio",
    readonly label: string,
  ) {}
  stop() {
    this.stopped = true;
  }
  unplug() {
    this.stopped = true;
    this.onended?.();
  }
}

export class FakeStream {
  constructor(readonly tracks: FakeTrack[]) {}
  getTracks() {
    return this.tracks;
  }
  getVideoTracks() {
    return this.tracks.filter((t) => t.kind === "video");
  }
  getAudioTracks() {
    return this.tracks.filter((t) => t.kind === "audio");
  }
}

export const streams: FakeStream[] = [];
export const downloads: string[] = [];
export const media = {
  gate: null as Promise<void> | null,
  error: null as string | null,
  decodeFails: false,
};

export function liveTracks(): FakeTrack[] {
  return streams.flatMap((s) => s.tracks).filter((t) => !t.stopped);
}

class FakeRecorder {
  static isTypeSupported = (type: string) => type.startsWith("video/webm");
  state: "inactive" | "recording" = "inactive";
  mimeType: string;
  onstart: (() => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  constructor(_stream: unknown, options: { mimeType: string }) {
    this.mimeType = options.mimeType;
  }
  start() {
    this.state = "recording";
    setTimeout(() => {
      this.onstart?.();
      this.ondataavailable?.({ data: new Blob(["chunk"], { type: this.mimeType }) });
    }, 1);
  }
  stop() {
    this.state = "inactive";
    setTimeout(() => {
      this.ondataavailable?.({ data: new Blob(["tail"], { type: this.mimeType }) });
      this.onstop?.();
    }, 1);
  }
}

export function installFakes() {
  streams.length = 0;
  downloads.length = 0;
  media.gate = null;
  media.error = null;
  media.decodeFails = false;
  vi.resetModules();
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("window", { isSecureContext: true, addEventListener: () => {}, removeEventListener: () => {} });
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  vi.stubGlobal("navigator", {
    mediaDevices: {
      enumerateDevices: async () => [
        { kind: "videoinput", label: "Cam", deviceId: "c1" },
        { kind: "audioinput", label: "Mic", deviceId: "m1" },
      ],
      getUserMedia: async (c: { video?: unknown; audio?: unknown }) => {
        await media.gate;
        if (media.error) throw new DOMException("nope", media.error);
        const stream = new FakeStream([
          ...(c.video ? [new FakeTrack("video", "Cam")] : []),
          ...(c.audio ? [new FakeTrack("audio", "Mic")] : []),
        ]);
        streams.push(stream);
        return stream;
      },
    },
  });
  vi.stubGlobal("document", {
    createElement: (tag: string) => {
      if (tag === "video") return { play: async () => {}, videoWidth: 1280, videoHeight: 720 };
      if (tag === "a") {
        const anchor = { href: "", download: "", click: () => downloads.push(anchor.download) };
        return anchor;
      }
      return {
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: () => {} }),
        toBlob: (done: (blob: Blob) => void) => done(new Blob([new Uint8Array([0xff, 0xd8])])),
      };
    },
  });
  vi.stubGlobal(
    "AudioContext",
    class {
      state = "running";
      resume = async () => {};
      createMediaStreamSource = () => ({ connect: () => {}, disconnect: () => {} });
      createAnalyser = () => ({
        fftSize: 0,
        getFloatTimeDomainData: (data: Float32Array) => data.fill(0.1),
      });
    },
  );
  vi.stubGlobal(
    "OfflineAudioContext",
    class {
      async decodeAudioData() {
        if (media.decodeFails) throw new Error("bad data");
        const data = Float32Array.from({ length: 8000 }, (_, i) => (i % 2 ? 0.5 : -0.5));
        return { duration: 1, length: data.length, numberOfChannels: 1, getChannelData: () => data };
      }
    },
  );
}

export async function load(): Promise<GreenRoomApi> {
  return (await import("@/api/web")).webApi;
}

export const input: RecordingStopInput = {
  topic: "My topic",
  topicCategory: "Technology",
  topicSource: "custom",
  customCategory: "Technology",
  researchNotes: "Plan: KWA -> PEEP | Stance: yes",
  researchSeconds: 60,
  targetSeconds: 120,
};

export async function startLive(api: GreenRoomApi, cap?: number) {
  const events: RecordingStoppedEvent[] = [];
  let started!: () => void;
  const live = new Promise<void>((resolve) => (started = resolve));
  await api.onRecordingStarted(() => started());
  await api.onRecordingStopped((e) => events.push(e));
  await api.startRecording(() => {}, cap);
  await live;
  return events;
}

export async function record(api: GreenRoomApi, override: Partial<RecordingStopInput> = {}) {
  await startLive(api);
  return api.stopRecording({ ...input, ...override });
}

export async function reviewAll(api: GreenRoomApi, id: string) {
  for (const pass of passOrder) {
    const ratings = Object.fromEntries(itemIdsForPass(pass).map((item) => [item, 2]));
    await api.saveReview(id, pass, ratings, [], {});
  }
}
