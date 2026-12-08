import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Wallet, Handshake, Receipt, ArrowRight,
  Plus, X, IndianRupee, MessageSquare, CheckCircle2,
  ArrowDownLeft, ArrowUpRight,
} from "lucide-react";
import { motion, AnimatePresence, useInView } from "framer-motion";
import { toast } from "sonner";
import { AppShell, DesktopTopBar } from "@/components/AppShell";
import { ExpenseDetailDialog } from "@/components/ExpenseDetailDialog";
import { RecentExpensesList } from "@/components/dashboard/RecentExpensesList";
import { WalletIllustration } from "@/components/dashboard/WalletIllustration";
import { BackgroundWaves } from "@/components/dashboard/BackgroundWaves";
import { PremiumDonutChart } from "@/components/dashboard/PremiumDonutChart";
import { PremiumTrendChart, type MonthlyPoint } from "@/components/dashboard/PremiumTrendChart";
import { BalancesCard } from "@/components/dashboard/BalancesCard";
import { useSheet } from "@/lib/sheet";
import { useAuth } from "@/lib/auth";
import {
  type ApiExpense, type ApiSettlement,
  balanceApi, expenseApi, groupApi, summaryApi, settlementApi,
} from "@/lib/api/endpoints";
import { QK } from "@/lib/queryKeys";
import { formatINR } from "@/lib/format";
import { type PairDebt, buildPairDebts } from "@/routes/settlement";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "Splitit - Home" }] }),
  component: Dashboard,
});

type PillTab = "balances" | "settlement" | "expenses";

// ── Count-up hook ─────────────────────────────────────────────────────────────
function useCountUp(target: number, durationMs = 900, startDelay = 300) {
  const [value, setValue] = useState(0);
  const raf = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (raf.current) cancelAnimationFrame(raf.current);
    if (timer.current) clearTimeout(timer.current);
    setValue(0);
    timer.current = setTimeout(() => {
      const start = performance.now();
      const tick = (now: number) => {
        const elapsed = now - start;
        const eased = 1 - Math.pow(1 - Math.min(elapsed / durationMs, 1), 3);
        setValue(target * eased);
        if (elapsed < durationMs) raf.current = requestAnimationFrame(tick);
      };
      raf.current = requestAnimationFrame(tick);
    }, startDelay);
    return () => {
      if (raf.current) cancelAnimationFrame(raf.current);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [target, durationMs, startDelay]);
  return value;
}

