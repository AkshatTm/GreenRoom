"use client";

import { useEffect } from "react";
import { BigTimer } from "@/components/session/big-timer";
import { LivePreview } from "@/components/session/live-preview";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useElapsedMs } from "@/hooks/use-elapsed";
import { thresholds } from "@/lib/config";
import type { MediaFailure } from "@/lib/media";
import { countdownState } from "@/lib/timer";
import type { Topic } from "@/lib/topics";

type ResearchStageProps = {
  topic: Topic;
  stream: MediaStream | null;
  failure: MediaFailure | null;
  notes: string;
  onNotesChange: (notes: string) => void;
  onRetryMedia: () => void;
  onFinished: () => void;
};

export function ResearchStage({
  topic,
  stream,
  failure,
  notes,
  onNotesChange,
  onRetryMedia,
  onFinished,
}: ResearchStageProps) {
  const elapsedMs = useElapsedMs();
  const elapsedSeconds = Math.floor(elapsedMs / 1000);
  const countdown = countdownState(elapsedSeconds, thresholds.research_seconds, thresholds.amber_warning_seconds);
  const timeIsUp = elapsedSeconds >= thresholds.research_seconds;
  const canSpeak = stream !== null;

  useEffect(() => {
    if (timeIsUp && canSpeak) onFinished();
  }, [timeIsUp, canSpeak, onFinished]);

  return (
    <div className="space-y-6">
      <Card className="space-y-2 text-center">
        <p className="text-xs uppercase tracking-widest text-slate-400">Research time</p>
        <h1 className="text-2xl font-semibold">{topic.text}</h1>
      </Card>
      <BigTimer label={countdown.label} phase={countdown.phase} />
      {failure ? (
        <Card className="space-y-3 border-red-700">
          <p className="font-semibold text-red-400">{failure.title}</p>
          <p className="text-sm text-slate-300">{failure.help}</p>
          <Button onClick={onRetryMedia}>Try again</Button>
        </Card>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-2">
            <LivePreview stream={stream} />
            <p className="text-xs text-slate-400">
              {stream ? "Camera and microphone ready." : "Waiting for camera and microphone permission..."}
            </p>
          </div>
          <textarea
            aria-label="Research notes"
            value={notes}
            onChange={(event) => onNotesChange(event.target.value)}
            placeholder="Optional notes. They are hidden once you start speaking."
            className="min-h-48 w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm"
          />
        </div>
      )}
      <Button onClick={onFinished} disabled={!canSpeak}>
        Start speaking now
      </Button>
    </div>
  );
}
