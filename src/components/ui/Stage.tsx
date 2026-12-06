import type { ReactNode } from "react";
import { cn } from "@/lib/format";

type StageProps = {
  children: ReactNode;
  live?: boolean;
  className?: string;
};

export function Stage({ children, live = false, className }: StageProps) {
  return (
    <div
      className={cn(
        "stage-border-transition relative overflow-hidden rounded-stage bg-black",
        live ? "border-2 border-tally" : "border border-border",
        className,
      )}
    >
      {children}
    </div>
  );
}
