import { useSyncExternalStore } from "react";
import { getSpeechSnapshot } from "./speechPlayback.js";

const MODES = new Set([
  "idle",
  "entrance_rotation",
  "waving",
  "thinking",
  "welcoming",
  "speaking",
  "explaining",
]);

const ENTRANCE_MODES = new Set(["idle", "entrance_rotation", "welcoming", "speaking"]);
const ENTRANCE_SETTLE_MS = 180;
// Minimum time each greeting line stays on screen. When the voice is on, a line also waits for its audio to finish.
const WELCOMING_DURATION_MS = 1700;
const SPEAKING_DURATION_MS = 2100;
const LINE_GAP_MS = 380; // natural pause between the two spoken sentences
const FIRST_LINE_LEAD_MS = 420; // the bubble fades in with the greeting; the voice starts as the text lands
const BUBBLE_LEAD_MS = 260; // lets the bubble text finish swapping before the second line's audio starts
const SPEECH_START_TIMEOUT_MS = 5000; // online voices can take a few seconds to start; after this we retry with the system voice
const SPEECH_MAX_MS = 10000;
const VOICE_KEY = "svls.robot-voice.v1";

const listeners = new Set();
let currentMode = "idle";
let returnTimer = 0;
let transitionId = 0;

function notify() {
  listeners.forEach((listener) => listener(currentMode));
}

function clearPendingTransition() {
  window.clearTimeout(returnTimer);
  returnTimer = 0;
  transitionId += 1;
  stopRobotSpeech(); // a new transition always ends whatever the robot was saying
  return transitionId;
}

function commitMode(mode) {
  if (currentMode === mode) return;
  currentMode = mode;
  notify();
}

export function getRobotMode() {
  return currentMode;
}

