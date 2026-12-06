import { cn } from "@/lib/format";
import { SegmentedRating } from "./SegmentedRating";

type ChecklistRowProps = {
  id: string;
  label: string;
  value: number | undefined;
  focused?: boolean;
  unratedError?: boolean;
  disabled?: boolean;
  onFocus?: () => void;
  onChange: (value: number) => void;
};

export function ChecklistRow({
  id,
  label,
  value,
  focused = false,
  unratedError = false,
  disabled = false,
  onFocus,
  onChange,
}: ChecklistRowProps) {
  return (
    <div
      data-item-id={id}
      onClick={onFocus}
      onFocus={onFocus}
      className={cn(
        "relative flex min-h-12 flex-col items-start gap-2 border-b border-border px-4 py-2.5 transition-colors duration-[var(--dur-fast)] xl:flex-row xl:items-center xl:justify-between xl:gap-3",
        focused && "bg-surface-2",
        unratedError && "bg-surface-2",
      )}
    >
      {(focused || unratedError) && (
        <span
          aria-hidden="true"
          className={cn(
            "absolute inset-y-0 left-0 w-[2px]",
            unratedError ? "bg-tally" : "bg-cue",
          )}
        />
      )}
      <div className="min-w-0 flex-1 pr-2">
        <div className="text-[14px] text-text">{label}</div>
        {unratedError && (
          <div className="mt-0.5 text-[12px] font-medium text-tally">Rate this</div>
        )}
      </div>
      <SegmentedRating value={value} onChange={onChange} disabled={disabled} label={label} />
    </div>
  );
}
