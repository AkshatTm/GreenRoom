import { cn } from "@/lib/format";
import type { CountdownPhase } from "@/lib/timer";

type TimerDisplayProps = {
  label: string;
  phase: CountdownPhase;
  size: "research" | "speak";
  className?: string;
};

const phaseColor: Record<CountdownPhase, string> = {
  normal: "text-text",
  amber: "text-amber",
  red: "text-tally",
};

export function TimerDisplay({ label, phase, size, className }: TimerDisplayProps) {
  return (
    <div
      className={cn(
        "tabular-nums font-semibold leading-none tracking-[-0.04em] select-none",
        size === "speak" ? "text-[88px] md:text-[128px]" : "text-[96px]",
        phaseColor[phase],
        className,
      )}
    >
      {label}
    </div>
  );
}
