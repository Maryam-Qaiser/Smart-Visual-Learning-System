import React, { Suspense, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { BookOpen, LayoutDashboard, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Settings, UploadCloud, X, Flame, Sparkles } from "lucide-react";
import { getActivityEvents, getQuizAttempts, setDashboardScope } from "../lib/dashboardStore.js";
import { apiConfigured, apiRequest } from "../lib/api.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { formatDisplayName } from "../lib/displayName.js";
import { pageVariants } from "./motion.jsx";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import ThemeToggle from "./ThemeToggle.jsx";

const ITEMS = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/upload", label: "Upload & Learn", icon: UploadCloud },
  { to: "/my-learning", label: "My Learning", icon: BookOpen },
  { to: "/settings", label: "Settings", icon: Settings },
];

function getLocalDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function calculateLearningStreak(remoteEvents = [], remoteAttempts = []) {
  const activeDays = new Set();
  [...getActivityEvents().map((event) => event.at), ...getQuizAttempts().map((attempt) => attempt.completedAt), ...remoteEvents.map((event) => event.at), ...remoteAttempts.map((attempt) => attempt.completedAt)]
    .filter(Boolean)
    .forEach((timestamp) => {
      const date = new Date(timestamp);
      // Ignore unreadable and future-dated records: only activity that has already happened counts.
      if (!Number.isNaN(date.getTime()) && date.getTime() <= Date.now()) activeDays.add(getLocalDateKey(date));
    });
  const today = new Date();
  const todayKey = getLocalDateKey(today);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const anchor = activeDays.has(todayKey) ? today : yesterday;
  let streak = 0;
  const cursor = new Date(anchor);
  while (activeDays.has(getLocalDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  const week = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(today);
    day.setDate(today.getDate() - (6 - index));
    return { active: activeDays.has(getLocalDateKey(day)), label: new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(day), initial: new Intl.DateTimeFormat(undefined, { weekday: "narrow" }).format(day), today: index === 6 };
  });
  return { streak, week, activeToday: activeDays.has(todayKey), activeThisWeek: week.filter((day) => day.active).length };
}

function streakMessage({ streak, activeToday, activeThisWeek }) {
  if (!streak && !activeThisWeek) return "Open a concept or finish a quiz today to start your streak.";
  if (!streak) return "Pick back up today and start a new streak.";
  if (!activeToday) return `Learn something today to keep your ${streak}-day streak going.`;
  return streak >= 7 ? "A full week of learning. Excellent consistency." : streak > 1 ? "You're building a great habit." : "Great start. Come back tomorrow to build on it.";
}

function SidebarStreak({ ownerUid }) {
  const [activity, setActivity] = useState(calculateLearningStreak);
  const [remoteEvents, setRemoteEvents] = useState([]);
  const [remoteAttempts, setRemoteAttempts] = useState([]);

  useEffect(() => {
    setDashboardScope(ownerUid || null);
    setRemoteEvents([]);
    setRemoteAttempts([]);
    setActivity(calculateLearningStreak());
    if (!ownerUid || !apiConfigured) return undefined;
    let active = true;
    Promise.all([
      apiRequest("/api/dashboard/activity?days=90"),
      apiRequest("/api/dashboard/performance"),
    ]).then(([events, attempts]) => {
      if (!active) return;
      const normalizedEvents = (events || []).map((event) => ({ at: event.created_at }));
      const normalizedAttempts = (attempts || []).map((attempt) => ({ completedAt: attempt.completed_at }));
      setRemoteEvents(normalizedEvents);
      setRemoteAttempts(normalizedAttempts);
      setActivity(calculateLearningStreak(normalizedEvents, normalizedAttempts));
    }).catch(() => {
      // Keep the locally recorded account activity visible if the account service is offline.
      if (active) setActivity(calculateLearningStreak());
    });
    return () => { active = false; };
  }, [ownerUid]);

  useEffect(() => {
    const refresh = () => setActivity(calculateLearningStreak(remoteEvents, remoteAttempts));
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    const interval = window.setInterval(refresh, 60000);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", refresh);
      window.clearInterval(interval);
    };
  }, [remoteEvents, remoteAttempts, ownerUid]);
  return (
    <section className={`sidebar-streak${activity.streak ? " has-streak" : ""}`} aria-label="Learning streak">
      <div className="sidebar-streak-top">
        <span className="sidebar-streak-icon"><Flame size={18} /></span>
        <span className="sidebar-streak-label">LEARNING STREAK</span>
        <Sparkles size={13} className="sidebar-streak-sparkle" aria-hidden="true" />
      </div>
      <div className="sidebar-streak-count"><span aria-live="polite">{activity.streak}</span><small>{activity.streak === 1 ? "day" : "days"}</small></div>
      <p>{streakMessage(activity)}</p>
      <div className="sidebar-streak-week" role="list" aria-label="Last seven days of learning activity">
        {activity.week.map((day, index) => (
          <span key={index} role="listitem" className={`${day.active ? "is-active" : ""}${day.today ? " is-today" : ""}`} aria-label={`${day.label}${day.today ? " (today)" : ""}: ${day.active ? "active" : "no activity"}`}>
            <i aria-hidden="true" /><em aria-hidden="true">{day.initial}</em>
          </span>
        ))}
      </div>
    </section>
  );
}

