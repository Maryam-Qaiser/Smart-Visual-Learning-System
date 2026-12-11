import React, { useEffect, useId } from "react";
import { Pause, Play, Square } from "lucide-react";
import { setSpeechRate, stopSpeech, toggleSpeech, useSpeechSnapshot } from "../../lib/speechPlayback.js";

/* Voice Explanation: reads the text on screen with the browser's built-in speech voice. */
export default function VoicePlayer({ text, label = "Listen" }) {
  const supported = typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
  const id = useId();
  const speech = useSpeechSnapshot();
  const state = speech.activeId === id ? speech.phase : speech.lastId === id ? speech.phase : "idle";
  const message = speech.lastId === id ? speech.message : "";

  useEffect(() => { // new text (another concept or level) means any old playback is stale
    stopSpeech(id, "");
  }, [id, text]);
  useEffect(() => () => stopSpeech(id, ""), [id]);

  if (!supported) return <p className="vp-note">Speech playback is not supported by this browser.</p>;

  return (
    <div className="vp">
      <div className={`wave vp-wave${state === "playing" ? " playing" : ""}`} aria-hidden="true">{Array.from({ length: 28 }, (_, i) => <i key={i} style={{ height: 8 + ((i * 13) % 22), animationDelay: `${(i % 8) * 0.06}s` }} />)}</div>
      <div className="vp-row">
        <button type="button" className="vp-play" onClick={() => toggleSpeech(id, text)} aria-label={state === "playing" ? "Pause" : state === "paused" ? "Resume" : label}>{state === "playing" ? <Pause size={16} /> : <Play size={16} />}<span>{state === "playing" ? "Pause" : state === "paused" ? "Resume" : label}</span></button>
        <button type="button" className="vp-stop" onClick={() => stopSpeech(id)} disabled={speech.activeId !== id} aria-label="Stop"><Square size={13} /></button>
        <label className="vp-speed">Speed
          <select value={speech.rate} onChange={(e) => setSpeechRate(Number(e.target.value))}><option value="0.75">0.75×</option><option value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option></select>
        </label>
      </div>
      <small className="vp-status" role="status" aria-live="polite">{message || "Uses your device’s speech voice"}</small>
    </div>
  );
}
