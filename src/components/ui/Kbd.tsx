import type { ReactNode } from "react";
import { cn } from "@/lib/format";

type KbdProps = {
  children: ReactNode;
  className?: string;
};

export function Kbd({ children, className }: KbdProps) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-[4px] border border-border-strong bg-surface-3 px-1.5 font-sans text-[12px] font-medium leading-none text-text",
        className,
      )}
    >
      {children}
    </kbd>
  );
}