// ── Tab bar — merged INTO the card beneath balance card ──────────────────────
function TabBar({ active, onChange }: { active: PillTab; onChange: (t: PillTab) => void }) {
  const tabs: { id: PillTab; label: string; icon: React.ElementType }[] = [
    { id: "expenses",   label: "Expenses",   icon: Receipt   },
    { id: "settlement", label: "Settlement", icon: Handshake },
    { id: "balances",   label: "Balance",    icon: Wallet    },
  ];
  return (
    <div className="flex gap-1 p-1 bg-muted/60 rounded-2xl">
      {tabs.map((t) => {
        const Icon = t.icon;
        const isActive = active === t.id;
        return (
          <button
            key={t.id}
            onClick={() => onChange(t.id)}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-1.5 rounded-xl text-xs font-semibold transition-all duration-200 ${
              isActive
                ? "gradient-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Icon className="size-3.5 shrink-0" />
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

// ── Avatar ────────────────────────────────────────────────────────────────────
function Avatar({ src, name, size = "sm" }: { src?: string; name: string; size?: "sm" | "xs" }) {
  const dim = size === "xs" ? "size-6" : "size-7";
  return (
    <div className={`${dim} rounded-full bg-muted overflow-hidden grid place-items-center shrink-0 ring-2 ring-border`}>
      {src
        ? <img src={src} alt={name} className="size-full object-cover" />
        : <span className="text-[9px] font-bold text-muted-foreground">{name[0]?.toUpperCase()}</span>}
    </div>
  );
}

// ── Settlement panel ──────────────────────────────────────────────────────────
function HomeSettlementPanel({
  expenses, settlements, userId, activeGroupId,
}: {
  expenses: ApiExpense[];
  settlements: ApiSettlement[];
  userId?: string;
  activeGroupId: string | null;
}) {
  const qc = useQueryClient();
  const [showSettle, setShowSettle] = useState(false);
  const [selected, setSelected] = useState<PairDebt | null>(null);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");

  const pairDebts = buildPairDebts(expenses, settlements);
  const myDebts   = pairDebts.filter((d) => d.fromId === userId);
  const myCredits = pairDebts.filter((d) => d.toId   === userId);
  const pendingForMe = settlements.filter((s) => s.status === "pending" && s.toUser._id === userId);

  const mutation = useMutation({
    mutationFn: (debt: PairDebt) =>
      settlementApi.request(debt.toId, amount ? parseFloat(amount) : debt.netOwed, note || undefined),
    onSuccess: () => {
      toast.success("Settlement request sent!");
      qc.invalidateQueries({ queryKey: QK.settlements(activeGroupId) });
      qc.invalidateQueries({ queryKey: QK.expenses(activeGroupId) });
      setShowSettle(false); setSelected(null); setAmount(""); setNote("");
    },
    onError: () => toast.error("Failed to send request"),
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => settlementApi.approve(id),
    onSuccess: () => {
      toast.success("Approved!");
      qc.invalidateQueries({ queryKey: QK.settlements(activeGroupId) });
      qc.invalidateQueries({ queryKey: ["balances"] });
    },
    onError: () => toast.error("Failed to approve"),
  });

  return (
    <div className="space-y-2.5">
      {myDebts.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">You owe</p>
            {!showSettle && (
              <button onClick={() => setShowSettle(true)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary bg-primary/10 hover:bg-primary/18 px-2.5 py-1 rounded-full transition-colors">
                <Plus className="size-2.5" /> Settle up
              </button>
            )}
          </div>
          <div className="space-y-1.5">
            {myDebts.map((d) => (
              <div key={d.toId} className="flex items-center gap-2 px-3 py-2 rounded-xl bg-red-500/5 border border-red-500/15">
                <Avatar src={d.fromAvatar} name={d.fromName} />
                <ArrowRight className="size-3 text-muted-foreground/40 shrink-0" />
                <Avatar src={d.toAvatar} name={d.toName} />
                <div className="flex-1 min-w-0 ml-1">
                  <p className="text-xs font-medium truncate">
                    <span className="text-red-400">You</span>
                    <span className="text-muted-foreground mx-1">→</span>
                    {d.toName}
                  </p>
                  {d.settled > 0 && <p className="text-[10px] text-emerald-500">{formatINR(d.settled)} paid</p>}
                </div>
                <span className="text-xs font-bold text-red-400 tabular shrink-0">{formatINR(d.netOwed)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <AnimatePresence>
        {showSettle && (
          <motion.div key="settle-form" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <div className="rounded-2xl bg-card border border-border p-3.5 space-y-2.5 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold">Settle up</p>
                <button onClick={() => { setShowSettle(false); setSelected(null); }}
                  className="size-5 rounded-full bg-muted grid place-items-center">
                  <X className="size-2.5 text-muted-foreground" />
                </button>
              </div>
              <div className="space-y-1.5">
                {myDebts.map((d) => (
                  <button key={d.toId} onClick={() => { setSelected(d); setAmount(d.netOwed.toFixed(0)); }}
                    className={`w-full flex items-center gap-2 p-2 rounded-xl border transition-all text-left ${
                      selected?.toId === d.toId ? "border-primary bg-primary/8" : "border-border hover:border-primary/40"
                    }`}>
                    <Avatar src={d.toAvatar} name={d.toName} />
                    <span className="flex-1 text-xs font-semibold">{d.toName}</span>
                    <span className="text-xs font-bold text-red-400 tabular">{formatINR(d.netOwed)}</span>
                  </button>
                ))}
              </div>
              <AnimatePresence>
                {selected && (
                  <motion.div key="fields" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }} className="space-y-2 overflow-hidden">
                    <div className="relative">
                      <IndianRupee className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3 text-muted-foreground" />
                      <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)}
                        className="w-full rounded-xl border border-border bg-background pl-7 pr-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary/40" min={1} />
                    </div>
                    <div className="relative">
                      <MessageSquare className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3 text-muted-foreground" />
                      <input type="text" value={note} onChange={(e) => setNote(e.target.value)}
                        placeholder="Note (e.g. Cash, GPay)"
                        className="w-full rounded-xl border border-border bg-background pl-7 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40" />
                    </div>
                    <button disabled={mutation.isPending || !amount || parseFloat(amount) <= 0}
                      onClick={() => mutation.mutate(selected)}
                      className="w-full rounded-xl gradient-primary text-primary-foreground py-2 text-xs font-semibold disabled:opacity-50 flex items-center justify-center gap-1.5">
                      {mutation.isPending
                        ? <><span className="size-3 border-2 border-white/40 border-t-white rounded-full animate-spin" /> Sending…</>
                        : <>Send to {selected.toName} <ArrowRight className="size-3" /></>}
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {myCredits.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Owed to you</p>
          <div className="space-y-1.5">
            {myCredits.map((d) => (
              <div key={d.fromId} className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-500/5 border border-emerald-500/15">
                <Avatar src={d.fromAvatar} name={d.fromName} />
                <ArrowRight className="size-3 text-muted-foreground/40 shrink-0" />
                <Avatar src={d.toAvatar} name={d.toName} />
                <p className="flex-1 min-w-0 text-xs font-medium truncate ml-1">
                  {d.fromName}<span className="text-muted-foreground mx-1">→</span>
                  <span className="text-emerald-400">you</span>
                </p>
                <span className="text-xs font-bold text-emerald-400 tabular shrink-0">{formatINR(d.netOwed)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {pendingForMe.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Needs approval</p>
          <div className="space-y-1.5">
            {pendingForMe.map((s) => (
              <div key={s._id} className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500/5 border border-amber-500/15">
                <Avatar src={s.fromUser.avatar} name={s.fromUser.name} />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium">{s.fromUser.name} → <span className="text-amber-400">you</span></p>
                  {s.note && <p className="text-[10px] text-muted-foreground">{s.note}</p>}
                </div>
                <span className="text-xs font-bold tabular shrink-0">{formatINR(s.amount)}</span>
                <button onClick={() => approveMutation.mutate(s._id)} disabled={approveMutation.isPending}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 px-2 py-1 rounded-full transition-colors disabled:opacity-50">
                  <CheckCircle2 className="size-3" /> OK
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {myDebts.length === 0 && myCredits.length === 0 && pendingForMe.length === 0 && (
        <div className="flex items-center gap-2 px-3 py-3 rounded-xl bg-emerald-500/5 border border-emerald-500/15">
          <CheckCircle2 className="size-4 text-emerald-400 shrink-0" />
          <p className="text-xs font-medium text-emerald-400">All settled up!</p>
        </div>
      )}
    </div>
  );
}

// ── Card icon in gradient-balance color ───────────────────────────────────────
function CardIcon({ children }: { children: React.ReactNode }) {
  return (
    <div className="size-7 rounded-xl grid place-items-center shrink-0"
      style={{ background: "linear-gradient(135deg, oklch(0.72 0.18 155) 0%, oklch(0.62 0.22 245) 100%)" }}>
      {children}
    </div>
  );
}

// ── Main Dashboard ────────────────────────────────────────────────────────────
function Dashboard() {
  const { user } = useAuth();
  const openSheet = useSheet((s) => s.openSheet);
  const [selectedExpense, setSelectedExpense] = useState<ApiExpense | null>(null);
  const [activeTab, setActiveTab] = useState<PillTab>("expenses");
  const activeGroupId = user?.groupId ?? null;

  // Warm the group cache (consumed by DesktopTopBar's GroupSwitcher)
  useQuery({
    queryKey: QK.group(activeGroupId),
    queryFn: () => groupApi.current().then((r) => r.data.data),
    enabled: !!activeGroupId,
  });
  const { data: allBalances = [], isLoading: balLoading } = useQuery({
    queryKey: QK.balances(activeGroupId),
    queryFn: () => balanceApi.all().then((r) => r.data.data),
    enabled: !!activeGroupId,
  });
  const { data: expensesData, isLoading: expLoading } = useQuery({
    queryKey: QK.expenses(activeGroupId),
    queryFn: () => expenseApi.list({ limit: 200 }).then((r) => r.data.data),
    enabled: !!activeGroupId,
  });
  const { data: settlementsData = [] } = useQuery({
    queryKey: QK.settlements(activeGroupId),
    queryFn: () => settlementApi.list().then((r) => r.data.data),
    enabled: !!activeGroupId,
  });
  const { data: catData = [], isLoading: catLoading } = useQuery({
    queryKey: QK.summaryCategory(activeGroupId),
    queryFn: () => summaryApi.category().then((r) => r.data.data),
    enabled: !!activeGroupId,
  });

  const balances = allBalances.filter((b: (typeof allBalances)[0]) => !b.isGuest);
  const myBalance = balances.find((b: (typeof allBalances)[0]) => b.userId === user?._id);
  const netBalance = myBalance?.netBalance ?? 0;
  const toCollect = Math.max(netBalance, 0);
  const toPay = Math.max(-netBalance, 0);
  const allExpenses = Array.isArray(expensesData) ? expensesData : [];
  const recentExpenses = allExpenses.filter((e) => !e.isDeleted).slice(0, 5);
  const totalSpent = allExpenses.filter((e) => !e.isDeleted).reduce((s, e) => s + e.amount, 0);
  const myExpenses = allExpenses.filter((e) => e.paidBy?._id === user?._id && !e.isDeleted);
  const myTotalSpent = myExpenses.reduce((s, e) => s + e.amount, 0);

  // Monthly trend
  const monthlyMap = new Map<string, { amount: number; label: string }>();
  for (const e of allExpenses) {
    const d = new Date(e.createdAt);
    const sortKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleDateString("en-IN", { month: "short", day: "numeric" });
    const existing = monthlyMap.get(sortKey);
    monthlyMap.set(sortKey, { amount: (existing?.amount ?? 0) + e.amount, label });
  }
  const monthly: MonthlyPoint[] = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-6)
    .map(([, v]) => ({ month: v.label, amount: v.amount }));

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const firstName = user?.name?.split(" ")[0] ?? "there";

  // Count-up
  const cardRef = useRef<HTMLDivElement>(null);
  const inView = useInView(cardRef, { once: true, margin: "-40px" });
  const absNet = Math.abs(netBalance);
  const animNet     = useCountUp(inView ? absNet      : 0, 900,  200);
  const animCollect = useCountUp(inView ? toCollect   : 0, 700,  750);
  const animPay     = useCountUp(inView ? toPay       : 0, 700,  850);
  const animMy      = useCountUp(inView ? myTotalSpent: 0, 800, 1050);
  const animGroup   = useCountUp(inView ? totalSpent  : 0, 800, 1050);

  const netPrefix = netBalance > 0 ? "+" : netBalance < 0 ? "−" : "";
  const targetNetText = `${netPrefix}₹${Math.round(absNet).toLocaleString("en-IN")}`;
  const netFontScale = Math.min(15, 75 / targetNetText.length);
  const pillAmountLength = Math.max(
    `₹${Math.round(toCollect).toLocaleString("en-IN")}`.length,
    `₹${Math.round(toPay).toLocaleString("en-IN")}`.length,
  );
  const pillAmountFontScale = Math.min(12, 68 / pillAmountLength);

  return (
    <AppShell hideTopBar dashboardLayout>
      <BackgroundWaves />

      {/* ── HEADER: greeting (left) + group selector + theme toggle (right) ── */}
      <div className="relative z-20 flex items-center justify-between gap-4 mb-3 shrink-0">
        <h1
          className="text-2xl font-extrabold leading-tight text-foreground truncate"
          style={{ fontFamily: "'Pacifico', 'Inter', system-ui, sans-serif" }}
        >
          {greeting}, {firstName} 👋
        </h1>
        <div className="hidden md:flex items-center gap-2 shrink-0">
          <DesktopTopBar />
        </div>
      </div>

      {/* ── MAIN GRID — 4 direct children, shared row heights ── */}
      <div className="dashboard-grid relative z-10 grid grid-cols-1 lg:grid-cols-2 gap-4">

        {/* ── NET BALANCE — auto-placed: col 1, row 1 ── */}
        <div
          ref={cardRef}
          className="dashboard-card balance-card relative overflow-hidden rounded-3xl gradient-balance text-white"
          style={{ boxShadow: "0 8px 22px rgba(0,0,0,.10), 0 4px 12px rgba(0,128,170,.08)" }}
        >
            <div className="absolute inset-0 opacity-[0.04] pointer-events-none"
              style={{
                backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`,
                backgroundSize: "128px 128px",
              }} />
            <div className="absolute -top-16 -right-12 size-56 rounded-full bg-white/15 blur-3xl pointer-events-none" />
            <div className="absolute -bottom-12 -left-8 size-40 rounded-full bg-white/10 blur-2xl pointer-events-none" />
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent pointer-events-none" />

            <div className="balance-content relative flex h-full flex-col p-4 sm:p-5">
              <div className="balance-hero relative z-10 min-w-0">
                  <p className="text-base font-extrabold tracking-tight text-white/80">Your net balance</p>
                  {balLoading ? (
                    <div className="mt-2 h-10 w-32 bg-white/20 rounded-2xl animate-pulse" />
                  ) : (
                    <motion.div
                      className="flex flex-col items-start"
                      initial={{ opacity: 0, y: 12 }}
                      animate={inView ? { opacity: 1, y: 0 } : {}}
                      transition={{ duration: 0.5, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
                    >
                      <div
                        className="balance-amount mt-2 whitespace-nowrap font-extrabold tabular tracking-tight leading-none"
                        style={{ fontSize: `clamp(1rem, ${netFontScale}cqi, 4.5rem)` }}
                      >
                        {netPrefix}₹{Math.round(animNet).toLocaleString("en-IN")}
                      </div>
                      <p className="balance-status mt-2 text-sm font-medium text-white/80">
                        {netBalance >= 0 ? "You are owed" : "You owe in total"}
                      </p>
                    </motion.div>
                  )}
              </div>

              <div className="balance-art pointer-events-none" aria-hidden="true">
                <WalletIllustration size={280} />
              </div>

              <div className="balance-actions relative z-10 mt-3 grid grid-cols-2 items-center gap-3 pt-0">
                {[
                  { label: "To collect", animValue: animCollect, targetValue: toCollect, Icon: ArrowDownLeft, delay: 0.75 },
                  { label: "To pay",     animValue: animPay,     targetValue: toPay,     Icon: ArrowUpRight,  delay: 0.88 },
                ].map(({ label, animValue, targetValue, Icon, delay }) => {
                  return (
                  <motion.div
                    key={label}
                    initial={{ opacity: 0, y: 10, scale: 0.96 }}
                    animate={inView && !balLoading ? { opacity: 1, y: 0, scale: 1 } : {}}
                    transition={{ duration: 0.45, delay, ease: [0.16, 1, 0.3, 1] }}
                    whileHover={{ y: -2, scale: 1.02 }}
                    className="balance-action-pill w-full min-w-0 rounded-full bg-white/15 backdrop-blur-sm py-2.5 px-4 border border-white/20 flex items-center justify-center gap-2.5 shadow-sm"
                  >
                    <div className="size-9 rounded-full bg-white/25 backdrop-blur-sm grid place-items-center shrink-0">
                      <Icon className="size-4 text-white" />
                    </div>
                    <div className="balance-action-copy min-w-0">
                      <div className="text-white/80 text-xs font-semibold leading-none mb-1 whitespace-nowrap">{label}</div>
                      <div
                        className="whitespace-nowrap font-extrabold tabular leading-none"
                        style={{ fontSize: `clamp(0.625rem, ${pillAmountFontScale}cqi, 1.25rem)` }}
                      >
                        ₹{Math.round(animValue).toLocaleString("en-IN")}
                      </div>
                    </div>
                  </motion.div>
                  );
                })}
              </div>

              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={inView && !balLoading ? { opacity: 1, y: 0 } : {}}
                transition={{ duration: 0.4, delay: 1.05 }}
                className="relative z-10 mt-auto pt-4 border-t border-white/25"
              >
                <div className="balance-footer-row flex items-center gap-2">
                  <div className="balance-footer-label flex items-center gap-2 text-white/75 text-sm font-semibold shrink-0">
                    <Receipt className="size-4" />
                    Total spent
                  </div>
                  <div className="balance-footer-metrics ml-auto flex items-center gap-1.5 text-sm">
                    <span className="font-extrabold tabular">₹{Math.round(animMy).toLocaleString("en-IN")}</span>
                    <span className="text-white/50">by me</span>
                    <span className="h-3.5 w-px bg-white/30 mx-0.5" />
                    <span className="font-extrabold tabular">₹{Math.round(animGroup).toLocaleString("en-IN")}</span>
                    <span className="text-white/50">group</span>
                  </div>
                </div>
              </motion.div>
            </div>
        </div>

        {/* ── BY CATEGORY — auto-placed: col 2, row 1 ── */}
        <motion.div
          initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.1 }}
          className="dashboard-card category-card flex flex-col rounded-3xl bg-card border border-border shadow-[var(--shadow-card)] p-4 relative overflow-hidden"
        >
          <div className="absolute bottom-0 inset-x-0 pointer-events-none opacity-20">
            <svg viewBox="0 0 400 50" preserveAspectRatio="none" style={{ width: "100%", height: "50px" }}>
              <defs>
                <linearGradient id="cw" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#a7f3d0" stopOpacity="0.9" />
                  <stop offset="100%" stopColor="#6ee7b7" stopOpacity="0.1" />
                </linearGradient>
              </defs>
              <path d="M0 25 C80 8 160 42 240 20 C320 0 360 32 400 15 L400 50 L0 50 Z" fill="url(#cw)" />
              <path d="M0 36 C100 16 200 46 300 28 C360 15 390 40 400 30 L400 50 L0 50 Z" fill="url(#cw)" fillOpacity="0.5" />
            </svg>
          </div>
          <div className="flex items-center gap-2 mb-2">
            <CardIcon>
              <svg className="size-4 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
                <path d="M18 20V10M12 20V4M6 20v-6" strokeLinecap="round" />
              </svg>
            </CardIcon>
            <h2 className="text-base font-bold">By Category</h2>
          </div>
          <motion.div
            key={`category-${activeGroupId ?? "none"}`}
            className="category-chart-motion"
            initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: "easeOut" }}
          >
            <PremiumDonutChart categories={catData} isLoading={catLoading && !!activeGroupId} />
          </motion.div>
        </motion.div>

        {/* ── TAB PANEL — auto-placed: col 1, row 2 ── */}
        <div
          className="dashboard-card min-h-0 rounded-3xl bg-card border border-border shadow-[var(--shadow-card)] flex flex-col overflow-hidden"
        >
          <div className="p-3 border-b border-border/60 shrink-0">
            <TabBar active={activeTab} onChange={setActiveTab} />
          </div>
          <div className="dashboard-tab-content flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar p-4">
            <AnimatePresence mode="wait">
              {activeTab === "balances" && (
                <motion.div key={`balances-${activeGroupId ?? "none"}`} className="h-full"
                  initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }}>
                  <BalancesCard balances={balances} currentUserId={user?._id} isLoading={balLoading && !!activeGroupId} noWrapper />
                </motion.div>
              )}
              {activeTab === "settlement" && (
                <motion.div key="settlement"
                  initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }}>
                  <HomeSettlementPanel expenses={allExpenses} settlements={settlementsData}
                    userId={user?._id} activeGroupId={activeGroupId} />
                </motion.div>
              )}
              {activeTab === "expenses" && (
                <motion.div key="expenses"
                  initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }}>
                  <RecentExpensesList expenses={recentExpenses} isLoading={expLoading && !!activeGroupId}
                    onAddFirst={() => openSheet()} onSelect={setSelectedExpense} />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* ── MONTHLY TREND — auto-placed: col 2, row 2 ── */}
        <motion.div
          initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.18 }}
          className="dashboard-card min-h-0 rounded-3xl bg-card border border-border shadow-[var(--shadow-card)] p-5 flex flex-col overflow-hidden"
        >
          <div className="flex items-center justify-between mb-2 shrink-0">
            <div className="flex items-center gap-2">
              <CardIcon>
                <svg className="size-4 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
                  <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </CardIcon>
              <h2 className="text-base font-bold">Monthly Trend</h2>
            </div>
            <span className="text-[11px] font-medium text-muted-foreground bg-muted px-2.5 py-1 rounded-full">
              This Month
            </span>
          </div>
          <div className="flex-1 min-h-0">
            <motion.div
              key={`trend-${activeGroupId ?? "none"}`}
              className="h-full min-h-0"
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: "easeOut" }}
            >
              <PremiumTrendChart data={monthly} isLoading={expLoading && !!activeGroupId} height="100%" />
            </motion.div>
          </div>
        </motion.div>

      </div>

      <ExpenseDetailDialog
        expense={selectedExpense}
        open={!!selectedExpense}
        onClose={() => setSelectedExpense(null)}
      />
    </AppShell>
  );
}
