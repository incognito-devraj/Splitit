/**
 * AddExpenseSheet — Dynamic Island style expansion + full split engine
 *
 * The "+ Add Expense" button and the dialog ARE the same motion.div (layoutId="add-expense-island").
 * When closed it renders as a rounded-rectangle pill button.
 * When open it spring-morphs into the full dialog — no backdrop-swap, the element itself grows.
 */

import { useEffect, useRef, useState, useCallback } from "react";
import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import {
  ArrowLeft, Check, X, ChevronDown, Share2, CheckCheck,
  Scale, Pencil, Percent, CircleDivide, Info, Plus, Minus,
} from "lucide-react";
import confetti from "canvas-confetti";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSheet } from "@/lib/sheet";
import { CATEGORIES, Category } from "@/lib/store";
import { useAuth } from "@/lib/auth";
import { expenseApi, groupApi, ApiUser } from "@/lib/api/endpoints";
import { QK } from "@/lib/queryKeys";

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

type Step = 0 | 1 | 2 | 3 | 4 | 5;
type SplitMethod = "equal" | "unequal" | "percent" | "shares";

interface Participant {
  id: string;
  name: string;
  avatar?: string;
  isGuest: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
// Split math helpers
// ─────────────────────────────────────────────────────────────────────────────

function computeAmounts(
  method: SplitMethod,
  participants: Participant[],
  total: number,
  splits: Record<string, number>,
): Record<string, number> {
  if (participants.length === 0) return {};
  const totalCents = Math.round(total * 100);
  if (method === "unequal") {
    return Object.fromEntries(participants.map((p) => [p.id, Math.round((splits[p.id] ?? 0) * 100) / 100]));
  }
  const weights = participants.map((p) => method === "equal" ? 1 : Math.max(0, splits[p.id] ?? 0));
  const weightTotal = weights.reduce((sum, value) => sum + value, 0);
  if (weightTotal <= 0) return Object.fromEntries(participants.map((p) => [p.id, 0]));
  const raw = weights.map((weight) => totalCents * weight / weightTotal);
  const cents = raw.map(Math.floor);
  let remainder = totalCents - cents.reduce((sum, value) => sum + value, 0);
  const order = raw.map((value, index) => ({ index, fraction: value - cents[index] }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (let i = 0; i < remainder; i++) cents[order[i].index]++;
  return Object.fromEntries(participants.map((p, index) => [p.id, cents[index] / 100]));
}

function isSplitValid(
  method: SplitMethod,
  participants: Participant[],
  total: number,
  splits: Record<string, number>,
): boolean {
  if (participants.length === 0) return false;
  if (method === "equal") return true;
  if (method === "unequal") {
    const sumCents = participants.reduce((sum, p) => sum + Math.round((splits[p.id] ?? 0) * 100), 0);
    return sumCents === Math.round(total * 100);
  }
  if (method === "percent") {
    const sumBasisPoints = participants.reduce((sum, p) => sum + Math.round((splits[p.id] ?? 0) * 100), 0);
    return sumBasisPoints === 10_000;
  }
  if (method === "shares") {
    return participants.some((p) => (splits[p.id] ?? 0) > 0) && participants.every((p) => (splits[p.id] ?? 0) >= 0);
  }
  return false;
}

function buildShareText({
  title, amount, category, paidByName, participants, splits,
}: {
  title: string; amount: number; category: Category;
  paidByName: string; participants: Participant[];
  splits: Record<string, number>;
}) {
  const cat = CATEGORIES.find((c) => c.id === category)!;
  const lines: string[] = [];
  lines.push(`${cat.emoji}  ${title}`);
  lines.push(`─────────────────────`);
  lines.push(`💰  Total    : ₹${amount.toLocaleString("en-IN")}`);
  lines.push(`👤  Paid by  : ${paidByName}`);
  lines.push(`📂  Category : ${cat.label}`);
  lines.push(``);
  lines.push(`👥  Split among ${participants.length} ${participants.length === 1 ? "person" : "people"}:`);
  participants.forEach((p, i) => {
    lines.push(`    ${i + 1}. ${p.name} — ₹${(splits[p.id] ?? 0).toFixed(2)}`);
  });
  lines.push(``);
  lines.push(`Shared via Splitit 🧾`);
  return lines.join("\n");
}

// ─────────────────────────────────────────────────────────────────────────────
// The island component — renders as button when closed, dialog when open
// ─────────────────────────────────────────────────────────────────────────────

export function AddExpenseSheet() {
  const { open, closeSheet, presetCategory } = useSheet();
  const { user } = useAuth();
  const qc = useQueryClient();
  const activeGroupId = user?.groupId ?? null;

  // ── Wizard state ────────────────────────────────────────────────────────────
  const [step, setStep] = useState<Step>(0);
  const selectionInitializedRef = useRef(false);
  const [category, setCategory] = useState<Category | null>(null);
  const [amount, setAmount] = useState("");
  const [title, setTitle] = useState("");
  const [paidById, setPaidById] = useState<string>("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [splitMethod, setSplitMethod] = useState<SplitMethod>("equal");
  // per method: unequal=₹, percent=%, shares=count
  const [splitValues, setSplitValues] = useState<Record<SplitMethod, Record<string, number>>>({
    equal: {}, unequal: {}, percent: {}, shares: {},
  });
  const splits = splitValues[splitMethod];
  // which fields the user has manually edited (for auto-distribute)
  const [pinnedByMethod, setPinnedByMethod] = useState<Record<SplitMethod, Set<string>>>({
    equal: new Set(), unequal: new Set(), percent: new Set(), shares: new Set(),
  });
  const pinnedIds = pinnedByMethod[splitMethod];

  // ── Data ────────────────────────────────────────────────────────────────────
  const { data: members = [] } = useQuery({
    queryKey: QK.members(activeGroupId),
    queryFn: () => groupApi.members().then((r) => r.data.data),
    enabled: !!activeGroupId,
  });
  const memberIdsKey = members.map((member: ApiUser) => member._id).join(",");

  // ── Reset on open ───────────────────────────────────────────────────────────
  useEffect(() => {
    if (!open) {
      selectionInitializedRef.current = false;
      return;
    }
    selectionInitializedRef.current = false;
    setStep((presetCategory ? 1 : 0) as Step);
    setCategory((presetCategory as Category) ?? null);
    setAmount("");
    setTitle("");
    setPaidById(user?._id ?? "");
    setSplitMethod("equal");
    setSelectedIds(new Set());
    setSplitValues({ equal: {}, unequal: {}, percent: {}, shares: {} });
    setPinnedByMethod({ equal: new Set(), unequal: new Set(), percent: new Set(), shares: new Set() });
  }, [open, presetCategory, user?._id]);

  useEffect(() => {
    if (!open || selectionInitializedRef.current || members.length === 0) return;
    selectionInitializedRef.current = true;
    const ids = new Set<string>(members.map((member: ApiUser) => member._id));
    const initialValues = Object.fromEntries(members.map((member: ApiUser) => [member._id, 0]));
    setSelectedIds(ids);
    setSplitValues({ equal: {}, unequal: initialValues, percent: initialValues, shares: initialValues });
  }, [open, members]);

  // Lock body scroll while open
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  // ── Mutation ────────────────────────────────────────────────────────────────
  const createMutation = useMutation({
    mutationFn: (body: {
      category: string; amount: number; paidBy: string;
      splitMethod: SplitMethod;
      sharedWith: string[]; guestNames: string[];
      splitDetails: { member: string; amount: number }[];
      title: string; notes: string;
    }) => expenseApi.create(body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["expenses"] });
      qc.invalidateQueries({ queryKey: ["balances"] });
      qc.invalidateQueries({ queryKey: ["summary"] });
      qc.invalidateQueries({ queryKey: ["summary-category"] });
    },
  });

  // ── Derived ─────────────────────────────────────────────────────────────────
  const amountNum = Number(amount || 0);
  const paidByMember = members.find((m: ApiUser) => m._id === (paidById || user?._id));
  const memberParticipants: Participant[] = members
    .filter((m: ApiUser) => selectedIds.has(m._id))
    .map((m: ApiUser) => ({ id: m._id, name: m.name, avatar: m.avatar, isGuest: false }));
  const computedAmounts = computeAmounts(splitMethod, memberParticipants, amountNum, splits);
  const splitIsValid = isSplitValid(splitMethod, memberParticipants, amountNum, splits);

  // ── Navigation ───────────────────────────────────────────────────────────────
  const next = () => setStep((s) => Math.min(5, s + 1) as Step);
  const back = () => setStep((s) => Math.max(0, s - 1) as Step);

  // ── Numpad ───────────────────────────────────────────────────────────────────
  const pressKey = (k: string) => {
    if (k === "back") return setAmount((a) => a.slice(0, -1));
    if (k === ".") return setAmount((a) => (a.includes(".") ? a : (a || "0") + "."));
    setAmount((current) => {
      const next = current === "0" ? k : current + k;
      const [whole, fraction = ""] = next.split(".");
      if (whole.length > 7 || fraction.length > 2 || Number(next) > 1_000_000) return current;
      return next;
    });
  };

  // ── Member toggle ─────────────────────────────────────────────────────────
  const toggleMember = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set<string>(prev);
      if (next.has(id)) { next.delete(id); } else { next.add(id); }
      return next;
    });
    // remove from pinned when deselected
    setPinnedByMethod((prev) => {
      const next = new Set<string>(prev[splitMethod]);
      next.delete(id);
      return { ...prev, [splitMethod]: next };
    });
  };

  const selectAll = () => {
    setSelectedIds((prev) => prev.size === members.length
      ? new Set<string>()
      : new Set<string>(members.map((m: ApiUser) => m._id)));
    setPinnedByMethod({ equal: new Set(), unequal: new Set(), percent: new Set(), shares: new Set() });
  };

  // ── Smart split update with auto-distribute ──────────────────────────────
  /**
   * When a user edits one field:
   * 1. Pin that field (it won't be redistributed).
   * 2. Compute how much is left after all pinned fields.
   * 3. Distribute the remainder equally among un-pinned fields.
   *
   * Works for both "unequal" (₹ amounts) and "percent" (% values).
   */
  const updateSplit = useCallback((id: string, rawValue: number) => {
    setSplitValues((allSplits) => {
      const prevSplits = allSplits[splitMethod];
      const participants = members
        .filter((m: ApiUser) => selectedIds.has(m._id))
        .map((m: ApiUser) => m._id);

      if (participants.length === 0) return allSplits;

      // The cap for unequal is total amount; for percent it's 100
      const cap = splitMethod === "percent" ? 100 : amountNum;
      const capUnits = Math.round(cap * 100);
      const valueUnits = Math.max(0, Math.min(Math.round(rawValue * 100), capUnits));

      const newSplits = { ...prevSplits, [id]: valueUnits / 100 };

      // Determine which fields are pinned AFTER this edit
      const newPinned = new Set<string>(pinnedIds);
      newPinned.add(id);

      // Remaining fields (un-pinned, excluding current)
      const freeIds = participants.filter((pid: string) => !newPinned.has(pid));

      if (freeIds.length > 0) {
        const pinnedUnits = participants
          .filter((pid: string) => newPinned.has(pid))
          .reduce((sum: number, pid: string) => sum + Math.round((newSplits[pid] ?? 0) * 100), 0);
        const remainingUnits = Math.max(0, capUnits - pinnedUnits);
        const eachUnits = Math.floor(remainingUnits / freeIds.length);
        const extraUnits = remainingUnits % freeIds.length;
        freeIds.forEach((pid: string, index: number) => {
          newSplits[pid] = (eachUnits + (index < extraUnits ? 1 : 0)) / 100;
        });
      }

      return { ...allSplits, [splitMethod]: newSplits };
    });

    setPinnedByMethod((all) => {
      const prev = all[splitMethod];
      const next = new Set<string>(prev);
      next.add(id);
      return { ...all, [splitMethod]: next };
    });
  }, [members, selectedIds, splitMethod, amountNum, pinnedIds]);

  useEffect(() => {
    // When members selection changes, re-init splits for new members
    setSplitValues((all) => {
      const updated = { ...all[splitMethod] };
      members.forEach((m: ApiUser) => {
        if (!(m._id in updated)) updated[m._id] = 0;
      });
      if (splitMethod === "unequal" || splitMethod === "percent") {
        const activeIds: string[] = members.filter((m: ApiUser) => selectedIds.has(m._id)).map((m: ApiUser) => m._id);
        const pinned = pinnedByMethod[splitMethod];
        const freeIds = activeIds.filter((id) => !pinned.has(id));
        if (freeIds.length > 0 && pinned.size > 0) {
          const capUnits = Math.round((splitMethod === "percent" ? 100 : amountNum) * 100);
          const pinnedUnits = activeIds.filter((id) => pinned.has(id))
            .reduce((sum, id) => sum + Math.round((updated[id] ?? 0) * 100), 0);
          const remainder = Math.max(0, capUnits - pinnedUnits);
          const base = Math.floor(remainder / freeIds.length);
          const extra = remainder % freeIds.length;
          freeIds.forEach((id, index) => { updated[id] = (base + (index < extra ? 1 : 0)) / 100; });
        }
      }
      return { ...all, [splitMethod]: updated };
    });
    setPinnedByMethod((all) => {
      const prev = all[splitMethod];
      const next = new Set<string>(prev);
      members.forEach((m: ApiUser) => {
        if (!selectedIds.has(m._id)) next.delete(m._id);
      });
      const changed = next.size !== prev.size || [...next].some((id) => !prev.has(id));
      return changed ? { ...all, [splitMethod]: next } : all;
    });
  }, [selectedIds, splitMethod, amountNum, pinnedByMethod, memberIdsKey]);

  const adjustShare = (id: string, delta: number) => {
    setSplitValues((all) => ({ ...all, shares: { ...all.shares, [id]: Math.max(0, (all.shares[id] ?? 0) + delta) } }));
  };

  // ── Submit ───────────────────────────────────────────────────────────────────
  const submit = async () => {
    if (!category || !amountNum || memberParticipants.length === 0 || !title.trim()) return;
    try {
      await createMutation.mutateAsync({
        category,
        splitMethod,
        amount: amountNum,
        paidBy: paidById || user?._id || "",
        sharedWith: memberParticipants.map((p) => p.id),
        guestNames: [],
        splitDetails: memberParticipants.map((p) => ({ member: p.id, amount: computedAmounts[p.id] ?? 0 })),
        title: title.trim(),
        notes: title.trim(),
      });
      setStep(5);
      setTimeout(() => confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 }, scalar: 0.9 }), 200);
    } catch { /* shown via mutation state */ }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Render — the island itself is always in the DOM, morphing between states
  // ─────────────────────────────────────────────────────────────────────────

  return (
    <MotionConfig transition={{ type: "spring", stiffness: 400, damping: 38 }}>
      {/* Backdrop — only when open */}
      <AnimatePresence>
        {open && (
          <motion.div
            key="backdrop"
            className="fixed inset-0 z-[55] bg-black/50 backdrop-blur-[3px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          />
        )}
      </AnimatePresence>

      {/* The island — pill when closed, full dialog when open */}
      <motion.div
        layout
        animate={{ borderRadius: open ? 28 : 16 }}
        transition={{ layout: { type: "spring", stiffness: 240, damping: 30, mass: 0.9 } }}
        className={`fixed z-[60] gradient-primary text-primary-foreground overflow-hidden ${
          open
            ? "left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-3xl shadow-[0_32px_80px_rgba(0,0,0,0.42)]"
            : "bottom-[5.5rem] left-1/2 -translate-x-1/2 md:bottom-6 rounded-2xl shadow-[var(--shadow-float)] animate-pulse-glow cursor-pointer"
        }`}
        style={open
          ? { width: "min(27rem, calc(100vw - 2rem))", height: "min(680px, calc(100dvh - 2rem))" }
          : { width: "auto", height: "auto" }}
        onClick={!open ? () => { useSheet.getState().openSheet(undefined); } : undefined}
      >
        <AnimatePresence mode="wait" initial={false}>
          {!open ? (
            /* ── Closed: pill button ── */
            <motion.div
              key="pill"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="flex items-center gap-2 px-5 py-3 select-none"
            >
              <div className="size-5 rounded-full border-2 border-white/70 grid place-items-center shrink-0">
                <Plus className="size-3" strokeWidth={3} />
              </div>
              <span className="text-sm font-bold whitespace-nowrap">Add Expense</span>
            </motion.div>
          ) : (
            /* ── Open: full dialog ── */
            <motion.div
              key="dialog"
              initial={{ opacity: 1 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 1 }}
              transition={{ duration: 0 }}
              className="absolute inset-0 flex flex-col bg-card text-foreground"
            >
              {/* Handle + header */}
              <div className="shrink-0 px-4 pt-3 pb-2">
                <div className="absolute left-1/2 -translate-x-1/2 top-2.5 h-1 w-10 rounded-full bg-border/70" />
                <div className="flex items-center justify-between mt-3">
                  <button
                    onClick={step === 0 || step === 5 ? closeSheet : back}
                    className="size-8 grid place-items-center rounded-full bg-muted text-muted-foreground hover:bg-muted/70 transition-colors"
                  >
                    {step === 0 || step === 5
                      ? <X className="size-3.5" />
                      : <ArrowLeft className="size-3.5" />}
                  </button>
                  <span className="text-xs font-semibold text-muted-foreground tracking-wide">
                    {step < 5 ? `Add Expense · Step ${step + 1} of 5` : "Done! 🎉"}
                  </span>
                  <div className="size-8" />
                </div>
              </div>

              {/* Progress segments */}
              {step < 5 && (
                <div className="shrink-0 px-4 pb-2">
                  <div className="flex gap-1.5">
                    {([0, 1, 2, 3, 4] as const).map((i) => (
                      <div
                        key={i}
                        className="flex-1 h-1 rounded-full overflow-hidden bg-muted"
                      >
                        <motion.div
                          className="h-full gradient-primary"
                          initial={false}
                          animate={{ width: i <= step ? "100%" : "0%" }}
                          transition={{ type: "spring", stiffness: 300, damping: 32 }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Step content */}
              <div className="flex-1 relative overflow-hidden min-h-0">
                <AnimatePresence mode="wait" initial={false}>
                  {step === 0 && (
                    <StepCategory key="s0" onPick={(c) => { setCategory(c); next(); }} />
                  )}
                  {step === 1 && (
                    <StepDetails
                      key="s1"
                      category={category!}
                      amount={amount}
                      title={title}
                      members={members}
                      paidById={paidById || user?._id || ""}
                      onKey={pressKey}
                      onTitleChange={setTitle}
                      onPaidByChange={setPaidById}
                      onNext={next}
                    />
                  )}
                  {(step === 2 || step === 3) && (
                    <StepDistribution
                      key={`s${step}`}
                      page={step === 2 ? "members" : "method"}
                      members={members}
                      selectedIds={selectedIds}
                      splitMethod={splitMethod}
                      splits={splits}
                      pinnedIds={pinnedIds}
                      amount={amountNum}
                      computedAmounts={computedAmounts}
                      splitIsValid={splitIsValid}
                      onToggle={toggleMember}
                      onSelectAll={selectAll}
                      onMethodChange={setSplitMethod}
                      onSplitChange={updateSplit}
                      onShareAdjust={adjustShare}
                      onNext={next}
                      onBackToMembers={() => setStep(2)}
                    />
                  )}
                  {step === 4 && (
                    <StepReview
                      key="s3"
                      amount={amountNum}
                      title={title}
                      category={category!}
                      paidByName={paidByMember?.name ?? "You"}
                      participants={memberParticipants}
                      computedAmounts={computedAmounts}
                      splitMethod={splitMethod}
                      onConfirm={submit}
                      loading={createMutation.isPending}
                      error={createMutation.isError ? "Failed to save. Try again." : ""}
                    />
                  )}
                  {step === 5 && (
                    <StepSuccess
                      key="s4"
                      amount={amountNum}
                      title={title.trim()}
                      category={category!}
                      paidByName={paidByMember?.name ?? user?.name ?? "You"}
                      participants={memberParticipants}
                      splits={computedAmounts}
                      onClose={closeSheet}
                    />
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </MotionConfig>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step wrapper
// ─────────────────────────────────────────────────────────────────────────────

function StepWrap({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, x: 28 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -28 }}
      transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
      className="absolute inset-0 flex flex-col px-4 py-3 overflow-hidden min-h-0"
    >
      {children}
    </motion.div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 1 — Category
// ─────────────────────────────────────────────────────────────────────────────

function StepCategory({ onPick }: { onPick: (c: Category) => void }) {
  return (
    <StepWrap>
      <div className="shrink-0 mb-3">
        <h2 className="text-xl font-bold tracking-tight">What did you spend on?</h2>
        <p className="text-sm text-muted-foreground mt-0.5">Pick a category</p>
      </div>
      <div className="flex-1 overflow-y-auto no-scrollbar">
        <div className="grid grid-cols-3 gap-2.5 pb-2">
          {CATEGORIES.map((c, i) => (
            <motion.button
              key={c.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.022, duration: 0.2 }}
              whileTap={{ scale: 0.91 }}
              onClick={() => onPick(c.id)}
              className="flex flex-col items-center justify-center gap-2 py-4 px-2 rounded-2xl border border-border/40 transition-all duration-150 hover:border-primary/40 active:scale-95"
              style={{ background: `color-mix(in oklab, ${c.tint} 14%, var(--card))` }}
            >
              <span className="text-2xl leading-none">{c.emoji}</span>
              <span className="text-xs font-semibold text-foreground/80 text-center leading-tight">{c.label}</span>
            </motion.button>
          ))}
        </div>
      </div>
    </StepWrap>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 2 — Amount + Description + Paid By
// ─────────────────────────────────────────────────────────────────────────────

function StepDetails({
  category, amount, title, members, paidById,
  onKey, onTitleChange, onPaidByChange, onNext,
}: {
  category: Category; amount: string; title: string;
  members: ApiUser[]; paidById: string;
  onKey: (k: string) => void; onNext: () => void;
  onTitleChange: (v: string) => void; onPaidByChange: (id: string) => void;
}) {
  const cat = CATEGORIES.find((c) => c.id === category)!;
  const display = amount || "0";
  const amountInputRef = useRef<HTMLInputElement>(null);
  const paidByMember = members.find((m) => m._id === paidById);

  useEffect(() => {
    const t = setTimeout(() => amountInputRef.current?.focus(), 80);
    return () => clearTimeout(t);
  }, []);

  function handleAmountKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Tab") return;
    e.preventDefault();
    if (e.key === "Backspace" || e.key === "Delete") return onKey("back");
    if (e.key === ".") return onKey(".");
    if (e.key >= "0" && e.key <= "9") return onKey(e.key);
  }

  const numKeys = ["1","2","3","4","5","6","7","8","9",".","0","back"];

  return (
    <StepWrap>
      {/* Category tag */}
      <div className="inline-flex items-center gap-1.5 self-start mb-3 px-3 py-1.5 rounded-full bg-muted/70 text-sm font-medium text-foreground/80 shrink-0">
        <span className="text-base">{cat.emoji}</span>
        <span>{cat.label}</span>
      </div>

      {/* Amount */}
      <div
        className="flex items-baseline justify-center gap-1.5 mb-3 cursor-text shrink-0"
        onClick={() => amountInputRef.current?.focus()}
      >
        <span className="text-2xl font-semibold text-muted-foreground">₹</span>
        <span className="text-5xl font-bold tabular tracking-tight text-foreground leading-none">{display}</span>
        <input
          ref={amountInputRef}
          type="text" inputMode="none" value="" onChange={() => {}}
          onKeyDown={handleAmountKeyDown}
          aria-label="Amount"
          className="absolute opacity-0 w-1 h-1 pointer-events-none"
          tabIndex={0}
        />
      </div>

      {/* Description */}
      <div className="mb-2.5 shrink-0">
        <input
          type="text" value={title}
          onChange={(e) => onTitleChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && Number(amount) > 0 && title.trim()) {
              e.preventDefault();
              onNext();
            }
          }}
          placeholder="✏️  Description (required)"
          autoComplete="off"
          className="w-full h-11 px-4 rounded-2xl border border-border bg-muted/40 text-sm font-medium placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary focus:bg-card focus:shadow-[0_0_0_3px_oklch(0.68_0.17_155_/_0.12)] transition-all"
        />
      </div>

      {/* Paid By */}
      <div className="mb-3 shrink-0">
        <div className="relative">
          <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
            {paidByMember?.avatar ? (
              <img src={paidByMember.avatar} className="size-6 rounded-full object-cover" alt="" />
            ) : (
              <div className="size-6 rounded-full bg-primary/20 grid place-items-center text-xs font-bold text-primary">
                {(paidByMember?.name ?? "?")[0]}
              </div>
            )}
          </div>
          <select
            value={paidById}
            onChange={(e) => onPaidByChange(e.target.value)}
            className="w-full h-11 pl-11 pr-9 rounded-2xl bg-muted/40 border border-border text-sm font-semibold appearance-none focus:outline-none focus:border-primary cursor-pointer transition-all"
          >
            {members.map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}
          </select>
          <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
        </div>
      </div>

      {/* Numpad */}
      <div className="flex-1 grid grid-cols-3 grid-rows-none auto-rows-[3.25rem] gap-2 content-center min-h-0">
        {numKeys.map((k) => (
          <motion.button
            key={k}
            whileTap={{ scale: 0.84 }}
            onClick={() => { onKey(k); amountInputRef.current?.focus(); }}
            className="h-12 rounded-2xl bg-muted/60 text-base font-semibold hover:bg-muted active:bg-border grid place-items-center transition-colors select-none"
            style={{ WebkitTapHighlightColor: "transparent" }}
          >
            {k === "back" ? (
              <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z"/>
                <line x1="18" y1="9" x2="12" y2="15"/><line x1="12" y1="9" x2="18" y2="15"/>
              </svg>
            ) : k}
          </motion.button>
        ))}
      </div>

      <motion.button
        whileTap={{ scale: 0.97 }}
        disabled={!Number(amount) || !title.trim()}
        onClick={onNext}
        className="mt-2 shrink-0 w-full h-12 rounded-2xl gradient-primary text-primary-foreground font-bold text-sm disabled:opacity-40 shadow-[var(--shadow-glow)]"
      >
        Continue →
      </motion.button>
    </StepWrap>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 3 — Distribution
// ─────────────────────────────────────────────────────────────────────────────

function StepDistribution({
  page, members, selectedIds, splitMethod, splits, pinnedIds, amount,
  computedAmounts, splitIsValid,
  onToggle, onSelectAll, onMethodChange, onSplitChange, onShareAdjust, onNext, onBackToMembers,
}: {
  page: "members" | "method";
  members: ApiUser[];
  selectedIds: Set<string>;
  splitMethod: SplitMethod;
  splits: Record<string, number>;
  pinnedIds: Set<string>;
  amount: number;
  computedAmounts: Record<string, number>;
  splitIsValid: boolean;
  onToggle: (id: string) => void;
  onSelectAll: () => void;
  onMethodChange: (m: SplitMethod) => void;
  onSplitChange: (id: string, value: number) => void;
  onShareAdjust: (id: string, delta: number) => void;
  onNext: () => void;
  onBackToMembers: () => void;
}) {
  const selectedMembers = members.filter((m) => selectedIds.has(m._id));
  const allSelected = members.length > 0 && members.every((m) => selectedIds.has(m._id));

  const methods: { id: SplitMethod; label: string; Icon: React.ElementType }[] = [
    { id: "equal",   label: "Equal",   Icon: Scale   },
    { id: "unequal", label: "Unequal", Icon: Pencil  },
    { id: "percent", label: "Percent", Icon: Percent },
    { id: "shares",  label: "Shares",  Icon: CircleDivide },
  ];

  const totalUnequal = selectedMembers.reduce((s, m) => s + (splits[m._id] ?? 0), 0);
  const totalPercent  = selectedMembers.reduce((s, m) => s + (splits[m._id] ?? 0), 0);
  const totalShares   = selectedMembers.reduce((s, m) => s + (splits[m._id] ?? 0), 0);
  const perShare = totalShares > 0 ? amount / totalShares : 0;

  const unequalOk = Math.abs(totalUnequal - amount) < 0.01;
  const percentOk = Math.abs(totalPercent - 100) < 0.01;

  return (
    <StepWrap>
      {/* Title row */}
      <div className="flex items-start justify-between shrink-0 mb-2">
        <div>
          <h2 className="text-xl font-bold tracking-tight">{page === "members" ? "Split with" : "Choose split method"}</h2>
          <p className="text-xs text-muted-foreground">{page === "members" ? `${selectedMembers.length} of ${members.length} members selected` : `For ${selectedMembers.length} selected members`}</p>
        </div>
        {page === "members" ? <button
          onClick={onSelectAll}
          className={`flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-xl transition-colors ${
            allSelected ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground hover:bg-muted/70"
          }`}
        >
          {allSelected ? <X className="size-3" strokeWidth={3} /> : <Check className="size-3" strokeWidth={3} />}
          {allSelected ? "Deselect all" : "Select all"}
        </button> : <button onClick={onBackToMembers} className="text-xs font-semibold text-primary px-2 py-1.5">Edit members</button>}
      </div>

      {/* Member picker */}
      {page === "members" && <div className="flex-1 min-h-0 grid grid-cols-1 content-start gap-1.5 overflow-y-auto overscroll-contain pr-1 pb-1 mb-2">
        {members.map((m) => {
          const active = selectedIds.has(m._id);
          return (
            <motion.button
              key={m._id}
              whileTap={{ scale: 0.97 }}
              onClick={() => onToggle(m._id)}
              aria-pressed={active}
              aria-label={`${active ? "Remove" : "Add"} ${m.name} ${active ? "from" : "to"} split`}
              className={`relative flex min-w-0 items-center gap-2 rounded-xl border px-2 py-1.5 text-left transition-colors ${active ? "border-primary/35 bg-primary/5" : "border-border bg-muted/30 opacity-70"}`}
            >
              <MemberAvatar member={m} size="sm" />
              <span className={`min-w-0 flex-1 truncate text-xs font-medium ${active ? "text-foreground" : "text-muted-foreground"}`}>
                {m.name}
              </span>
              {active && <Check className="size-3.5 shrink-0 text-primary" strokeWidth={3} />}
            </motion.button>
          );
        })}
      </div>}

      {page === "method" && <>
      {/* Method tabs */}
      <div className="shrink-0 mb-2">
        <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest mb-2">Split method</p>
        <div className="grid grid-cols-4 gap-1 p-1 bg-muted/60 rounded-2xl">
          {methods.map(({ id, label, Icon }) => (
            <motion.button
              key={id}
              whileTap={{ scale: 0.93 }}
              onClick={() => onMethodChange(id)}
              className={`flex flex-col items-center gap-1 py-2 px-1 rounded-xl text-[11px] font-semibold transition-all ${
                splitMethod === id
                  ? "gradient-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="size-3.5" />
              {label}
            </motion.button>
          ))}
        </div>
      </div>

      {/* Detail panel */}
      <div className="flex-1 overflow-y-auto overscroll-contain min-h-0">

        {/* Equal */}
        {splitMethod === "equal" && (
          <div className="rounded-2xl bg-primary/8 border border-primary/20 p-4 flex items-center gap-3">
            <Scale className="size-5 text-primary shrink-0" />
            <div className="flex-1">
              <p className="text-sm font-semibold">Splitting equally</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                ₹{amount.toLocaleString("en-IN")} ÷ {selectedMembers.length} member{selectedMembers.length !== 1 ? "s" : ""}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-muted-foreground">Per person</p>
              <p className="text-lg font-bold tabular">
                ₹{(selectedMembers.length ? amount / selectedMembers.length : 0).toFixed(2)}
              </p>
            </div>
          </div>
        )}

        {splitMethod === "equal" && (
          <div className="mt-3 divide-y divide-border/70 rounded-2xl border border-border/70 px-3">
            {selectedMembers.map((member) => (
              <div key={member._id} className="flex items-center gap-2.5 py-2">
                <MemberAvatar member={member} size="sm" />
                <span className="flex-1 min-w-0 truncate text-sm font-medium">{member.name}</span>
                <span className="shrink-0 text-sm font-semibold tabular">₹{(computedAmounts[member._id] ?? 0).toFixed(2)}</span>
              </div>
            ))}
            {selectedMembers.length === 0 && <p className="py-3 text-sm text-muted-foreground">Select members to see their split.</p>}
          </div>
        )}

        {/* Unequal */}
        {splitMethod === "unequal" && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs text-muted-foreground mb-2">
              <Pencil className="size-3.5 text-primary shrink-0" />
              <span className="font-semibold">Custom amount per member</span>
              <AutoHint />
            </div>
            {selectedMembers.map((m) => (
              <SplitRow
                key={m._id}
                member={m}
                pinned={pinnedIds.has(m._id)}
                suffix="₹"
                suffixLeft
                value={splits[m._id] ?? 0}
                onChange={(v) => onSplitChange(m._id, v)}
                placeholder="0.00"
              />
            ))}
            <TotalRow
              label="Total"
              current={totalUnequal}
              target={amount}
              targetLabel={`₹${amount.toFixed(2)}`}
              ok={unequalOk}
              format={(n) => `₹${n.toFixed(2)}`}
            />
          </div>
        )}

        {/* Percent */}
        {splitMethod === "percent" && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs text-muted-foreground mb-2">
              <Percent className="size-3.5 text-primary shrink-0" />
              <span className="font-semibold">Split by percentage</span>
              <AutoHint />
            </div>
            {selectedMembers.map((m) => (
              <SplitRow
                key={m._id}
                member={m}
                pinned={pinnedIds.has(m._id)}
                suffix="%"
                suffixLeft={false}
                value={splits[m._id] ?? 0}
                onChange={(v) => onSplitChange(m._id, v)}
                placeholder="0"
                subLabel={`≈ ₹${((splits[m._id] ?? 0) / 100 * amount).toFixed(2)}`}
              />
            ))}
            <TotalRow
              label="Total"
              current={totalPercent}
              target={100}
              targetLabel="100%"
              ok={percentOk}
              format={(n) => `${n.toFixed(0)}%`}
            />
          </div>
        )}

        {/* Shares */}
        {splitMethod === "shares" && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs text-muted-foreground mb-2">
              <CircleDivide className="size-3.5 text-primary shrink-0" />
              <span className="font-semibold">Split by shares (e.g. 2:1:1)</span>
            </div>
            {selectedMembers.map((m) => (
              <div key={m._id} className="flex items-center gap-2.5 py-1">
                <MemberAvatar member={m} size="sm" />
                <span className="flex-1 text-sm font-medium truncate">{m.name}</span>
                <div className="flex items-center gap-1 bg-muted/60 rounded-xl px-1 py-0.5">
                  <button
                    onClick={() => onShareAdjust(m._id, -1)}
                    className="size-7 rounded-lg grid place-items-center hover:bg-muted text-muted-foreground active:bg-border transition-colors"
                  >
                    <Minus className="size-3.5" />
                  </button>
                  <span className="w-7 text-center text-sm font-bold tabular">{splits[m._id] ?? 0}</span>
                  <button
                    onClick={() => onShareAdjust(m._id, 1)}
                    className="size-7 rounded-lg grid place-items-center hover:bg-muted text-muted-foreground active:bg-border transition-colors"
                  >
                    <Plus className="size-3.5" />
                  </button>
                </div>
                <span className="text-xs tabular text-muted-foreground w-14 text-right">₹{computedAmounts[m._id]?.toFixed(2) ?? "0.00"}</span>
              </div>
            ))}
            <div className="flex items-center justify-between pt-2 border-t border-border mt-1">
              <span className="text-sm font-bold">Total: {totalShares} shares</span>
              <span className="text-sm font-bold tabular text-muted-foreground">₹{perShare.toFixed(2)}/share</span>
            </div>
          </div>
        )}
      </div>

      </>}

      <motion.button
        whileTap={{ scale: 0.97 }}
        disabled={selectedMembers.length === 0 || (page === "method" && !splitIsValid)}
        onClick={onNext}
        className="mt-3 shrink-0 w-full h-12 rounded-2xl gradient-primary text-primary-foreground font-bold text-sm disabled:opacity-40 shadow-[var(--shadow-glow)]"
      >
        {page === "members" ? "Choose split method →" : "Review expense →"}
      </motion.button>
    </StepWrap>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 4 — Review
// ─────────────────────────────────────────────────────────────────────────────

function StepReview({
  amount, title, category, paidByName, participants,
  computedAmounts, splitMethod, onConfirm, loading, error,
}: {
  amount: number; title: string; category: Category;
  paidByName: string; participants: Participant[];
  computedAmounts: Record<string, number>;
  splitMethod: SplitMethod;
  onConfirm: () => void; loading: boolean; error: string;
}) {
  const cat = CATEGORIES.find((c) => c.id === category)!;
  const labels: Record<SplitMethod, string> = {
    equal: "Equal split",
    unequal: "Custom amounts",
    percent: "By percentage",
    shares: "By shares",
  };

  return (
    <StepWrap>
      <div className="shrink-0 mb-3">
        <h2 className="text-xl font-bold tracking-tight">Review</h2>
        <p className="text-sm text-muted-foreground">Confirm before adding</p>
      </div>

      <div className="flex-1 overflow-y-auto no-scrollbar space-y-3">
        {/* Summary gradient card */}
        <div className="rounded-2xl gradient-balance p-4 text-white">
          <div className="flex items-center gap-2 text-white/80 text-sm mb-2">
            <span className="text-xl">{cat.emoji}</span>
            <span className="font-semibold">{cat.label}</span>
          </div>
          <p className="text-4xl font-bold tabular leading-none mb-1">₹{amount.toLocaleString("en-IN")}</p>
          <p className="text-white/80 text-sm font-medium">{title}</p>
          <div className="mt-3 pt-3 border-t border-white/20 flex items-center justify-between text-sm">
            <span className="text-white/70">Paid by</span><span className="font-semibold">{paidByName}</span>
          </div>
          <div className="flex items-center justify-between text-sm mt-1">
            <span className="text-white/70">Split method</span><span className="font-semibold">{labels[splitMethod]}</span>
          </div>
        </div>

        {/* Individual contributions */}
        <div className="rounded-2xl border border-border bg-muted/20 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-border">
            <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Individual contributions</p>
          </div>
          <div className="divide-y divide-border">
            {participants.map((p) => (
              <div key={p.id} className="flex items-center gap-3 px-4 py-2.5">
                <div className="size-8 rounded-full overflow-hidden bg-muted grid place-items-center text-sm font-bold text-primary shrink-0">
                  {p.avatar
                    ? <img src={p.avatar} alt={p.name} className="size-full object-cover" />
                    : p.name[0].toUpperCase()}
                </div>
                <span className="flex-1 text-sm font-medium truncate">{p.name}</span>
                <span className="text-sm font-bold tabular">₹{(computedAmounts[p.id] ?? 0).toFixed(2)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {error && <p className="mt-2 text-sm text-danger text-center shrink-0">{error}</p>}

      <motion.button
        whileTap={{ scale: 0.97 }}
        onClick={onConfirm}
        disabled={loading}
        className="mt-3 shrink-0 w-full h-12 rounded-2xl gradient-primary text-primary-foreground font-bold text-sm shadow-[var(--shadow-glow)] flex items-center justify-center gap-2 disabled:opacity-60"
      >
        {loading
          ? <><div className="size-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> Saving…</>
          : "Add Expense ✓"}
      </motion.button>
    </StepWrap>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 5 — Success
// ─────────────────────────────────────────────────────────────────────────────

function StepSuccess({
  amount, title, category, paidByName, participants, splits, onClose,
}: {
  amount: number; title: string; category: Category;
  paidByName: string; participants: Participant[];
  splits: Record<string, number>; onClose: () => void;
}) {
  const [showShare, setShowShare] = useState(false);
  const [copied, setCopied] = useState(false);
  const cat = CATEGORIES.find((c) => c.id === category)!;
  const shareText = buildShareText({ title, amount, category, paidByName, participants, splits });

  useEffect(() => {
    const t = setTimeout(() => setShowShare(true), 900);
    return () => clearTimeout(t);
  }, []);

  const handleShare = async () => {
    if (navigator.share !== undefined) {
      try { await navigator.share({ title: `Expense: ${title}`, text: shareText }); } catch { /* cancelled */ }
    } else {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="absolute inset-0 flex flex-col items-center justify-start overflow-hidden"
    >
      <motion.div
        animate={showShare ? { y: -18, scale: 0.80 } : { y: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 26 }}
        className="flex flex-col items-center gap-3 pt-10"
      >
        <motion.div
          initial={{ scale: 0.4, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 260, damping: 16 }}
          className="size-24 rounded-full bg-primary/15 grid place-items-center shadow-[var(--shadow-glow)]"
        >
          <motion.div
            initial={{ scale: 0, rotate: -20 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 16, delay: 0.1 }}
            className="size-14 rounded-full bg-primary grid place-items-center shadow-[0_8px_24px_rgba(0,0,0,0.16)]"
          >
            <motion.svg viewBox="0 0 24 24" className="size-9 text-white">
              <motion.path
                d="M5 12 L10 17 L19 7"
                fill="none" stroke="currentColor"
                strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round"
                initial={{ pathLength: 0 }} animate={{ pathLength: 1 }}
                transition={{ duration: 0.35, delay: 0.22 }}
              />
            </motion.svg>
          </motion.div>
        </motion.div>
        <div className="text-center">
          <motion.h3
            initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}
            className="text-2xl font-bold"
          >
            Expense added!
          </motion.h3>
          <motion.p
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.42 }}
            className="text-muted-foreground mt-1 text-sm"
          >
            ₹{amount.toLocaleString("en-IN")} split with {participants.length} {participants.length === 1 ? "person" : "people"}
          </motion.p>
        </div>
      </motion.div>

      <AnimatePresence>
        {showShare && (
          <motion.div
            initial={{ opacity: 0, y: 60 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 60 }}
            transition={{ type: "spring", stiffness: 280, damping: 28 }}
            className="absolute bottom-0 left-0 right-0 px-5 pb-5"
          >
            <div className="rounded-3xl border border-border/70 bg-card shadow-[0_-8px_40px_rgba(0,0,0,0.12)] overflow-hidden">
              <div className="px-4 pt-4 pb-3">
                <div className="flex items-center gap-2.5 mb-3">
                  <div
                    className="size-10 rounded-2xl grid place-items-center text-xl shrink-0"
                    style={{ background: `color-mix(in oklab, ${cat.tint} 15%, var(--muted))` }}
                  >{cat.emoji}</div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold leading-tight truncate">{title}</p>
                    <p className="text-xs text-muted-foreground">{cat.label} · Paid by {paidByName}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-base font-bold tabular">₹{amount.toLocaleString("en-IN")}</p>
                    <p className="text-[10px] text-muted-foreground">{participants.length} people</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {participants.map((p) => (
                    <span key={p.id} className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground">{p.name}</span>
                  ))}
                </div>
              </div>
              <div className="h-px bg-border/60 mx-4" />
              <div className="px-4 py-3 flex items-center gap-2.5">
                <motion.button
                  whileTap={{ scale: 0.96 }}
                  onClick={handleShare}
                  className="flex-1 h-10 rounded-2xl gradient-primary text-primary-foreground font-bold text-sm flex items-center justify-center gap-2 shadow-[var(--shadow-glow)]"
                >
                  {copied
                    ? <><CheckCheck className="size-4" /> Copied!</>
                    : <><Share2 className="size-4" /> {navigator.share !== undefined ? "Share" : "Copy"}</>}
                </motion.button>
                <motion.button
                  whileTap={{ scale: 0.96 }}
                  onClick={onClose}
                  className="h-10 px-4 rounded-2xl bg-muted text-muted-foreground font-bold text-sm hover:bg-muted/70 transition-colors"
                >
                  Done
                </motion.button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Sub-components
// ─────────────────────────────────────────────────────────────────────────────

function MemberAvatar({ member, size = "md" }: { member: ApiUser; size?: "sm" | "md" }) {
  const dim = size === "sm" ? "size-8" : "size-10";
  return (
    <div className={`${dim} rounded-full overflow-hidden bg-muted grid place-items-center text-sm font-bold text-primary shrink-0`}>
      {member.avatar
        ? <img src={member.avatar} alt={member.name} className="size-full object-cover" />
        : <span>{member.name[0].toUpperCase()}</span>}
    </div>
  );
}

/** A single input row for unequal/percent split with pinned indicator */
function SplitRow({
  member, pinned, suffix, suffixLeft, value, onChange, placeholder, subLabel,
}: {
  member: ApiUser; pinned: boolean;
  suffix: string; suffixLeft: boolean;
  value: number; onChange: (v: number) => void;
  placeholder: string; subLabel?: string;
}) {
  return (
    <div className="flex items-center gap-2.5 py-1">
      <MemberAvatar member={member} size="sm" />
      <div className="flex-1 min-w-0">
        <span className="text-sm font-medium truncate block">{member.name}</span>
        {subLabel && <span className="text-[10px] text-muted-foreground">{subLabel}</span>}
      </div>
      {/* Pin indicator — tiny dot when this field has been manually set */}
      {pinned && (
        <div className="size-1.5 rounded-full bg-primary shrink-0" title="Manually set" />
      )}
      <div className="relative shrink-0">
        {suffixLeft && (
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm pointer-events-none select-none">₹</span>
        )}
        <input
          type="number"
          min="0"
          step="0.01"
          value={value === 0 ? "" : value}
          onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
          onFocus={(e) => e.target.select()}
          placeholder={placeholder}
          className={`w-24 h-9 rounded-xl border border-border bg-muted/40 text-sm font-semibold text-right tabular focus:outline-none focus:border-primary transition-all ${
            suffixLeft ? "pl-7 pr-3" : "pl-3 pr-8"
          } ${pinned ? "border-primary/50 bg-primary/5" : ""}`}
        />
        {!suffixLeft && (
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm pointer-events-none select-none">%</span>
        )}
      </div>
    </div>
  );
}

/** Running total / validation footer for unequal and percent rows */
function TotalRow({
  label, current, target, targetLabel, ok, format,
}: {
  label: string; current: number; target: number; targetLabel: string;
  ok: boolean; format: (n: number) => string;
}) {
  const over = current > target + 0.005;
  return (
    <div className="flex items-center justify-between pt-2 border-t border-border mt-1">
      <span className="text-sm font-bold">{label}</span>
      <div className="flex items-center gap-2">
        <span className={`text-sm font-bold tabular ${over ? "text-danger" : ok ? "text-foreground" : "text-warning"}`}>
          {format(current)}
        </span>
        <span className="text-xs text-muted-foreground">/ {targetLabel}</span>
        {ok ? (
          <div className="size-5 rounded-full bg-primary grid place-items-center">
            <Check className="size-3 text-white" strokeWidth={3} />
          </div>
        ) : over ? (
          <span className="text-xs font-bold text-danger">over</span>
        ) : (
          <span className="text-xs text-muted-foreground tabular">
            {format(target - current)} left
          </span>
        )}
      </div>
    </div>
  );
}

function AutoHint() {
  return (
    <span
      title="Edit one field and the remaining unedited fields auto-adjust to fill the total"
      className="ml-auto cursor-help opacity-60 hover:opacity-100 transition-opacity"
    >
      <Info className="size-3.5" />
    </span>
  );
}
