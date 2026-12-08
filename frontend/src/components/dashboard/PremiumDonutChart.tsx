import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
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
        <div className={`category-donut-placeholder ${loading ? "category-donut-loading" : ""}`}>
          {!loading && <span className="category-empty-icon">%</span>}
        </div>
      </div>
    </div>
  );
}

const DONUT_RADIUS = 36;

function arcPath(startAngle: number, endAngle: number) {
  const pointAt = (angle: number) => {
    const radians = (angle * Math.PI) / 180;
    return {
      x: 50 + DONUT_RADIUS * Math.cos(radians),
      y: 50 + DONUT_RADIUS * Math.sin(radians),
    };
  };
  const start = pointAt(startAngle);
  const end = pointAt(endAngle);
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${DONUT_RADIUS} ${DONUT_RADIUS} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

interface CategoryPoint { category: string; total: number }
interface Props { categories: CategoryPoint[]; isLoading: boolean }

export function PremiumDonutChart({ categories, isLoading }: Props) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const reduceMotion = useReducedMotion() ?? false;
  const topCats = categories.slice(0, 15);
  const total = topCats.reduce((s, c) => s + c.total, 0);

  const donutData = topCats.map((c, i) => ({
    name: CATEGORIES.find((cat) => cat.id === c.category)?.label ?? c.category,
    value: c.total,
    color: CATEGORIES.find((cat) => cat.id === c.category)?.tint ?? CATEGORIES[CATEGORIES.length - 1].tint,
    pct: total > 0 ? Math.round((c.total / total) * 100) : 0,
  }));

  let nextAngle = -90;
  const donutArcs = donutData.map((item) => {
    const sweep = total > 0 ? (item.value / total) * 360 : 0;
    const gap = Math.min(1.5, sweep * 0.15);
    const startAngle = nextAngle + gap / 2;
    const endAngle = nextAngle + sweep - gap / 2;
    nextAngle += sweep;
    return { ...item, path: arcPath(startAngle, endAngle) };
  });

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
        <svg viewBox="0 0 100 100" className="size-full overflow-visible" role="img" aria-label="Expense categories donut chart">
          {donutArcs.map((item, i) => {
            const selected = activeIndex === i;
            const visible = activeIndex === null || selected;
            return (
              <motion.path
                key={item.name}
                d={item.path}
                fill="none"
                stroke={item.color}
                strokeWidth="18"
                strokeLinecap="butt"
                pathLength={1}
                initial={reduceMotion ? false : { pathLength: 0, opacity: 0.35 }}
                animate={{ pathLength: 1, opacity: visible ? 1 : 0.28 }}
                transition={reduceMotion
                  ? { duration: 0 }
                  : { pathLength: { duration: 0.9, ease: "easeInOut", delay: i * 0.045 }, opacity: { duration: 0.18 } }}
                style={{
                  cursor: "pointer",
                  filter: selected ? `drop-shadow(0 0 7px ${item.color}88)` : "none",
                  transition: "filter 180ms ease-out",
                }}
                onMouseEnter={() => setActiveIndex(i)}
                onMouseLeave={() => setActiveIndex(null)}
              />
            );
          })}
        </svg>

        {/* Center label */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <motion.div
            key={centerItem?.name ?? "empty"}
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: reduceMotion ? 0 : 0.22, delay: reduceMotion ? 0 : 0.16 }}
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
