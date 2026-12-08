import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { PieChart, Pie, Cell, Sector, ResponsiveContainer, type SectorProps } from "recharts";
import { CATEGORIES } from "@/lib/store";

function CategoryPlaceholder({ loading }: { loading: boolean }) {
  return (
    <div className="category-chart-layout" aria-live={loading ? "polite" : undefined}>
      <div className="category-empty-copy">
        {loading ? (
          <>
            <div className="category-legend-skeleton shimmer" />
            <div className="category-legend-skeleton category-legend-skeleton-short shimmer" />
            <div className="category-legend-skeleton category-legend-skeleton-short shimmer" />
          </>
        ) : (
          <>
            <p className="text-sm font-semibold text-foreground">No category data yet</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Add an expense to see how your group spends.
            </p>
          </>
        )}
      </div>
      <div className="category-donut-size relative shrink-0" aria-hidden="true">
        <div className={`category-donut-placeholder ${loading ? "category-donut-loading shimmer" : ""}`}>
          {!loading && <span className="category-empty-icon">%</span>}
        </div>
      </div>
    </div>
  );
}

function ActiveDonutSector({
  cx = 0, cy = 0, innerRadius = 0, outerRadius = 0, startAngle = 0, endAngle = 0,
  fill = "#00C98A", payload,
}: SectorProps & { payload?: { color?: string } }) {
  const glow = payload?.color ?? "#65FFD0";
  return (
    <g>
      {/* Nested, transparent arc bands soften the halo without rectangular SVG filters. */}
      <Sector cx={cx} cy={cy} innerRadius={outerRadius + 1} outerRadius={outerRadius + 4}
        startAngle={startAngle} endAngle={endAngle} fill={glow} fillOpacity={0.1} />
      <Sector cx={cx} cy={cy} innerRadius={outerRadius + 3} outerRadius={outerRadius + 7}
        startAngle={startAngle} endAngle={endAngle} fill={glow} fillOpacity={0.045} />
      <Sector cx={cx} cy={cy} innerRadius={outerRadius + 6} outerRadius={outerRadius + 11}
        startAngle={startAngle} endAngle={endAngle} fill={glow} fillOpacity={0.018} />
      <Sector cx={cx} cy={cy} innerRadius={innerRadius} outerRadius={outerRadius}
        startAngle={startAngle} endAngle={endAngle} fill={fill} />
    </g>
  );
}

interface CategoryPoint { category: string; total: number }
interface Props { categories: CategoryPoint[]; isLoading: boolean }

export function PremiumDonutChart({ categories, isLoading }: Props) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const topCats = categories.slice(0, 15);
  const total = topCats.reduce((s, c) => s + c.total, 0);

  const donutData = topCats.map((c, i) => ({
    name: CATEGORIES.find((cat) => cat.id === c.category)?.label ?? c.category,
    value: c.total,
    color: CATEGORIES.find((cat) => cat.id === c.category)?.tint ?? CATEGORIES[CATEGORIES.length - 1].tint,
    pct: total > 0 ? Math.round((c.total / total) * 100) : 0,
  }));

  const centerItem = activeIndex !== null ? donutData[activeIndex] : donutData[0];

  const viewState = isLoading ? "loading" : topCats.length === 0 ? "empty" : "chart";

  return (
    <div className="category-chart-motion" aria-live={isLoading ? "polite" : undefined}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={viewState}
          className="category-chart-stage"
          initial={{ opacity: 0, y: 10, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -5, scale: 0.99 }}
          transition={{ duration: 0.32, ease: "easeOut" }}
        >
          {viewState !== "chart" ? (
            <CategoryPlaceholder loading={viewState === "loading"} />
          ) : (
    <div className="category-chart-layout">

      {/* LEFT: legend */}
      <div className="category-legend flex flex-col gap-2.5 w-[130px] shrink-0">
        {donutData.map((item, i) => (
          <div
            key={i}
            className="flex items-center gap-2 cursor-pointer group"
            onMouseEnter={() => setActiveIndex(i)}
            onMouseLeave={() => setActiveIndex(null)}
          >
            <div
              className="size-2.5 rounded-full shrink-0 transition-transform duration-150 group-hover:scale-125"
              style={{
                background: item.color,
                boxShadow: activeIndex === i ? `0 0 5px color-mix(in srgb, ${item.color} 38%, transparent)` : "none",
              }}
            />
            <span className={`text-xs font-medium transition-colors truncate ${
              activeIndex === i ? "text-foreground" : "text-muted-foreground"
            }`} style={{
              maxWidth: "72px",
              textShadow: "none",
            }}>
              {item.name}
            </span>
            <span className={`text-xs font-bold tabular ml-auto shrink-0 ${
              activeIndex === i ? "text-foreground" : "text-muted-foreground/70"
            }`}>
              {item.pct}%
            </span>
          </div>
        ))}
      </div>

      {/* RIGHT: donut — no Tooltip so zero rectangle flash */}
      <div className="category-donut-size relative shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart margin={{ top: 20, right: 20, bottom: 20, left: 20 }}>
            <Pie
              data={donutData}
              cx="50%"
              cy="50%"
              innerRadius="58%"
              outerRadius="95%"
              paddingAngle={1.5}
              dataKey="value"
              activeIndex={activeIndex ?? undefined}
              activeShape={ActiveDonutSector}
              strokeWidth={0}
              animationBegin={0}
              animationDuration={900}
              onMouseEnter={(_, index) => setActiveIndex(index)}
              onMouseLeave={() => setActiveIndex(null)}
              isAnimationActive
            >
              {donutData.map((entry, i) => (
                <Cell
                  key={i}
                  fill={entry.color}
                  opacity={activeIndex === null || activeIndex === i ? 1 : 0.3}
                  style={{
                    cursor: "pointer",
                    transition: "opacity 0.15s",
                    outline: "none",
                  }}
                />
              ))}
            </Pie>
            {/* No <Tooltip> — that's what causes the rectangle overlay */}
          </PieChart>
        </ResponsiveContainer>

        {/* Center label */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <motion.div
            key={centerItem?.name ?? "empty"}
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.18 }}
            className="text-center"
          >
            <div className="text-2xl font-black text-foreground leading-none tabular">
              {centerItem?.pct ?? 0}%
            </div>
            <div className="text-[10px] text-muted-foreground mt-0.5 leading-tight max-w-[60px] text-center truncate">
              {centerItem?.name ?? ""}
            </div>
          </motion.div>
        </div>
      </div>
    </div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
