import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence, useMotionValue, useReducedMotion, useSpring } from "framer-motion";
import { Focus, Minus, Plus, Search } from "lucide-react";

/* Interactive concept graph used by Visual Explanation (mode="focus") and Concept Map (mode="map").
   Everything drawn here comes from the `concepts` and `edges` props, so it works for any document.
   Layout: wide canvases use a radial ring; narrow canvases (< NARROW px) use a two-column grid under the core
   node so nothing overlaps or leaves the canvas. Search and zoom live in a toolbar above the canvas. */

const FONT = 13;
const NARROW = 560;
const CHAR_W = 7.4;

function wrap(label, max = 15) {
  const words = label.split(" "); const lines = []; let cur = "";
  words.forEach((w) => { if ((cur + " " + w).trim().length > max && cur) { lines.push(cur); cur = w; } else cur = (cur + " " + w).trim(); });
  if (cur) lines.push(cur);
  return lines.slice(0, 3);
}
/* maxW (optional) is a hard width limit in px; the label then wraps to fit it. */
function size(label, big, maxW) {
  const k = big ? 1.18 : 1;
  const chars = maxW ? Math.max(8, Math.floor((maxW / k - 30) / CHAR_W)) : (big ? 18 : 15);
  const lines = wrap(label, chars).map((l) => (maxW && l.length > chars + 4 ? l.slice(0, chars + 3) + "…" : l));
  const longest = Math.max(...lines.map((l) => l.length));
  const w = Math.min(maxW || 190 * k, Math.max(maxW ? 72 : 96, longest * CHAR_W + 30) * k);
  return { lines, w, h: (lines.length * 17 + 18) * k };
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
  const visible = [centerId, ...ring];
  const pos = {}; const sizes = {};
  // Grid layout for phones, and for mid-width canvases that would crowd a ring of many nodes.
  const narrow = w < NARROW || (w < 820 && ring.length > 8);
  let height = h;

  if (narrow) {
    // Core node on top, related concepts in equal columns (2 on phones, 3 on tablets) below it.
    const pad = 12; const gap = 10; const cols = w >= NARROW ? 3 : 2; const colW = (w - pad * 2 - gap * (cols - 1)) / cols;
    const core = size(byId[centerId].name, true, w - pad * 2);
    core.w = Math.max(core.w, Math.min(w - pad * 2, 150));
    sizes[centerId] = core; pos[centerId] = { x: w / 2, y: pad + core.h / 2 };
    let y = pad + core.h + 26;
    for (let i = 0; i < ring.length; i += cols) {
      const row = ring.slice(i, i + cols);
      const dims = row.map((id) => ({ ...size(byId[id].name, false, colW), w: colW }));
      const rowH = Math.max(...dims.map((d) => d.h));
      row.forEach((id, j) => {
        sizes[id] = dims[j];
        pos[id] = { x: pad + colW / 2 + (j + (cols - row.length) / 2) * (colW + gap), y: y + rowH / 2 };
      });
      y += rowH + gap;
    }
    height = Math.ceil((ring.length ? y - gap : y - 26) + pad);
  } else {
    visible.forEach((id) => { sizes[id] = size(byId[id].name, id === centerId); });
    pos[centerId] = { x: w / 2, y: h / 2 };
    const n = ring.length;
    const halfW = Math.max(0, ...ring.map((id) => sizes[id].w / 2)); const halfH = Math.max(0, ...ring.map((id) => sizes[id].h / 2));
    // Radii keep every ring node fully inside the canvas.
    const rx = Math.max(80, Math.min(Math.max(110, w / 2 - 118), w / 2 - halfW - 12));
    const ry = Math.max(80, Math.min(Math.max(100, h / 2 - 46), h / 2 - halfH - 10));
    ring.forEach((id, i) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(1, n) + (n % 2 === 0 ? Math.PI / n : 0);
      const inner = n > 6 && i % 2 === 1 ? 0.66 : 1;
      pos[id] = { x: w / 2 + Math.cos(a) * rx * inner, y: h / 2 + Math.sin(a) * ry * inner };
    });
  }
  const shown = edges.filter((e) => pos[e.a] && pos[e.b]);
  return { pos, sizes, visible, centerId, edges: shown, narrow, height };
}

