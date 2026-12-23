import { useEffect, useId, useRef, type ReactNode } from "react";
import { Panel } from "./Panel";

type DialogProps = {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  actions?: ReactNode;
};

const focusableSelector =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const openStack: HTMLElement[] = [];

export function Dialog({
  open,
  title,
  onClose,
  children,
  actions,
}: DialogProps) {
  const titleId = useId();
  const bodyId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const panel = panelRef.current;
    if (!open || !panel) return;
    const opener = document.activeElement as HTMLElement | null;
    openStack.push(panel);
    (
      actionsRef.current?.querySelector<HTMLElement>(focusableSelector) ?? panel
    ).focus();

    const handleKey = (event: KeyboardEvent) => {
      if (openStack[openStack.length - 1] !== panel) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = Array.from(
        panel.querySelectorAll<HTMLElement>(focusableSelector),
      );
      const first = items[0];
      const last = items[items.length - 1];
      const current = document.activeElement;
      const outside = !panel.contains(current) || current === panel;
      if (!first) {
        event.preventDefault();
        panel.focus();
      } else if (event.shiftKey && (outside || current === first)) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (current === last || !panel.contains(current))
      ) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", handleKey, true);
    return () => {
      window.removeEventListener("keydown", handleKey, true);
      openStack.splice(openStack.indexOf(panel), 1);
      if (opener?.isConnected) opener.focus();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== "?") event.stopPropagation();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="flex max-h-full w-full max-w-[440px] outline-none"
      >
        <Panel className="flex min-h-0 w-full flex-col">
          <h2 id={titleId} className="m-0 text-[20px] font-semibold text-text">
            {title}
          </h2>
          <div
            id={bodyId}
            className="mt-3 min-h-0 overflow-y-auto text-[14px] break-words text-text-muted"
          >
            {children}
          </div>
          {actions && (
            <div
              ref={actionsRef}
              className="mt-6 flex flex-wrap items-center justify-end gap-2"
            >
              {actions}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
