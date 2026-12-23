import type { KeyboardEvent } from "react";
import { cn } from "@/lib/format";

type SegmentedRatingProps = {
  value: number | undefined;
  onChange: (value: number) => void;
  disabled?: boolean;
  label: string;
};

export const ratingOptions = [
  { value: 0, text: "Missing", activeClass: "bg-tally/16 border-tally" },
  { value: 1, text: "Partly", activeClass: "bg-amber/16 border-amber" },
  { value: 2, text: "Strong", activeClass: "bg-done/16 border-done" },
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
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      tabIndex={disabled ? -1 : 0}
      onKeyDown={handleKeyDown}
      className={cn(
        "grid w-full grid-cols-3 gap-1 rounded-control md:inline-flex md:w-auto md:items-center",
        disabled && "opacity-60",
      )}
    >
      {ratingOptions.map((option) => {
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
              "inline-flex h-10 items-center justify-center gap-1.5 rounded-control md:h-8 border px-2.5 text-[12px] font-medium transition-colors duration-[var(--dur-fast)] ease-[var(--ease)]",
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
