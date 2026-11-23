import React from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import { Item, EASE } from "./motion.jsx";

/* ---------- Card shell with cursor-following spotlight ---------- */
function BentoCard({ to, title, text, className = "", children }) {
  const onMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
  };
  return (
    <Item className={className}>
      <Link to={to} className="bento-card" onMouseMove={onMove}>
        <ArrowUpRight className="bento-arrow" size={18} aria-hidden="true" />
        <div className="bento-visual" aria-hidden="true">{children}</div>
        <h3>{title}</h3>
        <p>{text}</p>
      </Link>
    </Item>
  );
}

/* ---------- Mini visuals (decorative, aria-hidden by the card) ---------- */
const NODES = [
  { x: 64, y: 42, t: "Mutual Exclusion" },
  { x: 296, y: 42, t: "Hold & Wait" },
  { x: 64, y: 178, t: "No Preemption" },
  { x: 296, y: 178, t: "Circular Wait" },
];

function MapViz() {
  const reduce = useReducedMotion();
  return (
    <svg className="viz-map" viewBox="0 0 360 220" role="presentation">
      {NODES.map((n, i) => (
        <motion.path
          key={"l" + i} d={`M180 110 L${n.x} ${n.y}`} fill="none" stroke="#a855f7" strokeOpacity=".7" strokeWidth="1.5"
          initial={{ pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true, amount: 0.5 }}
          transition={{ duration: 0.9, ease: EASE, delay: 0.25 + i * 0.12 }}
        />
      ))}
      {!reduce && NODES.map((n, i) => (
        <circle key={"d" + i} r="3.2" fill="#22d3ee">
          <animateMotion dur="2.8s" begin={`${i * 0.7}s`} repeatCount="indefinite" path={`M180 110 L${n.x} ${n.y}`} />
        </circle>
      ))}
      {NODES.map((n, i) => (
        <g key={"n" + i}>
          <rect x={n.x - 58} y={n.y - 17} width="116" height="34" rx="10" className="viz-node" />
          <text x={n.x} y={n.y + 4} textAnchor="middle">{n.t}</text>
        </g>
      ))}
      <circle cx="180" cy="110" r="30" className="viz-core" />
      <text x="180" y="114" textAnchor="middle" className="viz-core-t">Deadlock</text>
    </svg>
  );
}

const SummaryViz = () => (
  <div className="viz-summary">
    <i style={{ width: "92%" }} /><i style={{ width: "78%" }} /><i style={{ width: "86%" }} /><i style={{ width: "54%" }} />
    <div><span>Key points</span><span>Terms</span></div>
  </div>
);

const QuizViz = () => (
  <div className="viz-quiz">
    <span><b>A</b>Mutual Exclusion</span>
    <span><b>B</b>Hold and Wait</span>
    <span className="pick"><b>C</b>No Preemption</span>
  </div>
);

const LevelsViz = () => (
  <div className="viz-levels">
    <span className="thumb" />
    <span>Beginner</span><span>Intermediate</span><span>Advanced</span>
  </div>
);

const VoiceViz = () => (
  <div className="viz-wave">
    {Array.from({ length: 34 }, (_, i) => (
      <i key={i} style={{ height: 14 + ((i * 37) % 44), animationDelay: `${(i % 9) * 0.08}s` }} />
    ))}
  </div>
);

/* ---------- The grid ---------- */
export default function Bento() {
  return (
    <div className="bento">
      <BentoCard className="b-map" to="/demo?tab=concept-map" title="Concept maps" text="See how the ideas in a document connect, then select any concept to explain it."><MapViz /></BentoCard>
      <BentoCard to="/demo?tab=summary" title="Smart summary" text="Overview, key points and important terms from your material."><SummaryViz /></BentoCard>
      <BentoCard to="/demo?tab=quiz" title="Quiz and flashcards" text="Practice with questions built from the concepts in your document."><QuizViz /></BentoCard>
      <BentoCard className="b-wide" to="/demo" title="Three explanation levels" text="Read the same concept as a beginner, intermediate or advanced learner."><LevelsViz /></BentoCard>
      <BentoCard className="b-full" to="/demo" title="Voice explanation" text="Listen to any explanation with your device’s speech voice."><VoiceViz /></BentoCard>
    </div>
  );
}
