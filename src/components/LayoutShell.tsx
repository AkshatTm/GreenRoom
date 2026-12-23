import type { ReactNode } from "react";
import { ChartLine, Flame, History, Mic, Settings, type LucideIcon } from "lucide-react";
import { NavLink, useLocation } from "react-router";
import brandIconUrl from "@brand/greenroom-icon.svg";
import { cn } from "@/lib/format";
import { useAppContext } from "./AppContext";

const navItems: Array<{ to: string; label: string; icon: LucideIcon; prefixes: string[] }> = [
  { to: "/", label: "Practice", icon: Mic, prefixes: ["/practice"] },
  { to: "/history", label: "History", icon: History, prefixes: ["/history", "/summary", "/review"] },
  { to: "/progress", label: "Progress", icon: ChartLine, prefixes: ["/progress"] },
  { to: "/settings", label: "Settings", icon: Settings, prefixes: ["/settings"] },
];

export function LayoutShell({ children }: { children: ReactNode }) {
  const { focusMode, streakDays, openShortcuts } = useAppContext();
  const { pathname } = useLocation();

  // One tree for both modes: swapping trees here would remount the active screen
  // and wipe a practice session at the moment the count-in starts.
  return (
    <div className="flex h-full w-full flex-col-reverse overflow-hidden bg-bg md:flex-row">
      {!focusMode && (
        <aside className="flex shrink-0 border-t border-border bg-bg pb-[env(safe-area-inset-bottom)] md:w-[208px] md:flex-col md:border-t-0 md:border-r md:pb-0">
          <NavLink
            to="/"
            className="hidden items-center gap-2.5 px-5 pt-6 pb-7 text-[17px] font-semibold tracking-[-0.02em] text-text no-underline md:flex"
          >
            <img src={brandIconUrl} alt="" width={24} height={24} className="h-6 w-6 shrink-0" />
            <span>Green Room</span>
          </NavLink>
          <nav aria-label="Primary navigation" className="flex flex-1 md:flex-col md:gap-0.5 md:px-3">
            {navItems.map(({ to, label, icon: Icon, prefixes }) => {
              const active = pathname === to || prefixes.some((prefix) => pathname.startsWith(prefix));
              return (
                <NavLink
                  key={to}
                  to={to}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-14 flex-1 flex-col items-center justify-center gap-1 text-[12px] font-medium no-underline transition-colors duration-[var(--dur-fast)]",
                    "md:h-9 md:flex-none md:flex-row md:justify-start md:gap-3 md:rounded-control md:px-3 md:text-[14px]",
                    active ? "text-text md:bg-surface-2" : "text-text-muted hover:text-text md:hover:bg-surface-1",
                  )}
                >
                  <Icon aria-hidden="true" size={17} strokeWidth={1.8} />
                  <span>{label}</span>
                </NavLink>
              );
            })}
          </nav>
          <div className="hidden items-center justify-between px-5 py-5 text-[13px] text-text-muted md:flex">
            <span className="tabular-nums inline-flex items-center gap-2">
              <Flame aria-hidden="true" size={16} strokeWidth={1.8} />
              {streakDays} {streakDays === 1 ? "day" : "days"}
            </span>
            <button
              type="button"
              onClick={openShortcuts}
              aria-label="Keyboard shortcuts"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-control border border-border bg-transparent text-[13px] text-text-muted transition-colors duration-[var(--dur-fast)] hover:bg-surface-2 hover:text-text"
            >
              ?
            </button>
          </div>
        </aside>
      )}
      <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        <div className={focusMode ? "flex h-full flex-col" : "mx-auto max-w-[1160px] p-4 md:p-8"}>
          {children}
        </div>
      </main>
    </div>
  );
}
