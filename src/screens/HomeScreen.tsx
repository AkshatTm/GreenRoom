import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { api, type ProgressData, type SessionSummaryRow } from "@/api";
import { useAppContext } from "@/components/AppContext";
import { Button, EmptyState, MetricTile, Panel } from "@/components/ui";
import { allChecklistItems } from "@/lib/config";
import { formatDurationMs, formatOneDecimal, formatStatusLabel } from "@/lib/format";

export function HomeScreen() {
  const navigate = useNavigate();
  const { rubric } = useAppContext();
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

  const itemsById = useMemo(
    () => new Map(allChecklistItems(rubric.checklists).map((item) => [item.id, item])),
    [rubric.checklists],
  );

  const latestTimekeeper = sessions.find(
    (s) => s.schemeVersion >= 1 && s.timekeeperTotal !== null,
  );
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
  const focusItemIds = progress?.latestFocusItemIds ?? [];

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

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <MetricTile
          label="Streak"
          value={String(streakCount)}
          unit={streakCount === 1 ? "day" : "days"}
          loading={loading}
        />
        <MetricTile
          label="Topics done"
          value={progress ? `${progress.topicsDone}/${progress.topicsTotal}` : "0/150"}
          detail={progress ? `Cycle ${progress.topicCycle}` : "Cycle 1"}
          loading={loading}
        />
        <MetricTile
          label="Last Timekeeper"
          value={
            latestTimekeeper?.timekeeperTotal !== null &&
            latestTimekeeper?.timekeeperTotal !== undefined
              ? String(latestTimekeeper.timekeeperTotal)
              : "n/a"
          }
          unit={latestTimekeeper ? "/5" : undefined}
          loading={loading}
        />
        <MetricTile
          label="Last um/uh per min"
          value={formatOneDecimal(latestWithFillers?.umUhPerMin)}
          unit={
            latestWithFillers?.umUhPerMin !== null && latestWithFillers ? "/min" : undefined
          }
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
        {focusItemIds.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {focusItemIds.map((itemId) => {
              const item = itemsById.get(itemId);
              return (
                <span
                  key={itemId}
                  className="inline-flex h-7 items-center gap-1.5 rounded-pill border border-cue/60 bg-cue/16 px-2.5 text-[12px] font-medium text-text"
                >
                  <span className="tabular-nums text-cue">{itemId}</span>
                  <span>{item?.label ?? itemId}</span>
                </span>
              );
            })}
          </div>
        )}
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
                    <div className="tabular-nums flex items-center gap-2 text-[12px] text-text-muted">
                      <span>{session.localDate}</span>
                      <span>{session.topicCategory}</span>
                      {session.topicId && (
                        <span className="text-text-faint">{session.topicId}</span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="tabular-nums flex shrink-0 items-center gap-5 text-[13px] text-text-muted">
                  <span>{formatDurationMs(session.recordingDurationMs)}</span>
                  <span className="w-12 text-right">
                    {session.schemeVersion === 0
                      ? "Legacy"
                      : session.timekeeperTotal !== null
                        ? `${session.timekeeperTotal}/5`
                        : "n/a"}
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
