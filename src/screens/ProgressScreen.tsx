import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import {
  CartesianGrid,
  LabelList,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, type ProgressData, type ProgressPoint } from "@/api";
import { Button, CoverageRow, EmptyState, MetricTile, Panel } from "@/components/ui";

type MetricChartSpec = {
  key: keyof Pick<
    ProgressPoint,
    | "umUhPerMin"
    | "candidateFillersPerMin"
    | "repeatsFalseStartsPerMin"
    | "wpmOverall"
    | "longPauseCount"
  >;
  title: string;
  allowDecimals: boolean;
  comfortableBand?: [number, number];
};

const metricChartSpecs: MetricChartSpec[] = [
  { key: "umUhPerMin", title: "um/uh per min", allowDecimals: true },
  {
    key: "candidateFillersPerMin",
    title: "Candidate fillers per min (raw)",
    allowDecimals: true,
  },
  {
    key: "repeatsFalseStartsPerMin",
    title: "Repeats + false starts per min",
    allowDecimals: true,
  },
  {
    key: "wpmOverall",
    title: "Words per minute",
    allowDecimals: true,
    comfortableBand: [130, 160],
  },
  { key: "longPauseCount", title: "Long pauses", allowDecimals: false },
];

function makeLastPointLabel(
  label: string,
  color: string,
  lastIndex: number,
  dy: number,
) {
  return function LastPointLabel(props: {
    x?: number | string;
    y?: number | string;
    index?: number;
  }) {
    if (props.index !== lastIndex) return null;
    const x = typeof props.x === "number" ? props.x : Number(props.x ?? 0);
    const y = typeof props.y === "number" ? props.y : Number(props.y ?? 0);
    return (
      <text
        x={x + 6}
        y={y + dy}
        fill={color}
        fontSize={11}
        fontWeight={500}
        textAnchor="start"
      >
        {label}
      </text>
    );
  };
}

