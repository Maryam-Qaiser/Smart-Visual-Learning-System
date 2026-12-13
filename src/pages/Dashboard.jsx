import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { Activity, AlertTriangle, ArrowRight, BookOpen, BrainCircuit, CalendarDays, CheckCircle2, Clock3, Download, FileText, Filter, Layers3, MoreHorizontal, Search, Sparkles, Target, Trash2, Trophy, UploadCloud, BarChart3, X, FileType2, Presentation, FileCode2, RotateCw } from "lucide-react";
import { useDocument } from "../lib/DocumentContext.jsx";
import { getActivityEvents, getQuizAttempts } from "../lib/dashboardStore.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { apiConfigured, apiRequest } from "../lib/api.js";
import { firstNameOf } from "../lib/displayName.js";
import { setRobotMode } from "../lib/robotState.js";
import { withoutFirebaseStorageFetchNotice } from "../lib/uiMessages.js";
import HolographicBook from "../components/HolographicBook.jsx";

const GraduationCapOrbit = lazy(() => import("../components/GraduationCapOrbit.jsx"));

const dateKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const formatDate = (value, options = { month: "short", day: "numeric", year: "numeric" }) => value ? new Intl.DateTimeFormat(undefined, options).format(new Date(value)) : "Not yet accessed";
const fileType = (name = "") => name.split(".").pop()?.toLowerCase() || "file";
const FILE_LABELS = { pdf: "PDF document", docx: "Word document", doc: "Word document", pptx: "Slide deck", txt: "Plain text", md: "Markdown" };
function FileGlyph({ ext, size = 20 }) {
  const Icon = ext === "pptx" ? Presentation : ext === "md" ? FileCode2 : ext === "pdf" || ext === "docx" || ext === "doc" ? FileType2 : FileText;
  return <Icon size={size} aria-hidden="true" />;
}

function buildActivitySeries(events, attempts, range) {
  const count = range === "month" ? 30 : 7;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Array.from({ length: count }, (_, index) => { const date = new Date(today); date.setDate(today.getDate() - (count - index - 1)); return { key: dateKey(date), date, topics: 0, quizzes: 0 }; });
  const byDate = new Map(days.map((day) => [day.key, day]));
  events.filter((event) => event.type === "topic_view").forEach((event) => { const key = dateKey(new Date(event.at)); if (byDate.has(key)) byDate.get(key).topics += 1; });
  attempts.forEach((attempt) => { const key = dateKey(new Date(attempt.completedAt)); if (byDate.has(key)) byDate.get(key).quizzes += 1; });
  return days;
}

function niceTicks(max) {
  const top = Math.max(1, Math.ceil(max));
  if (top <= 4) return Array.from({ length: top + 1 }, (_, i) => i);
  const step = Math.ceil(top / 4);
  return Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step).concat(top % step ? [Math.ceil(top / step) * step] : []);
}

function weeklyCumulativeTrend(timestamps) {
  const valid = timestamps.map((value) => new Date(value).getTime()).filter(Number.isFinite);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const firstDay = new Date(today);
  firstDay.setDate(today.getDate() - 6);
  let cumulative = valid.filter((time) => time < firstDay.getTime()).length;
  return Array.from({ length: 7 }, (_, index) => {
    const dayStart = new Date(firstDay);
    dayStart.setDate(firstDay.getDate() + index);
    const nextDay = new Date(dayStart);
    nextDay.setDate(dayStart.getDate() + 1);
    cumulative += valid.filter((time) => time >= dayStart.getTime() && time < nextDay.getTime()).length;
    return cumulative;
  });
}

function scoreTrend(attempts) {
  return [...attempts]
    .filter((attempt) => Number.isFinite(Number(attempt.percentage)))
    .sort((a, b) => a.completedAt - b.completedAt)
    .slice(-7)
    .map((attempt) => Number(attempt.percentage));
}




function Sparkline({ values, label, tone = 0 }) {
  const validValues = values.map(Number).filter(Number.isFinite);
  const hasActivity = validValues.some((value) => value > 0);

  if (!hasActivity) {
    return (
      <span
        className={`dashboard-stat-sparkline is-empty tone-${tone}`}
        aria-hidden="true"
      />
    );
  }

  // Keep zero as the baseline so graph height reflects real values.
  const maxValue = Math.max(4, ...validValues);
  const scaleMax = maxValue * 1.25;

  const points = validValues.map((value, index) => ({
    x: 3 + (index / Math.max(1, validValues.length - 1)) * 94,
    y: 25 - (Math.max(0, value) / scaleMax) * 19,
  }));

  // Smooth curve through actual data points.
  const line = points.map((point, index) => {
    if (index === 0) return `M ${point.x} ${point.y}`;

    const previous = points[index - 1];
    const before = points[index - 2] || previous;
    const next = points[index + 1] || point;

    const cp1x = previous.x + (point.x - before.x) / 6;
    const cp1y = previous.y + (point.y - before.y) / 6;
    const cp2x = point.x - (next.x - previous.x) / 6;
    const cp2y = point.y - (next.y - previous.y) / 6;

    return `C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${point.x} ${point.y}`;
  }).join(" ");

  const first = points[0];
  const last = points[points.length - 1];
  const area = `${line} L ${last.x} 28 L ${first.x} 28 Z`;

  return (
    <svg
      className={`dashboard-stat-sparkline tone-${tone}`}
      viewBox="0 0 100 28"
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
    >
      <path className="sparkline-area" d={area} />
      <path className="sparkline-line" d={line} />
      <circle
        className="sparkline-dot"
        cx={last.x}
        cy={last.y}
        r="2.5"
      />
    </svg>
  );
}



