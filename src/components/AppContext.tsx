import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { api, type MigrationStatus } from "@/api";
import { Panel, Toast, type ToastAction } from "@/components/ui";
import { defaultRubric, type RubricBundle } from "@/lib/config";
import { ShortcutsDialog } from "./ShortcutsDialog";

type AppContextValue = {
  showToast: (message: string, action?: ToastAction) => void;
  focusMode: boolean;
  setFocusMode: (enabled: boolean) => void;
  streakDays: number;
  refreshStreak: () => Promise<void>;
  openShortcuts: () => void;
  rubric: RubricBundle;
  refreshRubric: () => Promise<void>;
  migration: MigrationStatus;
};

const AppContext = createContext<AppContextValue | null>(null);

const initialMigration: MigrationStatus = {
  state: "idle",
  copiedBytes: 0,
  totalBytes: 0,
  currentFile: "",
  migratedSessions: 0,
  error: null,
};

export function AppProvider({ children }: { children: ReactNode }) {
  const [toastState, setToastState] = useState<{
    message: string;
    action?: ToastAction;
  } | null>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [streakDays, setStreakDays] = useState(0);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [rubric, setRubric] = useState<RubricBundle>(defaultRubric);
  const [migration, setMigration] = useState<MigrationStatus>(initialMigration);

  const showToast = useCallback((message: string, action?: ToastAction) => {
    setToastState({ message, action });
  }, []);

  useEffect(() => {
    if (!toastState) return;
    const timer = window.setTimeout(() => setToastState(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toastState]);

  const refreshRubric = useCallback(async () => {
    try {
      const loaded = await api.getRubric();
      setRubric(loaded);
    } catch {
      setRubric(defaultRubric);
    }
  }, []);

  const refreshStreak = useCallback(async () => {
    try {
      const progress = await api.getProgress();
      setStreakDays(progress.streakDays);
    } catch {
      setStreakDays(0);
    }
  }, []);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    async function init() {
      const status = await api.getMigrationStatus().catch(() => initialMigration);
      setMigration(status);
      if (status.state !== "running") {
        await Promise.all([refreshRubric(), refreshStreak()]);
      }
      unlisten = await api.onMigrationProgress((next) => {
        setMigration(next);
        if (next.state === "done" || next.state === "error") {
          void refreshRubric();
          void refreshStreak();
          if (next.state === "error" && next.error) {
            showToast(next.error);
          }
        }
      });
    }
    void init();
    return () => {
      if (unlisten) unlisten();
    };
  }, [refreshRubric, refreshStreak, showToast]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const inInput =
        target !== null &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (inInput || focusMode) return;
      if (event.key === "?") {
        event.preventDefault();
        setShortcutsOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [focusMode]);

  const pct =
    migration.totalBytes > 0
      ? Math.min(100, Math.round((migration.copiedBytes / migration.totalBytes) * 100))
      : 0;

  return (
    <AppContext.Provider
      value={{
        showToast,
        focusMode,
        setFocusMode,
        streakDays,
        refreshStreak,
        openShortcuts: () => setShortcutsOpen(true),
        rubric,
        refreshRubric,
        migration,
      }}
    >
      {migration.state === "running" ? (
        <div className="flex h-full w-full items-center justify-center bg-bg p-8">
          <Panel className="w-full max-w-[480px]">
            <h1 className="m-0 text-[20px] font-semibold text-text">
              Moving your SpeakMirror sessions to Green Room…
            </h1>
            <p className="mt-2 mb-0 text-[14px] text-text-muted">
              Your old folder is copied and kept safe as a backup.
            </p>
            <div className="mt-5 h-2 overflow-hidden rounded-pill bg-surface-3">
              <div
                className="h-full bg-cue transition-[width] duration-[var(--dur-fast)]"
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between text-[12px] text-text-muted tabular-nums">
              <span className="truncate pr-4">{migration.currentFile || "Preparing…"}</span>
              <span>{pct}%</span>
            </div>
          </Panel>
        </div>
      ) : (
        children
      )}
      <Toast message={toastState?.message ?? null} action={toastState?.action ?? null} />
      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </AppContext.Provider>
  );
}

export function useAppContext(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("AppProvider missing");
  return ctx;
}
