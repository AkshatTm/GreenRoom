import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { api, type ProgressData, type SessionSummaryRow } from "@/api";
import { Button, EmptyState, MetricTile, Panel } from "@/components/ui";
import { formatDurationMs, formatOneDecimal, formatStatusLabel } from "@/lib/format";

export function HomeScreen() {
  const navigate = useNavigate();
  const [sessions, setSessions] = useState<SessionSummaryRow[]>([]);
  const [progress, setProgress] = useState<ProgressData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [info, list, prog] = await Promise.all([
          api.appInfo(),
          api.listSessions(),
          api.getProgress(),
        ]);
        if (!active) return;
        if (!info.setupCompleted && !info.setupSkipped) {
          navigate("/setup", { replace: true });
          return;
        }
        setSessions(list);
        setProgress(prog);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [navigate]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "BUTTON" ||
          target.tagName === "A")
      ) {
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        navigate("/practice");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navigate]);

  const latestScored = sessions.find((s) => s.overallSelfScore !== null);
  const latestWithFillers = sessions.find((s) => s.umUhPerMin !== null);
  const previousWithFillers = sessions
    .filter((s) => s.umUhPerMin !== null)
    .slice(1, 2)[0];

  let fillerDelta: { direction: "up" | "down"; text: string; lowerIsBetter: boolean } | null =
    null;
  if (
    latestWithFillers?.umUhPerMin !== null &&
    latestWithFillers?.umUhPerMin !== undefined &&
    previousWithFillers?.umUhPerMin !== null &&
    previousWithFillers?.umUhPerMin !== undefined
  ) {
    const diff = latestWithFillers.umUhPerMin - previousWithFillers.umUhPerMin;
    if (Math.abs(diff) >= 0.05) {
      fillerDelta = {
        direction: diff > 0 ? "up" : "down",
        text: Math.abs(diff).toFixed(1),
        lowerIsBetter: true,
      };
    }
  }

  const recentThree = sessions.slice(0, 3);
  const streakCount = progress?.streakDays ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="m-0 text-[28px] font-semibold leading-tight text-text">
          Practice speaking. Review honestly.
        </h1>
        <Button variant="primary" kbd="Enter" onClick={() => navigate("/practice")}>
          Start practice
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <MetricTile
          label="Streak"
          value={String(streakCount)}
          unit={streakCount === 1 ? "day" : "days"}
          loading={loading}
        />
        <MetricTile
          label="Last self-score"
          value={
            latestScored?.overallSelfScore !== null &&
            latestScored?.overallSelfScore !== undefined
              ? `${latestScored.overallSelfScore}`
              : "n/a"
          }
          unit={latestScored ? "/100" : undefined}
          loading={loading}
        />
        <MetricTile
          label="Last um/uh per min"
          value={formatOneDecimal(latestWithFillers?.umUhPerMin)}
          unit={latestWithFillers?.umUhPerMin !== null && latestWithFillers ? "/min" : undefined}
          delta={fillerDelta}
          loading={loading}
        />
      </div>

      <Panel>
        <div className="text-[12px] font-medium text-text-muted">Yesterday&apos;s focus</div>
        <p className="mt-2 mb-0 text-[16px] text-text">
          {progress?.latestFocus
            ? progress.latestFocus
            : "No focus yet. Add one after your next review."}
        </p>
      </Panel>

      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="m-0 text-[20px] font-semibold text-text">Recent sessions</h2>
          {sessions.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => navigate("/history")}>
              View all
            </Button>
          )}
        </div>
        {recentThree.length === 0 ? (
          <EmptyState
            message="No sessions yet."
            action={
              <Button variant="primary" onClick={() => navigate("/practice")}>
                Start practice
              </Button>
            }
          />
        ) : (
          <div className="overflow-hidden rounded-panel border border-border bg-surface-1">
            {recentThree.map((session, idx) => (
              <button
                key={session.id}
                type="button"
                onClick={() =>
                  navigate(
                    session.overallSelfScore !== null
                      ? `/summary/${session.id}`
                      : `/review/${session.id}`,
                  )
                }
                className={`flex w-full cursor-pointer items-center justify-between gap-4 border-0 bg-transparent px-4 py-3 text-left transition-colors duration-[var(--dur-fast)] hover:bg-surface-2 ${
                  idx > 0 ? "border-t border-border" : ""
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="tabular-nums w-8 shrink-0 text-[13px] text-text-muted">
                    #{session.sessionNumber}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-medium text-text">
                      {session.topic}
                    </div>
                    <div className="tabular-nums text-[12px] text-text-muted">
                      {session.localDate}
                    </div>
                  </div>
                </div>
                <div className="tabular-nums flex shrink-0 items-center gap-5 text-[13px] text-text-muted">
                  <span>{formatDurationMs(session.recordingDurationMs)}</span>
                  <span>
                    {session.overallSelfScore !== null ? `${session.overallSelfScore}/100` : "n/a"}
                  </span>
                  <span className="w-24 text-right text-text">
                    {formatStatusLabel(session.status)}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
