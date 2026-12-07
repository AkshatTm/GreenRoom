import { cn } from "@/lib/format";

export type ToastAction = {
  label: string;
  onClick: () => void;
};

type ToastProps = {
  message: string | null;
  action?: ToastAction | null;
  className?: string;
};

export function Toast({ message, action, className }: ToastProps) {
  if (!message) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "fixed right-6 bottom-6 z-50 flex items-center gap-3 rounded-control border border-border-strong bg-surface-3 px-4 py-2.5 text-[14px] text-text transition-opacity duration-[var(--dur-base)] ease-[var(--ease)]",
        className,
      )}
    >
      <span>{message}</span>
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="cursor-pointer border-0 bg-transparent p-0 text-[13px] font-medium text-cue hover:text-cue-strong"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
