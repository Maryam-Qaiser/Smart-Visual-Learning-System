import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence, useMotionValue, useReducedMotion, useSpring } from "framer-motion";
import { Focus, Minus, Plus, Search } from "lucide-react";

/* Interactive concept graph used by Visual Explanation (mode="focus") and Concept Map (mode="map").
   Everything drawn here comes from the `concepts` and `edges` props, so it works for any document. */

const FONT = 13;
function wrap(label, max = 15) {
  const words = label.split(" "); const lines = []; let cur = "";
  words.forEach((w) => { if ((cur + " " + w).trim().length > max && cur) { lines.push(cur); cur = w; } else cur = (cur + " " + w).trim(); });
  if (cur) lines.push(cur);
  return lines.slice(0, 3);
}
function size(label, big) {
  const lines = wrap(label, big ? 18 : 15); const longest = Math.max(...lines.map((l) => l.length));
  const k = big ? 1.18 : 1;
  return { lines, w: Math.min(190, Math.max(96, longest * 7.4 + 30)) * k, h: (lines.length * 17 + 18) * k };
}

function layout({ concepts, edges, selectedId, mode, w, h }) {
  const byId = Object.fromEntries(concepts.map((c) => [c.id, c]));
  const centerId = byId[selectedId] ? selectedId : [...concepts].sort((a, b) => b.importance - a.importance)[0].id;
  let ring = mode === "focus" ? (byId[centerId].related || []).filter((id) => byId[id]).slice(0, 7) : concepts.filter((c) => c.id !== centerId).sort((a, b) => b.importance - a.importance).slice(0, 14).map((c) => c.id);
  if (mode === "map") { // order the ring so linked concepts sit next to each other
    const left = new Set(ring); const ordered = []; let cur = (byId[centerId].related || []).find((id) => left.has(id)) || ring[0];
    while (cur) { ordered.push(cur); left.delete(cur); cur = (byId[cur].related || []).find((id) => left.has(id)) || [...left][0]; }
    ring = ordered;
  }
  const pos = { [centerId]: { x: w / 2, y: h / 2 } };
  const n = ring.length; const narrow = w < 560;
  const rx = Math.max(110, w / 2 - (narrow ? 62 : 118)); const ry = Math.max(100, h / 2 - 46);
  ring.forEach((id, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(1, n) + (n % 2 === 0 ? Math.PI / n : 0);
    const inner = n > 6 && i % 2 === 1 ? 0.66 : 1;
    pos[id] = { x: w / 2 + Math.cos(a) * rx * inner, y: h / 2 + Math.sin(a) * ry * inner };
  });
  const visible = [centerId, ...ring];
  const shown = edges.filter((e) => pos[e.a] && pos[e.b]);
  return { pos, visible, centerId, edges: shown };
}

