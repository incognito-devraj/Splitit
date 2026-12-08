import { ReactNode, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Link, useLocation } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Home, Receipt, BarChart3, Settings, Plus, Layers,
  Loader2, Handshake, Check, type LucideIcon,
} from "lucide-react";
import { BottomNav } from "./BottomNav";
import { AddExpenseSheet } from "./AddExpenseSheet";
import { useSheet } from "@/lib/sheet";
import { authApi, groupApi } from "@/lib/api/endpoints";
import { useAuth } from "@/lib/auth";
import { QK } from "@/lib/queryKeys";
import { ThemeToggle, useTheme } from "@/lib/theme";

type NavItem = { to: string; label: string; icon: LucideIcon };

const NAV_ITEMS: NavItem[] = [
  { to: "/",           label: "Home",       icon: Home      },
  { to: "/expenses",   label: "Expenses",   icon: Receipt   },
  { to: "/settlement", label: "Settlement", icon: Handshake },
  { to: "/reports",    label: "Reports",    icon: BarChart3 },
  { to: "/groups",     label: "Groups",     icon: Layers    },
  { to: "/settings",   label: "Settings",   icon: Settings  },
];

// ── Sidebar ───────────────────────────────────────────────────────────────────
function SidebarNav() {
  const { pathname } = useLocation();
  return (
    <aside className="hidden md:flex flex-col w-56 xl:w-60 shrink-0 h-screen sticky top-0 border-r border-border bg-card backdrop-blur-xl">
      {/* Logo */}
      <div className="px-5 py-5 border-b border-border/50">
        <div className="flex items-center gap-3">
          <div className="size-9 rounded-2xl overflow-hidden shadow-sm shrink-0">
            <img src="/favicons/android-chrome-192x192.png" alt="Splitit logo" className="size-full object-cover" />
          </div>
          <div>
            <div className="font-extrabold text-base tracking-tight text-foreground">Splitit</div>
            <div className="text-[11px] text-muted-foreground font-medium">Expense Splitter</div>
          </div>
        </div>
      </div>

      {/* Nav links — centered vertically */}
      <nav className="flex-1 flex flex-col justify-center px-3 space-y-0.5">
        {NAV_ITEMS.map((item) => {
          const active = pathname === item.to;
          const Icon = item.icon;
          return (
            <Link key={item.to} to={item.to}
              className={`group flex items-center gap-3 px-3 py-2.5 rounded-2xl font-medium text-sm transition-all duration-200 ${
                active
                  ? "bg-primary/10 text-primary font-semibold"
                  : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
              }`}>
              <div className={`size-8 rounded-xl grid place-items-center shrink-0 transition-all ${
                active ? "gradient-primary shadow-sm" : "bg-muted/50 group-hover:bg-muted"
              }`}>
                <Icon className={`size-4 ${active ? "text-white" : "text-muted-foreground group-hover:text-foreground"}`}
                  strokeWidth={active ? 2.4 : 2} />
              </div>
              {item.label}
            </Link>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="px-5 py-4 border-t border-border/50">
        <a
          href="https://linkedin.com/in/devrajom"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 group"
        >
          <div className="size-2 rounded-full bg-emerald-500 shrink-0" />
          <p className="text-[11px] text-muted-foreground font-medium group-hover:text-primary transition-colors">
            Designed &amp; Developed by Devraj ❤️
          </p>
        </a>
      </div>
    </aside>
  );
}

// ── Mobile header — only on true mobile (< md) ───────────────────────────────
function MobileHeader() {
  const { user } = useAuth();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="md:hidden sticky top-0 z-30 px-4 pt-3">
      <div className="relative">
        <div className={`absolute inset-0 flex items-center gap-2 rounded-full border border-border/60 px-3 py-2 shadow-[var(--shadow-card)] backdrop-blur-2xl bg-background/55 transition-all duration-300 ${
          scrolled ? "opacity-100 translate-y-0" : "pointer-events-none -translate-y-3 opacity-0"
        }`}>
          <Link to="/" className="flex items-center gap-2 min-w-0 shrink-0">
            <img src="/favicons/android-chrome-192x192.png" alt="Splitit logo" className="size-8 rounded-xl shadow shrink-0" />
            <div className="text-sm font-semibold truncate">Splitit</div>
          </Link>
          <div className="flex-1 min-w-0 flex justify-center">
            <GroupSwitcher mobile />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggle className="size-8" />
            <Link to="/settings" className="size-8 rounded-full overflow-hidden ring-2 ring-border">
              {user?.avatar
                ? <img src={user.avatar} alt={user.name} className="size-full object-cover" />
                : <div className="size-full bg-muted grid place-items-center"><Settings className="size-4 text-muted-foreground" /></div>}
            </Link>
          </div>
        </div>
        <div className={`flex items-center gap-2 transition-all duration-300 ${scrolled ? "pointer-events-none opacity-0" : "opacity-100"}`}>
          <Link to="/" className="flex items-center gap-2 min-w-0 shrink-0">
            <img src="/favicons/android-chrome-192x192.png" alt="Splitit logo" className="size-8 rounded-xl shadow shrink-0" />
            <div className="text-sm font-semibold truncate">Splitit</div>
          </Link>
          <div className="flex-1 min-w-0 flex justify-center">
            <GroupSwitcher mobile />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggle className="size-8" />
            <Link to="/settings" className="size-8 rounded-full overflow-hidden ring-2 ring-border">
              {user?.avatar
                ? <img src={user.avatar} alt={user.name} className="size-full object-cover" />
                : <div className="size-full bg-muted grid place-items-center"><Settings className="size-4 text-muted-foreground" /></div>}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── AppShell ──────────────────────────────────────────────────────────────────
export function AppShell({ children, hideTopBar, dashboardLayout }: { children: ReactNode; hideTopBar?: boolean; dashboardLayout?: boolean }) {
  const openSheet = useSheet((s) => s.openSheet);
  return (
    <div className={`bg-background text-foreground theme-app-bg ${dashboardLayout ? "dashboard-layout" : "min-h-screen"}`}>
      <div className={`flex ${dashboardLayout ? "dashboard-shell" : "min-h-screen"}`}>
        <SidebarNav />
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <MobileHeader />
          <main className={`flex-1 w-full ${dashboardLayout ? "dashboard-main" : "pb-20 md:pb-6"}`}>
            <div className={`page-enter relative w-full max-w-6xl mx-auto px-4 md:px-6 ${dashboardLayout ? "dashboard-page" : "pt-8 md:pt-10 pb-4"}`}>
              {!hideTopBar && (
                <div className="hidden md:flex absolute right-5 top-1 z-[60] items-center gap-2">
                  <DesktopTopBar />
                </div>
              )}
              {children}
            </div>
          </main>
        </div>
      </div>
      <BottomNav />
      <DesktopFab onClick={() => openSheet()} />
      <AddExpenseSheet />
    </div>
  );
}

// ── Desktop top-right: Group island LEFT + Theme toggle RIGHT ─────────────────
export function DesktopTopBar() {
  const { user } = useAuth();
  useQuery({
    queryKey: QK.group(user?.groupId ?? null),
    queryFn: () => groupApi.current().then((r) => r.data.data),
    enabled: !!user?.groupId,
    staleTime: Infinity,
  });

  return (
    <div className="flex items-center gap-2">
      <GroupSwitcher compact />
      <ThemeToggleSwitch />
    </div>
  );
}

// ── Desktop FAB ───────────────────────────────────────────────────────────────
function DesktopFab({ onClick }: { onClick: () => void }) {
  return (
    <motion.button
      aria-label="Add expense"
      onClick={onClick}
      whileTap={{ scale: 0.94 }}
      whileHover={{ y: -4, scale: 1.04 }}
      className="hidden md:grid fixed bottom-6 left-1/2 -translate-x-1/2 z-40 size-14 rounded-full gradient-primary text-primary-foreground place-items-center shadow-[var(--shadow-float)] animate-pulse-glow"
    >
      <Plus className="size-6" strokeWidth={2.5} />
    </motion.button>
  );
}

// ── Theme toggle — icon knob, matches reference image ────────────────────────
function ThemeToggleSwitch() {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  return (
    <button
      onClick={toggleTheme}
      aria-label="Toggle theme"
      className="relative flex items-center w-14 h-7 rounded-full transition-colors duration-300 shrink-0"
      style={{
        background: isDark ? "#1e1e1e" : "#e5e7eb",
        border: isDark ? "1px solid #333" : "1px solid #d1d5db",
        boxShadow: isDark ? "0 2px 6px rgba(0,0,0,0.5)" : "inset 0 1px 2px rgba(0,0,0,0.08)",
      }}
    >
      {/* Knob — slides left (dark) or right (light), contains icon */}
      <motion.span
        animate={{ x: isDark ? 2 : 30 }}
        transition={{ type: "spring", stiffness: 500, damping: 32 }}
        className="absolute size-6 rounded-full grid place-items-center shadow-md"
        style={{
          top: "50%",
          marginTop: "-12px",
          background: isDark ? "#2d2d2d" : "#fff",
          border: isDark ? "1px solid #444" : "1px solid #ccc",
        }}
      >
        {isDark ? (
          // Moon icon — dark mode
          <svg viewBox="0 0 24 24" className="size-3.5" fill="currentColor" style={{ color: "#fff" }}>
            <path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z" />
          </svg>
        ) : (
          // Sun icon — light mode
          <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={2} style={{ color: "#1a1a1a" }}>
            <circle cx="12" cy="12" r="5" />
            <line x1="12" y1="1" x2="12" y2="3" strokeLinecap="round" />
            <line x1="12" y1="21" x2="12" y2="23" strokeLinecap="round" />
            <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" strokeLinecap="round" />
            <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" strokeLinecap="round" />
            <line x1="1" y1="12" x2="3" y2="12" strokeLinecap="round" />
            <line x1="21" y1="12" x2="23" y2="12" strokeLinecap="round" />
            <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" strokeLinecap="round" />
            <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" strokeLinecap="round" />
          </svg>
        )}
      </motion.span>
    </button>
  );
}

// ── Dynamic Island Group Switcher ─────────────────────────────────────────────
export function GroupSwitcher({ compact: _compact = false, mobile = false }: { compact?: boolean; mobile?: boolean }) {
  const { user, setUser } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const { data: groups = [] } = useQuery({
    queryKey: QK.groupsMine,
    queryFn: () => groupApi.mine().then((r) => r.data.data),
    enabled: !!user,
  });

  const activeGroupId = user?.groupId ?? null;
  const activeGroup = groups.find((g: (typeof groups)[0]) => g._id === activeGroupId) ?? groups[0] ?? null;

  const switchMutation = useMutation({
    mutationFn: (groupId: string) => groupApi.setActive(groupId),
    onSuccess: async () => {
      const { data } = await authApi.me();
      setUser(data.data);
      await queryClient.invalidateQueries({ queryKey: QK.groupsMine });
      await queryClient.invalidateQueries({ queryKey: ["group"] });
      await queryClient.invalidateQueries({ queryKey: ["members"] });
      await queryClient.invalidateQueries({ queryKey: ["expenses"] });
      await queryClient.invalidateQueries({ queryKey: ["balances"] });
      await queryClient.invalidateQueries({ queryKey: ["summary"] });
      await queryClient.invalidateQueries({ queryKey: ["summary-category"] });
      await queryClient.invalidateQueries({ queryKey: ["settlements"] });
      setOpen(false);
    },
  });

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      if (ref.current && !ref.current.contains(target)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  if (!user) return null;

  return (
    <div ref={ref} className={mobile ? "relative w-[min(10rem,36vw)] min-w-0" : "relative"}>
      <motion.button
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        layout
        transition={{ type: "spring", stiffness: 400, damping: 30 }}
        className={`relative inline-flex items-center ${mobile ? "w-full min-w-0 gap-1.5 px-2 py-1.5" : "min-w-[160px] gap-2 pl-3 pr-3 py-1.5"} bg-card/90 hover:bg-card border border-border/70 backdrop-blur-sm rounded-full transition-all shadow-[var(--shadow-card)]`}
      >
        <Layers className="size-3.5 text-primary shrink-0" />
        <span className="text-sm font-semibold truncate flex-1 text-left">
          {activeGroup?.name ?? "No group"}
        </span>
        {activeGroup?.members?.length !== undefined && (
          <span className="text-[10px] font-medium text-muted-foreground shrink-0">
            ({activeGroup.members.length})
          </span>
        )}
        <motion.div
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ type: "spring", stiffness: 400, damping: 30 }}
          className="shrink-0"
        >
          <svg className="size-3 text-muted-foreground" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
            <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </motion.div>
      </motion.button>
      <AnimatePresence>
        {open && (
        <motion.div
          key="island"
          initial={{ opacity: 0, scaleY: 0.6, scaleX: 0.92, y: -4 }}
          animate={{ opacity: 1, scaleY: 1, scaleX: 1, y: 0 }}
          exit={{ opacity: 0, scaleY: 0.5, scaleX: 0.9, y: -4 }}
          transition={{ type: "spring", stiffness: 380, damping: 26 }}
          style={{ transformOrigin: mobile ? "top center" : "top right" }}
          className={`absolute ${mobile ? "left-1/2 -translate-x-1/2" : "right-0"} top-full mt-2 z-[100] w-[min(18rem,calc(100vw-2rem))] rounded-3xl bg-card border border-border shadow-[0_12px_32px_rgba(0,0,0,.16)] overflow-hidden`}
        >
          <div className="px-4 py-3 border-b border-border/60">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Switch group</p>
          </div>
          <div className="max-h-52 overflow-y-auto overscroll-contain py-1.5 px-2">
            {groups.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-4">No groups yet</p>
            ) : groups.map((group: (typeof groups)[0], i: number) => {
              const isActive = group._id === activeGroupId;
              const isAdmin = typeof group.adminId === "object"
                ? group.adminId._id === user._id
                : group.adminId === user._id;
              return (
                <motion.button
                  key={group._id}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.04, type: "spring", stiffness: 400, damping: 30 }}
                  onClick={() => !isActive && switchMutation.mutate(group._id)}
                  disabled={switchMutation.isPending}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-left transition-all mb-0.5 ${
                    isActive ? "bg-primary/12 text-primary" : "hover:bg-muted text-foreground"
                  }`}
                >
                  <div className={`size-8 rounded-xl grid place-items-center shrink-0 text-xs font-bold ${
                    isActive ? "gradient-primary text-white" : "bg-muted text-muted-foreground"
                  }`}>
                    {group.name[0]?.toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate">{group.name}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {group.members?.length ?? 0} members{isAdmin && " · admin"}
                    </p>
                  </div>
                  {isActive && <Check className="size-3.5 text-primary shrink-0" />}
                  {switchMutation.isPending && !isActive && (
                    <Loader2 className="size-3 animate-spin text-muted-foreground shrink-0" />
                  )}
                </motion.button>
              );
            })}
          </div>
          <div className="px-3 py-2 border-t border-border/60">
            <Link
              to="/groups"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 px-3 py-2 rounded-2xl text-xs font-semibold text-primary hover:bg-primary/8 transition-colors"
            >
              <Plus className="size-3.5" /> Create or join a group
            </Link>
          </div>
        </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
