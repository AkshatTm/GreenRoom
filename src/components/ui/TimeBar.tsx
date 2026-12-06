import { cn } from "@/lib/format";
import type { CountdownPhase } from "@/lib/timer";

type TimeBarProps = {
  elapsedSeconds: number;
  targetSeconds: number;
  phase: CountdownPhase;
  isOvertime?: boolean;
  className?: string;
};

const barColor: Record<CountdownPhase, string> = {
  normal: "bg-cue",
  amber: "bg-amber",
  red: "bg-tally",
};

export function TimeBar({
  elapsedSeconds,
  targetSeconds,
  phase,
  isOvertime = false,
  className,
}: TimeBarProps) {
  const ratio =
    isOvertime || targetSeconds <= 0
      ? 1
      : Math.max(0, Math.min(1, elapsedSeconds / targetSeconds));

  return (
    <div className={cn("h-1 w-full overflow-hidden bg-surface-3", className)}>
      <div
        className={cn(
          "h-full transition-[width,background-color] duration-[var(--dur-base)] ease-[var(--ease)]",
          barColor[phase],
        )}
        style={{ width: `${ratio * 100}%` }}
      />
    </div>
  );
}
