import type { ReactNode } from "react";
import { NavLink, useLocation } from "react-router";
import brandIconUrl from "@brand/greenroom-icon.svg";
import { cn } from "@/lib/format";
import { useAppContext } from "./AppContext";

type LayoutShellProps = {
  children: ReactNode;
};

const navItems = [
  { to: "/", label: "Practice", matchPrefix: "/practice" },
  { to: "/history", label: "History", matchPrefix: "/review" },
  { to: "/progress", label: "Progress", matchPrefix: "/progress" },
  { to: "/settings", label: "Settings", matchPrefix: "/settings" },
] as const;

export function LayoutShell({ children }: LayoutShellProps) {
  const { focusMode, streakDays, openShortcuts } = useAppContext();
  const location = useLocation();

  // One tree for both modes: swapping trees here would remount the active screen
  // and wipe a practice session at the moment the count-in starts.
  return (
    <div className="flex h-full w-full overflow-hidden bg-bg">
      {!focusMode && (
      <aside className="flex w-[216px] shrink-0 flex-col border-r border-border bg-surface-1">
        <div className="px-5 pt-6 pb-6">
          <NavLink
            to="/"
            className="flex items-center gap-2.5 text-[18px] font-semibold tracking-[-0.01em] text-text no-underline"
          >
            <img
              src={brandIconUrl}
              alt=""
              width={24}
              height={24}
              className="h-6 w-6 shrink-0 rounded-[5px]"
            />
            <span>Green Room</span>
          </NavLink>
        </div>
        <nav aria-label="Primary navigation" className="flex flex-1 flex-col gap-1 px-2.5">
          {navItems.map((item) => {
            const isSummaryOrReview =
              item.to === "/history" &&
              (location.pathname.startsWith("/summary") ||
                location.pathname.startsWith("/review"));
            const isPracticeActive =
              item.to === "/" &&
              (location.pathname === "/" || location.pathname.startsWith("/practice"));
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                className={({ isActive }) => {
                  const active = isActive || isSummaryOrReview || isPracticeActive;
                  return cn(
                    "relative flex h-9 items-center rounded-control px-3 text-[14px] font-medium no-underline transition-colors duration-[var(--dur-fast)]",
                    active
                      ? "bg-surface-3 text-text"
                      : "text-text-muted hover:bg-surface-2 hover:text-text",
                  );
                }}
              >
                {({ isActive }) => {
                  const active = isActive || isSummaryOrReview || isPracticeActive;
                  return (
                    <>
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-y-1.5 left-0 w-[2px] rounded-pill bg-cue"
                        />
                      )}
                      <span>{item.label}</span>
                    </>
                  );
                }}
              </NavLink>
            );
          })}
        </nav>
        <div className="border-t border-border px-4 py-4">
          <div className="tabular-nums flex items-center justify-between text-[13px] font-medium text-text">
            <span>
              🔥 {streakDays} {streakDays === 1 ? "day" : "days"}
            </span>
            <button
              type="button"
              onClick={openShortcuts}
              aria-label="Keyboard shortcuts"
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-control border border-border-strong bg-surface-2 text-[12px] text-text-muted hover:bg-surface-3 hover:text-text"
            >
              ?
            </button>
          </div>
        </div>
      </aside>
      )}
      <main className="min-w-0 flex-1 overflow-y-auto">
        <div className={focusMode ? "flex h-full flex-col" : "max-w-[1120px] p-8"}>{children}</div>
      </main>
    </div>
  );
}
