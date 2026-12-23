import type { ReactNode } from "react";
import { cn } from "@/lib/format";

type KbdProps = {
  children: ReactNode;
  tone?: "default" | "onPrimary";
  className?: string;
};

export function Kbd({ children, tone = "default", className }: KbdProps) {
  return (
    <kbd
      className={cn(
        "hidden md:inline-flex h-5 min-w-5 items-center justify-center rounded-[6px] border px-1.5 font-sans text-[12px] font-medium leading-none",
        tone === "onPrimary"
          ? "border-cue-ink/30 bg-cue-ink/15 text-cue-ink"
          : "border-border-strong bg-surface-3 text-text",
        className,
      )}
    >
      {children}
    </kbd>
  );
}
