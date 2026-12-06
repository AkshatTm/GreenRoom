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
    <nav aria-label="Review passes" className="flex flex-col gap-1">
      {items.map((item) => {
        const locked = item.state === "locked";
        const current = item.state === "current";
        return (
          <button
            key={item.id}
            type="button"
            disabled={locked}
            onClick={() => {
              if (!locked) onSelect(item.id);
            }}
            className={cn(
              "relative flex w-full items-center gap-3 rounded-control px-3 py-2.5 text-left transition-colors duration-[var(--dur-fast)]",
              current && "bg-surface-3 text-text",
              !current && !locked && "text-text hover:bg-surface-2 cursor-pointer",
              locked && "opacity-40 cursor-not-allowed text-text-muted",
            )}
          >
            {current && (
              <span
                aria-hidden="true"
                className="absolute inset-y-1.5 left-0 w-[2px] rounded-pill bg-cue"
              />
            )}
            <span className="flex h-5 w-5 shrink-0 items-center justify-center">
              {item.state === "done" && (
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  fill="none"
                  className="text-done"
                  aria-hidden="true"
                >
                  <path
                    d="M3.5 8.5L6.5 11.5L12.5 4.5"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
              {item.state === "current" && (
                <span className="h-2.5 w-2.5 rounded-pill bg-cue" aria-hidden="true" />
              )}
              {item.state === "available" && (
                <span
                  className="h-2.5 w-2.5 rounded-pill border border-text-muted"
                  aria-hidden="true"
                />
              )}
              {item.state === "locked" && (
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 16 16"
                  fill="none"
                  className="text-text-faint"
                  aria-hidden="true"
                >
                  <rect
                    x="3.5"
                    y="7"
                    width="9"
                    height="6.5"
                    rx="1.5"
                    stroke="currentColor"
                    strokeWidth="1.4"
                  />
                  <path
                    d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                  />
                </svg>
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-medium">{item.label}</span>
              <span className="tabular-nums block text-[12px] text-text-muted">
                {item.subtitle}
              </span>
            </span>
          </button>
        );
      })}
    </nav>
  );
}
