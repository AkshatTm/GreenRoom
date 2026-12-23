import { Check, Circle, CircleDot, Lock } from "lucide-react";
import { cn } from "@/lib/format";

export type StepperItem = {
  id: string;
  label: string;
  subtitle: string;
  state: "locked" | "current" | "done" | "available";
};

type StepperRailProps = {
  items: StepperItem[];
  onSelect: (id: string) => void;
};

export function StepperRail({ items, onSelect }: StepperRailProps) {
  return (
    <nav
      aria-label="Review passes"
      className="grid grid-cols-2 gap-1 sm:grid-cols-4"
    >
      {items.map((item) => {
        const locked = item.state === "locked";
        const current = item.state === "current";
        const Icon =
          item.state === "done" ? Check : locked ? Lock : current ? CircleDot : Circle;
        return (
          <button
            key={item.id}
            type="button"
            disabled={locked}
            aria-current={current ? "step" : undefined}
            onClick={() => {
              if (!locked) onSelect(item.id);
            }}
            className={cn(
              "flex min-h-12 min-w-0 items-center gap-2.5 rounded-control border-0 px-3 py-1.5 text-left transition-colors duration-[var(--dur-fast)]",
              current ? "bg-surface-2 text-text" : "bg-transparent",
              !current && !locked && "cursor-pointer text-text hover:bg-surface-1",
              locked && "cursor-not-allowed text-text-faint",
            )}
          >
            <Icon
              aria-hidden="true"
              size={16}
              strokeWidth={1.8}
              className={cn("shrink-0", item.state === "done" && "text-done")}
            />
            <span className="min-w-0">
              <span className="block truncate text-[14px] font-medium">{item.label}</span>
              <span className="tabular-nums block truncate text-[12px] text-text-muted">
                {item.state === "done" ? <span className="sr-only">Done, </span> : null}
                {item.subtitle}
              </span>
            </span>
          </button>
        );
      })}
    </nav>
  );
}
