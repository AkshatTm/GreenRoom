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

  return (
    <div
      className={cn(
        "rounded-panel border border-border bg-surface-1 px-4 py-3.5",
        className,
      )}
    >
      <div className="text-[12px] font-medium text-text-muted">{label}</div>
      {loading ? (
        <div className="mt-2 h-8 w-24 rounded-control bg-surface-2" />
      ) : (
        <div className="mt-1 flex flex-wrap items-baseline gap-1.5">
          <span className="tabular-nums text-[28px] font-semibold leading-tight text-text">
            {value}
          </span>
          {unit && <span className="text-[14px] text-text-muted">{unit}</span>}
          {delta && (
            <span className={cn("tabular-nums ml-1 text-[12px] font-medium", deltaClass)}>
              {delta.direction === "up" ? "↑" : "↓"} {delta.text}
            </span>
          )}
        </div>
      )}
      {!loading && detail && (
        <div className="tabular-nums mt-1 text-[12px] text-text-muted">{detail}</div>
      )}
    </div>
  );
}
