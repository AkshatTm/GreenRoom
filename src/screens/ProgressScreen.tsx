import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, isWeb, type ProgressData, type ProgressPoint } from "@/api";
import { useAppContext } from "@/components/AppContext";
import { Button, CoverageRow, EmptyState, MetricTile } from "@/components/ui";

type MetricKey = keyof Pick<
  ProgressPoint,
  | "umUhPerMin"
  | "candidateFillersPerMin"
  | "repeatsFalseStartsPerMin"
  | "wpmOverall"
  | "longPauseCount"
  | "timekeeperTotal"
  | "selfScore"
  | "queenPct"
  | "princePct"
  | "princessPct"
>;

type MetricChartSpec = {
  key: MetricKey;
  title: string;
  note?: string;
  decimals: number;
  suffix?: string;
  ticks?: number[];
  comfortableBand?: [number, number];
};

const speechSpecs: MetricChartSpec[] = [
  {
    key: "umUhPerMin",
    title: "um/uh per min",
    note: "Lower is better",
    decimals: 1,
  },
  {
    key: "candidateFillersPerMin",
    title: "Candidate fillers per min",
    note: "Raw count",
    decimals: 1,
  },
  {
    key: "repeatsFalseStartsPerMin",
    title: "Repeats and false starts per min",
    note: "Lower is better",
    decimals: 1,
  },
  {
    key: "wpmOverall",
    title: "Words per minute",
    note: "Shaded: comfortable range, 130 to 160",
    decimals: 0,
    comfortableBand: [130, 160],
  },
  {
    key: "longPauseCount",
    title: "Long pauses",
    note: "Per session",
    decimals: 0,
  },
];

const axisTick = { fill: "var(--text-muted)", fontSize: 12 };

