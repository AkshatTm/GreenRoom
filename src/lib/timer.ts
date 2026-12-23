export type CountdownPhase = "normal" | "amber" | "red";

export type CountdownState = {
  label: string;
  phase: CountdownPhase;
  isOvertime: boolean;
};

export type CapState = "ok" | "warning" | "capped";

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export function countdownState(
  elapsedSeconds: number,
  totalSeconds: number,
  amberSeconds: number,
): CountdownState {
  const remaining = totalSeconds - elapsedSeconds;
  if (remaining < 0) {
    return { label: `+${formatClock(-remaining)}`, phase: "red", isOvertime: true };
  }
  if (remaining === 0) {
    return { label: formatClock(0), phase: "red", isOvertime: false };
  }
  const phase: CountdownPhase = remaining <= amberSeconds ? "amber" : "normal";
  return { label: formatClock(remaining), phase, isOvertime: false };
}

export function capState(
  elapsedSeconds: number,
  capSeconds: number,
  warningSeconds: number,
): CapState {
  if (elapsedSeconds >= capSeconds) return "capped";
  if (elapsedSeconds >= capSeconds - warningSeconds) return "warning";
  return "ok";
}

export function elapsedTimerState(elapsedSeconds: number): CountdownState {
  return { label: formatClock(elapsedSeconds), phase: "normal", isOvertime: false };
}

export function effectiveRecordingCapSeconds(
  targetSeconds: number | null,
  defaultCapSeconds: number,
): number {
  if (targetSeconds === null || targetSeconds <= 0) {
    return 0;
  }
  return Math.max(defaultCapSeconds, targetSeconds + 300);
}
