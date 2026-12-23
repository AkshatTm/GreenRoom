import type {
  AppSettings,
  DevicesResponse,
  MicLevelSample,
  RecordingStartedEvent,
  RecordingStoppedEvent,
} from "../types";
import { appError } from "./db";

type FrameHandler = (jpegBytes: Uint8Array) => void;
type StopReason = RecordingStoppedEvent["reason"] | "released";

export type Take = {
  chunks: Blob[];
  mimeType: string;
  cameraName: string;
  micName: string;
  startedAt: number | null;
  endedAt: number | null;
  introMarkMs: number | null;
  conclusionMarkMs: number | null;
  done: Promise<void>;
  end(reason: StopReason, error?: string): void;
};

export const startedListeners = new Set<(event: RecordingStartedEvent) => void>();
export const stoppedListeners = new Set<(event: RecordingStoppedEvent) => void>();

const PEAK_BUCKETS = 2000;
const UNSUPPORTED = "Update it or use a current Chrome, Edge, Firefox or Safari.";
const MIME_TYPES = [
  "video/mp4;codecs=avc1.640028,mp4a.40.2",
  "video/mp4;codecs=avc1.42E01F,mp4a.40.2",
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
  "video/mp4",
];

function assertMediaSupport() {
  if (!window.isSecureContext) {
    throw appError(
      "capture",
      "Camera and microphone access needs a secure page. Open this site with https:// and try again.",
    );
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw appError("capture", `This browser can't use a camera or microphone. ${UNSUPPORTED}`);
  }
}

function assertRecorderSupport() {
  if (typeof MediaRecorder === "undefined") {
    throw appError("capture", `This browser can't record video. ${UNSUPPORTED}`);
  }
}

async function openStream(constraints: MediaStreamConstraints): Promise<MediaStream> {
  assertMediaSupport();
  try {
    return await navigator.mediaDevices.getUserMedia(constraints);
  } catch (err) {
    const { video, audio } = constraints;
    const what = video && audio ? "camera or microphone" : video ? "camera" : "microphone";
    const name = (err as DOMException).name;
    if (name === "NotAllowedError" || name === "SecurityError") {
      throw appError(
        "permission",
        `The ${what} access was denied. Allow it from the icon next to the address bar (and in your system privacy settings), then press Retry.`,
      );
    }
    if (name === "NotFoundError" || name === "OverconstrainedError") {
      throw appError("capture", `No ${what} found. Plug one in, then press Retry.`);
    }
    if (name === "NotReadableError" || name === "AbortError") {
      throw appError(
        "capture",
        `The ${what} is busy. Close other apps or tabs that are using it, then press Retry.`,
      );
    }
    throw appError("capture", `Could not open the ${what}. Reload the page and try again.`);
  }
}

function stopTracks(stream: MediaStream) {
  for (const track of stream.getTracks()) track.stop();
}

async function enumerate() {
  const all = await navigator.mediaDevices.enumerateDevices();
  return {
    cameras: all.filter((d) => d.kind === "videoinput"),
    mics: all.filter((d) => d.kind === "audioinput"),
  };
}

export async function listDevices(settings: AppSettings): Promise<DevicesResponse> {
  assertMediaSupport();
  assertRecorderSupport();
  let found = await enumerate();
  const all = [...found.cameras, ...found.mics];
  if (all.some((d) => !d.label)) {
    const stream = await openStream({
      video: found.cameras.length > 0,
      audio: found.mics.length > 0,
    });
    try {
      found = await enumerate();
    } finally {
      stopTracks(stream);
    }
  }
  const info = (devices: MediaDeviceInfo[], kind: string) =>
    devices.map((d, i) => ({ name: d.label || `${kind} ${i + 1}`, altName: d.deviceId }));
  const cameras = info(found.cameras, "Camera");
  const mics = info(found.mics, "Microphone");
  const notice = (list: typeof cameras, saved: string | null, kind: string) => {
    if (list.length === 0) return `No ${kind} found. Plug one in, then reload this page.`;
    if (saved && !list.some((d) => d.name === saved)) {
      return `"${saved}" is not connected. Using ${list[0].name}.`;
    }
    return null;
  };
  return {
    cameras,
    mics,
    micMeterFallback: false,
    cameraFallbackNotice: notice(cameras, settings.cameraName, "camera"),
    micFallbackNotice: notice(mics, settings.micName, "microphone"),
  };
}

