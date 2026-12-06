import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { api } from "@/api";
import { Toast } from "@/components/ui";
import { ShortcutsDialog } from "./ShortcutsDialog";

type AppContextValue = {
  showToast: (message: string) => void;
  focusMode: boolean;
  setFocusMode: (enabled: boolean) => void;
  streakDays: number;
  refreshStreak: () => Promise<void>;
  openShortcuts: () => void;
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [streakDays, setStreakDays] = useState(0);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const refreshStreak = useCallback(async () => {
    try {
      const progress = await api.getProgress();
      setStreakDays(progress.streakDays);
    } catch {
      setStreakDays(0);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void refreshStreak();
    }, 0);
    return () => window.clearTimeout(id);
  }, [refreshStreak]);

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

  return (
    <AppContext.Provider
      value={{
        showToast,
        focusMode,
        setFocusMode,
        streakDays,
        refreshStreak,
        openShortcuts: () => setShortcutsOpen(true),
      }}
    >
      {children}
      <Toast message={toastMessage} />
      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </AppContext.Provider>
  );
}

export function useAppContext(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("AppProvider missing");
  return ctx;
}
