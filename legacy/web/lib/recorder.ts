import fixWebmDuration from "fix-webm-duration";

const preferredMimeTypes = [
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
];

export type FinishedRecording = { blob: Blob; durationMs: number };

export function pickMimeType(isSupported: (type: string) => boolean): string | undefined {
  return preferredMimeTypes.find(isSupported);
}

export class SessionRecorder {
  private recorder: MediaRecorder;
  private chunks: Blob[] = [];
  private startedAt = 0;
  private finished: Promise<FinishedRecording> | null = null;

  constructor(stream: MediaStream) {
    const mimeType = pickMimeType((type) => MediaRecorder.isTypeSupported(type));
    this.recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    this.recorder.ondataavailable = (event) => {
      if (event.data.size > 0) this.chunks.push(event.data);
    };
  }

  start(): void {
    this.startedAt = performance.now();
    this.recorder.start(1000);
  }

  elapsedMs(): number {
    return performance.now() - this.startedAt;
  }

  stop(): Promise<FinishedRecording> {
    if (this.finished) return this.finished;
    this.finished = new Promise((resolve, reject) => {
      this.recorder.onerror = () => reject(new Error("Recording failed"));
      this.recorder.onstop = () => {
        const durationMs = Math.round(this.elapsedMs());
        const rawBlob = new Blob(this.chunks, { type: this.recorder.mimeType || "video/webm" });
        fixWebmDuration(rawBlob, durationMs).then((blob) => resolve({ blob, durationMs }), reject);
      };
      if (this.recorder.state !== "inactive") this.recorder.stop();
    });
    return this.finished;
  }
}
