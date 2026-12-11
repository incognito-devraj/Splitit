import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import {
  CheckCircle2,
  XCircle,
  Clock,
  ArrowRight,
  Handshake,
  Plus,
  X,
  IndianRupee,
  MessageSquare,
  ChevronDown,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { cardVariants, SPRING } from "@/components/dashboard/MotionWrapper";
import { formatINR } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import {
  balanceApi,
  expenseApi,
  settlementApi,
  type ApiExpense,
  type ApiSettlement,
  type ApiUser,
} from "@/lib/api/endpoints";import { QK } from "@/lib/queryKeys";

export const Route = createFileRoute("/settlement")({
  head: () => ({ meta: [{ title: "Splitit – Settlements" }] }),
  component: SettlementPage,
});

// ── Transparent per-pair debt engine ─────────────────────────────────────────
//
// We build debts directly from expenses, not from net balances.
// Net balances collapse per-expense relationships into one number per person,
// which forces any display algorithm to re-route debts through third parties.
//
// This engine instead:
//  1. Iterates every expense
//  2. For each member in sharedWith who is NOT the payer, records:
//       debtor → payer  for  amount / totalParticipants
//  3. Groups and sums by (debtor, payer) pair
//  4. Subtracts approved settlements for the same pair
//  5. Shows remaining gross debt per pair — no merging, no re-routing
//
// Hackerbug owes Sanju ₹500 stays as Hackerbug→Sanju ₹500.
// Hackerbug owes Bhabesh ₹300 stays as Hackerbug→Bhabesh ₹300.
// They are NEVER merged, even if the net balance of Sanju happens to be +₹200.

export interface PairDebt {
  fromId:     string;
  fromName:   string;
  fromAvatar: string;
  toId:       string;
  toName:     string;
  toAvatar:   string;
  grossOwed:  number;   // sum of expense shares
  settled:    number;   // sum of approved settlements for this pair
  netOwed:    number;   // grossOwed − settled  (what still needs to be paid)
}

export function buildPairDebts(
  expenses: ApiExpense[],
  settlements: ApiSettlement[],
): PairDebt[] {
  // pairKey: `${debtorId}→${creditorId}`
  const gross = new Map<string, number>();       // paise
  const meta  = new Map<string, {
    fromId: string; fromName: string; fromAvatar: string;
    toId:   string; toName:   string; toAvatar:   string;
  }>();

  for (const exp of expenses) {
    if (exp.isDeleted) continue;

    const payerId   = exp.paidBy._id;
    const payerName = exp.paidBy.name;
    const payerAvatar = exp.paidBy.avatar ?? "";

    const totalParts = exp.totalParticipants ?? exp.sharedWith.length + (exp.guestParticipants?.length ?? 0);
    if (totalParts < 1) continue;

    // Integer paise per share (floor, remainder ignored — matches backend logic)
    const amountP = Math.round(exp.amount * 100);
    const baseShareP = Math.floor(amountP / totalParts);
    let remainderP = amountP - baseShareP * totalParts;
    const customShares = new Map((exp.splitDetails ?? []).map((entry) => [
      typeof entry.member === "string" ? entry.member : entry.member._id,
      Math.round(entry.amount * 100),
    ]));

    for (const member of exp.sharedWith as ApiUser[]) {
      const shareP = customShares.has(member._id)
        ? customShares.get(member._id)!
        : baseShareP + (remainderP-- > 0 ? 1 : 0);
      if (member._id === payerId) continue;   // payer doesn't owe themselves

      const key = `${member._id}→${payerId}`;
      gross.set(key, (gross.get(key) ?? 0) + shareP);
      if (!meta.has(key)) {
        meta.set(key, {
          fromId:     member._id,
          fromName:   member.name,
          fromAvatar: member.avatar ?? "",
          toId:       payerId,
          toName:     payerName,
          toAvatar:   payerAvatar,
        });
      }
    }
  }

  // Build a per-pair approved settlement sum (paise)
  // Both directions: A→B and B→A settlements both reduce the A→B gross debt
  const settledMap = new Map<string, number>();
  for (const s of settlements) {
    if (s.status !== "approved") continue;
    const fwd = `${s.fromUser._id}→${s.toUser._id}`;
    const rev = `${s.toUser._id}→${s.fromUser._id}`;
    const amtP = Math.round(s.amount * 100);
    // Forward settlement reduces the debtor's gross
    settledMap.set(fwd, (settledMap.get(fwd) ?? 0) + amtP);
    // A reverse settlement (creditor paying back) also reduces net owed
    settledMap.set(rev, (settledMap.get(rev) ?? 0) - amtP);
  }

  const result: PairDebt[] = [];
  for (const [key, grossP] of gross.entries()) {
    const m = meta.get(key)!;
    const settledP = settledMap.get(key) ?? 0;
    const netP = grossP - settledP;
    if (netP > 50) {   // ignore sub-₹0.50 rounding dust
      result.push({
        ...m,
        grossOwed: grossP / 100,
        settled:   Math.max(settledP, 0) / 100,
        netOwed:   netP / 100,
      });
    }
  }

  // Sort: your debts first, then others
  return result;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatDate(ts: string) {
  return new Date(ts).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function Avatar({ src, name, size = "md" }: { src?: string; name: string; size?: "sm" | "md" }) {
  const dim = size === "sm" ? "size-8" : "size-10";
  return (
    <div className={`${dim} rounded-full bg-muted overflow-hidden grid place-items-center shrink-0 ring-2 ring-border`}>
      {src
        ? <img src={src} alt={name} className="size-full object-cover" />
        : <span className="text-xs font-bold text-muted-foreground">{name[0]?.toUpperCase()}</span>}
    </div>
  );
}

// ── Summary stat card ─────────────────────────────────────────────────────────

function StatCard({
  label, value, sub, valueClass = "", delay = 0,
}: {
  label: string; value: string; sub: string; valueClass?: string; delay?: number;
}) {
  return (
    <motion.div
      variants={cardVariants} initial="hidden" animate="visible" transition={{ ...SPRING, delay }}
      className="rounded-2xl bg-card border border-border px-4 py-3.5 flex flex-col gap-1"
    >
      <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">{label}</p>
      <p className={`text-2xl font-bold tracking-tight leading-none ${valueClass}`}>{value}</p>
      <p className="text-[11px] text-muted-foreground">{sub}</p>
    </motion.div>
  );
}

// ── Settle-up panel ───────────────────────────────────────────────────────────

function SettleUpPanel({ myDebts, onClose }: { myDebts: PairDebt[]; onClose: () => void }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const activeGroupId = user?.groupId ?? null;
  const [note, setNote] = useState("");
  const [selected, setSelected] = useState<PairDebt | null>(null);
  const [customAmount, setCustomAmount] = useState("");

  const mutation = useMutation({
    mutationFn: (debt: PairDebt) =>
      settlementApi.request(
        debt.toId,
        customAmount ? parseFloat(customAmount) : debt.netOwed,
        note || undefined,
      ),
    onSuccess: () => {
      toast.success("Settlement request sent!");
      qc.invalidateQueries({ queryKey: ["balances"] });
      qc.invalidateQueries({ queryKey: QK.settlements(activeGroupId) });
      qc.invalidateQueries({ queryKey: QK.expenses(activeGroupId) });
      onClose();
    },
    onError: () => toast.error("Failed to send request"),
  });

  return (
    <motion.div
      variants={cardVariants} initial="hidden" animate="visible" transition={SPRING}
      className="rounded-3xl bg-card border border-border overflow-hidden"
    >
      <div className="flex items-center justify-between px-5 py-4 border-b border-border">
        <div>
          <p className="text-sm font-semibold">Settle up</p>
          <p className="text-xs text-muted-foreground">Pick who you're paying</p>
        </div>
        <button
          onClick={onClose}
          className="size-7 rounded-full bg-muted hover:bg-muted/80 grid place-items-center transition-colors"
        >
          <X className="size-3.5 text-muted-foreground" />
        </button>
      </div>

      <div className="p-5 space-y-4">
        <div className="space-y-2">
          {myDebts.map((d) => (
            <button
              key={d.toId}
              onClick={() => { setSelected(d); setCustomAmount(d.netOwed.toFixed(0)); }}
              className={`w-full flex items-center gap-3 p-3 rounded-2xl border transition-all text-left ${
                selected?.toId === d.toId
                  ? "border-primary bg-primary/8"
                  : "border-border hover:border-primary/40 bg-background"
              }`}
            >
              <Avatar src={d.toAvatar} name={d.toName} size="sm" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold">{d.toName}</p>
                <p className="text-xs text-muted-foreground">
                  you owe them
                  {d.settled > 0 && (
                    <span className="ml-1 text-emerald-500">
                      · {formatINR(d.settled)} already paid
                    </span>
                  )}
                </p>
              </div>
              <div className="text-right">
                <p className="text-sm font-bold text-red-400 tabular">{formatINR(d.netOwed)}</p>
                {d.settled > 0 && (
                  <p className="text-[10px] text-muted-foreground line-through tabular">
                    {formatINR(d.grossOwed)}
                  </p>
                )}
              </div>
            </button>
          ))}
        </div>

        <AnimatePresence>
          {selected && (
            <motion.div
              key="fields"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="space-y-3 overflow-hidden"
            >
              <div className="relative">
                <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
                <input
                  type="number"
                  value={customAmount}
                  onChange={(e) => setCustomAmount(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background pl-8 pr-3 py-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-primary/40"
                  min={1}
                />
              </div>

              <div className="relative">
                <MessageSquare className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Add a note (e.g. Cash, GPay)"
                  className="w-full rounded-xl border border-border bg-background pl-8 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>

              <button
                disabled={mutation.isPending || !customAmount || parseFloat(customAmount) <= 0}
                onClick={() => mutation.mutate(selected)}
                className="w-full rounded-2xl gradient-primary text-primary-foreground py-3 text-sm font-semibold disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {mutation.isPending
                  ? <><span className="size-4 border-2 border-white/40 border-t-white rounded-full animate-spin" /> Sending…</>
                  : <>Send request to {selected.toName} <ArrowRight className="size-3.5" /></>}
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

// ── Settlement history card ───────────────────────────────────────────────────

function SettlementCard({
  s, currentUserId, isAdmin, onApprove, onReject, delay,
}: {
  s: ApiSettlement;
  currentUserId?: string;
  isAdmin: boolean;
  onApprove: (id: string) => void;
  onReject:  (id: string) => void;
  delay: number;
}) {
  const isFrom = s.fromUser._id === currentUserId;
  const isTo   = s.toUser._id   === currentUserId;
  const canAct = (isTo || isAdmin) && s.status === "pending";

  const statusStyle = {
    approved: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
    rejected: "text-red-400 bg-red-500/10 border-red-500/20",
    pending:  "text-amber-400 bg-amber-500/10 border-amber-500/20",
  };
  const statusLabel = { approved: "Settled", rejected: "Rejected", pending: "Pending" };
  const StatusIcon = s.status === "approved" ? CheckCircle2 : s.status === "rejected" ? XCircle : Clock;

  return (
    <motion.div
      variants={cardVariants} initial="hidden" animate="visible" transition={{ ...SPRING, delay }}
      className="rounded-2xl bg-card border border-border hover:border-primary/25 hover:bg-primary/[0.02] transition-all duration-200"
    >
      <div className="flex items-center gap-3 p-4">
        <Avatar src={s.fromUser.avatar} name={s.fromUser.name} />
        <ArrowRight className="size-4 text-muted-foreground/50 shrink-0" />
        <Avatar src={s.toUser.avatar} name={s.toUser.name} />

        <div className="flex-1 min-w-0 ml-1">
          <p className="text-sm font-semibold leading-tight">
            <span className={isFrom ? "text-primary" : "text-foreground"}>
              {isFrom ? "You" : s.fromUser.name}
            </span>
            <span className="text-muted-foreground font-normal mx-1 text-xs">→</span>
            <span className={isTo ? "text-primary" : "text-foreground"}>
              {isTo ? "You" : s.toUser.name}
            </span>
          </p>
          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
            <span className="text-[11px] text-muted-foreground">{formatDate(s.createdAt)}</span>
            {s.note && (
              <>
                <span className="text-muted-foreground/40 text-[10px]">·</span>
                <span className="text-[11px] text-muted-foreground/80 bg-muted px-1.5 py-0.5 rounded-md">
                  {s.note}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="text-right shrink-0 flex flex-col items-end gap-1.5">
          <span className="text-base font-bold tabular tracking-tight">{formatINR(s.amount)}</span>
          <span className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${statusStyle[s.status]}`}>
            <StatusIcon className="size-2.5" />
            {statusLabel[s.status]}
          </span>
        </div>
      </div>

      {canAct && (
        <div className="flex gap-2 px-4 pb-3">
          <button
            onClick={() => onApprove(s._id)}
            className="flex-1 flex items-center justify-center gap-1.5 h-9 rounded-xl text-xs font-semibold text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/18 border border-emerald-500/20 transition-colors"
          >
            <CheckCircle2 className="size-3.5" /> Approve
          </button>
          <button
            onClick={() => onReject(s._id)}
            className="flex-1 flex items-center justify-center gap-1.5 h-9 rounded-xl text-xs font-semibold text-red-400 bg-red-500/10 hover:bg-red-500/18 border border-red-500/20 transition-colors"
          >
            <XCircle className="size-3.5" /> Reject
          </button>
        </div>
      )}
    </motion.div>
  );
}

// ── Reusable debt row ─────────────────────────────────────────────────────────

function DebtRow({ d, currentUserId, delay }: { d: PairDebt; currentUserId?: string; delay: number }) {
  const isMyDebt = d.fromId === currentUserId;
  const isToMe   = d.toId   === currentUserId;

  return (
    <motion.div
      variants={cardVariants}
      initial="hidden"
      animate="visible"
      transition={{ ...SPRING, delay }}
      className={`flex items-center gap-3 p-3 rounded-2xl border transition-all ${
        isMyDebt
          ? "bg-red-500/5 border-red-500/20"
          : isToMe
            ? "bg-emerald-500/5 border-emerald-500/20"
            : "bg-card border-border"
      }`}
    >
      <Avatar src={d.fromAvatar} name={d.fromName} size="sm" />
      <ArrowRight className="size-3.5 text-muted-foreground/50 shrink-0" />
      <Avatar src={d.toAvatar} name={d.toName} size="sm" />

      <div className="flex-1 min-w-0 ml-1">
        <p className="text-sm">
          <span className={isMyDebt ? "font-semibold text-red-400" : "font-medium"}>
            {isMyDebt ? "You" : d.fromName}
          </span>
          <span className="text-muted-foreground text-xs mx-1">
            owe{isMyDebt ? "" : "s"}
          </span>
          <span className={isToMe ? "font-semibold text-emerald-400" : "font-medium"}>
            {isToMe ? "you" : d.toName}
          </span>
        </p>
        {d.settled > 0 && (
          <p className="text-[11px] text-emerald-500 mt-0.5">
            {formatINR(d.settled)} already paid
          </p>
        )}
      </div>

      <div className="text-right shrink-0">
        <p className={`text-sm font-bold tabular ${
          isMyDebt ? "text-red-400" : isToMe ? "text-emerald-400" : "text-foreground"
        }`}>
          {formatINR(d.netOwed)}
        </p>
        {d.settled > 0 && (
          <p className="text-[10px] text-muted-foreground line-through tabular">
            {formatINR(d.grossOwed)}
          </p>
        )}
      </div>
    </motion.div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

function SettlementPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const activeGroupId = user?.groupId ?? null;
  const [showPanel, setShowPanel] = useState(false);
  const [showOthers, setShowOthers] = useState(false);

  // All expenses — this is already pre-fetched and cached from the home page
  const { data: expensesData, isLoading: expLoading } = useQuery({
    queryKey: QK.expenses(activeGroupId),
    queryFn: () => expenseApi.list({ limit: 500 }).then((r) => r.data.data),
    enabled: !!activeGroupId,
  });

  // Balances query kept for cache warming only (home page uses it)
  useQuery({
    queryKey: QK.balances(activeGroupId),
    queryFn: () => balanceApi.all().then((r) => r.data.data),
    enabled: !!activeGroupId,
  });

  const { data: settlements = [], isLoading: settlementsLoading } = useQuery({
    queryKey: QK.settlements(activeGroupId),
    queryFn: () => settlementApi.list().then((r) => r.data.data),
    enabled: !!activeGroupId,
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => settlementApi.approve(id),
    onSuccess: () => {
      toast.success("Settlement approved — balances updated!");
      qc.invalidateQueries({ queryKey: ["balances"] });
      qc.invalidateQueries({ queryKey: ["settlements"] });
      qc.invalidateQueries({ queryKey: ["expenses"] });
    },
    onError: () => toast.error("Failed to approve"),
  });

  const rejectMutation = useMutation({
    mutationFn: (id: string) => settlementApi.reject(id),
    onSuccess: () => {
      toast.success("Settlement rejected");
      qc.invalidateQueries({ queryKey: ["settlements"] });
    },
    onError: () => toast.error("Failed to reject"),
  });

  const isAdmin = (() => {
    const cached = qc.getQueryData<{ adminId: string | { _id: string } }>(QK.group(activeGroupId));
    if (!cached || !user) return false;
    const adminId = typeof cached.adminId === "object" ? cached.adminId._id : cached.adminId;
    return adminId === user._id;
  })();

  const expenses = Array.isArray(expensesData) ? expensesData : [];

  // Build transparent per-pair debts from expense list + settlements
  const pairDebts = buildPairDebts(expenses, settlements);

  // "Who owes whom" — only pairs with net > 0
  const myDebts = pairDebts.filter((d) => d.fromId === user?._id);

  // Summary numbers
  // "You owe total" = sum of your net owed across all pairs (from expenses)
  const totalOwed = myDebts.reduce((s, d) => s + d.netOwed, 0);
  const pendingCount = settlements.filter((s) => s.status === "pending").length;
  const totalSettledAmount = settlements
    .filter((s) => s.status === "approved")
    .reduce((sum, s) => sum + s.amount, 0);

  // "You are owed" — others who owe you
  const myCredits = pairDebts.filter((d) => d.toId === user?._id);
  const totalToReceive = myCredits.reduce((s, d) => s + d.netOwed, 0);

  // Third-party debts — neither from nor to current user
  const thirdPartyDebts = pairDebts.filter(
    (d) => d.fromId !== user?._id && d.toId !== user?._id,
  );

  const isLoading = expLoading;

  return (
    <AppShell>
      <div className="mb-5">
        <h1 className="text-2xl font-bold tracking-tight">Settlements</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Settle debts and track payment history
        </p>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        <StatCard
          label="You owe"
          value={formatINR(totalOwed)}
          sub={myDebts.length === 0 ? "nothing due" : `to ${myDebts.length} ${myDebts.length === 1 ? "person" : "people"}`}
          valueClass={totalOwed > 0 ? "text-red-400" : "text-emerald-400"}
          delay={0}
        />
        <StatCard
          label="Owed to you"
          value={formatINR(totalToReceive)}
          sub={myCredits.length === 0 ? "nothing pending" : `from ${myCredits.length} ${myCredits.length === 1 ? "person" : "people"}`}
          valueClass={totalToReceive > 0 ? "text-emerald-400" : "text-muted-foreground"}
          delay={0.06}
        />
        <StatCard
          label="Pending"
          value={String(pendingCount)}
          sub="awaiting approval"
          valueClass={pendingCount > 0 ? "text-amber-400" : "text-muted-foreground"}
          delay={0.12}
        />
        <StatCard
          label="Total settled"
          value={formatINR(totalSettledAmount)}
          sub="all time"
          valueClass="text-emerald-400"
          delay={0.18}
        />
      </div>

      {/* ── SECTION 1: You owe ───────────────────────────────────────────── */}
      {isLoading ? (
        <section className="mb-6">
          <div className="h-5 w-24 rounded bg-muted shimmer mb-3" />
          <div className="space-y-2">
            {[1, 2].map((i) => <div key={i} className="h-14 rounded-2xl bg-card border border-border shimmer" />)}
          </div>
        </section>
      ) : myDebts.length > 0 ? (
        <section className="mb-6">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="size-2 rounded-full bg-red-400 shrink-0" />
              <h2 className="text-sm font-semibold">You owe</h2>
            </div>
            {!showPanel && (
              <button
                onClick={() => setShowPanel(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary bg-primary/10 hover:bg-primary/18 px-3 py-1.5 rounded-full transition-colors"
              >
                <Plus className="size-3" /> Settle up
              </button>
            )}
          </div>

          <AnimatePresence>
            {showPanel && (
              <motion.div
                key="panel"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="mb-3 overflow-hidden"
              >
                <SettleUpPanel myDebts={myDebts} onClose={() => setShowPanel(false)} />
              </motion.div>
            )}
          </AnimatePresence>

          <div className="space-y-2">
            {myDebts.map((d, i) => (
              <DebtRow key={`${d.fromId}→${d.toId}`} d={d} currentUserId={user?._id} delay={i * 0.04} />
            ))}
          </div>
        </section>
      ) : (
        <section className="mb-6">
          <div className="flex items-center gap-2 mb-3">
            <span className="size-2 rounded-full bg-emerald-400 shrink-0" />
            <h2 className="text-sm font-semibold">You owe</h2>
          </div>
          <motion.div
            variants={cardVariants} initial="hidden" animate="visible" transition={SPRING}
            className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-emerald-500/5 border border-emerald-500/20"
          >
            <Handshake className="size-5 text-emerald-400 shrink-0" />
            <p className="text-sm text-emerald-500 font-medium">You owe nothing — you're clear!</p>
          </motion.div>
        </section>
      )}

      {/* ── SECTION 2: Owed to you ────────────────────────────────────────── */}
      {myCredits.length > 0 && (
        <section className="mb-6">
          <div className="flex items-center gap-2 mb-3">
            <span className="size-2 rounded-full bg-emerald-400 shrink-0" />
            <h2 className="text-sm font-semibold">Owed to you</h2>
          </div>
          <div className="space-y-2">
            {myCredits.map((d, i) => (
              <DebtRow key={`${d.fromId}→${d.toId}`} d={d} currentUserId={user?._id} delay={i * 0.04} />
            ))}
          </div>
        </section>
      )}

      {/* ── SECTION 3: Between others (collapsed by default) ─────────────── */}
      {thirdPartyDebts.length > 0 && (
        <section className="mb-6">
          <button
            onClick={() => setShowOthers((v) => !v)}
            className="flex items-center gap-2 mb-3 group w-full text-left"
          >
            <span className="size-2 rounded-full bg-muted-foreground/40 shrink-0" />
            <h2 className="text-sm font-semibold text-muted-foreground group-hover:text-foreground transition-colors">
              Between others
            </h2>
            <span className="text-[11px] text-muted-foreground bg-muted px-2 py-0.5 rounded-full ml-1">
              {thirdPartyDebts.length}
            </span>
            <ChevronDown
              className={`size-3.5 text-muted-foreground ml-auto transition-transform duration-200 ${showOthers ? "rotate-180" : ""}`}
            />
          </button>

          <AnimatePresence>
            {showOthers && (
              <motion.div
                key="others"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="space-y-2 overflow-hidden"
              >
                {thirdPartyDebts.map((d, i) => (
                  <DebtRow key={`${d.fromId}→${d.toId}`} d={d} currentUserId={user?._id} delay={i * 0.04} />
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      )}

      {/* All clear — only when no debts exist at all */}
      {!isLoading && pairDebts.length === 0 && (
        <section className="mb-6">
          <motion.div
            variants={cardVariants} initial="hidden" animate="visible" transition={SPRING}
            className="flex flex-col items-center py-10 rounded-3xl bg-card border border-border gap-2"
          >
            <Handshake className="size-10 text-emerald-400" />
            <p className="text-sm font-semibold">All settled up!</p>
            <p className="text-xs text-muted-foreground">No outstanding debts in this group.</p>
          </motion.div>
        </section>
      )}

      {/* Settlement history */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold">History</h2>
          {settlements.length > 0 && (
            <span className="text-[11px] text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
              {settlements.length} {settlements.length === 1 ? "entry" : "entries"}
            </span>
          )}
        </div>

        {settlementsLoading ? (
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-16 rounded-2xl bg-card border border-border shimmer" />
            ))}
          </div>
        ) : settlements.length === 0 ? (
          <motion.div
            variants={cardVariants} initial="hidden" animate="visible" transition={SPRING}
            className="flex flex-col items-center py-12 rounded-3xl bg-card border border-border gap-2"
          >
            <Clock className="size-9 text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground">No settlements yet</p>
            <p className="text-xs text-muted-foreground/60">Settled payments will appear here</p>
          </motion.div>
        ) : (
          <div className="space-y-2">
            {settlements.map((s, i) => (
              <SettlementCard
                key={s._id}
                s={s}
                currentUserId={user?._id}
                isAdmin={isAdmin}
                onApprove={(id) => approveMutation.mutate(id)}
                onReject={(id) => rejectMutation.mutate(id)}
                delay={i * 0.04}
              />
            ))}
          </div>
        )}
      </section>

      <div className="h-8" />
    </AppShell>
  );
}