export function subscribeRobotMode(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setRobotMode(mode, { durationMs = 0, returnTo = "idle" } = {}) {
  if (!MODES.has(mode)) return;
  const currentTransition = clearPendingTransition();
  commitMode(mode);

  if (durationMs > 0 && MODES.has(returnTo)) {
    returnTimer = window.setTimeout(() => {
      if (transitionId !== currentTransition) return;
      commitMode(returnTo);
    }, durationMs);
  }
}

/* ------------------------------------------------------------------------------------------
   Robot voice (Web Speech API). Kept separate from speechPlayback.js on purpose: that store
   narrates documents and cancels the whole speechSynthesis queue when it starts. The robot only
   ever cancels its own utterance, never talks over a document narration, and gives way to it.
   ------------------------------------------------------------------------------------------ */
const canSpeak = typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;

function readMuted() {
  try { return window.localStorage.getItem(VOICE_KEY) === "off"; } catch { return false; }
}

const warn = (...details) => console.warn("[SVLS robot voice]", ...details);
if (canSpeak) { try { window.speechSynthesis.getVoices(); } catch { /* start loading the voice list early */ } }

let voiceState = { supported: canSpeak, muted: canSpeak ? readMuted() : false, needsGesture: false, speaking: false };
const voiceListeners = new Set();
let speaker = null; // registered by the mascot: (line) => Promise<boolean>, resolves when that line has been spoken or skipped
let activeUtterance = null;
let silenced = false; // set by "Stop": the rest of the current greeting stays silent

function setVoice(patch) {
  const next = { ...voiceState, ...patch };
  if (Object.keys(patch).every((key) => next[key] === voiceState[key])) return;
  voiceState = next;
  voiceListeners.forEach((listener) => listener());
}

export function subscribeRobotVoice(listener) {
  voiceListeners.add(listener);
  return () => voiceListeners.delete(listener);
}

export function getRobotVoiceSnapshot() {
  return voiceState;
}

export function useRobotVoice() {
  return useSyncExternalStore(subscribeRobotVoice, getRobotVoiceSnapshot, getRobotVoiceSnapshot);
}

export function registerRobotSpeaker(fn) {
  speaker = fn;
  return () => { if (speaker === fn) speaker = null; };
}

// Browsers only allow speech after the page has had a user interaction (sticky user activation).
function hasUserActivation() {
  const activation = typeof navigator !== "undefined" ? navigator.userActivation : null;
  return activation ? activation.hasBeenActive : true; // engines without the API are handled by the error / start-timeout paths
}

function documentNarrationActive() {
  return Boolean(getSpeechSnapshot().activeId);
}

const PREFERRED_VOICES = [/aria/i, /jenny/i, /samantha/i, /google uk english female/i, /sonia/i, /libby/i, /zira/i, /hazel/i, /susan/i, /karen/i, /tessa/i, /moira/i, /serena/i, /google us english/i, /natural/i];
const MALE_VOICES = /\b(male|david|mark|george|james|daniel|fred|alex|guy|ryan|thomas|rishi|oliver)\b/i;

function pickVoice() {
  if (!canSpeak) return null;
  const english = window.speechSynthesis.getVoices().filter((voice) => /^en([-_]|$)/i.test(voice.lang));
  if (!english.length) return null;
  const rank = (voice) => {
    const index = PREFERRED_VOICES.findIndex((pattern) => pattern.test(voice.name));
    const base = index === -1 ? PREFERRED_VOICES.length : index;
    // Voices that need the network (Edge "Online", Google) can be slow or fail, so installed voices win.
    return base + (MALE_VOICES.test(voice.name) ? 50 : 0) + (voice.localService === false ? 20 : 0) + (/^en[-_]US/i.test(voice.lang) ? 0 : 0.5);
  };
  return [...english].sort((a, b) => rank(a) - rank(b))[0];
}

/** Stop the robot's own utterance. Never touches a document narration (speechSynthesis.cancel() is global). */
export function stopRobotSpeech() {
  if (!activeUtterance) return;
  activeUtterance = null;
  if (canSpeak && !documentNarrationActive()) window.speechSynthesis.cancel();
  setVoice({ speaking: false });
}

/** Speak one line. Resolves true if it was spoken to the end, false if it was skipped, blocked or stopped. */
export function speakRobotLine(text) {
  return new Promise((resolve) => {
    if (!canSpeak || voiceState.muted || silenced || !text) { resolve(false); return; }
    if (documentNarrationActive()) { resolve(false); return; } // never talk over the document VoicePlayer
    if (!hasUserActivation()) {
      warn("blocked: the browser needs a click or key press on the page first");
      setVoice({ needsGesture: true });
      resolve(false);
      return;
    }
    const synth = window.speechSynthesis;
    if (synth.paused) synth.resume();

    const attempt = (chosenVoice) => {
      const utterance = new window.SpeechSynthesisUtterance(text);
      utterance.voice = chosenVoice || null;
      utterance.lang = chosenVoice?.lang || "en-US";
      utterance.rate = 0.95;
      utterance.pitch = 1.05;
      utterance.volume = 1;

      let settled = false;
      let started = false;
      let startTimer = 0;
      let maxTimer = 0;
      const settle = (spoken, retryWithSystemVoice = false) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(startTimer);
        window.clearTimeout(maxTimer);
        utterance.onstart = null;
        utterance.onend = null;
        utterance.onerror = null;
        if (activeUtterance === utterance) activeUtterance = null;
        setVoice({ speaking: false });
        if (retryWithSystemVoice && chosenVoice && !silenced && !voiceState.muted) {
          warn("retrying with the system default voice");
          window.setTimeout(() => { if (!silenced && !voiceState.muted) attempt(null); else resolve(false); }, 150);
          return;
        }
        resolve(spoken);
      };
      utterance.onstart = () => {
        started = true;
        window.clearTimeout(startTimer);
        setVoice({ speaking: true, needsGesture: false });
      };
      utterance.onend = () => settle(true);
      utterance.onerror = (event) => {
        const reason = event?.error;
        if (reason === "canceled" || reason === "interrupted") { settle(false); return; }
        if (reason === "not-allowed") {
          warn("blocked: the browser needs a click or key press on the page first");
          setVoice({ needsGesture: true });
          settle(false);
          return;
        }
        warn("speech engine error:", reason || "unknown", chosenVoice ? "(voice: " + chosenVoice.name + ")" : "");
        settle(false, !started);
      };
      startTimer = window.setTimeout(() => {
        if (started) return;
        warn("the speech engine did not start within", SPEECH_START_TIMEOUT_MS / 1000, "s", chosenVoice ? "(voice: " + chosenVoice.name + ")" : "");
        stopRobotSpeech();
        settle(false, true);
      }, SPEECH_START_TIMEOUT_MS);
      maxTimer = window.setTimeout(() => { stopRobotSpeech(); settle(false); }, SPEECH_MAX_MS);

      activeUtterance = utterance;
      try {
        synth.speak(utterance);
      } catch (error) {
        warn("speak() threw:", error);
        settle(false);
      }
    };

    attempt(pickVoice());
  });
}

