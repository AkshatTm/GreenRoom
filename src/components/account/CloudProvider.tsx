import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { useLocation } from "react-router";
import { api, isMockMode } from "@/api";
import { useAppContext } from "@/components/AppContext";
import { supabase } from "@/lib/cloud/client";
import { supabaseRemote } from "@/lib/cloud/remote";
import { sync } from "@/lib/cloud/sync";
import { errorMessage } from "@/lib/format";

export type SyncState =
  | { kind: "idle" }
  | { kind: "syncing" }
  | { kind: "done"; at: Date }
  | { kind: "error"; message: string };

type CloudValue = {
  session: Session | null;
  state: SyncState;
  syncNow: () => Promise<void>;
};

const CloudContext = createContext<CloudValue | null>(null);

export function CloudProvider({ children }: { children: ReactNode }) {
  const { focusMode, refreshStreak } = useAppContext();
  const { pathname } = useLocation();
  const [session, setSession] = useState<Session | null>(null);
  const [state, setState] = useState<SyncState>({ kind: "idle" });
  const running = useRef(false);
  const userId = session?.user.id ?? null;

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const syncNow = useCallback(async () => {
    if (!userId || isMockMode || running.current) return;
    running.current = true;
    setState({ kind: "syncing" });
    try {
      const result = await sync(api, supabaseRemote(userId), userId);
      if (result.received || result.removed) void refreshStreak();
      setState({ kind: "done", at: new Date() });
    } catch (error) {
      setState({ kind: "error", message: errorMessage(error, "Could not reach the server.") });
    } finally {
      running.current = false;
    }
  }, [userId, refreshStreak]);

  useEffect(() => {
    if (focusMode) return;
    const timer = window.setTimeout(() => void syncNow(), 800);
    return () => window.clearTimeout(timer);
  }, [syncNow, pathname, focusMode]);

  useEffect(() => {
    const onFocus = () => void syncNow();
    window.addEventListener("online", onFocus);
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("online", onFocus);
      window.removeEventListener("focus", onFocus);
    };
  }, [syncNow]);

  return <CloudContext.Provider value={{ session, state, syncNow }}>{children}</CloudContext.Provider>;
}

export function useCloud(): CloudValue {
  const value = useContext(CloudContext);
  if (!value) throw new Error("CloudProvider missing");
  return value;
}
