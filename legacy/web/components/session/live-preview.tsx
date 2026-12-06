"use client";

import { useEffect, useRef } from "react";

export function LivePreview({ stream, className }: { stream: MediaStream | null; className?: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = stream;
  }, [stream]);
  return (
    <video
      ref={videoRef}
      autoPlay
      muted
      playsInline
      className={className ?? "aspect-video w-full rounded-lg bg-black object-cover [transform:scaleX(-1)]"}
    />
  );
}
