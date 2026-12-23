import { useEffect, useState, type FormEvent } from "react";
import { api, isMockMode, isWeb } from "@/api";
import { useCloud } from "@/components/account/CloudProvider";
import { useAppContext } from "@/components/AppContext";
import { Button, Dialog } from "@/components/ui";
import { googleEnabled, supabase } from "@/lib/cloud/client";
import { errorMessage } from "@/lib/format";

const field =
  "h-11 w-full rounded-control border border-border bg-surface-1 px-3 text-[14px] text-text placeholder:text-text-faint";

export function AccountScreen() {
  const { session, state, syncNow } = useCloud();
  const { showToast } = useAppContext();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [google, setGoogle] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (isMockMode) return;
    let active = true;
    void googleEnabled().then((enabled) => active && setGoogle(enabled));
    return () => {
      active = false;
    };
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const credentials = { email: email.trim(), password };
    const { data, error } =
      mode === "in"
        ? await supabase.auth.signInWithPassword(credentials)
        : await supabase.auth.signUp(credentials);
    setBusy(false);
    if (error) setMessage(error.message);
    else if (!data.session) setMessage("Check your email to confirm the account, then sign in.");
    else setPassword("");
  };

  const withGoogle = async () => {
    setMessage(null);
    if (isWeb) {
      const redirectTo = `${window.location.origin}/app/account`;
      const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
      if (error) setMessage(error.message);
      return;
    }
    setWaiting(true);
    try {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: "http://127.0.0.1:47623/callback", skipBrowserRedirect: true },
      });
      if (error) throw error;
      const code = await api.waitForGoogleCode(data.url);
      const exchanged = await supabase.auth.exchangeCodeForSession(code);
      if (exchanged.error) throw exchanged.error;
    } catch (error) {
      setMessage(errorMessage(error, "Google sign-in did not finish."));
    } finally {
      setWaiting(false);
    }
  };

  const deleteCloudCopy = async () => {
    if (!session) return;
    setBusy(true);
    const { error } = await supabase.from("sessions").delete().eq("user_id", session.user.id);
    if (!error) await supabase.auth.signOut({ scope: "local" });
    setBusy(false);
    setConfirming(false);
    showToast(error ? error.message : "Synced copy deleted and signed out");
  };

  return (
    <div className="flex max-w-[480px] flex-col gap-6">
      <div>
        <h1 className="m-0 text-[28px] leading-tight font-semibold text-text">Account</h1>
        <p className="mt-2 mb-0 text-[14px] leading-[1.6] text-text-muted">
          Optional. Signing in keeps your topics, notes, reviews and scores in step across devices.
          Recordings never leave the device that made them.
        </p>
      </div>

      {isMockMode ? (
        <p className="m-0 text-[14px] text-text-muted">Sync is off while the app shows sample data.</p>
      ) : session ? (
        <div className="flex flex-col gap-5">
          <div>
            <div className="text-[13px] text-text-muted">Signed in as</div>
            <div className="text-[16px] break-all text-text">{session.user.email}</div>
          </div>
          <p role="status" className="m-0 text-[14px] text-text-muted">
            {state.kind === "syncing" && "Syncing…"}
            {state.kind === "done" && `Up to date at ${state.at.toLocaleTimeString()}`}
            {state.kind === "error" && <span className="text-tally">Sync failed. {state.message}</span>}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" loading={state.kind === "syncing"} onClick={() => void syncNow()}>
              Sync now
            </Button>
            <Button onClick={() => void supabase.auth.signOut({ scope: "local" })}>Sign out</Button>
            <Button variant="ghost" onClick={() => setConfirming(true)}>
              Delete synced copy
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <form className="flex flex-col gap-3" onSubmit={(event) => void submit(event)}>
            <label className="flex flex-col gap-1.5 text-[13px] text-text-muted">
              Email
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className={field}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-[13px] text-text-muted">
              Password
              <input
                type="password"
                required
                minLength={8}
                autoComplete={mode === "in" ? "current-password" : "new-password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className={field}
              />
            </label>
            {message && (
              <p role="alert" className="m-0 text-[14px] text-text">
                {message}
              </p>
            )}
            <Button type="submit" variant="primary" loading={busy}>
              {mode === "in" ? "Sign in" : "Create account"}
            </Button>
          </form>
          {google && (
            <Button onClick={() => void withGoogle()}>
              {waiting ? "Finish in your browser, or click to retry" : "Continue with Google"}
            </Button>
          )}
          <Button
            variant="ghost"
            onClick={() => {
              setMode(mode === "in" ? "up" : "in");
              setMessage(null);
            }}
          >
            {mode === "in" ? "New here? Create an account" : "Have an account? Sign in"}
          </Button>
        </div>
      )}

      <Dialog
        open={confirming}
        title="Delete the synced copy?"
        onClose={() => setConfirming(false)}
        actions={
          <>
            <Button onClick={() => setConfirming(false)}>Keep it</Button>
            <Button variant="danger" loading={busy} onClick={() => void deleteCloudCopy()}>
              Delete and sign out
            </Button>
          </>
        }
      >
        This removes your sessions from the server. What is stored on this device stays.
      </Dialog>
    </div>
  );
}
