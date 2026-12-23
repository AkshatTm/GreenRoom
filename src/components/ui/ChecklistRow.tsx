import { ChevronDown, CircleAlert } from "lucide-react";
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
        "flex scroll-mt-14 flex-col gap-2 px-4 py-3 transition-colors duration-[var(--dur-fast)]",
        focused && "bg-surface-2",
      )}
    >
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onFocus?.();
          onToggleExpand?.();
        }}
        aria-expanded={expanded}
        className="flex min-h-10 w-full cursor-pointer items-start gap-2.5 rounded-control border-0 bg-transparent p-0 text-left md:min-h-0"
      >
        <span className="tabular-nums w-7 shrink-0 pt-0.5 text-[12px] font-medium text-text-faint">
          {id}
        </span>
        <span className="min-w-0 flex-1 text-[14px] leading-snug break-words text-text">
          {label}
          {isFocusTarget && (
            <span className="ml-2 text-[12px] font-medium whitespace-nowrap text-text-muted">
              Today's focus
            </span>
          )}
        </span>
        <ChevronDown
          aria-hidden="true"
          size={16}
          strokeWidth={1.8}
          className={cn(
            "mt-0.5 shrink-0 text-text-faint transition-transform duration-[var(--dur-fast)]",
            expanded && "rotate-180",
          )}
        />
      </button>

      {expanded && (check || anchor0 || anchor2) && (
        <div className="flex flex-col gap-1.5 pl-[38px] text-[13px] leading-relaxed text-text-muted">
          {check && <div>{check}</div>}
          {anchor0 && (
            <div>
              <span className="font-medium text-tally">0 Missing:</span> {anchor0}
            </div>
          )}
          {anchor2 && (
            <div>
              <span className="font-medium text-done">2 Strong:</span> {anchor2}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 md:pl-[38px]">
        <SegmentedRating value={value} onChange={onChange} disabled={disabled} label={label} />
        {unratedError && (
          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-tally">
            <CircleAlert aria-hidden="true" size={16} strokeWidth={1.8} />
            Rate this
          </span>
        )}
      </div>
    </div>
  );
}