async function constraints(
  settings: AppSettings,
  want: { video?: boolean; audio?: boolean },
): Promise<MediaStreamConstraints> {
  assertMediaSupport();
  const found = await enumerate();
  const chosen = (devices: MediaDeviceInfo[], name: string | null) => {
    const match = name ? devices.find((d) => d.label === name) : undefined;
    return match ? { deviceId: { exact: match.deviceId } } : {};
  };
  const [width, height] = settings.resolution === "1080p" ? [1920, 1080] : [1280, 720];
  return {
    video: want.video && {
      ...chosen(found.cameras, settings.cameraName),
      width: { ideal: width },
      height: { ideal: height },
      frameRate: { ideal: settings.fps },
    },
    audio: want.audio && {
      ...chosen(found.mics, settings.micName),
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  };
}

function pumpFrames(stream: MediaStream, onFrame: FrameHandler): () => void {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  void video.play().catch(() => {});
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  let busy = false;
  let stopped = false;
  const timer = setInterval(() => {
    if (busy || !video.videoWidth || !context) return;
    busy = true;
    canvas.width = 640;
    canvas.height = Math.round((640 * video.videoHeight) / video.videoWidth);
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        void blob?.arrayBuffer().then((buffer) => {
          busy = false;
          if (!stopped) onFrame(new Uint8Array(buffer));
        });
        if (!blob) busy = false;
      },
      "image/jpeg",
      0.8,
    );
  }, 66);
  return () => {
    stopped = true;
    clearInterval(timer);
    video.srcObject = null;
  };
}

let audioContext: AudioContext | null = null;

function meterLevels(stream: MediaStream, onLevel: (sample: MicLevelSample) => void): () => void {
  const context = (audioContext ??= new AudioContext());
  const resume = () => void context.resume().catch(() => {});
  resume();
  window.addEventListener("pointerdown", resume, { once: true });
  window.addEventListener("keydown", resume, { once: true });
  const source = context.createMediaStreamSource(stream);
  const analyser = context.createAnalyser();
  analyser.fftSize = 2048;
  source.connect(analyser);
  const data = new Float32Array(analyser.fftSize);
  const timer = setInterval(() => {
    if (context.state !== "running") return;
    analyser.getFloatTimeDomainData(data);
    const rms = Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / data.length);
    onLevel({ rms, dbfs: Math.max(-100, 20 * Math.log10(rms || 1e-9)) });
  }, 60);
  return () => {
    clearInterval(timer);
    window.removeEventListener("pointerdown", resume);
    window.removeEventListener("keydown", resume);
    source.disconnect();
  };
}

function slot() {
  let generation = 0;
  let release = () => {};
  const stop = () => {
    generation += 1;
    release();
    release = () => {};
  };
  return {
    stop,
    async start(open: () => Promise<MediaStream>, attach: (stream: MediaStream) => () => void) {
      stop();
      const mine = generation;
      let stream: MediaStream;
      try {
        stream = await open();
      } catch (err) {
        if (mine !== generation) return;
        throw err;
      }
      if (mine !== generation) return stopTracks(stream);
      try {
        const cleanup = attach(stream);
        release = () => {
          cleanup();
          stopTracks(stream);
        };
      } catch (err) {
        stopTracks(stream);
        throw err;
      }
    },
  };
}

const preview = slot();
const meter = slot();
const opener = slot();
let take: Take | null = null;

export const currentTake = () => take;

export function clearTake(saved: Take) {
  if (take === saved) take = null;
}

type LoadSettings = () => Promise<AppSettings>;

export function startPreview(load: LoadSettings, onFrame: FrameHandler) {
  return preview.start(
    async () => openStream(await constraints(await load(), { video: true })),
    (stream) => pumpFrames(stream, onFrame),
  );
}

export function stopPreview() {
  preview.stop();
  opener.stop();
  take?.end("released");
}

export function startMicMeter(load: LoadSettings, onLevel: (sample: MicLevelSample) => void) {
  return meter.start(
    async () => openStream(await constraints(await load(), { audio: true })),
    (stream) => meterLevels(stream, onLevel),
  );
}

export const stopMicMeter = () => meter.stop();

export const cancelPendingRecording = () => opener.stop();

