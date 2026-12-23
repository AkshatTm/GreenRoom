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
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 bottom-20 z-[60] flex justify-center md:right-6 md:bottom-6 md:left-auto"
    >
      {message && (
        <div
          className={cn(
            "pointer-events-auto flex max-w-[440px] items-center gap-4 rounded-control border border-border-strong bg-surface-3 px-4 py-2.5 text-[14px] text-text",
            className,
          )}
        >
          <span className="min-w-0 break-words">{message}</span>
          {action && (
            <button
              type="button"
              onClick={action.onClick}
              className="min-h-10 shrink-0 cursor-pointer border-0 bg-transparent p-0 text-[13px] font-semibold text-cue underline underline-offset-4 hover:text-cue-strong md:min-h-0"
            >
              {action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
