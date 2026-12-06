import type { KeyboardEvent } from "react";
import { cn } from "@/lib/format";

type SegmentedRatingProps = {
  value: number | undefined;
  onChange: (value: number) => void;
  disabled?: boolean;
  label: string;
};

const options = [
  { value: 0, text: "Never", activeClass: "bg-done/16 border-done" },
  { value: 1, text: "Sometimes", activeClass: "bg-amber/16 border-amber" },
  { value: 2, text: "Often", activeClass: "bg-tally/16 border-tally" },
] as const;

export function SegmentedRating({
  value,
  onChange,
  disabled = false,
  label,
}: SegmentedRatingProps) {
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (event.key === "0") {
      event.preventDefault();
      onChange(0);
      return;
    }
    if (event.key === "1") {
      event.preventDefault();
      onChange(1);
      return;
    }
    if (event.key === "2") {
      event.preventDefault();
      onChange(2);
      return;
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      const next = value === undefined ? 0 : Math.min(2, value + 1);
      onChange(next);
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      const prev = value === undefined ? 0 : Math.max(0, value - 1);
      onChange(prev);
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      tabIndex={disabled ? -1 : 0}
      onKeyDown={handleKeyDown}
      className={cn(
        "inline-flex items-center gap-1 rounded-control",
        disabled && "opacity-60",
      )}
    >
      {options.map((option) => {
        const selected = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={-1}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              "inline-flex h-7 items-center gap-1.5 rounded-control border px-2.5 text-[12px] font-medium transition-colors duration-[var(--dur-fast)] ease-[var(--ease)]",
              selected
                ? cn("text-text", option.activeClass)
                : "border-border bg-surface-2 text-text-muted hover:bg-surface-3 hover:text-text",
              disabled ? "cursor-not-allowed" : "cursor-pointer",
            )}
          >
            <span>{option.text}</span>
            <span className="tabular-nums text-[11px] text-text-faint">{option.value}</span>
          </button>
        );
      })}
    </div>
  );
}