function TrendChart({
  spec,
  points,
}: {
  spec: MetricChartSpec;
  points: ProgressPoint[];
}) {
  const measured = points.filter((p) => p[spec.key] !== null);
  const latest = measured[measured.length - 1];
  const format = (value: number) =>
    `${value.toFixed(spec.decimals)}${spec.suffix ?? ""}`;
  const band = spec.comfortableBand;
  let ticks = spec.ticks;
  if (band) {
    const values = measured.map((p) => p[spec.key] as number);
    const low = Math.floor((Math.min(band[0], ...values) - 1) / 20) * 20;
    const high = Math.ceil((Math.max(band[1], ...values) + 1) / 20) * 20;
    ticks = Array.from(
      { length: (high - low) / 20 + 1 },
      (_, i) => low + i * 20,
    );
  }

  return (
    <section className="min-w-0 border-t border-border pt-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="m-0 text-[14px] font-semibold text-text">
          {spec.title}
        </h3>
        {latest && (
          <span className="tabular-nums shrink-0 text-[13px] text-text-muted">
            Latest{" "}
            <span className="text-[16px] font-semibold text-text">
              {format(latest[spec.key] as number)}
            </span>
          </span>
        )}
      </div>
      {spec.note && (
        <p className="m-0 text-[12px] text-text-muted">{spec.note}</p>
      )}
      {!latest ? (
        <div className="flex h-[180px] items-center justify-center text-[13px] text-text-muted">
          No data yet.
        </div>
      ) : (
        <div className="mt-3 h-[180px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={points}
              margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
              title={`${spec.title} by session`}
            >
              <CartesianGrid stroke="var(--border)" vertical={false} />
              <XAxis
                dataKey="sessionNumber"
                tickFormatter={(n) => `#${String(n)}`}
                tick={axisTick}
                tickLine={false}
                axisLine={{ stroke: "var(--border-strong)" }}
                padding={{ left: 8, right: 8 }}
                minTickGap={8}
              />
              <YAxis
                width={32}
                domain={
                  ticks ? [ticks[0], ticks[ticks.length - 1]] : [0, "auto"]
                }
                ticks={ticks}
                interval={0}
                tick={axisTick}
                tickLine={false}
                axisLine={false}
                allowDecimals={spec.decimals > 0}
              />
              {band && (
                <ReferenceArea
                  y1={band[0]}
                  y2={band[1]}
                  fill="var(--surface-2)"
                />
              )}
              <Tooltip
                cursor={{ stroke: "var(--border-strong)" }}
                isAnimationActive={false}
                content={({ active, payload }) => {
                  const point = payload?.[0]?.payload as
                    ProgressPoint | undefined;
                  if (!active || !point || point[spec.key] === null)
                    return null;
                  return (
                    <div className="tabular-nums rounded-control border border-border-strong bg-surface-2 px-3 py-2 text-[12px]">
                      <div className="text-[16px] font-semibold text-text">
                        {format(point[spec.key] as number)}
                      </div>
                      <div className="text-text-muted">
                        Session #{point.sessionNumber}
                      </div>
                      <div className="text-text-muted">{point.localDate}</div>
                    </div>
                  );
                }}
              />
              <Line
                type="linear"
                dataKey={spec.key}
                stroke="var(--cue)"
                strokeWidth={2}
                dot={({ key, cx, cy, payload }) =>
                  payload === latest ? (
                    <circle
                      key={key}
                      cx={cx}
                      cy={cy}
                      r={4}
                      fill="var(--cue)"
                      stroke="var(--bg)"
                      strokeWidth={2}
                    />
                  ) : (
                    <g key={key} />
                  )
                }
                activeDot={{
                  r: 4,
                  fill: "var(--cue)",
                  stroke: "var(--bg)",
                  strokeWidth: 2,
                }}
                connectNulls
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}

export function ProgressScreen() {
  const navigate = useNavigate();
  const { rubric } = useAppContext();
  const [data, setData] = useState<ProgressData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      setData(await api.getProgress());
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const points = data?.points ?? [];
  const schemePoints = points.filter((p) => p.schemeVersion >= 1);
  const streak = data?.streakDays ?? 0;

  const pillarSpecs: MetricChartSpec[] = (
    ["queen", "prince", "princess"] as const
  ).map((id) => {
    const [name, covers] = (
      rubric.checklists.pillars.find((p) => p.id === id)?.label ?? id
    ).split(/\s*—\s*/);
    return {
      key: `${id}Pct` as const,
      title: name,
      note: covers,
      decimals: 0,
      suffix: "%",
      ticks: [0, 25, 50, 75, 100],
    };
  });
  const overallSpec: MetricChartSpec = isWeb
    ? {
        key: "selfScore",
        title: "Self score",
        note: "Out of 100",
        decimals: 0,
        ticks: [0, 25, 50, 75, 100],
      }
    : {
        key: "timekeeperTotal",
        title: "Timekeeper",
        note: "Out of 5",
        decimals: 0,
        ticks: [0, 1, 2, 3, 4, 5],
      };
  const schemeSpecs = [overallSpec, ...pillarSpecs];

  return (
    <div className="flex flex-col gap-10">
      <h1 className="m-0 text-[28px] leading-tight font-semibold text-text">
        Progress
      </h1>

      {!loading && !data ? (
        <EmptyState
          message="Your progress could not be loaded."
          action={
            <Button variant="secondary" onClick={() => void load()}>
              Try again
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid max-w-[640px] grid-cols-3 gap-4">
            <MetricTile
              label="Streak"
              value={String(streak)}
              unit={streak === 1 ? "day" : "days"}
              loading={loading}
            />
            <MetricTile
              label="Sessions this week"
              value={String(data?.sessionsThisWeek ?? 0)}
              loading={loading}
            />
            <MetricTile
              label="Topics done"
              value={`${data?.topicsDone ?? 0}/${data?.topicsTotal ?? 150}`}
              detail={`Cycle ${data?.topicCycle ?? 1}`}
              loading={loading}
            />
          </div>

          {loading ? null : points.length === 0 ? (
            <EmptyState
              message="Charts appear after your first reviewed session."
              action={
                <Button variant="primary" onClick={() => navigate("/practice")}>
                  Start practice
                </Button>
              }
            />
          ) : (
            <>
              {points.length === 1 && (
                <p className="m-0 text-[13px] text-text-muted">
                  One session so far. A trend appears after the next one.
                </p>
              )}
              {!isWeb && (
                <div className="flex flex-col gap-4">
                  <h2 className="m-0 text-[20px] font-semibold text-text">
                    Speech
                  </h2>
                  <div className="grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-2">
                    {speechSpecs.map((spec) => (
                      <TrendChart key={spec.key} spec={spec} points={points} />
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-4">
                <h2 className="m-0 text-[20px] font-semibold text-text">
                  Marking scheme
                </h2>
                {schemePoints.length === 0 ? (
                  <p className="m-0 text-[13px] text-text-muted">
                    Appears after your first Marking Scheme v1 session.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-2">
                    {schemeSpecs.map((spec) => (
                      <TrendChart
                        key={spec.key}
                        spec={spec}
                        points={schemePoints}
                      />
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {data && data.perCategory.length > 0 && (
            <div>
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="m-0 text-[20px] font-semibold text-text">
                  Topic coverage
                </h2>
                <span className="tabular-nums text-[13px] text-text-muted">
                  {data.topicsDone} of {data.topicsTotal} done, cycle{" "}
                  {data.topicCycle}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-x-10 gap-y-1 lg:grid-cols-2">
                {data.perCategory.map((row) => (
                  <CoverageRow
                    key={row.category}
                    category={row.category}
                    done={row.done}
                    total={row.total}
                  />
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