export function setRobotVoiceMuted(muted) {
  try { window.localStorage.setItem(VOICE_KEY, muted ? "off" : "on"); } catch { /* the choice still applies for this visit */ }
  setVoice({ muted, needsGesture: muted ? false : voiceState.needsGesture });
  if (muted) stopRobotVoice();
}

/** "Stop": cuts the current line and keeps the rest of this greeting silent. */
export function stopRobotVoice() {
  silenced = true;
  stopRobotSpeech();
}

/** "Enable voice": runs inside a click, so the browser now allows speech; play the greeting the user could not hear. */
export function enableRobotVoice() {
  try { window.localStorage.setItem(VOICE_KEY, "on"); } catch { /* ignore */ }
  setVoice({ muted: false, needsGesture: false });
  if (currentMode !== "entrance_rotation") startGreetingSequence();
}

const wait = (ms) => new Promise((resolve) => { window.setTimeout(resolve, ms); });
const say = (line) => (speaker ? Promise.resolve(speaker(line)).catch(() => false) : Promise.resolve(false));

/* welcoming → speaking → idle. Each line shows its bubble and starts its audio together, then waits for
   both the minimum on-screen time and the end of the audio, so bubble and voice never drift apart. */
async function startGreetingSequence() {
  const currentTransition = clearPendingTransition();
  silenced = false;
  const alive = () => transitionId === currentTransition;

  commitMode("welcoming");
  const [, spokeFirst] = await Promise.all([wait(WELCOMING_DURATION_MS), wait(FIRST_LINE_LEAD_MS).then(() => (alive() ? say("welcoming") : false))]);
  if (!alive()) return;
  if (spokeFirst) await wait(LINE_GAP_MS);
  if (!alive()) return;

  commitMode("speaking");
  await Promise.all([wait(SPEAKING_DURATION_MS), wait(BUBBLE_LEAD_MS).then(() => (alive() ? say("speaking") : false))]);
  if (!alive()) return;
  commitMode("idle");
}

/** Start the Dashboard entrance sequence: idle → entrance_rotation → welcoming → speaking → idle. */
export function startDashboardEntrance({ reducedMotion = false } = {}) {
  const currentTransition = clearPendingTransition();
  commitMode("idle");

  if (reducedMotion) {
    startGreetingSequence();
    return;
  }

  returnTimer = window.setTimeout(() => {
    if (transitionId !== currentTransition) return;
    commitMode("entrance_rotation");
  }, ENTRANCE_SETTLE_MS);
}

/** Advance from the 360° entrance rotation into welcoming → speaking → idle once the turn completes. */
export function completeEntranceRotation() {
  if (currentMode !== "entrance_rotation") return;
  startGreetingSequence();
}

/** Clean up any in-flight Dashboard entrance/greeting timers and robot speech when leaving the Dashboard. */
export function resetDashboardEntrance() {
  clearPendingTransition();
  if (ENTRANCE_MODES.has(currentMode) || currentMode === "waving") {
    commitMode("idle");
  }
}
