import { cn } from "@/lib/format";

type LevelMeterProps = {
  dbfs: number;
  label?: string;
  className?: string;
};

const segmentCount = 20;

function segmentDbThreshold(index: number): number {
  return -60 + ((index + 1) / segmentCount) * 60;
}

function segmentColorClass(thresholdDb: number): string {
  if (thresholdDb <= -40) return "bg-text-faint";
  if (thresholdDb <= -12) return "bg-done";
  if (thresholdDb <= -3) return "bg-amber";
  return "bg-tally";
}

export function LevelMeter({ dbfs, label = "Mic level", className }: LevelMeterProps) {
  const clamped = Number.isFinite(dbfs) ? Math.max(-60, Math.min(0, dbfs)) : -60;

  return (
    <div className={cn("inline-flex items-center gap-3", className)}>
      <span className="text-[12px] font-medium text-text-muted">{label}</span>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={-60}
        aria-valuemax={0}
        aria-valuenow={Math.round(clamped)}
        className="flex h-2 w-[120px] items-center gap-[2px]"
      >
        {Array.from({ length: segmentCount }, (_, idx) => {
          const threshold = segmentDbThreshold(idx);
          const lit = clamped >= threshold - 3;
          return (
            <span
              key={idx}
              className={cn(
                "h-full flex-1 rounded-[1px] transition-colors duration-[var(--dur-fast)]",
                lit ? segmentColorClass(threshold) : "bg-surface-3",
              )}
            />
          );
        })}
      </div>
    </div>
  );
}
