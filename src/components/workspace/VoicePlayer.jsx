import React, { useEffect, useRef, useState } from "react";
import { Pause, Play, Square } from "lucide-react";

/* Voice Explanation: reads the text on screen with the browser's built-in speech voice. */
export default function VoicePlayer({ text, label = "Listen" }) {
  const supported = typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
  const [state, setState] = useState("idle"); // idle | playing | paused
  const [rate, setRate] = useState(1);
  const [message, setMessage] = useState("");
  const live = useRef(0);

  useEffect(() => { // new text (another concept or level) means any old playback is stale
    if (supported) window.speechSynthesis.cancel();
    live.current++; setState("idle"); setMessage("");
  }, [text, supported]);
  useEffect(() => () => { if (supported) window.speechSynthesis.cancel(); }, [supported]);

  if (!supported) return <p className="vp-note">Speech playback is not supported by this browser.</p>;

  const toggle = () => {
    const speech = window.speechSynthesis;
    if (state === "playing") { speech.pause(); setState("paused"); setMessage("Paused"); return; }
    if (state === "paused") { speech.resume(); setState("playing"); setMessage("Speaking"); return; }
    const id = ++live.current; const u = new SpeechSynthesisUtterance(text); u.rate = rate;
    u.onstart = () => { if (live.current === id) { setState("playing"); setMessage("Speaking"); } };
    u.onend = () => { if (live.current === id) { setState("idle"); setMessage("Finished"); } };
    u.onerror = () => { if (live.current === id) { setState("idle"); setMessage("Playback stopped. Try again."); } };
    speech.cancel(); speech.speak(u); setState("playing"); setMessage("Speaking");
  };
  const stop = () => { window.speechSynthesis.cancel(); live.current++; setState("idle"); setMessage("Stopped"); };

  return (
    <div className="vp">
      <div className={`wave vp-wave${state === "playing" ? " playing" : ""}`} aria-hidden="true">{Array.from({ length: 28 }, (_, i) => <i key={i} style={{ height: 8 + ((i * 13) % 22), animationDelay: `${(i % 8) * 0.06}s` }} />)}</div>
      <div className="vp-row">
        <button type="button" className="vp-play" onClick={toggle} aria-label={state === "playing" ? "Pause" : state === "paused" ? "Resume" : label}>{state === "playing" ? <Pause size={16} /> : <Play size={16} />}<span>{state === "playing" ? "Pause" : state === "paused" ? "Resume" : label}</span></button>
        <button type="button" className="vp-stop" onClick={stop} disabled={state === "idle"} aria-label="Stop"><Square size={13} /></button>
        <label className="vp-speed">Speed
          <select value={rate} onChange={(e) => setRate(Number(e.target.value))} disabled={state !== "idle"}><option value="0.75">0.75×</option><option value="1">1×</option><option value="1.25">1.25×</option></select>
        </label>
      </div>
      <small className="vp-status" role="status" aria-live="polite">{message || "Uses your device’s speech voice"}</small>
    </div>
  );
}
