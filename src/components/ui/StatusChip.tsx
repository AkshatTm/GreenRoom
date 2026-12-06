import { cn } from "@/lib/format";
import type { JobState } from "@/api/types";

type StatusChipProps = {
  state: JobState;
  progress?: number | null;
  etaSeconds?: number | null;
  onRetry?: () => void;
};

export function StatusChip({ state, progress, etaSeconds, onRetry }: StatusChipProps) {
  if (state === "error") {
    return (
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-pill border border-tally bg-hl-sound px-2.5 text-[12px] font-medium text-tally transition-colors duration-[var(--dur-fast)] hover:bg-tally/25"
      >
        <span>Failed — Retry</span>
      </button>
    );
  }

  let label = "Queued";
  let tone = "border-border bg-surface-2 text-text-faint";

  if (state === "transcribing") {
    const pct =
      progress !== null && progress !== undefined
        ? Math.max(0, Math.min(99, Math.round(progress * 100)))
        : null;
    if (etaSeconds !== null && etaSeconds !== undefined && etaSeconds > 0) {
      label = `Transcribing… about ${Math.ceil(etaSeconds)} s left`;
    } else if (pct !== null) {
      label = `Transcribing ${pct}%`;
    } else {
      label = "Transcribing…";
    }
    tone = "border-cue/40 bg-cue/12 text-cue";
  } else if (state === "computing") {
    label = "Computing";
    tone = "border-cue/40 bg-cue/12 text-cue";
  } else if (state === "done") {
    label = "Ready";
    tone = "border-done/40 bg-done/12 text-done";
  }

  return (
    <span
      className={cn(
        "tabular-nums inline-flex h-6 items-center rounded-pill border px-2.5 text-[12px] font-medium",
        tone,
      )}
    >
      {label}
    </span>
  );
}
