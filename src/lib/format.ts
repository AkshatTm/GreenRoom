import { formatClock } from "./timer";

export function formatDurationMs(durationMs: number | null | undefined): string {
  if (durationMs === null || durationMs === undefined || !Number.isFinite(durationMs)) {
    return "n/a";
  }
  return formatClock(Math.round(durationMs / 1000));
}

export function formatDurationSeconds(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
    return "n/a";
  }
  return formatClock(Math.round(seconds));
}

export function formatOneDecimal(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "n/a";
  }
  return value.toFixed(1);
}

export function formatStatusLabel(status: string): string {
  switch (status) {
    case "recorded":
      return "Recorded";
    case "processing":
      return "Processing";
    case "processed":
      return "Ready to review";
    case "reviewed":
      return "Reviewed";
    case "exported":
      return "Exported";
    case "error":
      return "Failed";
    default:
      return status;
  }
}

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export function errorMessage(error: unknown, fallback: string): string {
  return error && typeof error === "object" && "message" in error ? String(error.message) : fallback;
}
