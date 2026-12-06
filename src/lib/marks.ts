import { formatClock } from "./timer";

export type MarkKind = "intro" | "conclusion";

export type Marks = { introMs: number | null; conclusionMs: number | null };

export const emptyMarks: Marks = { introMs: null, conclusionMs: null };

export function markKindForKey(key: string): MarkKind | null {
  const lowered = key.toLowerCase();
  if (lowered === "i") return "intro";
  if (lowered === "c") return "conclusion";
  return null;
}

export function applyMark(marks: Marks, kind: MarkKind, elapsedMs: number): Marks {
  const roundedMs = Math.max(0, Math.round(elapsedMs));
  if (kind === "intro") return { ...marks, introMs: roundedMs };
  return { ...marks, conclusionMs: roundedMs };
}

export function areMarksValid(marks: Marks): boolean {
  if (marks.introMs !== null && marks.conclusionMs !== null) {
    return marks.conclusionMs >= marks.introMs;
  }
  return true;
}

export function describeMarks(marks: Marks): string[] {
  const lines: string[] = [];
  if (marks.introMs !== null) {
    lines.push(`Intro ended at ${formatClock(marks.introMs / 1000)}`);
  }
  if (marks.conclusionMs !== null) {
    lines.push(`Conclusion started at ${formatClock(marks.conclusionMs / 1000)}`);
  }
  return lines;
}
