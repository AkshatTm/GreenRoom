import type { ReactNode } from "react";
import { cn } from "@/lib/format";

type FilterChipProps = {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
};

export function FilterChip({ selected, onClick, children }: FilterChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "tabular-nums h-10 shrink-0 cursor-pointer rounded-pill border px-4 text-[13px] font-medium transition-colors duration-[var(--dur-fast)] md:h-9",
        selected
          ? "border-cue bg-cue text-cue-ink"
          : "border-border bg-transparent text-text-muted hover:border-border-strong hover:text-text",
      )}
    >
      {children}
    </button>
  );
}
