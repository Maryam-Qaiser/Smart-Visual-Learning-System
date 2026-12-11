import { useSyncExternalStore } from "react";

const RATE_KEY = "svls.speech-rate.v1";
const listeners = new Set();
let generation = 0;
let activeUtterance = null;
let activeText = "";
let lastBoundary = 0;
let state = { rate: 1, activeId: null, lastId: null, phase: "idle", message: "" };

function initialRate() {
  try {
    const value = Number(window.localStorage.getItem(RATE_KEY));
    return [0.75, 1, 1.25, 1.5, 2].includes(value) ? value : 1;
  } catch { return 1; }
}
if (typeof window !== "undefined") state.rate = initialRate();

function publish(next) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

export function subscribeSpeech(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSpeechSnapshot() { return state; }

export function useSpeechSnapshot() {
  return useSyncExternalStore(subscribeSpeech, getSpeechSnapshot, getSpeechSnapshot);
}

function cancelUtterance() {
  generation += 1;
  activeUtterance = null;
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
}

function speakFrom(id, text, offset = 0, phase = "playing") {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) return false;
  cancelUtterance();
  const token = generation;
  activeText = text;
  lastBoundary = Math.max(0, Math.min(offset, text.length));
  const utterance = new window.SpeechSynthesisUtterance(text.slice(lastBoundary));
  utterance.rate = state.rate;
  activeUtterance = utterance;
  utterance.onboundary = (event) => {
    if (generation === token && state.activeId === id && Number.isFinite(event.charIndex)) lastBoundary = offset + event.charIndex;
  };
  utterance.onstart = () => {
    if (generation === token && state.activeId === id) {
      const isPaused = state.phase === "paused";
      publish({ phase: isPaused ? "paused" : "playing", message: isPaused ? "Paused" : "Speaking" });
    }
  };
  utterance.onend = () => {
    if (generation !== token || state.activeId !== id) return;
    activeUtterance = null;
    publish({ activeId: null, lastId: id, phase: "finished", message: "Finished" });
  };
  utterance.onerror = (event) => {
    if (generation !== token || state.activeId !== id || event.error === "canceled" || event.error === "interrupted") return;
    activeUtterance = null;
    publish({ activeId: null, lastId: id, phase: "idle", message: "Playback stopped. Try again." });
  };
  publish({ activeId: id, lastId: id, phase, message: phase === "paused" ? "Paused" : "Speaking" });
  window.speechSynthesis.speak(utterance);
  if (phase === "paused") window.speechSynthesis.pause();
  return true;
}

export function startSpeech(id, text) {
  if (!text?.trim()) return false;
  activeText = text;
  lastBoundary = 0;
  return speakFrom(id, text, 0, "playing");
}

export function toggleSpeech(id, text) {
  if (state.activeId === id && state.phase === "playing") {
    window.speechSynthesis.pause();
    publish({ phase: "paused", message: "Paused" });
    return;
  }
  if (state.activeId === id && state.phase === "paused") {
    window.speechSynthesis.resume();
    publish({ phase: "playing", message: "Speaking" });
    return;
  }
  startSpeech(id, text);
}

export function stopSpeech(id, message = "Stopped") {
  if (state.activeId !== id) {
    if (state.lastId === id) publish({ lastId: null, phase: "idle", message });
    return;
  }
  cancelUtterance();
  activeText = "";
  lastBoundary = 0;
  publish({ activeId: null, lastId: id, phase: "idle", message });
}

export function setSpeechRate(rate) {
  if (![0.75, 1, 1.25, 1.5, 2].includes(rate)) return;
  try { window.localStorage.setItem(RATE_KEY, String(rate)); } catch { /* rate still applies for this visit */ }
  const next = { rate };
  publish(next);
  if (!state.activeId || !activeText || !activeUtterance) return;
  const id = state.activeId;
  const phase = state.phase;
  const offset = lastBoundary;
  // Changing the utterance rate is immediate in some engines. Restart from the latest
  // word boundary so engines that ignore it during speech also pick up the new rate.
  speakFrom(id, activeText, offset, phase);
}

export function stopActiveSpeech() {
  if (state.activeId) stopSpeech(state.activeId, "Stopped");
}
