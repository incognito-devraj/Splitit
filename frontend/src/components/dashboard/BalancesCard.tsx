import { motion } from "framer-motion";
import { AnimatePresence } from "framer-motion";
import { type ApiBalance } from "@/lib/api/endpoints";

interface Props {
  balances: ApiBalance[];
  currentUserId?: string;
  isLoading?: boolean;
  /** Render without outer card wrapper (for embedding inside a combined card) */
  noWrapper?: boolean;
}

function MemberRow({ b, isMe, delay }: { b: ApiBalance; isMe: boolean; delay: number }) {
  const positive = b.netBalance > 0.5;
  const settled  = Math.abs(b.netBalance) <= 0.5;
  return (
    <motion.div
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.35, delay, ease: [0.16, 1, 0.3, 1] }}
      className="balance-member-card flex h-full min-h-[180px] flex-col items-center justify-between gap-2 rounded-2xl bg-muted/40 px-3 py-4 border border-border/60 cursor-default hover:bg-primary/[0.05] transition-colors"
    >
      <div className="size-12 rounded-full overflow-hidden shrink-0 ring-2 ring-border bg-muted">
        {b.avatar
          ? <img src={b.avatar} alt={b.name} className="size-full object-cover" />
          : (
            <div
              className="size-full grid place-items-center text-sm font-bold text-white"
              style={{ background: `hsl(${((b.name.charCodeAt(0) * 37) % 360)}, 55%, 52%)` }}
            >
              {b.name[0]?.toUpperCase()}
            </div>
          )}
      </div>

      <div className="text-center min-w-0 w-full">
        <div className="text-sm font-semibold text-foreground truncate text-center">
          {isMe ? "You" : b.name.split(" ")[0]}
        </div>
        <div className="text-[10px] text-muted-foreground">
          paid ₹{b.totalPaid.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
        </div>
      </div>

      <div className="text-center shrink-0">
        {settled ? (
          <div className="text-[10px] font-medium text-muted-foreground">Settled</div>
        ) : (
          <>
            <div className={`text-base font-bold tabular ${positive ? "text-emerald-500" : "text-red-400"}`}>
              {positive ? "+" : "−"}₹{Math.abs(b.netBalance).toLocaleString("en-IN", { maximumFractionDigits: 0 })}
            </div>
            <div className="text-[9px] text-muted-foreground mt-0.5">
              {positive ? "to receive" : "owes"}
            </div>
          </>
        )}
      </div>
    </motion.div>
  );
}

function BalancesContent({
  members, currentUserId, isLoading, noWrapper,
}: {
  members: ApiBalance[];
  currentUserId?: string;
  isLoading?: boolean;
  noWrapper?: boolean;
}) {
  return (
    <>
      {/* Header row — hidden when embedded (tab already says "Balance") */}
      {!noWrapper && (
        <>
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <div
                className="size-7 rounded-xl grid place-items-center shrink-0"
                style={{ background: "linear-gradient(135deg, oklch(0.72 0.18 155) 0%, oklch(0.62 0.22 245) 100%)" }}
              >
                <svg className="size-4 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
              </div>
              <h2 className="text-sm font-bold text-foreground">Balances</h2>
            </div>
          </div>
          <div className="h-px bg-border/60 mb-1" />
        </>
      )}

      <AnimatePresence mode="wait" initial={false}>
        {isLoading ? (
          <motion.div key="loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.22 }} className="balance-member-grid h-full">
            {[1, 2, 3].map((i) => <div key={i} className="min-h-[180px] rounded-2xl bg-muted shimmer" />)}
          </motion.div>
        ) : members.length === 0 ? (
          <motion.div key="empty" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.24 }} className="text-sm text-muted-foreground text-center py-6">
            No members yet
          </motion.div>
        ) : (
          <motion.div key="members" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.28, ease: "easeOut" }} className="balance-member-grid h-full">
            {members.map((b, i) => (
              <MemberRow key={b.userId} b={b} isMe={b.userId === currentUserId} delay={i * 0.06} />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

export function BalancesCard({ balances, currentUserId, isLoading, noWrapper }: Props) {
  const members = balances.filter((b) => !b.isGuest);

  if (noWrapper) {
    return <BalancesContent members={members} currentUserId={currentUserId} isLoading={isLoading} noWrapper />;
  }

  return (
    <div className="rounded-3xl bg-card border border-border shadow-[var(--shadow-card)] p-5">
      <BalancesContent members={members} currentUserId={currentUserId} isLoading={isLoading} />
    </div>
  );
}
