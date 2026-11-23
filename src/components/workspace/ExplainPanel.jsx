import React, { useState } from "react";
import { Lightbulb, Quote } from "lucide-react";
import VoicePlayer from "./VoicePlayer.jsx";

const LEVELS = [["beginner", "Beginner"], ["intermediate", "Intermediate"], ["advanced", "Advanced"]];

/* Right-hand panel: the Explanation Levels and Voice Explanation controls for the selected concept. */
export default function ExplainPanel({ concept, byId, onSelect, source }) {
  const [level, setLevel] = useState("beginner");
  if (!concept) return null;
  const text = concept[level] || concept.definition;
  const extra = (concept.supporting || []).filter((x) => x !== text && x !== concept.definition);
  const related = (concept.related || []).map((id) => byId[id]).filter(Boolean);
  return (
    <aside className="ws-explain" aria-label="Explanation of the selected concept">
      <header>
        <small>Selected concept</small>
        <h2>{concept.name}</h2>
      </header>
      <div className="ws-seg" role="tablist" aria-label="Explanation level">
        {LEVELS.map(([id, name]) => <button key={id} type="button" role="tab" aria-selected={level === id} className={level === id ? "on" : ""} onClick={() => setLevel(id)}>{name}</button>)}
      </div>
      <div className="ws-explain-body" key={concept.id + level} role="tabpanel">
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
