import { useEffect, useState } from "react";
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
import { api, type ProgressData, type ProgressPoint } from "@/api";
import { Button, EmptyState, MetricTile, Panel } from "@/components/ui";

type ChartSpec = {
  key: keyof Pick<
    ProgressPoint,
    "umUhPerMin" | "candidateFillersPerMin" | "wpmOverall" | "longPauseCount" | "selfScore"
  >;
  title: string;
  unit: string;
  comfortableBand?: [number, number];
};

const chartSpecs: ChartSpec[] = [
  { key: "umUhPerMin", title: "um/uh per min", unit: "/min" },
  { key: "candidateFillersPerMin", title: "Candidate fillers per min", unit: "/min" },
  {
    key: "wpmOverall",
    title: "Words per minute",
    unit: "WPM",
    comfortableBand: [130, 160],
  },
  { key: "longPauseCount", title: "Long pauses", unit: "" },
  { key: "selfScore", title: "Self-score", unit: "/100" },
];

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

  const points = data?.points ?? [];
  const streak = data?.streakDays ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="m-0 text-[28px] font-semibold leading-tight text-text">Progress</h1>

      <div className="grid grid-cols-2 gap-4 max-w-[520px]">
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
        <div className="grid grid-cols-2 gap-4">
          {chartSpecs.map((spec) => (
            <Panel key={spec.key} compact>
              <div className="mb-3 flex items-center justify-between">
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
                    <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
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
                      allowDecimals={spec.key !== "longPauseCount" && spec.key !== "selfScore"}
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
        </div>
      )}
    </div>
  );
}
