import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/format";
import { Kbd } from "./Kbd";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  kbd?: string;
  children: ReactNode;
};

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "bg-cue text-cue-ink border border-transparent font-medium hover:bg-cue-strong disabled:hover:bg-cue",
  secondary:
    "bg-surface-2 text-text border border-border font-medium hover:bg-surface-3 hover:border-border-strong disabled:hover:bg-surface-2 disabled:hover:border-border",
  ghost:
    "bg-transparent text-text-muted border border-transparent font-medium hover:bg-surface-2 hover:text-text disabled:hover:bg-transparent disabled:hover:text-text-muted",
  danger:
    "bg-transparent text-tally border border-tally font-medium hover:bg-hl-sound disabled:hover:bg-transparent",
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-[14px]",
  md: "h-10 px-4 text-[14px]",
};

export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  kbd,
  disabled,
  className,
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  const isDisabled = disabled || loading;

  return (
    <button
      type={type}
      disabled={isDisabled}
      className={cn(
        "relative inline-flex items-center justify-center gap-2 rounded-control whitespace-nowrap select-none",
        "transition-[background-color,border-color,color,transform] duration-[var(--dur-fast)] ease-[var(--ease)]",
        "active:scale-[0.98] disabled:active:scale-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer",
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...rest}
    >
      <span className={cn("inline-flex items-center gap-2", loading && "opacity-0")}>
        <span>{children}</span>
        {kbd && (
          <Kbd
            className={
              variant === "primary"
                ? "border-cue-ink/25 bg-cue-ink/15 text-cue-ink"
                : undefined
            }
          >
            {kbd}
          </Kbd>
        )}
      </span>
      {loading && (
        <span
          aria-hidden="true"
          className="spinner-ring absolute h-4 w-4 rounded-pill border-2 border-current border-t-transparent"
        />
      )}
    </button>
  );
}
