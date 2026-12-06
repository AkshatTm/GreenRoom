import { cn } from "@/lib/format";

type ToastProps = {
  message: string | null;
  className?: string;
};

export function Toast({ message, className }: ToastProps) {
  if (!message) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "fixed right-6 bottom-6 z-50 rounded-control border border-border-strong bg-surface-3 px-4 py-2.5 text-[14px] text-text transition-opacity duration-[var(--dur-base)] ease-[var(--ease)]",
        className,
      )}
    >
      {message}
    </div>
  );
}
