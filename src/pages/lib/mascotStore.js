/*
  Mascot state, driven only by real application events (no random pose switching).

  Event                         → Robot pose
  Dashboard loads               → waving
  Nothing happening             → idle (calm, floating)
  PDF / document processing     → thinking
  AI summary generation         → thinking
  Quiz generation               → explaining
  User welcome interaction      → welcoming
  A task finishes successfully  → waving

  Tiny external store, no dependencies. Read it with `useMascot()` in RobotMascot.

  From any page, wrap the real work:

    import { mascot } from "../lib/mascotStore.js";
    const done = mascot.begin("pdf");        // "pdf" | "summary" | "quiz"
    try { await processDocument(); done(true); } catch (e) { done(false); throw e; }

  For state that already lives in data (for example a document's processing status):

    mascot.setActive("pdf", isProcessing, { source: "dashboard" });
*/
import { useSyncExternalStore } from "react";

const WAVE_MS = 3800;
const WELCOME_MS = 3400;
const WELCOME_COOLDOWN_MS = 8000;

const counts = { pdf: 0, summary: 0, quiz: 0 };
const sources = new Set(); // "kind:source" flags set through setActive
const listeners = new Set();
let flash = null; // { pose: "waving" | "welcoming", completed: boolean }
let flashTimer = 0;
let lastWelcome = 0;
let snapshot = { pose: "idle", task: null, completed: false };

const total = (kind) => counts[kind] + [...sources].filter((key) => key.startsWith(`${kind}:`)).length;
const busy = () => total("pdf") + total("summary") + total("quiz") > 0;

function derive() {
  if (total("quiz")) return { pose: "explaining", task: "quiz", completed: false };
  if (total("pdf")) return { pose: "thinking", task: "pdf", completed: false };
  if (total("summary")) return { pose: "thinking", task: "summary", completed: false };
  if (flash) return { pose: flash.pose, task: null, completed: flash.completed };
  return { pose: "idle", task: null, completed: false };
}

function emit() {
  const next = derive();
  if (next.pose === snapshot.pose && next.task === snapshot.task && next.completed === snapshot.completed) return;
  snapshot = next;
  listeners.forEach((listener) => listener());
}

function setFlash(pose, ms, completed = false) {
  clearTimeout(flashTimer);
  flash = { pose, completed };
  emit();
  flashTimer = setTimeout(() => { flash = null; emit(); }, ms);
}

function clearFlash() {
  clearTimeout(flashTimer);
  flash = null;
}

function finish(ok) {
  if (ok && !busy()) setFlash("waving", WAVE_MS, true);
  else emit();
}

export const mascot = {
  /** Start a task. Returns `end(ok = true)`; a successful end of the last task triggers the completion wave. */
  begin(kind) {
    counts[kind] += 1;
    clearFlash();
    emit();
    let ended = false;
    return (ok = true) => {
      if (ended) return;
      ended = true;
      counts[kind] = Math.max(0, counts[kind] - 1);
      finish(ok);
    };
  },
  /** Idempotent on/off flag for state that comes from data. `silent` skips the completion wave (use on unmount). */
  setActive(kind, on, { source = "app", silent = false } = {}) {
    const key = `${kind}:${source}`;
    const had = sources.has(key);
    if (on && !had) { sources.add(key); clearFlash(); emit(); }
    else if (!on && had) { sources.delete(key); if (silent) emit(); else finish(true); }
  },
  /** Greeting wave (dashboard load). Ignored while a task is running. */
  wave() { if (!busy()) setFlash("waving", WAVE_MS); },
  /** Welcoming gesture after a user interaction. Ignored while busy, mid-gesture or within the cooldown. */
  welcome() {
    const now = Date.now();
    if (busy() || flash || now - lastWelcome < WELCOME_COOLDOWN_MS) return;
    lastWelcome = now;
    setFlash("welcoming", WELCOME_MS);
  },
  subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  getSnapshot: () => snapshot,
  getServerSnapshot: () => snapshot,
};

export function useMascot() {
  return useSyncExternalStore(mascot.subscribe, mascot.getSnapshot, mascot.getServerSnapshot);
}
