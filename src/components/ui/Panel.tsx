import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/format";

type PanelProps = HTMLAttributes<HTMLDivElement> & {
  children: ReactNode;
  compact?: boolean;
};

export function Panel({ children, compact = false, className, ...rest }: PanelProps) {
  return (
    <div
      className={cn(
        "rounded-panel border border-border bg-surface-1",
        compact ? "p-4" : "p-6",
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}