function AnimatedValue({ value, reduceMotion }) {
  const match = /^(-?\d+(?:\.\d+)?)(%)?$/.exec(String(value));
  const target = match ? Number(match[1]) : null;
  const suffix = match?.[2] || "";
  const [current, setCurrent] = useState(target === null ? null : (reduceMotion ? target : 0));

  useEffect(() => {
    if (target === null) { setCurrent(null); return undefined; }
    if (reduceMotion) { setCurrent(target); return undefined; }
    let start = 0;
    let frame = 0;
    setCurrent(0);
    const tick = (time) => {
      if (!start) start = time;
      const progress = Math.min(1, (time - start) / 760);
      const eased = 1 - Math.pow(1 - progress, 3);
      setCurrent(Math.round(target * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, reduceMotion]);

  return target === null ? String(value) : String(current ?? 0) + suffix;
}

function DashboardFeedback({ message, details, onRetry, retrying }) {
  if (!message) return null;
  const raw = String(details || message);
  const needsFriendlyCopy = /(uvicorn|vite_api_url|cors_allowed_origins|could not reach the account service|nothing answered at|localhost:8000|127\.0\.0\.1:8000)/i.test(raw);
  const friendly = needsFriendlyCopy
    ? "We couldn’t connect to your account. Learning saved in this browser is still available."
    : String(message).length > 145
      ? "Some account learning data couldn’t be loaded. Your saved documents are still available."
      : String(message);

  /*
  return <div className="dashboard-feedback" role="alert">
    <span className="dashboard-feedback-icon"><AlertTriangle size={17} aria-hidden="true" /></span>
    <p>{friendly}</p>
    {onRetry && <button type="button" className="dashboard-feedback-retry" onClick={onRetry} disabled={retrying}>
      <RotateCw size={14} aria-hidden="true" />{retrying ? "Retrying…" : "Retry"}
    </button>}
    {import.meta.env.DEV && raw !== friendly && <details className="dashboard-feedback-details">
      <summary>Details</summary><p>{raw}</p>
    </details>}
  </div>;
  */

  return null;
}
function handleDashboardPointerMove(event) {
  if (event.pointerType === "touch" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const surface = event.target instanceof Element ? event.target.closest("[data-dashboard-tilt]") : null;
  if (!surface) return;
  const rect = surface.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
  surface.style.setProperty("--tilt-x", ((x - 0.5) * 5).toFixed(2) + "deg");
  surface.style.setProperty("--tilt-y", ((0.5 - y) * 5).toFixed(2) + "deg");
  surface.style.setProperty("--glare-x", (x * 100).toFixed(1) + "%");
  surface.style.setProperty("--glare-y", (y * 100).toFixed(1) + "%");
  surface.dataset.tilting = "true";
}

function handleDashboardPointerOut(event) {
  const surface = event.target instanceof Element ? event.target.closest("[data-dashboard-tilt]") : null;
  if (!surface || (event.relatedTarget instanceof Node && surface.contains(event.relatedTarget))) return;
  surface.style.setProperty("--tilt-x", "0deg");
  surface.style.setProperty("--tilt-y", "0deg");
  surface.dataset.tilting = "false";
}

function Bar({ x, y, w, h, kind, delay }) {
  const r = Math.min(6, w / 2, h);
  return <g className={`chart-bar chart-bar-${kind}`} style={{ animationDelay: `${delay}ms` }}>
    <rect x={x} y={y} width={w} height={h} rx={r} className={kind === "topic" ? "chart-topic-bar" : "chart-quiz-bar"} />
    <rect x={x} y={y} width={w} height={h} rx={r} fill="url(#chart-bar-shade)" pointerEvents="none" />
    {h > 6 && <rect x={x + w * 0.14} y={y + 1.5} width={Math.max(2, w * 0.2)} height={Math.max(0, h - 5)} rx={w * 0.1} className="chart-bar-gloss" />}
  </g>;
}

function ActivityChart({ days, range }) {
  const [hover, setHover] = useState(null);
  const total = (day) => day.topics + day.quizzes;
  const ticks = niceTicks(Math.max(1, ...days.map(total)));
  const max = ticks[ticks.length - 1];
  const width = 720; const height = 232; const left = 34; const right = 14; const base = 178; const chartHeight = 138;
  const slot = (width - left - right) / days.length; const barWidth = Math.min(range === "month" ? 12 : 34, slot * 0.58);
  const hasData = days.some((day) => total(day) > 0);
  const active = hover === null ? null : days[hover];
  const activeX = hover === null ? 0 : left + slot * hover + slot / 2;
  return <div className="dashboard-chart-wrap">
    {!hasData ? <div className="dashboard-chart-empty"><Activity size={22} /><b>No learning activity yet</b><span>Open a document concept or finish a quiz to see your activity here.</span></div> : <div className="chart-stage">
      <svg className="dashboard-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${range === "week" ? "Weekly" : "Monthly"} chart of concept views and completed quizzes`} onMouseLeave={() => setHover(null)}>
        <defs>
          <linearGradient id="chart-topic-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#c9a8ff" /><stop offset="1" stopColor="#8a5fe0" /></linearGradient>
          <linearGradient id="chart-quiz-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8df0e8" /><stop offset="1" stopColor="#3fb8b0" /></linearGradient>
          <linearGradient id="chart-bar-shade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#fff" stopOpacity=".16" /><stop offset=".45" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#0b0618" stopOpacity=".34" /></linearGradient>
        </defs>
        {ticks.map((tick) => { const y = base - (tick / max) * chartHeight; return <g key={tick}><line x1={left} y1={y} x2={width - right} y2={y} className={tick === 0 ? "chart-axis" : "chart-grid"} /><text x={left - 9} y={y + 4} textAnchor="end" className="chart-label chart-y-label">{tick}</text></g>; })}
        {hover !== null && <rect x={left + slot * hover} y={base - chartHeight - 6} width={slot} height={chartHeight + 6} rx="6" className="chart-hover-band" />}
        {days.map((day, index) => {
          const x = left + slot * index + (slot - barWidth) / 2;
          const topicHeight = (day.topics / max) * chartHeight;
          const quizHeight = (day.quizzes / max) * chartHeight;
          const showLabel = range === "week" || index % 5 === 0 || index === days.length - 1;
          return <g key={`${range}-${day.key}-${day.topics}-${day.quizzes}`} className={hover === index ? "is-hovered" : ""}>
            {total(day) > 0 && <ellipse cx={x + barWidth / 2} cy={base + 1} rx={barWidth * 0.62} ry="3" className="chart-bar-shadow" />}
            {day.topics > 0 && <Bar x={x} y={base - topicHeight} w={barWidth} h={topicHeight} kind="topic" delay={index * 18} />}
            {day.quizzes > 0 && <Bar x={x} y={base - topicHeight - quizHeight} w={barWidth} h={quizHeight} kind="quiz" delay={index * 18 + 120} />}
            {showLabel && <text x={x + barWidth / 2} y={base + 21} textAnchor="middle" className="chart-label">{range === "week" ? new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(day.date) : day.date.getDate()}</text>}
            <rect x={left + slot * index} y={base - chartHeight - 6} width={slot} height={chartHeight + 28} fill="transparent" onMouseEnter={() => setHover(index)} onFocus={() => setHover(index)} onBlur={() => setHover(null)} onTouchStart={() => setHover(index)} tabIndex={0} aria-label={`${formatDate(day.date, { weekday: "long", month: "short", day: "numeric" })}: ${day.topics} concept views, ${day.quizzes} quizzes`} />
          </g>;
        })}
      </svg>
      {active && <div className="chart-tooltip" role="status" style={{ "--x": `${(activeX / width) * 100}%` }}><b>{formatDate(active.date, { weekday: "short", month: "short", day: "numeric" })}</b><span><i className="legend-topic" />{active.topics} concept view{active.topics === 1 ? "" : "s"}</span><span><i className="legend-quiz" />{active.quizzes} quiz{active.quizzes === 1 ? "" : "zes"}</span></div>}
    </div>}
    {hasData && <div className="dashboard-legend"><span><i className="legend-topic" /> Concepts viewed</span><span><i className="legend-quiz" /> Quizzes completed</span></div>}
  </div>;
}

function ScoreTrend({ attempts }) {
  const recent = [...attempts].sort((a, b) => a.completedAt - b.completedAt).slice(-8);
  if (!recent.length) return <div className="trend-empty">Complete a quiz to start your score trend.</div>;
  const width = 520; const height = 156; const padX = 38; const padTop = 20; const padBottom = 26;
  const plotH = height - padTop - padBottom;
  const yFor = (value) => padTop + plotH - (Math.min(100, Math.max(0, value)) / 100) * plotH;
  const points = recent.map((item, index) => ({ x: recent.length === 1 ? width / 2 : padX + index * ((width - padX - 18) / (recent.length - 1)), y: yFor(item.percentage), value: item.percentage }));
  const area = points.length > 1 ? `M${points[0].x},${padTop + plotH} ${points.map((p) => `L${p.x},${p.y}`).join(" ")} L${points[points.length - 1].x},${padTop + plotH} Z` : "";
  return <svg className="score-trend" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Recent quiz score trend from 0 to 100 percent">
    <defs><linearGradient id="trend-area-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#b58bf5" stopOpacity=".28" /><stop offset="1" stopColor="#b58bf5" stopOpacity="0" /></linearGradient></defs>
    {[0, 50, 100].map((value) => <g key={value}><line x1={padX} y1={yFor(value)} x2={width - 10} y2={yFor(value)} className="trend-gridline" /><text x={padX - 8} y={yFor(value) + 4} textAnchor="end" className="trend-axis-label">{value}%</text></g>)}
    {area && <path d={area} fill="url(#trend-area-fill)" />}
    <polyline points={points.map((point) => `${point.x},${point.y}`).join(" ")} className="trend-line" />
    {points.map((point, index) => <g key={`${point.x}-${index}`}>
      <circle cx={point.x} cy={point.y} r={index === points.length - 1 ? 5.5 : 4} className="trend-dot"><title>{`${point.value}% on ${formatDate(recent[index].completedAt)}`}</title></circle>
      {(recent.length <= 5 || index === points.length - 1) && <text x={point.x} y={point.y - 11} textAnchor="middle" className="trend-value-label">{point.value}%</text>}
      <text x={point.x} y={height - 6} textAnchor="middle" className="trend-axis-label">{formatDate(recent[index].completedAt, { month: "short", day: "numeric" })}</text>
    </g>)}
  </svg>;
}

function StatCard({ icon: Icon, label, value, detail, index, reduceMotion, loading, sparkline, actionLabel, onAction }) {
  return <motion.div className="dashboard-stat-entry" initial={reduceMotion ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduceMotion ? 0 : 0.35, delay: reduceMotion ? 0 : index * 0.05 }}>
    <article className="dashboard-stat" data-dashboard-tilt>
      <span className="dashboard-card-glare" aria-hidden="true" />
      <span className="dashboard-stat-icon"><Icon size={18} aria-hidden="true" /></span>
      <small>{label}</small>
      <b aria-label={loading ? "Loading " + label : undefined}>{loading ? <span className="dashboard-value-skeleton" aria-hidden="true" /> : <AnimatedValue value={value} reduceMotion={reduceMotion} />}</b>
      {actionLabel && !loading
        ? <button className="dashboard-stat-action" type="button" onClick={onAction} aria-label={`${actionLabel}. ${detail}`} title={detail}>{actionLabel}<ArrowRight size={13} aria-hidden="true" /></button>
        : <span className="dashboard-stat-detail">{detail}</span>}
     <Sparkline
  values={sparkline || []}
  label={label + " trend over recent activity"}
  tone={index}
/>
    </article>
  </motion.div>;
}

export default function Dashboard({ view = "dashboard" }) {
  const isLearningView = view === "learning";
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const { doc, documents, scopeReady, openSavedDocument, deleteDocument, storageWarning } = useDocument();
  const { user } = useAuth();
  const userUid = user?.uid;
  const [events, setEvents] = useState(getActivityEvents);
  const [attempts, setAttempts] = useState(getQuizAttempts);
  const [range, setRange] = useState("week");
  const [search, setSearch] = useState("");
  const [fileFilter, setFileFilter] = useState("all");
  const [sortBy, setSortBy] = useState("uploaded");
  const [actionError, setActionError] = useState("");
  const [remoteData, setRemoteData] = useState(null);
  const [remoteError, setRemoteError] = useState("");
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const useAccountData = Boolean(user && apiConfigured);
  const accountRemoteData = remoteData?.ownerUid === user?.uid ? remoteData : null;

  useEffect(() => {
    if (!scopeReady) return;
    setEvents(getActivityEvents()); setAttempts(getQuizAttempts());
  }, [scopeReady, user?.uid]);

  useEffect(() => {
    if (!userUid || !apiConfigured) { setRemoteData(null); setRemoteError(""); setRemoteLoading(false); return; }
    let active = true;
    setRemoteError("");
    setRemoteLoading(true);
    Promise.all([apiRequest("/api/dashboard/overview"), apiRequest("/api/dashboard/activity?days=30"), apiRequest("/api/dashboard/documents"), apiRequest("/api/dashboard/topics-to-revise")])
      .then(([overview, activity, documents, revise]) => { if (active) { setRemoteData({ ownerUid: userUid, overview, activity, documents, revise }); setRemoteError(""); } })
      .catch((error) => { if (active) { setRemoteError(error.message); setRemoteData(null); } })
      .finally(() => { if (active) setRemoteLoading(false); });
    return () => { active = false; };
  }, [userUid, refreshKey]);

  const accountLocalDocuments = documents.filter((item) => item.ownerUid === (user?.uid || null));
  const displayDocuments = useAccountData ? [
    ...(accountRemoteData?.documents || []).map((item) => ({ ...item.analysis, documentId: item.id, fileName: item.document_name, title: item.analysis?.title || item.document_name, fileSize: item.file_size, processingStatus: item.processing_status || "ready", uploadedAt: new Date(item.upload_date).getTime(), lastAccessedAt: item.last_accessed ? new Date(item.last_accessed).getTime() : null, ownerUid: user.uid, remoteSynced: true })),
    ...accountLocalDocuments.filter((item) => (!accountRemoteData || !item.remoteSynced) && !(accountRemoteData?.documents || []).some((remote) => remote.id === item.documentId)),
  ] : (scopeReady ? documents : []);
  const accountLocalEvents = scopeReady ? events : [];
  const accountLocalAttempts = scopeReady ? attempts : [];
  const displayEvents = useAccountData ? (accountRemoteData ? (accountRemoteData.activity || []).map((item) => ({ type: item.activity_type, at: new Date(item.created_at).getTime(), documentId: item.document_id, topicId: item.topic_id })) : accountLocalEvents) : accountLocalEvents;
  const displayAttempts = useAccountData ? (accountRemoteData ? (accountRemoteData.overview.quiz_attempts || []).map((item) => ({ id: item.id, documentId: item.document_id, documentTitle: displayDocuments.find((d) => d.documentId === item.document_id)?.title, completedAt: new Date(item.completed_at).getTime(), score: item.correct_answers, total: item.total_questions, percentage: item.score_percentage, responses: (item.answers_data || []).map((a) => ({ ...a, topicId: a.topic_id || a.topicId, topicName: a.topic_name || a.topicName })) })) : accountLocalAttempts) : accountLocalAttempts;

  useEffect(() => {
    const sync = (event) => { if (!event?.key || event.key.startsWith("svls.")) { setEvents(getActivityEvents()); setAttempts(getQuizAttempts()); } };
    window.addEventListener("storage", sync); return () => window.removeEventListener("storage", sync);
  }, []);

  const orderedDocuments = useMemo(() => [...displayDocuments].sort((a, b) => (b.lastAccessedAt || b.uploadedAt || 0) - (a.lastAccessedAt || a.uploadedAt || 0)), [displayDocuments]);
  const latest = orderedDocuments[0] || null;
  const series = useMemo(() => buildActivitySeries(displayEvents, displayAttempts, range), [displayEvents, displayAttempts, range]);
  const localTopicsExplored = useMemo(() => new Set(displayEvents.filter((event) => event.type === "topic_view" && event.topicName).map((event) => `${event.documentId}:${event.topicId || event.topicName}`)).size, [displayEvents]);
  const topicsExplored = accountRemoteData ? (accountRemoteData.overview.topics_explored ?? localTopicsExplored) : localTopicsExplored;
  const localAverageScore = displayAttempts.length ? Math.round(displayAttempts.reduce((sum, item) => sum + (Number(item.percentage) || 0), 0) / displayAttempts.length) : null;
  const averageScore = accountRemoteData ? (accountRemoteData.overview.average_quiz_score ?? localAverageScore) : localAverageScore;
  const localBestScore = displayAttempts.length ? Math.max(...displayAttempts.map((item) => Number(item.percentage) || 0)) : null;
  const bestScore = accountRemoteData ? (accountRemoteData.overview.best_quiz_score ?? localBestScore) : localBestScore;
  const dashboardDataLoading = !scopeReady || remoteLoading || (useAccountData && !accountRemoteData && !remoteError);
  
const documentTrend = useMemo(
  () => weeklyDailyTrend(
    displayDocuments.map((item) => item.uploadedAt || item.analyzedAt).filter(Boolean)
  ),
  [displayDocuments]
);

const topicTrend = useMemo(
  () => weeklyDailyTrend(
    displayEvents
      .filter((event) => event.type === "topic_view")
      .map((event) => event.at)
      .filter(Boolean)
  ),
  [displayEvents]
);

const quizTrend = useMemo(
  () => weeklyDailyTrend(
    displayAttempts.map((item) => item.completedAt).filter(Boolean)
  ),
  [displayAttempts]
);

const progressTrend = useMemo(
  () => weeklyScoreTrend(displayAttempts),
  [displayAttempts]
);
  
function weeklyDailyTrend(timestamps) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (6 - index));
    return { date, count: 0 };
  });

  const validTimes = timestamps
    .map((value) => new Date(value).getTime())
    .filter(Number.isFinite);

  validTimes.forEach((time) => {
    const activityDate = new Date(time);
    activityDate.setHours(0, 0, 0, 0);

    const day = days.find(
      (item) => item.date.getTime() === activityDate.getTime()
    );

    if (day) day.count += 1;
  });

  return days.map((day) => day.count);
}

