import { formatClock } from "./timer";

export type ByteRange = { start: number; end: number };

export function parseByteRange(header: string | null, size: number): ByteRange | null | "invalid" {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (match[1] === "" && match[2] === "")) return "invalid";
  if (match[1] === "") {
    const suffixLength = Number(match[2]);
    if (suffixLength === 0) return "invalid";
    return { start: Math.max(0, size - suffixLength), end: size - 1 };
  }
  const start = Number(match[1]);
  const end = match[2] === "" ? size - 1 : Math.min(Number(match[2]), size - 1);
  if (start >= size || start > end) return "invalid";
  return { start, end };
}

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

/** Backend errors arrive as plain `{ code, message }` objects, not Error instances. */
export function errorMessage(error: unknown, fallback: string): string {
  return error && typeof error === "object" && "message" in error ? String(error.message) : fallback;
}
