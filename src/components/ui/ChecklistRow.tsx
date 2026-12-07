import { cn } from "@/lib/format";
import { SegmentedRating } from "./SegmentedRating";

type ChecklistRowProps = {
  id: string;
  label: string;
  check?: string;
  anchor0?: string;
  anchor2?: string;
  value: number | undefined;
  focused?: boolean;
  expanded?: boolean;
  isFocusTarget?: boolean;
  unratedError?: boolean;
  disabled?: boolean;
  onFocus?: () => void;
  onToggleExpand?: () => void;
  onChange: (value: number) => void;
};

export function ChecklistRow({
  id,
  label,
  check,
  anchor0,
  anchor2,
  value,
  focused = false,
  expanded = false,
  isFocusTarget = false,
  unratedError = false,
  disabled = false,
  onFocus,
  onToggleExpand,
  onChange,
}: ChecklistRowProps) {
  return (
    <div
      data-item-id={id}
      onClick={onFocus}
      onFocus={onFocus}
      className={cn(
        "relative flex flex-col border-b border-border px-4 py-2.5 transition-colors duration-[var(--dur-fast)]",
        (focused || unratedError) && "bg-surface-2",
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
      <div className="flex min-h-[28px] flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1 pr-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="tabular-nums shrink-0 text-[12px] font-medium text-text-faint">
              {id}
            </span>
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onFocus?.();
                onToggleExpand?.();
              }}
              aria-expanded={expanded}
              className="cursor-pointer bg-transparent p-0 text-left text-[14px] font-normal text-text hover:text-cue"
            >
              {label}
            </button>
            {isFocusTarget && (
              <span className="inline-flex h-5 items-center rounded-pill border border-cue/60 bg-cue/16 px-2 text-[11px] font-medium text-cue">
                Focus
              </span>
            )}
          </div>
          {unratedError && (
            <div className="mt-0.5 text-[12px] font-medium text-tally">Rate this</div>
          )}
        </div>
        <SegmentedRating value={value} onChange={onChange} disabled={disabled} label={label} />
      </div>

      {expanded && (check || anchor0 || anchor2) && (
        <div className="mt-2.5 flex flex-col gap-1.5 rounded-control border border-border bg-bg px-3 py-2.5 text-[13px] leading-relaxed">
          {check && <div className="text-text-muted">{check}</div>}
          {anchor0 && (
            <div className="text-text">
              <span className="font-medium text-tally">0 Missing:</span>{" "}
              <span className="text-text-muted">{anchor0}</span>
            </div>
          )}
          {anchor2 && (
            <div className="text-text">
              <span className="font-medium text-done">2 Strong:</span>{" "}
              <span className="text-text-muted">{anchor2}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