export default function ConceptGraph({ concepts, edges, selectedId, onSelect, mode = "map", interactive = true, minHeight = 420, label = "Concept graph" }) {
  const wrapRef = useRef(null); const reduce = useReducedMotion();
  const [box, setBox] = useState({ w: 860, h: minHeight });
  const [zoom, setZoom] = useState(1);
  const [query, setQuery] = useState("");
  useEffect(() => {
    const el = wrapRef.current; if (!el) return undefined;
    const measure = () => setBox({ w: Math.max(280, Math.round(el.clientWidth)), h: Math.max(minHeight, Math.round(el.clientHeight)) });
    measure(); const ro = new ResizeObserver(measure); ro.observe(el); return () => ro.disconnect();
  }, [minHeight]);

  const L = useMemo(() => layout({ concepts, edges, selectedId, mode, w: box.w, h: box.h }), [concepts, edges, selectedId, mode, box.w, box.h]);
  const byId = useMemo(() => Object.fromEntries(concepts.map((c) => [c.id, c])), [concepts]);

  // Gentle pointer-driven tilt gives the plane depth; it is off for reduced motion and touch screens.
  const rotX = useSpring(useMotionValue(0), { stiffness: 90, damping: 18 });
  const rotY = useSpring(useMotionValue(0), { stiffness: 90, damping: 18 });
  const tilt = (e) => { if (reduce || e.pointerType === "touch") return; const r = e.currentTarget.getBoundingClientRect(); rotY.set(((e.clientX - r.left) / r.width - 0.5) * 7); rotX.set(-((e.clientY - r.top) / r.height - 0.5) * 5); };
  const flat = () => { rotX.set(0); rotY.set(0); };

  const active = L.centerId;
  const matches = useMemo(() => concepts.filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase())), [concepts, query]);
  const viewW = box.w / zoom; const viewH = box.h / zoom;
  const sel = (id) => interactive && onSelect && onSelect(id);
  const key = (e, id) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); sel(id); } };
  const pathOf = (a, b) => `M${L.pos[a].x} ${L.pos[a].y} L${L.pos[b].x} ${L.pos[b].y}`;

  return (
    <div className="cg" ref={wrapRef} onPointerMove={tilt} onPointerLeave={flat} style={{ minHeight }}>
      <div className="cg-controls">
        <label className="cg-search"><Search size={14} aria-hidden="true"/><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a concept" aria-label="Find a concept in the map" /></label>
        {query && <div className="cg-matches" role="listbox" aria-label="Matching concepts">{matches.slice(0, 5).map((c) => <button type="button" role="option" aria-selected={selectedId === c.id} key={c.id} onClick={() => { sel(c.id); setQuery(""); }}>{c.name}</button>)}{matches.length === 0 && <span>No matches</span>}</div>}
        <div className="cg-zoom" aria-label="Map view controls"><button type="button" onClick={() => setZoom((v) => Math.max(.75, +(v - .1).toFixed(2)))} aria-label="Zoom out" disabled={zoom <= .75}><Minus size={14}/></button><span>{Math.round(zoom * 100)}%</span><button type="button" onClick={() => setZoom((v) => Math.min(1.5, +(v + .1).toFixed(2)))} aria-label="Zoom in" disabled={zoom >= 1.5}><Plus size={14}/></button><button type="button" onClick={() => setZoom(1)} aria-label="Fit map to screen"><Focus size={14}/></button></div>
      </div>
      <motion.div className="cg-plane" style={{ rotateX: rotX, rotateY: rotY, transformPerspective: 1200 }}>
        <svg width={box.w} height={box.h} viewBox={`${(box.w-viewW)/2} ${(box.h-viewH)/2} ${viewW} ${viewH}`} role="group" aria-label={label}>
          <defs>
            <linearGradient id="cg-edge" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#22d3ee" /><stop offset="1" stopColor="#a855f7" /></linearGradient>
            <radialGradient id="cg-core" cx="50%" cy="40%" r="70%"><stop offset="0" stopColor="#3b2a63" /><stop offset="1" stopColor="#1a1130" /></radialGradient>
          </defs>
          {L.edges.map((e) => {
            const on = e.a === active || e.b === active;
            return (
              <g key={e.a + e.b}>
                <motion.line className={`cg-edge${on ? " on" : ""}`} initial={false} animate={{ x1: L.pos[e.a].x, y1: L.pos[e.a].y, x2: L.pos[e.b].x, y2: L.pos[e.b].y }} transition={{ duration: reduce ? 0 : 0.55, ease: [0.16, 1, 0.3, 1] }} />
                {on && !reduce && <circle key={e.a + e.b + active} r="3.6" className="cg-pulse"><animateMotion dur="2.4s" repeatCount="indefinite" path={e.a === active ? pathOf(e.a, e.b) : pathOf(e.b, e.a)} /></circle>}
              </g>
            );
          })}
          <AnimatePresence>
            {L.visible.map((id) => {
              const c = byId[id]; const isCenter = id === active; const s = size(c.name, isCenter);
              const selected = id === selectedId;
              return (
                <motion.g key={id} className={`cg-node${isCenter ? " is-core" : ""}${selected ? " is-selected" : ""}${interactive ? " clickable" : ""}`}
                  initial={reduce ? false : { opacity: 0, scale: 0.7, x: L.pos[id].x, y: L.pos[id].y }}
                  animate={{ opacity: 1, scale: 1, x: L.pos[id].x, y: L.pos[id].y }}
                  exit={{ opacity: 0, scale: 0.7, transition: { duration: reduce ? 0 : 0.2 } }}
                  transition={{ type: "spring", stiffness: 140, damping: 20, mass: 0.9 }}
                  role={interactive ? "button" : undefined} tabIndex={interactive ? 0 : undefined} aria-pressed={interactive ? selected : undefined} aria-label={interactive ? `${c.name}. Select to explain.` : undefined}
                  onClick={() => sel(id)} onKeyDown={(e) => key(e, id)}>
                  <rect x={-s.w / 2} y={-s.h / 2} width={s.w} height={s.h} rx={isCenter ? 18 : 12} fill={isCenter ? "url(#cg-core)" : undefined} />
                  <text textAnchor="middle" fontSize={isCenter ? FONT + 1 : FONT} y={-((s.lines.length - 1) * 17) / 2 + 4.5}>
                    {s.lines.map((ln, i) => <tspan key={i} x="0" dy={i ? 17 : 0}>{ln}</tspan>)}
                  </text>
                </motion.g>
              );
            })}
          </AnimatePresence>
        </svg>
      </motion.div>
    </div>
  );
}
