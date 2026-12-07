import type { RedFlagDef } from "@/lib/config";
import { cn } from "@/lib/format";

type RedFlagListProps = {
  flags: RedFlagDef[];
  checked: string[];
  autoValues?: Record<string, boolean | null>;
  revealed?: boolean;
  disabled?: boolean;
  onToggle: (flagId: string) => void;
};

export function RedFlagList({
  flags,
  checked,
  autoValues = {},
  revealed = false,
  disabled = false,
  onToggle,
}: RedFlagListProps) {
  if (flags.length === 0) return null;
  const checkedSet = new Set(checked);

  return (
    <div className="border-t border-border px-4 py-3">
      <div className="mb-2 text-[12px] font-medium text-text-muted">
        Red flags (tick if it happened at least once)
      </div>
      <div className="flex flex-col">
        {flags.map((flag) => {
          const isAuto = flag.auto !== null;
          const isChecked = isAuto
            ? revealed && autoValues[flag.id] === true
            : checkedSet.has(flag.id);
          const rowDisabled = disabled || isAuto;

          return (
            <label
              key={flag.id}
              className={cn(
                "flex min-h-10 items-start gap-2.5 rounded-control px-1.5 py-2 transition-colors duration-[var(--dur-fast)]",
                rowDisabled ? "cursor-default opacity-75" : "cursor-pointer hover:bg-surface-2",
              )}
            >
              <input
                type="checkbox"
                checked={isChecked}
                disabled={rowDisabled}
                onChange={() => {
                  if (!rowDisabled) onToggle(flag.id);
                }}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className={cn(
                  "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border text-[11px] font-semibold",
                  isChecked
                    ? "border-tally bg-tally/16 text-tally"
                    : "border-border-strong bg-surface-2 text-transparent",
                )}
              >
                ✓
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2 text-[14px] leading-snug text-text">
                  <span className="tabular-nums text-[12px] font-medium text-text-faint">
                    {flag.id}
                  </span>
                  <span>{flag.label}</span>
                  {isAuto && (
                    <span className="inline-flex h-5 items-center rounded-pill border border-border-strong bg-surface-3 px-2 text-[11px] font-medium text-text-muted">
                      Automatic
                    </span>
                  )}
                </span>
                {isAuto && !revealed && (
                  <span className="text-[12px] text-text-faint">
                    Set automatically from measured speaking time after results are revealed
                  </span>
                )}
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}
