import React, { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Lightbulb, Quote } from "lucide-react";
import VoicePlayer from "./VoicePlayer.jsx";

const LEVELS = [["beginner", "Beginner"], ["intermediate", "Intermediate"], ["advanced", "Advanced"]];

/* Right-hand panel: the Explanation Levels and Voice Explanation controls for the selected concept. */
export default function ExplainPanel({ concept, byId, onSelect, source }) {
  const [level, setLevel] = useState("beginner");
  const reduceMotion = useReducedMotion();
  if (!concept) return null;
  const activeLevel = Math.max(0, LEVELS.findIndex(([id]) => id === level));
  const moveLevelFocus = (event) => {
    const currentIndex = LEVELS.findIndex(([id]) => id === level);
    let nextIndex = currentIndex;
    if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % LEVELS.length;
    else if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + LEVELS.length) % LEVELS.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = LEVELS.length - 1;
    else return;
    event.preventDefault();
    const nextLevel = LEVELS[nextIndex][0];
    setLevel(nextLevel);
    event.currentTarget.parentElement.querySelector(`#explanation-level-${nextLevel}`)?.focus();
  };
  const text = concept[level] || concept.definition;

const handleLevelTabKeyDown = (event, currentIndex) => {
  let nextIndex;

  switch (event.key) {
    case "ArrowRight":
      nextIndex = (currentIndex + 1) % LEVELS.length;
      break;
    case "ArrowLeft":
      nextIndex = (currentIndex - 1 + LEVELS.length) % LEVELS.length;
      break;
    case "Home":
      nextIndex = 0;
      break;
    case "End":
      nextIndex = LEVELS.length - 1;
      break;
    default:
      return;
  }

  event.preventDefault();

  const nextId = LEVELS[nextIndex][0];
  setLevel(nextId);

  event.currentTarget.parentElement
    ?.querySelectorAll('[role="tab"]')[nextIndex]
    ?.focus();
};

  const extra = (concept.supporting || []).filter((x) => x !== text && x !== concept.definition);
  const related = (concept.related || []).map((id) => byId[id]).filter(Boolean);
  return (
    <aside className="ws-explain" aria-label="Explanation of the selected concept">
      <header>
        <small>Selected concept</small>
        <h2>{concept.name}</h2>
      </header>
      <div className="ws-seg" role="tablist" aria-label="Explanation level">
        <motion.span className="ws-seg-indicator" aria-hidden="true" initial={false} animate={{ x: `calc(${activeLevel * 100}% + ${activeLevel * 3}px)` }} transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 34 }} />
        
{LEVELS.map(([id, name], index) => (
  <button
    key={id}
    type="button"
    role="tab"
    id={`explain-level-tab-${id}`}
    tabIndex={level === id ? 0 : -1}
    aria-selected={level === id}
    aria-controls="explain-level-panel"
    className={level === id ? "on" : ""}
    onClick={() => setLevel(id)}
    onKeyDown={(event) => handleLevelTabKeyDown(event, index)}
  >
    {name}
  </button>
))}

      </div>
      
      <div
  className="ws-explain-body"
  id="explain-level-panel"
  aria-labelledby={`explain-level-tab-${level}`}
  key={concept.id + level}
  role="tabpanel"
>
        <p>{text}</p>
        {level === "beginner" && extra.length > 0 && <div className="ws-from"><Quote size={14} aria-hidden="true" /><div><b>{source === "sample" ? "More detail" : "Also in your document"}</b><p>{extra[0]}</p></div></div>}
        {level === "advanced" && extra.length > 0 && <div className="ws-from"><Lightbulb size={14} aria-hidden="true" /><div><b>{source === "sample" ? "More detail" : "Also in your document"}</b><p>{extra[extra.length > 1 ? 1 : 0]}</p></div></div>}
      </div>
      <section className="ws-listen" aria-label="Voice explanation">
        <b>Voice explanation</b>
        <VoicePlayer text={`${concept.name}. ${text}`} label="Listen" />
      </section>
      {related.length > 0 && (
        <section className="ws-related" aria-label="Related concepts">
          <b>{source === "sample" ? "Related concepts" : "Appears together with"}</b>
          <div>{related.map((r) => <button key={r.id} type="button" onClick={() => onSelect(r.id)}>{r.name}</button>)}</div>
        </section>
      )}
    </aside>
  );
}