export default function AppLayout() {
  const { user, logout } = useAuth();
  const [menu, setMenu] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [collapsed, setCollapsed] = useState(() => { try { return window.localStorage.getItem("svls.sidebar.collapsed") === "1"; } catch { return false; } });
  const toggleCollapsed = () => setCollapsed((value) => { const next = !value; try { window.localStorage.setItem("svls.sidebar.collapsed", next ? "1" : "0"); } catch { /* preference is optional */ } return next; });
  const shownName = formatDisplayName(user?.full_name) || user?.email || "Learner";
  const { pathname } = useLocation();
  const current = ITEMS.find((item) => pathname === item.to || pathname.startsWith(`${item.to}/`))?.label
    || "Learning workspace";

  useEffect(() => setMenu(false), [pathname]);

  useEffect(() => {
    if (!menu) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setMenu(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    document.body.classList.add("navigation-open");
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.body.classList.remove("navigation-open");
    };
  }, [menu]);

  function signOut() {
    setLogoutError("");
    const result = logout();
    if (!result.ok) setLogoutError(result.error.message);
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className={`app app-shell app-application${collapsed ? " sidebar-collapsed" : ""}`}>
        <a className="skip-link" href="#main">Skip to content</a>
        <aside id="application-navigation" className={`app-sidebar${menu ? " open" : ""}`}>
          <div className="sidebar-head">
            <Link className="brand" to="/dashboard" onClick={() => setMenu(false)} title={collapsed ? "SVLS" : undefined}>
              <span className="brandicon"><BookOpen /></span>
              <span className="brand-text">SVLS<small>LEARNING SPACE</small></span>
            </Link>
            <button type="button" className="sidebar-collapse-toggle" onClick={toggleCollapsed} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-pressed={collapsed} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
              {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            </button>
            <button type="button" className="sidebar-close" onClick={() => setMenu(false)} aria-label="Close navigation"><X size={18} /></button>
          </div>
          <div className="sidebar-scroll">
            <small className="sidebar-label">WORKSPACE</small>
            <nav aria-label="Workspace navigation">
              {ITEMS.filter(({ to }) => to !== "/my-learning").map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  title={collapsed ? label : undefined}
                  data-tooltip={label}
                  aria-label={label}
                  className={({ isActive }) => (
                    isActive || (to === "/upload" && pathname.startsWith("/workspace")) ? "active" : ""
                  )}
                  onClick={() => setMenu(false)}
                >
                  <span className="nav-icon" aria-hidden="true"><Icon size={17} /></span><span className="nav-label">{label}</span>
                </NavLink>
              ))}
            </nav>
            <small className="sidebar-label sidebar-learning-label">YOUR LEARNING</small>
            <nav aria-label="Your learning navigation">
              <NavLink to="/my-learning" title={collapsed ? "My Learning" : undefined} data-tooltip="My Learning" aria-label="My Learning" className={({ isActive }) => isActive ? "active" : ""} onClick={() => setMenu(false)}>
                <span className="nav-icon" aria-hidden="true"><BookOpen size={17} /></span><span className="nav-label">My Learning</span>
              </NavLink>
            </nav>
            <SidebarStreak ownerUid={user?.uid} />
          </div>
          <div className="sidebar-help" title={collapsed ? "Keep learning, one idea at a time." : undefined}><Sparkles size={15} aria-hidden="true" /><span>Keep learning, one idea at a time.</span></div>
        </aside>
        {menu && (
          <button
            className="app-sidebar-scrim"
            aria-label="Close navigation"
            onClick={() => setMenu(false)}
          />
        )}
        <div className="app-main">
          <header className="app-topbar">
            <button
              type="button"
              className="mobile-nav-toggle"
              aria-label={menu ? "Close navigation" : "Open navigation"}
              aria-expanded={menu}
              aria-controls="application-navigation"
              onClick={() => setMenu((value) => !value)}
            >
              {menu ? <X size={19} /> : <Menu size={19} />}
            </button>
            <Link className="app-mobile-brand" to="/dashboard">SVLS</Link>
            <div className="app-topbar-context">{current}</div>
            <ThemeToggle compact />
            <div className="app-user-menu">
              <span className="app-avatar">{shownName.slice(0, 1).toUpperCase()}</span>
              <span className="app-user-name">{shownName}</span>
              <Link to="/settings" aria-label="Open account settings"><Settings size={16} /></Link>
              <button type="button" onClick={signOut}><LogOut size={15} /> <span>Sign out</span></button>
            </div>
          </header>
          <main id="main" className="app-content">
            {logoutError && <p className="dashboard-alert" role="alert">{logoutError}</p>}
            <AnimatePresence
              mode="wait"
              initial={false}
              onExitComplete={() => window.scrollTo(0, 0)}
            >
              <motion.div
                key={pathname}
                variants={pageVariants}
                initial="initial"
                animate="animate"
                exit="exit"
              >
                <Suspense fallback={<div className="route-loading" role="status">Opening your learning space…</div>}>
                  <Outlet />
                </Suspense>
              </motion.div>
            </AnimatePresence>
          </main>
        </div>
      </div>
    </MotionConfig>
  );
}
