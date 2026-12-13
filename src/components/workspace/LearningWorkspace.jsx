import React, { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, BrainCircuit, CheckCircle2, FileText, FlaskConical, Network, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, Search, Sparkles } from "lucide-react";
import ConceptGraph from "../ConceptGraph.jsx";
import ExplainPanel from "./ExplainPanel.jsx";
import SummaryTool from "./SummaryTool.jsx";
import QuizTool from "./QuizTool.jsx";
import VisualExplanation from "./VisualExplanation.jsx";
import { recordActivity } from "../../lib/dashboardStore.js";
import { useAuth } from "../../auth/AuthContext.jsx";
import { apiConfigured, apiRequest } from "../../lib/api.js";
import { useDocument } from "../../lib/DocumentContext.jsx";
import { setRobotMode } from "../../lib/robotState.js";

const TOOLS = [
  { id: "visual", label: "Visual explanation", short: "Explain", icon: Sparkles },
  { id: "concept-map", label: "Concept map", short: "Map", icon: Network },
  { id: "summary", label: "Smart summary", short: "Summary", icon: FileText },
  { id: "quiz", label: "Quiz & practice", short: "Practice", icon: BrainCircuit },
];
const ALIAS = { levels: "visual", voice: "visual" };

/* Adaptive document-first workspace: concept navigation and explanation are contextual,
   while summary and practice receive the full canvas. Existing learning tools remain intact. */
