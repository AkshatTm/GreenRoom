import { Check } from "lucide-react";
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
    <div className="px-4 pt-6 pb-2">
      <h3 className="m-0 text-[14px] font-semibold text-text">Red flags</h3>
      <div className="mt-0.5 mb-2 text-[12px] text-text-muted">Tick if it happened at least once</div>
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
                "relative flex min-h-10 items-start gap-2.5 rounded-control px-1.5 py-2 transition-colors duration-[var(--dur-fast)]",
                rowDisabled ? "cursor-default" : "cursor-pointer hover:bg-surface-2",
              )}
            >
              <input
                type="checkbox"
                checked={isChecked}
                disabled={rowDisabled}
                onChange={() => {
                  if (!rowDisabled) onToggle(flag.id);
                }}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className={cn(
                  "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border peer-focus-visible:shadow-[var(--focus-ring)]",
                  isChecked
                    ? "border-tally bg-tally/16 text-tally"
                    : "border-border-strong bg-surface-2 text-transparent",
                )}
              >
                <Check size={12} strokeWidth={3} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2 text-[14px] leading-snug text-text">
                  <span className="tabular-nums text-[12px] font-medium text-text-faint">
                    {flag.id}
                  </span>
                  <span>{flag.label}</span>
                  {isAuto && (
                    <span className="text-[12px] text-text-muted">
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
