import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer,
} from "recharts";

export interface MonthlyPoint { month: string; amount: number }

function PeakTooltip({ active, payload, label }: { active?: boolean; payload?: { value: number }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-2xl bg-card border border-border px-3 py-2 shadow-[0_8px_30px_rgba(0,0,0,.14)]">
      <div className="text-xs text-muted-foreground mb-0.5">{label}</div>
      <div className="text-sm font-bold text-emerald-600">
        ₹{Number(payload[0].value).toLocaleString("en-IN")}
      </div>
    </div>
  );
}

interface Props {
  data: MonthlyPoint[];
  isLoading: boolean;
  height?: number | string;
}

export function PremiumTrendChart({ data, isLoading, height = 160 }: Props) {
  if (isLoading) {
    return <div className="w-full rounded-2xl bg-muted shimmer" style={{ height: height === "100%" ? "100%" : height }} />;
  }
  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center text-sm text-muted-foreground" style={{ height: height === "100%" ? "100%" : height }}>
        No data yet
      </div>
    );
  }

  // Always prepend a ₹0 origin point so the curve starts from zero
  // If only one real data point, also append an identical point so recharts draws a line
  const chartData: MonthlyPoint[] = [
    { month: "", amount: 0 },
    ...data,
  ];

  const peak = Math.max(...data.map((d) => d.amount));

  function niceMax(val: number): number {
    if (val <= 0) return 500;
    const magnitude = Math.pow(10, Math.floor(Math.log10(val)));
    const step = magnitude >= 1000 ? magnitude / 2 : magnitude;
    return Math.ceil(val / step) * step;
  }
  const yMax = niceMax(peak);
  const yStep = yMax <= 1000 ? Math.round(yMax / 4) : Math.round(yMax / 4 / 100) * 100;
  const yTicks = Array.from({ length: 5 }, (_, i) => i * yStep);

  // Index of the current/latest real data point within chartData
  const latestIndex = chartData.length - 1;

  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={chartData} margin={{ top: 28, right: 8, left: 10, bottom: 0 }}>
        <defs>
          <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22c9a0" stopOpacity={0.30} />
            <stop offset="85%" stopColor="#22c9a0" stopOpacity={0.02} />
          </linearGradient>
        </defs>

        <CartesianGrid
          strokeDasharray="3 3"
          stroke="var(--color-border, #e2e8f0)"
          horizontal
          vertical={false}
        />

        <XAxis
          dataKey="month"
          tick={{ fontSize: 10, fill: "#94a3b8" }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          ticks={yTicks}
          domain={[0, yMax]}
          axisLine={false}
          tickLine={false}
          tickFormatter={(v: number) => {
            if (v === 0) return "₹0";
            if (v >= 1000) return `₹${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k`;
            return `₹${v}`;
          }}
          tick={{ fontSize: 10, fill: "#94a3b8" }}
        />

        <Tooltip
          content={<PeakTooltip />}
          cursor={{ stroke: "#22c9a0", strokeWidth: 1.5, strokeDasharray: "4 4" }}
          filterNull
        />

        <Area
          type="monotoneX"
          dataKey="amount"
          stroke="#22c9a0"
          strokeWidth={2.5}
          fill="url(#trendFill)"
          dot={(props) => {
            const { cx, cy, index, payload } = props;
            // Skip the synthetic ₹0 origin point
            if (index === 0 && payload.month === "") return <g key="origin-hidden" />;
            const isPeak = payload.amount === peak && peak > 0;
            const isLatest = index === latestIndex;
            if (isPeak || isLatest) {
              return (
                <g key={`dot-highlight-${cx}`}>
                  <circle cx={cx} cy={cy} r={10} fill="#22c9a0" fillOpacity={0.18} />
                  <circle cx={cx} cy={cy} r={5} fill="white" stroke="#22c9a0" strokeWidth={2.5} />
                  {isPeak && (
                    <text x={cx} y={cy - 16} textAnchor="middle" fontSize={10} fontWeight={700} fill="#16a34a">
                      {peak >= 1000 ? `₹${(peak / 1000).toFixed(1)}k` : `₹${peak}`}
                    </text>
                  )}
                </g>
              );
            }
            return <circle key={`dot-${cx}`} cx={cx} cy={cy} r={3.5} fill="white" stroke="#22c9a0" strokeWidth={2} />;
          }}
          activeDot={{ r: 6, fill: "#22c9a0", stroke: "white", strokeWidth: 2 }}
          animationDuration={900}
          animationEasing="ease-out"
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