export default function LearningWorkspace({ analysis, headerExtra }) {
  const { user } = useAuth();
  const { reportSyncWarning } = useDocument();
  const [params, setParams] = useSearchParams();
  const raw = params.get("tab") || "visual";
  const toolId = ALIAS[raw] || raw;
  const tool = TOOLS.find((t) => t.id === toolId) || TOOLS[0];
  const requestedConceptId = params.get("concept");
  const ordered = useMemo(() => [...(analysis.concepts || [])].sort((a, b) => a.firstIndex - b.firstIndex || b.importance - a.importance), [analysis]);
  const byId = useMemo(() => Object.fromEntries((analysis.concepts || []).map((c) => [c.id, c])), [analysis]);
  const top = useMemo(() => [...(analysis.concepts || [])].sort((a, b) => b.importance - a.importance)[0] || null, [analysis]);
  const [selectedId, setSelectedId] = useState(top?.id || "");
  const [showConcepts, setShowConcepts] = useState(true);
  const [showExplanation, setShowExplanation] = useState(true);
  const [conceptQuery, setConceptQuery] = useState("");
  useEffect(() => { setSelectedId(byId[requestedConceptId] ? requestedConceptId : top?.id || ""); }, [analysis.id, top?.id, requestedConceptId, byId]);
  const selected = byId[selectedId] || top;
  const idx = ordered.findIndex((c) => c.id === selected?.id);
  const step = (d) => { if (ordered.length) setSelectedId(ordered[(idx + d + ordered.length) % ordered.length].id); };
  const isSample = analysis.source === "sample";
  const stageRef = useRef(null);
  const toolsRef = useRef(null);
  const pendingScroll = useRef(false);
  const prefersReducedMotion = () => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

  /* Bring the selected tool's panel into view: centred when it fits below the sticky headers, otherwise
     aligned just under them (offset comes from CSS scroll-margin-top). No scroll if it is already in place. */
  const scrollToStage = () => {
    const el = stageRef.current; if (!el) return;
    pendingScroll.current = false;
    const offset = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
    const rect = el.getBoundingClientRect(); const vh = window.innerHeight;
    const fits = rect.height <= vh - offset - 24;
    const targetTop = fits ? Math.max(offset, (vh + offset - rect.height) / 2) : offset;
    const delta = rect.top - targetTop;
    if (Math.abs(delta) < 24) return;
    window.scrollBy({ top: delta, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  };
  const setTool = (id, { scroll = true } = {}) => {
    pendingScroll.current = scroll;
    setParams({ tab: id }, { replace: true });
    if (scroll && id === tool.id) scrollToStage(); // same tab clicked again: no re-render will follow
  };
  // Scroll after the new tool has rendered.
  useEffect(() => {
    if (!pendingScroll.current) return undefined;
    const frame = requestAnimationFrame(scrollToStage);
    return () => cancelAnimationFrame(frame);
  }, [tool.id]);
  // Keep the active tab visible inside the horizontally scrolling tab bar (without moving the page).
  useEffect(() => {
    const bar = toolsRef.current; const tab = bar?.querySelector(`[data-tool-tab="${tool.id}"]`);
    if (!bar || !tab) return;
    const b = bar.getBoundingClientRect(); const t = tab.getBoundingClientRect();
    bar.scrollTo({ left: bar.scrollLeft + (t.left - b.left) - (bar.clientWidth - t.width) / 2, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [tool.id]);


const handleToolTabKeyDown = (event, currentIndex) => {
  let nextIndex;

  switch (event.key) {
    case "ArrowRight":
      nextIndex = (currentIndex + 1) % TOOLS.length;
      break;

    case "ArrowLeft":
      nextIndex = (currentIndex - 1 + TOOLS.length) % TOOLS.length;
      break;

    case "Home":
      nextIndex = 0;
      break;

    case "End":
      nextIndex = TOOLS.length - 1;
      break;

    default:
      return;
  }

  event.preventDefault();

  const nextTool = TOOLS[nextIndex];

  setTool(nextTool.id, { scroll: false });

  event.currentTarget.parentElement
    ?.querySelector(`[data-tool-tab="${nextTool.id}"]`)
    ?.focus();
};

  const isConceptMode = tool.id === "visual" || tool.id === "concept-map";
  useEffect(() => {
    if (tool.id === "quiz" && analysis.source === "document") setRobotMode("explaining", { durationMs: 4200 });
  }, [tool.id, analysis.documentId, analysis.source]);
  useEffect(() => {
    if (analysis.source !== "document" || !analysis.documentId || !selected || !isConceptMode) return;
    const localSaved = recordActivity("topic_view", { documentId: analysis.documentId, documentTitle: analysis.title, topicId: selected.id, topicName: selected.name });
    if (!localSaved) reportSyncWarning("Browser storage could not save this learning activity.", user?.uid || null);
    if (user && apiConfigured) apiRequest("/api/activity", { method: "POST", body: JSON.stringify({ document_id: analysis.documentId, activity_type: "topic_view", topic_id: selected.id, metadata: { topic_name: selected.name } }) }).catch((error) => reportSyncWarning(`Learning activity account sync failed${localSaved ? "; it remains in this browser" : " and browser storage also failed"}: ${error.message}`, user.uid));
  }, [analysis.documentId, analysis.source, analysis.title, selected?.id, selected?.name, isConceptMode, user, reportSyncWarning]);
  useEffect(() => {
    if (analysis.source !== "document" || !analysis.documentId) return;
    if (tool.id === "summary") {
      const localSaved = recordActivity("summary_view", { documentId: analysis.documentId, documentTitle: analysis.title });
      if (!localSaved) reportSyncWarning("Browser storage could not save this learning activity.", user?.uid || null);
      if (user && apiConfigured) apiRequest("/api/activity", { method: "POST", body: JSON.stringify({ document_id: analysis.documentId, activity_type: "summary_view" }) }).catch((error) => reportSyncWarning(`Learning activity account sync failed${localSaved ? "; it remains in this browser" : " and browser storage also failed"}: ${error.message}`, user.uid));
    }
  }, [analysis.documentId, analysis.source, analysis.title, tool.id, user, reportSyncWarning]);

  return (
    <div className={`ws ws-adaptive ${isConceptMode ? "mode-concepts" : `mode-${tool.id}`}`}>
      <div className="ws-bar">
        <div className="ws-doc">
          <span className="ws-doc-icon" aria-hidden="true">{isSample ? <FlaskConical size={18} /> : <FileText size={18} />}</span>
          <div className="ws-doc-copy">
            <h1 title={analysis.fileName || analysis.title}>{isSample ? analysis.title : analysis.fileName}</h1>
            <p>{isSample ? <span className="ws-chip sample">Sample content, not from your file</span> : <span className="ws-chip ready"><CheckCircle2 size={13} aria-hidden="true" /> Processed from your document</span>}</p>
          </div>
        </div>
        
<div className="ws-tools" ref={toolsRef} role="tablist" aria-label="Learning tools">
  {TOOLS.map(({ id, label, icon: Icon }, index) => (
    <button
      key={id}
      type="button"
      role="tab"
      id={`ws-tab-${id}`}
      data-tool-tab={id}
      tabIndex={tool.id === id ? 0 : -1}
      aria-selected={tool.id === id}
      aria-controls="ws-stage"
      className={tool.id === id ? "on" : ""}
      onClick={() => setTool(id)}
      onKeyDown={(event) => handleToolTabKeyDown(event, index)}
    >
      <Icon size={16} aria-hidden="true" />
      <span>{label}</span>
    </button>
  ))}
</div>

        <div className="ws-actions">{headerExtra}</div>
      </div>

      <div className={`ws-grid ${!isConceptMode ? "is-focused" : ""} ${isConceptMode && !showConcepts ? "concepts-hidden" : ""} ${isConceptMode && !showExplanation ? "explanation-hidden" : ""}`}>
        {isConceptMode && showConcepts && <nav className="ws-side" aria-label="Document and concepts">
          <div className="ws-docinfo">
            <small>{isSample ? "Sample topic" : "Your document"}</small>
            <b>{analysis.title}</b>
            <ul>
              <li><span>{analysis.stats.concepts}</span> concepts</li>
              {analysis.stats.words != null && <li><span>{analysis.stats.words.toLocaleString()}</span> words read</li>}
              {analysis.stats.pages != null && <li><span>{analysis.stats.pages}</span> {analysis.stats.pages === 1 ? "page or slide" : "pages or slides"}</li>}
              {analysis.fileSize && <li><span>{analysis.fileSize}</span></li>}
            </ul>
          </div>
          <div className="ws-concepts">
            <div className="ws-concepts-heading"><small>Concepts in this file</small><span>{ordered.length}</span></div>
            <label className="ws-concept-search"><Search size={14} aria-hidden="true" /><input type="search" value={conceptQuery} onChange={(event) => setConceptQuery(event.target.value)} placeholder="Search concepts" aria-label="Search document concepts" /></label>
            <ol>
              {ordered.filter((c) => c.name.toLowerCase().includes(conceptQuery.trim().toLowerCase())).map((c) => { const i = ordered.indexOf(c); return <li key={c.id}><button type="button" className={c.id === selected?.id ? "on" : ""} aria-current={c.id === selected?.id ? "true" : undefined} onClick={() => setSelectedId(c.id)}><span className="ws-concept-index">{String(i + 1).padStart(2, "0")}</span>{c.name}</button></li>; })}
              {ordered.length && !ordered.some((c) => c.name.toLowerCase().includes(conceptQuery.trim().toLowerCase())) && <li className="ws-no-match">No matching concepts</li>}
            </ol>
          </div>
        </nav>}

        <main className="ws-stage" id="ws-stage" ref={stageRef} role="tabpanel" aria-labelledby={`ws-tab-${tool.id}`}>
          {isConceptMode && <div className="ws-stage-toolbar">
            <button type="button" className="ws-panel-toggle" onClick={() => setShowConcepts((v) => !v)} aria-expanded={showConcepts} aria-label={showConcepts ? "Hide concept navigation" : "Show concept navigation"}>{showConcepts ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}<span>{showConcepts ? "Hide concepts" : "Show concepts"}</span></button>
            <span className="ws-stage-context">{tool.id === "visual" ? "LEARNING CANVAS" : "CONCEPT RELATIONSHIPS"}</span>
            <button type="button" className="ws-panel-toggle" onClick={() => setShowExplanation((v) => !v)} aria-expanded={showExplanation} aria-label={showExplanation ? "Hide explanation panel" : "Show explanation panel"}>{showExplanation ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}<span>{showExplanation ? "Hide explanation" : "Show explanation"}</span></button>
          </div>}
          {(tool.id === "visual" || tool.id === "concept-map") && (
            <>
              <div className="ws-stage-head">
                <div>
                  <span className="ws-kicker">{tool.id === "visual" ? "UNDERSTAND A CONCEPT" : "EXPLORE CONNECTIONS"}</span>
                  <h2>{tool.id === "visual" ? (selected?.name || "No concepts found") : "How the concepts connect"}</h2>
                  <p>{tool.id === "visual" ? (selected?.related?.length ? `Connected to ${selected.related.length} other ${selected.related.length === 1 ? "concept" : "concepts"}. Select a node or use the concept list to explore.` : "Select a concept to explore its explanation.") : isSample ? "Explore how ideas in this sample topic relate to one another." : "Select any node to focus its explanation and related concepts."}</p>
                </div>
                {tool.id === "visual" && ordered.length > 1 && <div className="ws-stepper"><button type="button" onClick={() => step(-1)} aria-label="Previous concept"><ArrowLeft size={16} /></button><span aria-live="polite">{Math.max(0, idx + 1)} / {ordered.length}</span><button type="button" onClick={() => step(1)} aria-label="Next concept"><ArrowRight size={16} /></button></div>}
              </div>
              {ordered.length ? (tool.id === "visual" ? <VisualExplanation concept={selected} byId={byId} onSelect={setSelectedId} source={analysis.source} /> : <ConceptGraph concepts={analysis.concepts} edges={analysis.edges} selectedId={selected?.id} onSelect={setSelectedId} mode="map" minHeight={560} label="Concept map" />) : <div className="ws-empty-concepts"><Sparkles size={28}/><h3>No concepts available</h3><p>This file did not produce enough readable text to build a concept view. Try another document with selectable text.</p></div>}
            </>
          )}
          {tool.id === "summary" && <div className="ws-focused-heading"><span className="ws-kicker">YOUR DOCUMENT, MADE CLEAR</span><h2>Smart summary</h2><p>Review the big picture, key points, important terms and core concepts.</p></div>}
          {tool.id === "summary" && <SummaryTool key={analysis.documentId || analysis.id} analysis={analysis} />}
          {tool.id === "quiz" && <><div className="ws-focused-heading"><span className="ws-kicker">ACTIVE RECALL</span><h2>Quiz & practice</h2><p>Use the flashcards first, then check what you remember with a short quiz.</p></div><QuizTool key={analysis.documentId || analysis.id} analysis={analysis} /></>}
        </main>

        {isConceptMode && showExplanation && selected && <ExplainPanel key={analysis.documentId || analysis.id} concept={selected} byId={byId} onSelect={setSelectedId} source={analysis.source} />}
      </div>
    </div>
  );
}
