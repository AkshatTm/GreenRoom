import type { ReactNode } from "react";
import { cn } from "@/lib/format";

type EmptyStateProps = {
  message: string;
  action?: ReactNode;
  className?: string;
};

export function EmptyState({ message, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-4 rounded-panel border border-border bg-surface-1 px-6 py-12 text-center",
        className,
      )}
    >
      <p className="m-0 text-[16px] text-text-muted">{message}</p>
      {action}
    </div>
  );
}
