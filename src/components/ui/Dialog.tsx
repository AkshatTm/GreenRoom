import { useEffect, type ReactNode } from "react";
import { Panel } from "./Panel";

type DialogProps = {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  actions?: ReactNode;
};

export function Dialog({ open, title, onClose, children, actions }: DialogProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 transition-opacity duration-[var(--dur-base)] ease-[var(--ease)]"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <Panel className="w-full max-w-[440px]">
        <h2 id="dialog-title" className="m-0 text-[20px] font-semibold text-text">
          {title}
        </h2>
        <div className="mt-3 text-[14px] text-text-muted">{children}</div>
        {actions && (
          <div className="mt-6 flex items-center justify-end gap-2">{actions}</div>
        )}
      </Panel>
    </div>
  );
}
