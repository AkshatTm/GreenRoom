"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { describeMediaError, stopStream, type MediaFailure } from "@/lib/media";

export function useMediaStream(enabled: boolean) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [failure, setFailure] = useState<MediaFailure | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const request = useCallback(async () => {
    setFailure(null);
    try {
      const granted = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = granted;
      setStream(granted);
    } catch (error) {
      setFailure(describeMediaError(error));
    }
  }, []);

  const release = useCallback(() => {
    stopStream(streamRef.current);
    streamRef.current = null;
    setStream(null);
  }, []);

  useEffect(() => {
    if (enabled && !streamRef.current) void request();
  }, [enabled, request]);

  useEffect(() => () => stopStream(streamRef.current), []);

  return { stream, failure, request, release };
}