function createTake(
  stream: MediaStream,
  settings: AppSettings,
  onFrame: FrameHandler,
  maxSeconds: number | undefined,
): Take {
  const mimeType = MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: settings.resolution === "1080p" ? 5_000_000 : 2_500_000,
    audioBitsPerSecond: 128_000,
  });
  const stopFrames = pumpFrames(stream, onFrame);
  let reason: StopReason | null = null;
  let failure: string | null = null;
  let announced = false;
  let cap: ReturnType<typeof setTimeout> | undefined;
  let resolveDone!: () => void;

  const end: Take["end"] = (why, error) => {
    if (reason) return;
    reason = why;
    failure = error ?? null;
    result.endedAt = Date.now();
    clearTimeout(cap);
    clearTimeout(watchdog);
    stopFrames();
    if (recorder.state !== "inactive") recorder.stop();
    else resolveDone();
  };
  const watchdog = setTimeout(
    () => end("failed", "Recording did not start. Reconnect the camera and microphone, then retry."),
    10_000,
  );
  const result: Take = {
    chunks: [],
    mimeType: recorder.mimeType || mimeType,
    cameraName: stream.getVideoTracks()[0]?.label ?? "",
    micName: stream.getAudioTracks()[0]?.label ?? "",
    startedAt: null,
    endedAt: null,
    introMarkMs: null,
    conclusionMarkMs: null,
    done: new Promise<void>((resolve) => (resolveDone = resolve)),
    end,
  };

  recorder.onstart = () => {
    result.startedAt = Date.now();
    if (maxSeconds) cap = setTimeout(() => end("cap"), maxSeconds * 1000);
  };
  recorder.ondataavailable = (event) => {
    if (event.data.size === 0) return;
    result.chunks.push(event.data);
    if (announced || reason) return;
    announced = true;
    clearTimeout(watchdog);
    for (const listener of startedListeners) listener({ t0Ms: result.startedAt ?? Date.now() });
  };
  recorder.onerror = () =>
    end(result.chunks.length ? "disconnected" : "failed", "The browser stopped recording.");
  recorder.onstop = () => {
    end("disconnected");
    stopTracks(stream);
    resolveDone();
    if (reason === "user" || reason === "released" || !reason) return;
    const durationMs =
      result.chunks.length && result.startedAt
        ? Math.max(1, result.endedAt! - result.startedAt)
        : 0;
    for (const listener of stoppedListeners) listener({ reason, durationMs, error: failure });
  };
  for (const track of stream.getTracks()) track.onended = () => end("disconnected");

  try {
    recorder.start(250);
  } catch {
    clearTimeout(watchdog);
    stopFrames();
    throw appError("capture", `This browser could not start recording. ${UNSUPPORTED}`);
  }
  return result;
}

export async function startRecording(
  load: LoadSettings,
  onFrame: FrameHandler,
  maxSeconds?: number,
) {
  assertRecorderSupport();
  take?.end("released");
  take = null;
  preview.stop();
  let settings!: AppSettings;
  await opener.start(
    async () => {
      settings = await load();
      return openStream(await constraints(settings, { video: true, audio: true }));
    },
    (stream) => {
      take = createTake(stream, settings, onFrame, maxSeconds);
      return () => {};
    },
  );
}

export function markHotkey(kind: "intro" | "conclusion"): number {
  if (!take?.startedAt) throw appError("capture", "Not recording yet.");
  const elapsed = Math.max(0, (take.endedAt ?? Date.now()) - take.startedAt);
  if (kind === "intro") take.introMarkMs = elapsed;
  else take.conclusionMarkMs = elapsed;
  return elapsed;
}

export async function decodeAudio(blob: Blob): Promise<AudioBuffer> {
  return new OfflineAudioContext(1, 1, 8000).decodeAudioData(await blob.arrayBuffer());
}

export function buildPeaks(audio: AudioBuffer): Array<[number, number]> {
  const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
  const peaks: Array<[number, number]> = [];
  for (let bucket = 0; bucket < PEAK_BUCKETS && audio.length > 0; bucket += 1) {
    const start = Math.floor((bucket * audio.length) / PEAK_BUCKETS);
    const end = Math.max(start + 1, Math.floor(((bucket + 1) * audio.length) / PEAK_BUCKETS));
    let min = 0;
    let max = 0;
    for (const data of channels) {
      for (let i = start; i < end; i += 1) {
        if (data[i] < min) min = data[i];
        if (data[i] > max) max = data[i];
      }
    }
    peaks.push([min, max]);
  }
  return peaks;
}
