"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BigTimer } from "@/components/session/big-timer";
import { LivePreview } from "@/components/session/live-preview";
import { Button } from "@/components/ui/button";
import { thresholds } from "@/lib/config";
import { applyMark, describeMarks, emptyMarks, markKindForKey, type Marks } from "@/lib/marks";
import { isTypingTarget } from "@/lib/media";
import { SessionRecorder, type FinishedRecording } from "@/lib/recorder";
import { capState, countdownState, formatClock } from "@/lib/timer";

export type SpokenSession = FinishedRecording & { marks: Marks };

type SpeakStageProps = {
  stream: MediaStream;
  onFinished: (session: SpokenSession) => void;
  onFailed: (message: string) => void;
};

const tickMs = 200;

export function SpeakStage({ stream, onFinished, onFailed }: SpeakStageProps) {
  const recorderRef = useRef<SessionRecorder | null>(null);
  const marksRef = useRef<Marks>(emptyMarks);
  const stoppingRef = useRef(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [marks, setMarks] = useState<Marks>(emptyMarks);

  const finish = useCallback(async () => {
    const recorder = recorderRef.current;
    if (!recorder || stoppingRef.current) return;
    stoppingRef.current = true;
    try {
      const recording = await recorder.stop();
      onFinished({ ...recording, marks: marksRef.current });
    } catch {
      onFailed("Recording failed. Please try again.");
    }
  }, [onFinished, onFailed]);

  useEffect(() => {
    const recorder = new SessionRecorder(stream);
    recorderRef.current = recorder;
    recorder.start();
    const timer = window.setInterval(() => setElapsedMs(recorder.elapsedMs()), tickMs);
    return () => {
      window.clearInterval(timer);
      if (!stoppingRef.current) recorder.stop().catch(() => undefined);
    };
  }, [stream]);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      const kind = markKindForKey(event.key);
      const recorder = recorderRef.current;
      if (!kind || !recorder) return;
      marksRef.current = applyMark(marksRef.current, kind, recorder.elapsedMs());
      setMarks(marksRef.current);
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  const elapsedSeconds = Math.floor(elapsedMs / 1000);
  const cap = capState(elapsedSeconds, thresholds.max_recording_seconds, thresholds.recording_cap_warning_seconds);

  useEffect(() => {
    if (cap === "capped") void finish();
  }, [cap, finish]);

  const countdown = countdownState(elapsedSeconds, thresholds.target_seconds, thresholds.amber_warning_seconds);
  const markLines = describeMarks(marks);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-center gap-2 text-red-400">
        <span className="h-3 w-3 animate-pulse rounded-full bg-red-500" />
        <span data-testid="recording-indicator" className="text-sm font-medium uppercase tracking-widest">
          Recording
        </span>
      </div>
      <BigTimer label={countdown.label} phase={countdown.phase} />
      {cap === "warning" ? (
        <p data-testid="cap-warning" className="rounded-lg border border-amber-600 bg-amber-950 p-3 text-center text-amber-300">
          Recording stops automatically at {formatClock(thresholds.max_recording_seconds)}.
        </p>
      ) : null}
      <div className="mx-auto max-w-md">
        <LivePreview stream={stream} />
      </div>
      <div className="text-center text-sm text-slate-400">
        Press <kbd className="rounded bg-slate-800 px-1.5 py-0.5">I</kbd> when your intro ends and{" "}
        <kbd className="rounded bg-slate-800 px-1.5 py-0.5">C</kbd> when your conclusion starts.
      </div>
      <ul data-testid="marks" className="min-h-12 space-y-1 text-center text-sm text-sky-300">
        {markLines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <div className="text-center">
        <Button variant="danger" onClick={() => void finish()}>
          Stop recording
        </Button>
      </div>
    </div>
  );
}