export default function ConceptGraph({ concepts, edges, selectedId, onSelect, mode = "map", interactive = true, minHeight = 420, label = "Concept graph" }) {
  const canvasRef = useRef(null); const reduce = useReducedMotion();
  const canvasMin = Math.max(320, minHeight - 56); // the toolbar above the canvas takes ~56px of the requested height
  const [box, setBox] = useState({ w: 860, h: canvasMin });
  const [zoom, setZoom] = useState(1);
  const [query, setQuery] = useState("");
  useLayoutEffect(() => {
    const el = canvasRef.current; if (!el) return undefined;
    const measure = () => setBox({ w: Math.max(280, Math.round(el.clientWidth)), h: Math.max(canvasMin, Math.round(el.clientHeight)) });
    measure(); const ro = new ResizeObserver(measure); ro.observe(el); return () => ro.disconnect();
  }, [canvasMin]);

  const L = useMemo(() => layout({ concepts, edges, selectedId, mode, w: box.w, h: box.h }), [concepts, edges, selectedId, mode, box.w, box.h]);
  const byId = useMemo(() => Object.fromEntries(concepts.map((c) => [c.id, c])), [concepts]);

  // Gentle pointer-driven tilt gives the plane depth; off for reduced motion, touch screens and the narrow layout.
  const rotX = useSpring(useMotionValue(0), { stiffness: 90, damping: 18 });
  const rotY = useSpring(useMotionValue(0), { stiffness: 90, damping: 18 });
  const tilt = (e) => { if (reduce || L.narrow || e.pointerType === "touch") return; const r = e.currentTarget.getBoundingClientRect(); rotY.set(((e.clientX - r.left) / r.width - 0.5) * 7); rotX.set(-((e.clientY - r.top) / r.height - 0.5) * 5); };
  const flat = () => { rotX.set(0); rotY.set(0); };

  const active = L.centerId;
  const matches = useMemo(() => concepts.filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase())), [concepts, query]);
  // Narrow: zoom scales the drawing and the canvas scrolls sideways (native touch panning). Wide: zoom changes the viewBox.
  const svgW = L.narrow ? Math.round(box.w * zoom) : box.w;
  const svgH = L.narrow ? Math.round(L.height * zoom) : box.h;
  const viewW = box.w / zoom; const viewH = box.h / zoom;
  const viewBox = L.narrow ? `0 0 ${box.w} ${L.height}` : `${(box.w - viewW) / 2} ${(box.h - viewH) / 2} ${viewW} ${viewH}`;
  const sel = (id) => interactive && onSelect && onSelect(id);
  const key = (e, id) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); sel(id); } };
  const pathOf = (a, b) => `M${L.pos[a].x} ${L.pos[a].y} L${L.pos[b].x} ${L.pos[b].y}`;

  return (
    <div className={`cg${L.narrow ? " is-narrow" : ""}`} style={L.narrow ? undefined : { minHeight }}>
      <div className="cg-controls">
        <label className="cg-search"><Search size={14} aria-hidden="true"/><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a concept" aria-label="Find a concept in the map" /></label>
        {query && <div className="cg-matches" role="listbox" aria-label="Matching concepts">{matches.slice(0, 5).map((c) => <button type="button" role="option" aria-selected={selectedId === c.id} key={c.id} onClick={() => { sel(c.id); setQuery(""); }}>{c.name}</button>)}{matches.length === 0 && <span>No matches</span>}</div>}
        <div className="cg-zoom" aria-label="Map view controls"><button type="button" onClick={() => setZoom((v) => Math.max(.75, +(v - .1).toFixed(2)))} aria-label="Zoom out" disabled={zoom <= .75}><Minus size={14}/></button><span>{Math.round(zoom * 100)}%</span><button type="button" onClick={() => setZoom((v) => Math.min(1.5, +(v + .1).toFixed(2)))} aria-label="Zoom in" disabled={zoom >= 1.5}><Plus size={14}/></button><button type="button" onClick={() => setZoom(1)} aria-label="Fit map to screen"><Focus size={14}/></button></div>
      </div>
      <div className={`cg-canvas${L.narrow ? " is-scroll" : ""}`} ref={canvasRef} onPointerMove={tilt} onPointerLeave={flat} style={L.narrow ? { height: svgH + 12 } : { minHeight: canvasMin }}>
        <motion.div className={`cg-plane${L.narrow ? " is-flat" : ""}`} style={L.narrow ? { width: svgW, height: svgH } : { rotateX: rotX, rotateY: rotY, transformPerspective: 1200 }}>
          <svg width={svgW} height={svgH} viewBox={viewBox} role="group" aria-label={label}>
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
                const c = byId[id]; const isCenter = id === active; const s = L.sizes[id];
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
    </div>
  );
}
