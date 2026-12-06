"use client";

import { useEffect, useState } from "react";

export function useElapsedMs(intervalMs = 200): number {
  const [elapsedMs, setElapsedMs] = useState(0);
  useEffect(() => {
    const startedAt = performance.now();
    const timer = window.setInterval(() => setElapsedMs(performance.now() - startedAt), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return elapsedMs;
}
