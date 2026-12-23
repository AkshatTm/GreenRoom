import { ArrowDown, ArrowUp } from "lucide-react";
import { cn } from "@/lib/format";

type MetricTileProps = {
  label: string;
  value: string;
  unit?: string;
  delta?: {
    direction: "up" | "down";
    text: string;
    lowerIsBetter?: boolean;
  } | null;
  detail?: string;
  loading?: boolean;
  className?: string;
};

export function MetricTile({
  label,
  value,
  unit,
  delta,
  detail,
  loading = false,
  className,
}: MetricTileProps) {
  let deltaClass = "text-text-muted";
  if (delta) {
    const isGood = delta.lowerIsBetter
      ? delta.direction === "down"
      : delta.direction === "up";
    deltaClass = isGood ? "text-done" : "text-amber";
  }
  const DeltaIcon = delta?.direction === "up" ? ArrowUp : ArrowDown;

  return (
    <div className={cn("min-w-0 py-1", className)}>
      <div className="text-[13px] text-text-muted">{label}</div>
      {loading ? (
        <div className="mt-2 h-7 w-20 max-w-full rounded-control bg-surface-2" />
      ) : (
        <div className="mt-1 flex flex-wrap items-baseline gap-1.5">
          <span className="tabular-nums text-[24px] leading-tight font-semibold tracking-[-0.02em] text-text">
            {value}
          </span>
          {unit && <span className="text-[14px] text-text-muted">{unit}</span>}
          {delta && (
            <span
              className={cn(
                "tabular-nums ml-1 inline-flex items-center gap-0.5 text-[12px] font-medium",
                deltaClass,
              )}
            >
              <DeltaIcon
                aria-hidden="true"
                size={16}
                strokeWidth={1.8}
                className="self-center"
              />
              <span className="sr-only">{delta.direction}</span>
              {delta.text}
            </span>
          )}
        </div>
      )}
      {!loading && detail && (
        <div className="tabular-nums mt-0.5 text-[13px] text-text-muted">
          {detail}
        </div>
      )}
    </div>
  );
}
