import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { api, isWeb, type ProgressData, type SessionSummaryRow } from "@/api";
import { useAppContext } from "@/components/AppContext";
import { DeleteSessionButton } from "@/components/session/DeleteSessionButton";
import { StageDoor } from "@/components/scene/StageDoor";
import { Button, EmptyState } from "@/components/ui";
import { allChecklistItems } from "@/lib/config";
import { formatDurationMs, formatOneDecimal, formatStatusLabel } from "@/lib/format";

export function HomeScreen() {
  const navigate = useNavigate();
  const { rubric } = useAppContext();
  const [sessions, setSessions] = useState<SessionSummaryRow[]>([]);
  const [progress, setProgress] = useState<ProgressData | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloads, setReloads] = useState(0);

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
  }, [navigate, reloads]);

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

  let fillerDelta: { direction: "up" | "down"; text: string } | null =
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
      };
    }
  }

  const recentThree = sessions.slice(0, 3);
  const streakCount = progress?.streakDays ?? 0;
  const focusItemIds = progress?.latestFocusItemIds ?? [];

  const stats: Array<{ label: string; value: string; unit?: string; note?: string }> = [
    { label: "Streak", value: String(streakCount), unit: streakCount === 1 ? "day" : "days" },
    {
      label: "Topics done",
      value: String(progress?.topicsDone ?? 0),
      unit: `of ${progress?.topicsTotal ?? 150}`,
      note: `Cycle ${progress?.topicCycle ?? 1}`,
    },
    {
      label: "Last Timekeeper",
      value: latestTimekeeper ? String(latestTimekeeper.timekeeperTotal) : "n/a",
      unit: latestTimekeeper ? "of 5" : undefined,
    },
    {
      label: "Um and uh",
      value: formatOneDecimal(latestWithFillers?.umUhPerMin),
      unit: latestWithFillers ? "per min" : undefined,
      note: fillerDelta
        ? `${fillerDelta.text} ${fillerDelta.direction === "down" ? "fewer" : "more"} than last time`
        : undefined,
    },
  ];

  const shownStats = isWeb ? stats.slice(0, 2) : stats;

  return (
    <div className="flex flex-col gap-10">
      <section className="relative -mx-4 -mt-4 min-h-[440px] overflow-hidden md:-mx-8 md:-mt-8">
        <StageDoor aside open={0.62} className="absolute inset-x-0 top-0 h-[300px] md:h-full [mask-image:linear-gradient(to_bottom,black_70%,transparent)]" />
        <div className="relative flex min-h-[440px] max-w-[460px] flex-col justify-end gap-6 px-4 pt-[300px] pb-2 md:pb-8 md:justify-center md:px-8 md:pt-8">
          <h1 className="m-0 text-[40px] leading-[1.05] font-semibold tracking-[-0.035em] text-text md:text-[52px]">
            Practice speaking. Review honestly.
          </h1>
          <div>
            <div className="text-[13px] text-text-muted">Focus for this take</div>
            <p className="mt-1 mb-0 text-[16px] leading-[1.5] text-text">
              {progress?.latestFocus ?? "No focus yet. Add one after your next review."}
            </p>
            {focusItemIds.length > 0 && (
              <div className="mt-2 text-[13px] text-text-muted">
                {focusItemIds.map((id) => itemsById.get(id)?.label ?? id).join(", ")}
              </div>
            )}
          </div>
          <div>
            <Button variant="primary" kbd="Enter" onClick={() => navigate("/practice")}>
              Start practice
            </Button>
          </div>
        </div>
      </section>

      <dl
        aria-busy={loading}
        className={`m-0 grid grid-cols-2 gap-x-6 gap-y-6 transition-opacity duration-[var(--dur-base)] lg:grid-cols-4 ${loading ? "opacity-0" : ""}`}
      >
        {shownStats.map((stat) => (
          <div key={stat.label} className="flex flex-col">
            <dt className="text-[13px] text-text-muted">{stat.label}</dt>
            <dd className="tabular-nums m-0 mt-1 text-[24px] font-semibold tracking-[-0.02em] text-text">
              {stat.value}
              {stat.unit && (
                <span className="ml-1.5 text-[14px] font-normal tracking-normal text-text-muted">{stat.unit}</span>
              )}
            </dd>
            {stat.note && <dd className="m-0 mt-0.5 text-[13px] text-text-muted">{stat.note}</dd>}
          </div>
        ))}
      </dl>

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
              <div
                key={session.id}
                className={`flex items-center pr-2 transition-colors duration-[var(--dur-fast)] hover:bg-surface-2 ${
                  idx > 0 ? "border-t border-border" : ""
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      session.overallSelfScore !== null
                        ? `/summary/${session.id}`
                        : `/review/${session.id}`,
                    )
                  }
                  className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-4 border-0 bg-transparent py-3 pr-2 pl-4 text-left"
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
                  <div className="tabular-nums hidden shrink-0 items-center gap-5 text-[13px] text-text-muted sm:flex">
                    <span>{formatDurationMs(session.recordingDurationMs)}</span>
                    <span className={isWeb ? "hidden" : "w-12 text-right"}>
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
                <DeleteSessionButton iconOnly session={session} onDeleted={() => setReloads((n) => n + 1)} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
