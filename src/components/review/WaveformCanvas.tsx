import { useEffect, useRef, useState } from "react";

type WaveformCanvasProps = {
  peaks: Array<[number, number]>;
  currentTime: number;
  duration: number;
  onSeek: (seconds: number) => void;
};

export function WaveformCanvas({
  peaks,
  currentTime,
  duration,
  onSeek,
}: WaveformCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [size, setSize] = useState("");

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() =>
      setSize(`${canvas.clientWidth}x${canvas.clientHeight}`),
    );
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [peaks.length]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const width = canvas.clientWidth || 640;
    const height = canvas.clientHeight || 220;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const styles = getComputedStyle(document.documentElement);
    const mutedColor = styles.getPropertyValue("--text-muted").trim();
    const cueColor = styles.getPropertyValue("--cue").trim();
    const textColor = styles.getPropertyValue("--text").trim();
    const bgColor = styles.getPropertyValue("--bg").trim();

    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, width, height);

    const progress = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
    const playheadX = progress * width;
    const midY = height / 2;
    const maxAmp = height * 0.42;
    const count = peaks.length;

    if (count > 0) {
      const bars = Math.min(count, Math.max(80, Math.floor(width / 2)));
      const step = count / bars;
      const barWidth = width / bars;
      for (let i = 0; i < bars; i += 1) {
        const startIdx = Math.floor(i * step);
        const endIdx = Math.min(count, Math.max(startIdx + 1, Math.floor((i + 1) * step)));
        let minVal = 0;
        let maxVal = 0;
        for (let j = startIdx; j < endIdx; j += 1) {
          const [lo, hi] = peaks[j];
          if (lo < minVal) minVal = lo;
          if (hi > maxVal) maxVal = hi;
        }
        const x = i * barWidth;
        const topY = midY - Math.abs(maxVal) * maxAmp;
        const bottomY = midY + Math.abs(minVal) * maxAmp;
        const barH = Math.max(2, bottomY - topY);
        ctx.fillStyle = x <= playheadX ? cueColor : mutedColor;
        ctx.fillRect(x, topY, Math.max(1, barWidth - 1), barH);
      }
    }

    ctx.fillStyle = textColor;
    ctx.fillRect(Math.max(0, Math.min(width - 1, playheadX)), 0, 1, height);
  }, [peaks, currentTime, duration, size]);

  if (peaks.length === 0) {
    return (
      <div className="flex min-h-0 w-full flex-1 items-center justify-center text-[14px] text-text-muted">
        Waveform not ready
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      onClick={(event) => {
        if (duration <= 0) return;
        const rect = event.currentTarget.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
        onSeek(ratio * duration);
      }}
      aria-hidden="true"
      className="block min-h-0 w-full flex-1 cursor-pointer"
    />
  );
}
