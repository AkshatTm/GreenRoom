"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { isTypingTarget } from "@/lib/media";
import { playerModeFor } from "@/lib/review-flow";
import type { PassId } from "@/lib/config";
import { formatClock } from "@/lib/timer";

type ReviewPlayerProps = {
  src: string;
  pass: PassId;
  fallbackDurationMs: number;
  speeds: number[];
  seekStepSeconds: number;
};

const passLabels: Record<PassId, string> = {
  audio: "Audio only",
  video: "Video only",
  both: "Audio and video",
};

export function ReviewPlayer({ src, pass, fallbackDurationMs, speeds, seekStepSeconds }: ReviewPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [currentSeconds, setCurrentSeconds] = useState(0);
  const [videoDuration, setVideoDuration] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const mode = playerModeFor(pass);
  const durationSeconds = videoDuration ?? fallbackDurationMs / 1000;

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = mode.videoMuted;
  }, [mode.videoMuted]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = speed;
  }, [speed]);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play();
    else video.pause();
  }, []);

  const seekBy = useCallback(
    (deltaSeconds: number) => {
      const video = videoRef.current;
      if (!video) return;
      const limit = Number.isFinite(video.duration) ? video.duration : durationSeconds;
      video.currentTime = Math.min(Math.max(0, video.currentTime + deltaSeconds), limit);
    },
    [durationSeconds],
  );

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (isTypingTarget(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === " ") {
        event.preventDefault();
        togglePlay();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        seekBy(-seekStepSeconds);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        seekBy(seekStepSeconds);
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [togglePlay, seekBy, seekStepSeconds]);

  function handleSeekInput(value: number) {
    if (videoRef.current) videoRef.current.currentTime = value;
  }

  return (
    <div className="space-y-3" data-testid="review-player" data-pass={pass}>
      <div className="relative aspect-video overflow-hidden rounded-lg bg-black">
        <video
          ref={videoRef}
          src={src}
          playsInline
          preload="auto"
          data-testid="review-video"
          className={cn("h-full w-full object-cover", mode.videoHidden && "invisible")}
          onTimeUpdate={(event) => setCurrentSeconds(event.currentTarget.currentTime)}
          onLoadedMetadata={(event) => {
            const value = event.currentTarget.duration;
            setVideoDuration(Number.isFinite(value) ? value : null);
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
        />
        {mode.videoHidden ? (
          <div
            data-testid="audio-only-overlay"
            className="absolute inset-0 flex items-center justify-center bg-black text-slate-500"
          >
            Audio only. Listen without watching.
          </div>
        ) : null}
      </div>
      <input
        type="range"
        aria-label="Seek"
        min={0}
        max={Math.max(1, durationSeconds)}
        step={0.1}
        value={Math.min(currentSeconds, Math.max(1, durationSeconds))}
        onChange={(event) => handleSeekInput(Number(event.target.value))}
        className="w-full"
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={togglePlay} onMouseDown={(event) => event.preventDefault()}>
          {playing ? "Pause" : "Play"}
        </Button>
        <span className="font-mono text-sm tabular-nums text-slate-300">
          {formatClock(currentSeconds)} / {formatClock(durationSeconds)}
        </span>
        <div className="ml-auto flex gap-1" role="group" aria-label="Playback speed">
          {speeds.map((option) => (
            <Button
              key={option}
              variant={option === speed ? "primary" : "secondary"}
              className="px-3 py-1"
              aria-pressed={option === speed}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setSpeed(option)}
            >
              {option}×
            </Button>
          ))}
        </div>
      </div>
      <p className="text-xs text-slate-500">{passLabels[pass]}. Space play/pause, ←/→ seek {seekStepSeconds}s.</p>
    </div>
  );
}
