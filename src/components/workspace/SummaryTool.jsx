import React, { useState } from "react";
import { Check, Copy, Lightbulb } from "lucide-react";
import VoicePlayer from "./VoicePlayer.jsx";

/* Smart Summary: overview, key points, terms and core concepts of the current document. */
export default function SummaryTool({ analysis }) {
  const s = analysis.summary;
  const sections = {
    Overview: { title: "The big picture", body: s.overview, items: s.keyPoints.slice(0, 4) },
    "Key points": { title: "Key points", body: null, items: s.keyPoints },
    "Important terms": { title: "Important terms", body: null, items: s.terms.map((t) => `${t.term}: ${t.meaning}`) },
    "Core concepts": { title: "Core concepts", body: null, items: s.core },
  };
  const names = Object.keys(sections); const [tab, setTab] = useState(names[0]); const section = sections[tab];
  const [copied, setCopied] = useState(false);

const handleSummaryTabKeyDown = (event, currentIndex) => {
  let nextIndex;

  switch (event.key) {
    case "ArrowRight":
      nextIndex = (currentIndex + 1) % names.length;
      break;
    case "ArrowLeft":
      nextIndex = (currentIndex - 1 + names.length) % names.length;
      break;
    case "Home":
      nextIndex = 0;
      break;
    case "End":
      nextIndex = names.length - 1;
      break;
    default:
      return;
  }

  event.preventDefault();

  const nextName = names[nextIndex];
  setTab(nextName);

  event.currentTarget.parentElement
    ?.querySelectorAll('[role="tab"]')[nextIndex]
    ?.focus();
};

  const copySummary = async () => {
    const text = [`Overview\n${s.overview}`, `Key points\n${s.keyPoints.map((x) => `• ${x}`).join("\n")}`, `Important terms\n${s.terms.map((x) => `• ${x.term}: ${x.meaning}`).join("\n")}`, `Core concepts\n${s.core.map((x) => `• ${x}`).join("\n")}`].join("\n\n");
    try { await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 1800); } catch { setCopied(false); }
  };
  const listen = tab === "Overview" ? s.overview : section.items.join(" ");
  return (
    <div className="ws-summary">
      <div className="ws-summary-actions"><button type="button" className="btn small ghost" onClick={copySummary}><Copy size={14} aria-hidden="true" />{copied ? "Copied" : "Copy summary"}</button>{copied && <span role="status">Summary copied to clipboard</span>}</div>
      <div className="tabs" role="tablist" aria-label="Summary sections">

{names.map((n, i) => (
  <button
    key={n}
    type="button"
    role="tab"
    id={`sum-tab-${i}`}
    tabIndex={tab === n ? 0 : -1}
    aria-selected={tab === n}
    aria-controls="sum-panel"
    className={tab === n ? "on" : ""}
    onClick={() => setTab(n)}
    onKeyDown={(event) => handleSummaryTabKeyDown(event, i)}
  >
    {n}
  </button>
))}

      </div>
      <div className="ws-summary-body" id="sum-panel" role="tabpanel" aria-labelledby={`sum-tab-${names.indexOf(tab)}`} key={tab}>
        <h3>{section.title}</h3>
        {section.body && <p className="ws-lead">{section.body}</p>}
        <ul>{section.items.map((it) => <li key={it}><Check size={15} aria-hidden="true" /><span>{it}</span></li>)}</ul>
        <div className="ws-summary-listen"><Lightbulb size={15} aria-hidden="true" /><VoicePlayer text={listen} label="Listen to this section" /></div>
      </div>
      {analysis.source === "document" && <small className="ws-foot">Built from the most important sentences in your document. Nothing is added from outside it.</small>}
    </div>
  );
}