export function ProgressScreen() {
  const navigate = useNavigate();
  const [data, setData] = useState<ProgressData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        const res = await api.getProgress();
        setData(res);
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, []);

  const points = useMemo(() => data?.points ?? [], [data]);
  const v3Points = useMemo(
    () => points.filter((p) => p.schemeVersion >= 1),
    [points],
  );
  const v3PillarPoints = useMemo(
    () => v3Points.filter((p) => p.queenPct !== null),
    [v3Points],
  );
  const v3TimekeeperPoints = useMemo(
    () => v3Points.filter((p) => p.timekeeperTotal !== null),
    [v3Points],
  );

  const streak = data?.streakDays ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="m-0 text-[28px] font-semibold leading-tight text-text">Progress</h1>

      <div className="grid max-w-[780px] grid-cols-3 gap-4">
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
          value={data ? `${data.topicsDone}/${data.topicsTotal}` : "0/150"}
          detail={data ? `Cycle ${data.topicCycle}` : "Cycle 1"}
          loading={loading}
        />
      </div>

      {!loading && points.length < 2 ? (
        <EmptyState
          message="Charts appear after two sessions."
          action={
            <Button variant="primary" onClick={() => navigate("/practice")}>
              Start practice
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {metricChartSpecs.map((spec) => (
            <Panel key={spec.key} compact>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="m-0 text-[16px] font-semibold text-text">{spec.title}</h2>
                {spec.comfortableBand && (
                  <span className="text-[12px] text-text-muted">Comfortable range (130–160)</span>
                )}
              </div>
              <div className="h-[210px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={points}
                    margin={{ top: 8, right: 12, bottom: 4, left: -12 }}
                  >
                    <CartesianGrid
                      stroke="var(--border)"
                      strokeDasharray="3 3"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="sessionNumber"
                      stroke="var(--text-muted)"
                      tick={{ fill: "var(--text-muted)", fontSize: 12 }}
                      tickLine={false}
                      axisLine={{ stroke: "var(--border)" }}
                    />
                    <YAxis
                      stroke="var(--text-muted)"
                      tick={{ fill: "var(--text-muted)", fontSize: 12 }}
                      tickLine={false}
                      axisLine={false}
                      allowDecimals={spec.allowDecimals}
                    />
                    {spec.comfortableBand && (
                      <ReferenceArea
                        y1={spec.comfortableBand[0]}
                        y2={spec.comfortableBand[1]}
                        fill="var(--surface-2)"
                        fillOpacity={0.9}
                      />
                    )}
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--surface-1)",
                        border: "1px solid var(--border)",
                        borderRadius: "10px",
                        fontSize: "12px",
                        color: "var(--text)",
                        boxShadow: "none",
                      }}
                      labelFormatter={(num) => `Session #${String(num)}`}
                    />
                    <Line
                      type="monotone"
                      dataKey={spec.key}
                      stroke="var(--cue)"
                      strokeWidth={1.5}
                      dot={false}
                      activeDot={{ r: 4, fill: "var(--cue)", stroke: "var(--bg)", strokeWidth: 2 }}
                      connectNulls
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          ))}

          <Panel compact>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="m-0 text-[16px] font-semibold text-text">Timekeeper (0–5)</h2>
              <span className="text-[12px] text-text-muted">Marking Scheme v1</span>
            </div>
            {v3TimekeeperPoints.length < 2 ? (
              <div className="flex h-[210px] items-center justify-center text-[13px] text-text-muted">
                Appears after two Marking Scheme v1 sessions.
              </div>
            ) : (
              <div className="h-[210px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={v3TimekeeperPoints}
                    margin={{ top: 8, right: 12, bottom: 4, left: -12 }}
                  >
                    <CartesianGrid
                      stroke="var(--border)"
                      strokeDasharray="3 3"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="sessionNumber"
                      stroke="var(--text-muted)"
                      tick={{ fill: "var(--text-muted)", fontSize: 12 }}
                      tickLine={false}
                      axisLine={{ stroke: "var(--border)" }}
                    />
                    <YAxis
                      domain={[0, 5]}
                      ticks={[0, 1, 2, 3, 4, 5]}
                      stroke="var(--text-muted)"
                      tick={{ fill: "var(--text-muted)", fontSize: 12 }}
                      tickLine={false}
                      axisLine={false}
                      allowDecimals={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--surface-1)",
                        border: "1px solid var(--border)",
                        borderRadius: "10px",
                        fontSize: "12px",
                        color: "var(--text)",
                        boxShadow: "none",
                      }}
                      labelFormatter={(num) => `Session #${String(num)}`}
                    />
                    <Line
                      type="monotone"
                      dataKey="timekeeperTotal"
                      name="Timekeeper"
                      stroke="var(--cue)"
                      strokeWidth={1.5}
                      dot={false}
                      activeDot={{ r: 4, fill: "var(--cue)", stroke: "var(--bg)", strokeWidth: 2 }}
                      connectNulls
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </Panel>

          <Panel compact className="lg:col-span-2">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="m-0 text-[16px] font-semibold text-text">Manual pillars (%)</h2>
              <div className="flex flex-wrap items-center gap-4 text-[12px] text-text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-3 bg-cue" />
                  👸 Queen
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-3 bg-violet" />
                  🤴 Prince
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-3 bg-amber" />
                  👧 Princess
                </span>
              </div>
            </div>
            {v3PillarPoints.length < 2 ? (
              <div className="flex h-[220px] items-center justify-center text-[13px] text-text-muted">
                Appears after two Marking Scheme v1 sessions.
              </div>
            ) : (
              <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={v3PillarPoints}
                    margin={{ top: 12, right: 64, bottom: 4, left: -12 }}
                  >
                    <CartesianGrid
                      stroke="var(--border)"
                      strokeDasharray="3 3"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="sessionNumber"
                      stroke="var(--text-muted)"
                      tick={{ fill: "var(--text-muted)", fontSize: 12 }}
                      tickLine={false}
                      axisLine={{ stroke: "var(--border)" }}
                    />
                    <YAxis
                      domain={[0, 100]}
                      ticks={[0, 25, 50, 75, 100]}
                      stroke="var(--text-muted)"
                      tick={{ fill: "var(--text-muted)", fontSize: 12 }}
                      tickLine={false}
                      axisLine={false}
                      allowDecimals={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--surface-1)",
                        border: "1px solid var(--border)",
                        borderRadius: "10px",
                        fontSize: "12px",
                        color: "var(--text)",
                        boxShadow: "none",
                      }}
                      labelFormatter={(num) => `Session #${String(num)}`}
                    />
                    <Line
                      type="monotone"
                      dataKey="queenPct"
                      name="Queen %"
                      stroke="var(--cue)"
                      strokeWidth={1.75}
                      dot={false}
                      activeDot={{ r: 4, fill: "var(--cue)", stroke: "var(--bg)", strokeWidth: 2 }}
                      connectNulls
                      isAnimationActive={false}
                    >
                      <LabelList
                        content={makeLastPointLabel(
                          "Queen",
                          "var(--cue)",
                          v3PillarPoints.length - 1,
                          4,
                        )}
                      />
                    </Line>
                    <Line
                      type="monotone"
                      dataKey="princePct"
                      name="Prince %"
                      stroke="var(--violet)"
                      strokeWidth={1.75}
                      dot={false}
                      activeDot={{
                        r: 4,
                        fill: "var(--violet)",
                        stroke: "var(--bg)",
                        strokeWidth: 2,
                      }}
                      connectNulls
                      isAnimationActive={false}
                    >
                      <LabelList
                        content={makeLastPointLabel(
                          "Prince",
                          "var(--violet)",
                          v3PillarPoints.length - 1,
                          4,
                        )}
                      />
                    </Line>
                    <Line
                      type="monotone"
                      dataKey="princessPct"
                      name="Princess %"
                      stroke="var(--amber)"
                      strokeWidth={1.75}
                      dot={false}
                      activeDot={{
                        r: 4,
                        fill: "var(--amber)",
                        stroke: "var(--bg)",
                        strokeWidth: 2,
                      }}
                      connectNulls
                      isAnimationActive={false}
                    >
                      <LabelList
                        content={makeLastPointLabel(
                          "Princess",
                          "var(--amber)",
                          v3PillarPoints.length - 1,
                          4,
                        )}
                      />
                    </Line>
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </Panel>
        </div>
      )}

      {data && data.perCategory.length > 0 && (
        <Panel>
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="m-0 text-[20px] font-semibold text-text">Topic coverage</h2>
            <span className="tabular-nums text-[12px] text-text-muted">
              {data.topicsDone}/{data.topicsTotal} done · Cycle {data.topicCycle}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-x-8 gap-y-3 lg:grid-cols-2">
            {data.perCategory.map((row) => (
              <CoverageRow
                key={row.category}
                category={row.category}
                done={row.done}
                total={row.total}
              />
            ))}
          </div>
        </Panel>
      )}
    </div>
  );
}
