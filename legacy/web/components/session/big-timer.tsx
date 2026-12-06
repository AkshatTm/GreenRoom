import { cn } from "@/lib/cn";
import type { CountdownPhase } from "@/lib/timer";

const phaseClasses: Record<CountdownPhase, string> = {
  normal: "text-slate-100",
  amber: "text-amber-400",
  red: "text-red-500",
};

export function BigTimer({ label, phase }: { label: string; phase: CountdownPhase }) {
  return (
    <div
      data-testid="big-timer"
      data-phase={phase}
      className={cn("text-center font-mono text-8xl font-bold tabular-nums", phaseClasses[phase])}
    >
      {label}
    </div>
  );
}