function weeklyScoreTrend(attempts) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (6 - index));
    return { date, scores: [] };
  });

  attempts.forEach((attempt) => {
    const time = new Date(attempt.completedAt).getTime();
    const score = Number(attempt.percentage);

    if (!Number.isFinite(time) || !Number.isFinite(score)) return;

    const date = new Date(time);
    date.setHours(0, 0, 0, 0);

    const day = days.find(
      (item) => item.date.getTime() === date.getTime()
    );

    if (day) day.scores.push(score);
  });

  return days.map((day) =>
    day.scores.length
      ? Math.round(day.scores.reduce((sum, score) => sum + score, 0) / day.scores.length)
      : null
  );
}
  const dashboardFeedback = withoutFirebaseStorageFetchNotice(actionError || remoteError || storageWarning);
  const dashboardFeedbackDetails = withoutFirebaseStorageFetchNotice(remoteError || actionError || storageWarning);
  const retryDashboardData = remoteError ? () => setRefreshKey((value) => value + 1) : undefined;

  const reviseTopics = useMemo(() => {
    if (useAccountData) return (accountRemoteData?.revise || []).map((item) => ({ key: `${item.document_id}:${item.topic_id}`, documentId: item.document_id, topicId: item.topic_id, topicName: item.topic_name, documentTitle: displayDocuments.find((doc) => doc.documentId === item.document_id)?.title || "Saved notes", incorrect: item.missed, percentage: item.percentage }));
    const map = new Map();
    displayAttempts.forEach((attempt) => (attempt.responses || []).forEach((response) => {
      if (!response.topicName) return;
      const key = `${attempt.documentId}:${response.topicId || response.topicName}`;
      const item = map.get(key) || { key, topicId: response.topicId, topicName: response.topicName, documentId: attempt.documentId, documentTitle: attempt.documentTitle, total: 0, correct: 0, incorrect: 0, lowScoreQuizzes: 0 };
      item.total += 1; if (response.correct) item.correct += 1; else item.incorrect += 1;
      if (attempt.percentage < 60) item.lowScoreQuizzes += 1;
      map.set(key, item);
    }));
    return [...map.values()].filter((item) => item.incorrect > 0 || item.lowScoreQuizzes > 0).map((item) => ({ ...item, percentage: item.total ? Math.round((item.correct / item.total) * 100) : 0 })).sort((a, b) => b.incorrect - a.incorrect || a.percentage - b.percentage).slice(0, 6);
  }, [displayAttempts, accountRemoteData, displayDocuments, useAccountData]);

  const filteredDocuments = useMemo(() => {
    const query = search.trim().toLowerCase();
    return [...displayDocuments].filter((item) => (!query || `${item.fileName} ${item.title}`.toLowerCase().includes(query)) && (fileFilter === "all" || fileType(item.fileName) === fileFilter)).sort((a, b) => sortBy === "accessed" ? (b.lastAccessedAt || 0) - (a.lastAccessedAt || 0) : (b.uploadedAt || b.analyzedAt || 0) - (a.uploadedAt || a.analyzedAt || 0));
  }, [displayDocuments, search, fileFilter, sortBy]);

  const openDocument = async (item, query = "", tab = "visual") => {
    setActionError("");
    if (!openSavedDocument(item)) { setActionError("That saved document could not be opened. It may have been removed from browser storage."); return; }
    navigate(`/workspace/${encodeURIComponent(item.documentId)}?tab=${tab}${query ? `&concept=${encodeURIComponent(query)}` : ""}`);
  };
  const handleDelete = async (item) => {
    const remoteBacked = Boolean(item.remoteSynced);
    const location = remoteBacked ? "your account" : "this browser";
    if (!window.confirm(`Delete “${item.fileName || item.title}” from ${location}? This also removes its saved learning workspace.`)) return;
    setActionError("");
    if (remoteBacked) { try { const result = await apiRequest(`/api/documents/${item.documentId}`, { method: "DELETE" }); if (result?.storage_cleanup_pending) setActionError("The document was removed from your account, but its private file needs storage cleanup. Contact your administrator if it remains visible in storage."); } catch (error) { setActionError(error.message); return; } }
    if (!deleteDocument(item.documentId)) setActionError("The document could not be deleted from browser storage. Try again.");
    if (remoteBacked) setRefreshKey((value) => value + 1);
  };
  const downloadOriginal = async (item) => {
    setActionError("");
    try {
      const blob = await apiRequest(`/api/documents/${encodeURIComponent(item.documentId)}/file/download`, { responseType: "blob" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url; anchor.download = item.fileName || "study-material";
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { setActionError(error.message || "The original file could not be downloaded."); }
  };
  const continueLearning = () => latest ? openDocument(latest) : navigate("/upload");
  const reviewSummary = () => latest ? openDocument(latest, "", "summary") : navigate("/upload");
  const practiceQuiz = () => {
    if (!latest) return navigate("/upload");
    setRobotMode("explaining", { durationMs: 4200 });
    return openDocument(latest, "", "quiz");
  };

  if (!isLearningView) {
    const displayName = user?.full_name || user?.displayName || user?.name || "";
    const emailName = user?.email?.split("@")[0]?.replace(/[._-]+/g, " ").trim() || "";
    const firstName = firstNameOf(displayName) || firstNameOf(emailName) || "Learner";
    const progressValue = averageScore === null ? 0 : Math.max(0, Math.min(100, Number(averageScore) || 0));
    const completedQuizCount = useAccountData ? (accountRemoteData?.overview.quizzes_completed ?? displayAttempts.length) : displayAttempts.length;
    const topicsValue = topicsExplored;
    const recentDocuments = orderedDocuments.slice(0, 3);
    const latestAttempts = latest ? displayAttempts.filter((attempt) => attempt.documentId === latest.documentId) : [];
    const latestBestScore = latestAttempts.length ? Math.max(...latestAttempts.map((attempt) => Number(attempt.percentage) || 0)) : null;
    return <div className="dashboard-page wrap overview-page svls-dashboard" onPointerMove={handleDashboardPointerMove} onPointerOut={handleDashboardPointerOut}>
      <section className="svls-welcome" aria-label="Welcome">
        <motion.div className="svls-welcome-copy" initial={reduceMotion ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduceMotion ? 0 : .55, ease: [0.16, 1, 0.3, 1] }}>
          <span className="svls-kicker">YOUR PERSONAL LEARNING SPACE</span>
          <h1>Hey, <span className="svls-greeting-person"><span className="svls-greeting-name">{firstName}</span>!</span> <span className="svls-greeting-sparkle" aria-hidden="true"><Sparkles size={18} /></span></h1>
         
          <p>Ready to learn something amazing today?</p>
          <div className="svls-date"><CalendarDays size={17} aria-hidden="true" />{new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date())}</div>
        </motion.div>
        <div className="svls-hero-art">
          <Suspense fallback={<div className="svls-robot-load-fallback" aria-hidden="true" />}>
            <GraduationCapOrbit />
          </Suspense>
        </div>
      </section>

      <DashboardFeedback message={dashboardFeedback} details={dashboardFeedbackDetails} onRetry={retryDashboardData} retrying={remoteLoading} />
      {remoteLoading && <p className="dashboard-loading" role="status">Loading your account learning data…</p>}
{(latest || !dashboardDataLoading) && (
  <motion.div
    className="dashboard-card-entry"
    initial={reduceMotion ? false : { opacity: 0, y: 12 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: reduceMotion ? 0 : 0.35 }}
  >
   
  </motion.div>
)}


      <section className="svls-stat-grid" aria-label="Learning statistics">
        <StatCard icon={FileText} label="Total documents" value={displayDocuments.length} detail={accountRemoteData ? "Saved to your account" : "Saved in this browser"} index={0} reduceMotion={reduceMotion} loading={dashboardDataLoading} sparkline={documentTrend}/>
        <StatCard icon={Layers3} label="Topics explored" value={topicsValue} detail="Concepts opened while learning" index={1} reduceMotion={reduceMotion} loading={dashboardDataLoading} sparkline={topicTrend}/>
        <StatCard icon={CheckCircle2} label="Completed quizzes" value={completedQuizCount} detail="Quiz attempts completed" index={2} reduceMotion={reduceMotion} loading={dashboardDataLoading} sparkline={quizTrend}/>
        <StatCard
          icon={Target}
          label="Learning progress"
          value={averageScore === null ? "No score yet" : averageScore + "%"}
          detail={averageScore === null
            ? remoteError ? "Reconnect to load quiz scores" : latest ? "Complete a quiz to record your first score" : "Upload notes to start tracking quiz scores"
            : "Average of saved quiz scores"}
          index={3}
          reduceMotion={reduceMotion}
          loading={dashboardDataLoading}
          sparkline={progressTrend}
          actionLabel={averageScore === null && !dashboardDataLoading ? (remoteError ? "Retry" : latest ? "Take a quiz" : "Upload notes") : null}
          onAction={remoteError ? retryDashboardData : latest ? practiceQuiz : () => navigate("/upload")}
        />
      </section>

      

      <div className="svls-dashboard-lower">
        <motion.div className="dashboard-card-entry" initial={reduceMotion ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduceMotion ? 0 : 0.35, delay: reduceMotion ? 0 : 0.27 }}>
          <section className="svls-panel svls-recent-panel" data-dashboard-tilt aria-labelledby="svls-recent-title">
          <div className="dashboard-card-glare" aria-hidden="true" />
          <div className="svls-panel-heading"><div><span className="svls-kicker">PICK UP AGAIN</span><h2 id="svls-recent-title">Recent learning</h2><p>Your latest study materials are ready to reopen.</p></div><Link to="/my-learning" className="svls-view-all">View all <ArrowRight size={15}/></Link></div>
          {dashboardDataLoading && recentDocuments.length === 0 ? <div className="svls-recent-skeleton-list" role="status" aria-label="Loading recent documents">{[0, 1, 2].map((item) => <div className="svls-recent-skeleton" key={item}><i /><span><b /><small /></span><em /></div>)}</div> : remoteError && recentDocuments.length === 0 ? <div className="svls-empty svls-sync-empty"><span className="svls-empty-icon"><AlertTriangle size={22}/></span><b>Your account learning is unavailable</b><p>Reconnect to load account data. Any documents saved in this browser remain available.</p><button className="svls-primary-button" type="button" onClick={retryDashboardData}><RotateCw size={15}/> Retry</button></div> : recentDocuments.length === 0 ? <div className="svls-empty"><span className="svls-empty-icon"><FileText size={23}/></span><b>Your learning space starts here</b><p>Upload lecture notes to turn them into visual learning materials.</p><Link className="svls-primary-button" to="/upload"><UploadCloud size={16}/> Upload a document</Link></div> : <div className="svls-recent-list">
            {recentDocuments.map((item) => {
              const ext = fileType(item.fileName);
              const sessions = displayAttempts.filter((attempt) => attempt.documentId === item.documentId);
              const score = sessions.length ? Math.max(...sessions.map((attempt) => Number(attempt.percentage)||0)) : null;
              const stateLabel = sessions.length ? "Quiz completed" : item.lastAccessedAt ? "In progress" : "Ready to start";
              return <article className="svls-recent-item" key={item.documentId}>
                <span className={`svls-file-icon file-${ext}`}><FileGlyph ext={ext} size={21}/><em>{ext.toUpperCase()}</em></span>
                <div className="svls-file-copy"><h3 title={item.fileName}>{item.fileName}</h3><p>{stateLabel} <span>·</span> {item.lastAccessedAt ? `Last activity ${formatDate(item.lastAccessedAt, { month: "short", day: "numeric" })}` : `Added ${formatDate(item.uploadedAt, { month: "short", day: "numeric" })}`}</p></div>
                <div className="svls-file-progress">{score === null ? <span className="svls-progress-status">{stateLabel}</span> : <><span>{score}%</span><i><b style={{width:`${score}%`}}/></i></>}</div>
                <button className="svls-open-button" type="button" onClick={() => openDocument(item)} aria-label={`Open ${item.fileName}`}><ArrowRight size={18}/></button>
              </article>;
            })}
          </div>}
          </section>
        </motion.div>

        <motion.div className="dashboard-card-entry" initial={reduceMotion ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduceMotion ? 0 : 0.35, delay: reduceMotion ? 0 : 0.32 }}>
          <section className="svls-panel svls-progress-panel" data-dashboard-tilt aria-labelledby="svls-progress-title">
          <div className="dashboard-card-glare" aria-hidden="true" />
          <div className="svls-panel-heading"><div><span className="svls-kicker">YOUR MOMENTUM</span><h2 id="svls-progress-title">Learning progress</h2><p>Your overall quiz performance.</p></div><BarChart3 size={21} className="svls-panel-mark"/></div>
          <div className="svls-progress-content">
            {dashboardDataLoading
              ? <div className="svls-progress-ring is-loading" role="status" aria-label="Loading learning progress"><div><span className="dashboard-ring-skeleton" /></div></div>
              : <div className={"svls-progress-ring" + (averageScore === null ? " is-empty" : "")} style={{"--progress": progressValue + "%"}}>
                <div>{averageScore === null
                  ? <><strong>{remoteError ? "Unavailable" : "No score yet"}</strong><span>{remoteError ? "Account offline" : "Learning progress"}</span></>
                  : <><strong>{averageScore}%</strong><span>Average score</span></>}
                </div>
              </div>}
            <div className="svls-progress-legend">
              <div><i className="legend-purple"/><span>Documents saved</span><b>{dashboardDataLoading ? <span className="dashboard-inline-skeleton" /> : displayDocuments.length}</b></div>
              <div><i className="legend-blue"/><span>Quizzes completed</span><b>{dashboardDataLoading ? <span className="dashboard-inline-skeleton" /> : completedQuizCount}</b></div>
              <div><i className="legend-green"/><span>Topics explored</span><b>{dashboardDataLoading ? <span className="dashboard-inline-skeleton" /> : topicsValue}</b></div>
            </div>
          </div>
          {averageScore === null && !dashboardDataLoading && <div className="svls-progress-empty-state"><p>{remoteError ? "Your local learning stays available while account progress reconnects." : "Complete a document quiz to see your learning progress here."}</p><button className="svls-progress-cta" type="button" onClick={remoteError ? retryDashboardData : (latest ? practiceQuiz : () => navigate("/upload"))}>{remoteError ? "Retry" : (latest ? "Take a quiz" : "Upload notes")}</button></div>}
          <Link to="/my-learning" className="svls-progress-link">Explore my learning <ArrowRight size={15}/></Link>
          </section>
        </motion.div>
      </div>

      <motion.section className="svls-quick-actions" aria-label="Quick actions" initial={reduceMotion ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduceMotion ? 0 : 0.35, delay: reduceMotion ? 0 : 0.37 }}>
        <Link to="/upload" data-dashboard-tilt><div className="dashboard-card-glare" aria-hidden="true" /><span><UploadCloud size={18}/></span><b>Upload new notes</b><ArrowRight size={15}/></Link>
        <button type="button" data-dashboard-tilt onClick={continueLearning}><div className="dashboard-card-glare" aria-hidden="true" /><span><BookOpen size={18}/></span><b>Continue learning</b><ArrowRight size={15}/></button>
        <button type="button" data-dashboard-tilt onClick={practiceQuiz}><div className="dashboard-card-glare" aria-hidden="true" /><span><BrainCircuit size={18}/></span><b>Practice a quiz</b><ArrowRight size={15}/></button>
      </motion.section>
    </div>;
  }

  return <div className={`dashboard-page wrap ${isLearningView ? "learning-page" : "overview-page"}`}>
    <section className="svls-welcome my-learning-welcome" aria-label="My Learning">
      <div className="svls-welcome-copy">
        <span className="svls-kicker">YOUR LIBRARY &amp; PROGRESS</span>
        <h1>My Learning</h1>
        <p>Your documents, activity, and quiz progress in one place.</p>
        <small className="my-learning-date"><CalendarDays size={14} aria-hidden="true" />{new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(new Date())}</small>
        <div className="my-learning-hero-actions">
          <Link className="btn" to="/upload"><UploadCloud size={16} aria-hidden="true" />Upload New Document</Link>
          {latest && <button className="btn ghost" type="button" onClick={continueLearning}><ArrowRight size={15} aria-hidden="true" />Continue Learning</button>}
        </div>
      </div>
      <div className="svls-hero-art my-learning-book-art" aria-hidden="true"><HolographicBook /></div>
    </section>

    <DashboardFeedback message={dashboardFeedback} details={dashboardFeedbackDetails} onRetry={retryDashboardData} retrying={remoteLoading} />
    {remoteLoading && <p className="dashboard-loading" role="status">Loading your account learning data…</p>}

    {!isLearningView && <section className="dashboard-stats overview-stats" aria-label="Learning statistics">
      <StatCard icon={FileText} label="Total documents" value={displayDocuments.length} detail={accountRemoteData ? "Saved to your account" : "Saved in this browser"} index={0} reduceMotion={reduceMotion} loading={dashboardDataLoading} sparkline={documentTrend} />
      <StatCard icon={BrainCircuit} label="Completed learning sessions" value={completedQuizCount} detail="Finished document quiz sessions" index={1} reduceMotion={reduceMotion} loading={dashboardDataLoading} sparkline={quizTrend} />
      <StatCard icon={Target} label="Overall learning progress" value={averageScore === null ? "No score yet" : averageScore + "%"} detail={averageScore === null ? "Complete a quiz to see progress" : "Average of your saved quiz scores"} index={2} reduceMotion={reduceMotion} loading={dashboardDataLoading} sparkline={progressTrend} />
    </section>}

    {!isLearningView && latest && <section className="continue-card" aria-label="Continue learning"><span><BookOpen size={20}/></span><div><small>CONTINUE WHERE YOU LEFT OFF</small><h2>{latest.title || latest.fileName}</h2><p>{latest.concepts?.length || 0} key concepts · Last opened {formatDate(latest.lastAccessedAt || latest.uploadedAt, { month: "short", day: "numeric" })}</p></div><button className="btn" type="button" onClick={continueLearning}>Continue Learning <ArrowRight size={15}/></button></section>}

    <section className="dashboard-section recent-section" aria-labelledby="recent-documents-title">
      <div className="dashboard-section-head"><div><span className="dashboard-eyebrow">{isLearningView ? "YOUR LIBRARY" : "PICK UP AGAIN"}</span><h2 id="recent-documents-title">{isLearningView ? "Your Documents" : "Recent Documents"}</h2><p>{isLearningView ? "Search and manage the notes you have uploaded." : "Your latest study materials are ready to reopen."}</p></div><div className="section-head-actions"><span className="dashboard-count">{remoteLoading ? "Loading…" : `${displayDocuments.length} saved`}</span>{!isLearningView && displayDocuments.length > 3 && <Link to="/my-learning" className="text-action">View all <ArrowRight size={14}/></Link>}</div></div>
      {isLearningView && displayDocuments.length > 0 && <div className="document-toolbar">
        <div className="document-filters">
          <label className="dashboard-search"><Search size={16} aria-hidden="true" /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search documents" aria-label="Search documents" /></label>
          <label className={`dashboard-select${fileFilter !== "all" ? " is-active" : ""}`}><Filter size={14} aria-hidden="true" /><select value={fileFilter} onChange={(event) => setFileFilter(event.target.value)} aria-label="Filter by file type"><option value="all">All file types</option>{["pdf", "docx", "pptx", "txt", "md"].map((type) => <option key={type} value={type}>{type.toUpperCase()}</option>)}</select></label>
          <label className={`dashboard-select${sortBy !== "uploaded" ? " is-active" : ""}`}><Layers3 size={14} aria-hidden="true" /><select value={sortBy} onChange={(event) => setSortBy(event.target.value)} aria-label="Sort documents"><option value="uploaded">Recently uploaded</option><option value="accessed">Recently accessed</option></select></label>
        </div>
        {(search.trim() || fileFilter !== "all") && <div className="active-filters" aria-live="polite">
          <span className="active-filters-count">{filteredDocuments.length} of {displayDocuments.length} shown</span>
          {search.trim() && <button type="button" className="filter-chip" onClick={() => setSearch("")} aria-label={`Clear search “${search.trim()}”`}>“{search.trim()}” <X size={12} aria-hidden="true" /></button>}
          {fileFilter !== "all" && <button type="button" className="filter-chip" onClick={() => setFileFilter("all")} aria-label={`Clear ${fileFilter.toUpperCase()} filter`}>{fileFilter.toUpperCase()} <X size={12} aria-hidden="true" /></button>}
        </div>}
      </div>}
      {remoteLoading && displayDocuments.length === 0 ? <div className="dashboard-empty compact" role="status"><b>Loading your documents…</b></div> : remoteError && displayDocuments.length === 0 ? <div className="dashboard-empty compact"><b>Your library could not be loaded</b>
      {/*<p>Check your connection and try again.</p><button type="button" className="text-action" onClick={()=>setRefreshKey(v=>v+1)}>Retry <ArrowRight size={14}/></button>*/}
      
      </div> : displayDocuments.length === 0 ? <div className="dashboard-empty"><span><FileText size={22} /></span><b>Your library is ready for a first document</b><p>Upload lecture notes to save them here and return to their workspace later.</p><Link className="btn small" to="/upload"><UploadCloud size={14} />Upload New Document</Link></div>
        : filteredDocuments.length === 0 ? <div className="dashboard-empty compact"><b>No documents match these filters</b><p>Try another title or file type.</p></div>
          : <div className={`document-grid${isLearningView && filteredDocuments.length === 1 ? " is-featured" : ""}`}>{(isLearningView ? filteredDocuments : filteredDocuments.slice(0, 3)).map((item, index) => {
            const extension = fileType(item.fileName);
            const current = doc?.documentId === item.documentId;
            const sessions = displayAttempts.filter((attempt) => attempt.documentId === item.documentId);
            const learningState = sessions.length ? "Quiz completed" : item.lastAccessedAt ? "In progress" : "Not started";
            const bestDocumentScore = sessions.length ? Math.max(...sessions.map((attempt) => Number(attempt.percentage)||0)) : 0;
            return <motion.article className="document-card" key={item.documentId} initial={reduceMotion ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduceMotion ? 0 : .28, delay: reduceMotion ? 0 : Math.min(index * .035, .2) }}>
              <div className="document-card-top"><span className={`file-type-badge type-${extension}`}><FileGlyph ext={extension} size={14} />{extension.toUpperCase()}</span><details className="document-menu"><summary aria-label={`More options for ${item.fileName}`}><MoreHorizontal size={18} /></summary><button type="button" onClick={() => handleDelete(item)}><Trash2 size={14} />Delete document</button></details></div>
              <div className="document-body">
                <span className={`document-thumb type-${extension}`} aria-hidden="true"><FileGlyph ext={extension} size={26} /><i /><i /><i /></span>
                <div className="document-heading"><h3 title={item.fileName}>{item.fileName}</h3><p className="document-subtitle">{item.title}{FILE_LABELS[extension] ? ` · ${FILE_LABELS[extension]}` : ""}</p></div>
              </div>
              {isLearningView && (item.concepts?.length > 0) && <ul className="document-concepts" aria-label="Key concepts">{item.concepts.slice(0, 3).map((concept) => <li key={concept.id || concept.name}>{concept.name}</li>)}{item.concepts.length > 3 && <li className="more">+{item.concepts.length - 3}</li>}</ul>}
              {isLearningView && <div className={`document-progress-state ${sessions.length ? "completed" : item.lastAccessedAt ? "started" : "new"}`}><span>{learningState}{sessions.length ? ` · ${sessions.length} session${sessions.length===1?"":"s"} · best ${bestDocumentScore}%` : ""}</span>{sessions.length>0&&<i><b style={{width:`${bestDocumentScore}%`}}/></i>}</div>}
              <div className="document-meta"><span><Layers3 size={13} />{item.stats?.concepts || item.concepts?.length || 0} topics</span><span><Clock3 size={13} />{current ? "Open now" : item.lastAccessedAt ? `Last opened ${formatDate(item.lastAccessedAt, { month: "short", day: "numeric" })}` : "Not opened yet"}</span></div>
              <small className="uploaded-date">Uploaded {formatDate(item.uploadedAt || item.analyzedAt)} · {item.remoteSynced ? `Account copy · ${item.processingStatus || "Ready"}` : "Browser copy · Ready"}</small>
              <div className="document-actions"><button type="button" className="btn small document-continue" onClick={() => openDocument(item)}><BookOpen size={14}/>{current ? "Continue Learning" : "Open Workspace"}</button>{isLearningView&&<button type="button" className="btn small ghost" onClick={()=>openDocument(item,"","summary")}><FileText size={14}/>Review Summary</button>}{item.remoteSynced&&<button type="button" className="btn small ghost" onClick={()=>downloadOriginal(item)} aria-label={`Download original file ${item.fileName}`} title="Download original file"><Download size={14}/>Download</button>}</div>
            </motion.article>;
          })}</div>}
    </section>

    {isLearningView && <><div className="dashboard-two-col">
      <section className="dashboard-section" aria-labelledby="activity-title">
        <div className="dashboard-section-head compact-head"><div><span className="dashboard-eyebrow">YOUR ROUTINE</span><h2 id="activity-title">Learning Activity</h2><p>Concepts opened and quizzes completed.</p></div><div className="range-toggle" role="group" aria-label="Activity period"><button type="button" className={range === "week" ? "active" : ""} aria-pressed={range === "week"} onClick={() => setRange("week")}>Weekly</button><button type="button" className={range === "month" ? "active" : ""} aria-pressed={range === "month"} onClick={() => setRange("month")}>Monthly</button></div></div>
        <ActivityChart days={series} range={range} />
      </section>

      <section className="dashboard-section" aria-labelledby="performance-title">
        <div className="dashboard-section-head compact-head"><div><span className="dashboard-eyebrow">QUIZ RESULTS</span><h2 id="performance-title">Quiz Performance</h2><p>Scores from completed quizzes.</p></div><Trophy className="section-mark" size={18} /></div>
        {remoteLoading ? <div className="dashboard-empty performance-empty" role="status">Loading quiz progress…</div> : displayAttempts.length === 0 ? <div className="dashboard-empty performance-empty"><span><BrainCircuit size={20} /></span><b>No quiz results yet</b><p>Complete a document quiz to see your performance and trend.</p>{latest && <button className="text-action" type="button" onClick={practiceQuiz}>Practice a quiz <ArrowRight size={14} /></button>}</div> : <>
          <div className="quiz-mini-stats"><div><small>AVERAGE</small><b>{averageScore === null ? "No score" : averageScore + "%"}</b></div><div><small>COMPLETED</small><b>{completedQuizCount}</b></div><div><small>BEST SCORE</small><b>{bestScore === null ? "No score" : bestScore + "%"}</b></div></div>
          <ScoreTrend attempts={displayAttempts} />
          <div className="recent-results"><b>Recent results</b>{[...displayAttempts].sort((a, b) => b.completedAt - a.completedAt).slice(0, 3).map((attempt) => <div className="recent-result" key={attempt.id}><span><strong>{attempt.documentTitle || "Document quiz"}</strong><small>{formatDate(attempt.completedAt, { month: "short", day: "numeric" })} · {attempt.score}/{attempt.total} correct</small></span><b className={attempt.percentage >= 70 ? "score-good" : "score-needs-work"}>{attempt.percentage}%</b></div>)}</div>
          <button type="button" className="text-action" onClick={practiceQuiz}>Practice a quiz <ArrowRight size={14} /></button>
        </>}
      </section>
    </div>

    <div className="dashboard-two-col dashboard-bottom">
      <section className="dashboard-section" aria-labelledby="revise-title">
        <div className="dashboard-section-head compact-head"><div><span className="dashboard-eyebrow">PERSONAL REVIEW</span><h2 id="revise-title">Topics to Revise</h2><p>Based on your incorrect answers and lower-scoring quizzes.</p></div><Sparkles size={17} className="section-mark" /></div>
        {reviseTopics.length === 0 ? <div className="dashboard-empty compact"><span><CheckCircle2 size={20} /></span><b>No revision topics yet</b><p>After quiz attempts, topics that need another look will appear here.</p></div> : <div className="revise-list">{reviseTopics.map((item) => {
          const available = displayDocuments.some((document) => document.documentId === item.documentId);
          return <article className="revise-item" key={item.key}><div className="revise-topic-icon"><BookOpen size={15} /></div><div className="revise-topic-copy"><b>{item.topicName}</b><small>{item.documentTitle} · {item.incorrect} missed · {item.percentage}% on this topic</small><div className="topic-performance"><span style={{ width: `${item.percentage}%` }} /></div></div><button type="button" className="review-topic" disabled={!available || !item.topicId} onClick={() => { const document = displayDocuments.find((entry) => entry.documentId === item.documentId); if (document) openDocument(document, item.topicId); }} aria-label={`Review ${item.topicName}`}>{available && item.topicId ? "Review" : "Unavailable"}</button></article>;
        })}</div>}
      </section>

      <section className="dashboard-section" aria-labelledby="quick-actions-title">
        <div className="dashboard-section-head compact-head"><div><span className="dashboard-eyebrow">SHORTCUTS</span><h2 id="quick-actions-title">Quick Actions</h2><p>Jump back into the tools you use most.</p></div></div>
        <div className="quick-actions">
          <Link to="/upload"><span><UploadCloud size={16} /></span><b>Upload New Notes</b><ArrowRight size={15} /></Link>
          <button type="button" onClick={continueLearning}><span><BookOpen size={16} /></span><b>Continue Learning</b><ArrowRight size={15} /></button>
          <button type="button" onClick={reviewSummary}><span><FileText size={16} /></span><b>Review Saved Summaries</b><ArrowRight size={15} /></button>
          <button type="button" onClick={practiceQuiz}><span><BrainCircuit size={16} /></span><b>Practice Quiz</b><ArrowRight size={15} /></button>
        </div>
      </section>
    </div>
    </>}
  </div>;
}
