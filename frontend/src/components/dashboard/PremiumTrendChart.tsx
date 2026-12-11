import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Customized,
  Tooltip, ResponsiveContainer,
} from "recharts";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

export interface MonthlyPoint { month: string; amount: number }

interface TrendGraphPoint {
  x?: number;
  y?: number;
  payload?: { month?: string; amount?: number };
}

function DrawnTrendStroke({ formattedGraphicalItems, reduceMotion = false }: {
  formattedGraphicalItems?: Array<{ props?: { points?: TrendGraphPoint[] } }>;
  reduceMotion?: boolean;
}) {
  const points = formattedGraphicalItems?.[0]?.props?.points?.filter(
    (point): point is TrendGraphPoint & { x: number; y: number } =>
      Number.isFinite(point.x) && Number.isFinite(point.y),
  ) ?? [];

  if (points.length < 2) return null;

  const pathData = points
    .map((point, index) => `${index === 0 ? "M" : "L"}${point.x},${point.y}`)
    .join(" ");
  const seriesKey = points.map((point) => `${point.payload?.month ?? ""}:${point.payload?.amount ?? ""}`).join("|");
  const lastPoint = points[points.length - 1];

  return (
    <g>
      <motion.path
        key={seriesKey}
        d={pathData}
        fill="none"
        stroke="#22c9a0"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={reduceMotion ? false : { pathLength: 0, opacity: 0.7 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: reduceMotion ? 0 : 1.1, ease: "easeInOut", delay: reduceMotion ? 0 : 0.08 }}
      />
      <circle cx={lastPoint.x} cy={lastPoint.y} r={4} fill="white" stroke="#22c9a0" strokeWidth={2.5} />
    </g>
  );
}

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
  const reduceMotion = useReducedMotion() ?? false;
  const viewState = isLoading ? "loading" : data.length === 0 ? "empty" : "chart";
  const contentHeight = height === "100%" ? "100%" : height;

  if (viewState !== "chart") {
    return (
      <div className="trend-chart-stage w-full" style={{ height: contentHeight }} aria-live={isLoading ? "polite" : undefined}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={viewState}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.28, ease: "easeOut" }}
            className={`h-full w-full rounded-2xl ${isLoading ? "bg-muted shimmer" : "flex items-center justify-center text-sm text-muted-foreground"}`}
          >
            {!isLoading && "No data yet"}
          </motion.div>
        </AnimatePresence>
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
    <div className="trend-chart-stage w-full" style={{ height: contentHeight }}>
      <AnimatePresence mode="wait" initial={false}>
       <motion.div
         key="chart"
         initial={{ opacity: 0, y: 10, scale: 0.99 }}
         animate={{ opacity: 1, y: 0, scale: 1 }}
         exit={{ opacity: 0, y: -4 }}
         transition={{ duration: 0.34, ease: "easeOut" }}
         className="h-full w-full min-h-0"
       >
    <ResponsiveContainer width="100%" height="100%">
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
            return `₹${Math.round(v).toLocaleString("en-IN")}`;
          }}
          tick={{ fontSize: 10, fill: "#94a3b8" }}
        />

        <Tooltip
          content={<PeakTooltip />}
          cursor={{ stroke: "#22c9a0", strokeWidth: 1.5, strokeDasharray: "4 4" }}
          filterNull
        />

        <Area
          type="linear"
          dataKey="amount"
          stroke="transparent"
          strokeWidth={0}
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
                    <text
                      x={isLatest ? cx - 8 : cx}
                      y={cy - 16}
                      textAnchor={isLatest ? "end" : "middle"}
                      fontSize={10}
                      fontWeight={700}
                      fill="#16a34a"
                    >
                      ₹{peak.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                    </text>
                  )}
                </g>
              );
            }
            return <circle key={`dot-${cx}`} cx={cx} cy={cy} r={3.5} fill="white" stroke="#22c9a0" strokeWidth={2} />;
          }}
          activeDot={{ r: 6, fill: "#22c9a0", stroke: "white", strokeWidth: 2 }}
          animationDuration={900}
          animationBegin={0}
          animationEasing="ease-out"
          isAnimationActive={!reduceMotion}
        />
        <Customized component={DrawnTrendStroke} reduceMotion={reduceMotion} />
      </AreaChart>
    </ResponsiveContainer>
       </motion.div>
      </AnimatePresence>
    </div>
  );
}
