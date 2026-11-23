import React, { useEffect, useMemo, useState } from "react";
import { ArrowRight, Focus, Minus, Pause, Play, Plus, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { deriveVisualization } from "../../lib/visualizationEngine.js";

function circlePoints(count) {
  return Array.from({ length: count }, (_, index) => {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / count;
    return { x: 50 + Math.cos(angle) * 33, y: 50 + Math.sin(angle) * 33 };
  });
}

function Diagram({ model, concept, activeStep, setStep, zoom, related, onSelect }) {
  const nodes = model.nodes;
  if (!model.evidence.length) return <div className="ve-no-evidence"><b>No suitable visual could be built</b><p>This document did not provide enough readable text for a grounded diagram. Try another file with selectable text.</p></div>;

  if (model.type === "cycle") {
    const points = circlePoints(nodes.length);
    return <div className="ve-cycle" style={{ "--ve-zoom": zoom }}>
      <svg className="ve-cycle-lines" viewBox="0 0 100 100" role="img" aria-label="Cycle diagram linking extracted source passages">
        <defs><marker id="ve-cycle-arrow" markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto"><path d="M0,0 L5,2.5 L0,5 z" fill="rgba(103,232,249,.72)" /></marker></defs>
        {points.map((point, index) => { const next = points[(index + 1) % points.length]; return <line key={nodes[index].id} x1={point.x} y1={point.y} x2={next.x} y2={next.y} markerEnd="url(#ve-cycle-arrow)" className={activeStep === index ? "active" : ""} />; })}
      </svg>
      {nodes.map((node, index) => <button type="button" key={node.id} className={`ve-node ve-cycle-node${activeStep === index ? " active" : ""}`} style={{ left: `${points[index].x}%`, top: `${points[index].y}%` }} aria-current={activeStep === index ? "step" : undefined} onClick={() => setStep(index)}><small>{node.title}</small><span>{node.text}</span></button>)}
      <div className="ve-cycle-center"><b>{concept.name}</b><small>cycle named in source</small></div>
    </div>;
  }

  if (model.type === "flow") return <div className="ve-flow" style={{ "--ve-zoom": zoom }} aria-label="Document sequence diagram">
    {nodes.map((node, index) => <React.Fragment key={node.id}><button type="button" className={`ve-node ve-flow-node${activeStep === index ? " active" : ""}`} aria-current={activeStep === index ? "step" : undefined} onClick={() => setStep(index)}><small>{node.title}</small><span>{node.text}</span></button>{index < nodes.length - 1 && <ArrowRight className="ve-flow-arrow" aria-hidden="true" />}</React.Fragment>)}
  </div>;

  if (model.type === "comparison") return <div className="ve-comparison" style={{ "--ve-zoom": zoom }} aria-label="Source comparison diagram">
    {nodes.map((node, index) => <button type="button" key={node.id} className={`ve-node ve-compare-node${activeStep === index ? " active" : ""}`} aria-current={activeStep === index ? "step" : undefined} onClick={() => setStep(index)}><small>{node.title}</small><span>{node.text}</span></button>)}
  </div>;

  if (model.type === "structure") return <div className="ve-structure" style={{ "--ve-zoom": zoom }} aria-label="Source-named structure diagram">
    <div className="ve-structure-root"><small>CONCEPT</small><b>{concept.name}</b></div>
    <div className="ve-structure-branch" aria-hidden="true" />
    <div className="ve-structure-parts">{nodes.map((node, index) => <button type="button" key={node.id} className={`ve-node ve-part-node${activeStep === index ? " active" : ""}`} aria-current={activeStep === index ? "step" : undefined} onClick={() => setStep(index)}><small>{node.title}</small><span>{node.text}</span></button>)}</div>
  </div>;

  return <div className="ve-evidence-view" style={{ "--ve-zoom": zoom }} aria-label="Extracted concept and evidence">
    <div className="ve-evidence-root"><small>SELECTED CONCEPT</small><b>{concept.name}</b></div>
    <div className="ve-evidence-cards">{nodes.map((node, index) => <button type="button" key={node.id} className={`ve-node ve-evidence-node${activeStep === index ? " active" : ""}`} aria-current={activeStep === index ? "step" : undefined} onClick={() => setStep(index)}><small>{node.title}</small><span>{node.text}</span></button>)}</div>
    {related.length > 0 && <div className="ve-evidence-related"><small>FOUND IN THE SAME SOURCE SENTENCES</small><div>{related.map((item) => <button type="button" key={item.id} onClick={() => onSelect(item.id)}>{item.name}</button>)}</div></div>}
  </div>;
}

/* Chooses a visual only when the document contains the language needed to support it. */
export default function VisualExplanation({ concept, byId, onSelect, source = "document" }) {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [zoom, setZoom] = useState(1);
  const related = useMemo(() => (concept?.related || []).map((id) => byId[id]).filter(Boolean), [concept, byId]);
  const model = useMemo(() => deriveVisualization(concept, byId), [concept, byId]);
  const steps = model?.nodes || [];

  useEffect(() => { setStep(0); setPlaying(false); setZoom(1); }, [concept?.id]);
  useEffect(() => {
    if (!playing || steps.length < 2) return undefined;
    const timer = window.setInterval(() => {
      if (step >= steps.length - 1) setPlaying(false);
      else { setStep(step + 1); if (step + 1 === steps.length - 1) setPlaying(false); }
    }, 3600);
    return () => window.clearInterval(timer);
  }, [playing, step, steps.length]);
  if (!concept || !model) return null;
  const move = (delta) => { setPlaying(false); setStep((current) => Math.max(0, Math.min(steps.length - 1, current + delta))); };
  const reset = () => { setPlaying(false); setStep(0); setZoom(1); };
  const sourceLabel = source === "sample" ? "SAMPLE SOURCE TEXT" : "FROM YOUR DOCUMENT";

  return (
    <section className="ve" aria-label={`Visual explanation of ${concept.name}`}>
      <header className="ve-engine-head">
        <div><span className="ve-type">{model.type === "evidence" ? "EVIDENCE VIEW" : `${model.type.toUpperCase()} DIAGRAM`}</span><h3>{model.title}</h3><p>{model.description}</p></div>
        <div className="ve-zoom" role="group" aria-label="Diagram zoom controls"><button type="button" onClick={() => setZoom((value) => Math.max(.8, +(value - .1).toFixed(2)))} disabled={zoom <= .8} aria-label="Zoom out diagram"><Minus size={15} /></button><span>{Math.round(zoom * 100)}%</span><button type="button" onClick={() => setZoom((value) => Math.min(1.25, +(value + .1).toFixed(2)))} disabled={zoom >= 1.25} aria-label="Zoom in diagram"><Plus size={15} /></button><button type="button" onClick={reset} aria-label="Fit diagram and restart"><Focus size={15} /></button></div>
      </header>
      <div className={`ve-visual ve-stage-${model.type}`} aria-live="polite">
        <div className="ve-stage-meta"><span>{sourceLabel}</span><span>{steps.length ? `PASSAGE ${step + 1} OF ${steps.length}` : "NO SOURCE PASSAGES"}</span></div>
        <Diagram model={model} concept={concept} activeStep={step} setStep={setStep} zoom={zoom} related={related} onSelect={onSelect} />
        {steps.length > 0 && <div className="ve-progress" role="progressbar" aria-label="Visual explanation progress" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={step + 1}><span style={{ width: `${((step + 1) / steps.length) * 100}%` }} /></div>}
      </div>
      {steps.length > 0 && <div className="ve-controls" aria-label="Diagram playback controls">
        <button type="button" onClick={reset} aria-label="Replay visual explanation"><RotateCcw size={16} /></button>
        <button type="button" onClick={() => move(-1)} disabled={step === 0} aria-label="Previous diagram step"><SkipBack size={16} /></button>
        <button type="button" className="ve-play" onClick={() => setPlaying((value) => !value)} aria-label={playing ? "Pause diagram" : "Play diagram"}>{playing ? <Pause size={16} /> : <Play size={16} />}{playing ? "Pause" : "Play"}</button>
        <button type="button" onClick={() => move(1)} disabled={step >= steps.length - 1} aria-label="Next diagram step"><SkipForward size={16} /></button>
        <span>{step + 1} / {steps.length}</span>
      </div>}
      <p className="ve-note">Visual structure is selected from explicit wording in the source. Text and labels are extracted; no facts are added.</p>
    </section>
  );
}
