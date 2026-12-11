import React, { useEffect, useRef } from "react";
import { BrainCircuit, Network, Sparkles } from "lucide-react";

const PAGE_LINES = ["82%", "68%", "91%", "57%"];

/* Ambient particles, positioned in % of the stage. Each one drifts and twinkles on its own clock.
   x/y: position · s: size (px) · d: drift seconds · o: delay · dx/dy: drift distance (px)
   star: four-point sparkle · v: violet tint · front: draws above the book · extra: hidden on small screens */
const PARTICLES = [
  { x: 10, y: 22, s: 3, d: 9.5, o: -1, dx: 9, dy: -15 },
  { x: 20, y: 11, s: 2, d: 11.5, o: -4, dx: -7, dy: 12, v: 1 },
  { x: 33, y: 7, s: 3, d: 8.2, o: -2, dx: 8, dy: 11, star: 1 },
  { x: 47, y: 16, s: 2, d: 12.5, o: -6, dx: -10, dy: -9 },
  { x: 62, y: 9, s: 2.5, d: 10, o: -3, dx: 9, dy: 13, v: 1, star: 1 },
  { x: 78, y: 17, s: 3, d: 13, o: -7, dx: -8, dy: -12 },
  { x: 90, y: 30, s: 2, d: 9, o: -5, dx: -12, dy: 10, v: 1 },
  { x: 6, y: 52, s: 2, d: 10.5, o: -8, dx: 10, dy: -11 },
  { x: 93, y: 62, s: 3, d: 12, o: -2.5, dx: -9, dy: -14, star: 1 },
  { x: 16, y: 78, s: 2.5, d: 9.8, o: -6.5, dx: 11, dy: -10, v: 1, front: 1 },
  { x: 84, y: 83, s: 2, d: 11, o: -4.5, dx: -10, dy: -8, front: 1 },
  { x: 52, y: 90, s: 2, d: 8.6, o: -1.5, dx: 9, dy: -13, front: 1 },
  { x: 27, y: 36, s: 2, d: 14, o: -9, dx: 8, dy: 10, extra: 1 },
  { x: 71, y: 41, s: 2, d: 10.2, o: -3.5, dx: -7, dy: -10, v: 1, extra: 1 },
  { x: 39, y: 70, s: 3, d: 12.8, o: -7.5, dx: 10, dy: -9, star: 1, extra: 1, front: 1 },
  { x: 66, y: 72, s: 2, d: 9.3, o: -5.5, dx: -8, dy: -12, extra: 1, front: 1 },
  { x: 4, y: 33, s: 2.5, d: 11.8, o: -10, dx: 9, dy: 9, v: 1, star: 1, extra: 1 },
  { x: 97, y: 46, s: 2, d: 13.5, o: -1.2, dx: -9, dy: 11, extra: 1 },
];

/* Light motes rising off the pages. x/y: start point on the page plane (%) · e*: where they end up (px, ez = height). */
const EMITTERS = [
  { x: 20, y: 38, ex: -10, ey: -8, ez: 78, d: 4.8, o: -0.4 },
  { x: 34, y: 62, ex: -4, ey: 6, ez: 92, d: 5.6, o: -2.1, v: 1 },
  { x: 44, y: 28, ex: 2, ey: -10, ez: 84, d: 4.4, o: -3.3 },
  { x: 54, y: 52, ex: 5, ey: 4, ez: 100, d: 6.1, o: -1.2, v: 1 },
  { x: 63, y: 34, ex: 10, ey: -6, ez: 80, d: 5.0, o: -4.4 },
  { x: 74, y: 66, ex: 8, ey: 8, ez: 88, d: 5.9, o: -2.8, v: 1 },
  { x: 82, y: 44, ex: 12, ey: -4, ez: 72, d: 4.6, o: -0.9 },
  { x: 28, y: 48, ex: -8, ey: 2, ez: 68, d: 6.4, o: -5.2, v: 1 },
  { x: 50, y: 70, ex: 0, ey: 10, ez: 96, d: 5.3, o: -3.7 },
  { x: 58, y: 22, ex: 4, ey: -12, ez: 76, d: 6.8, o: -1.9, v: 1 },
];

/* Page-turn leaves. Each one runs on its own clock so turns are occasional and never in sync. */
const LEAVES = [
  { dur: 11, delay: -2.5, lift: 1 },
  { dur: 14.5, delay: -9, lift: 2 },
  { dur: 18, delay: -15, lift: 3 },
];

const CUBES = [
  { n: 1, left: "13%", top: "63%", c: 13, spin: 14, float: 8.5, o: -2 },
  { n: 2, right: "11%", top: "53%", c: 10, spin: 18, float: 7.2, o: -5 },
  { n: 3, left: "69%", top: "9%", c: 9, spin: 21, float: 9.6, o: -7 },
];

const GLINTS = [
  { left: "29%", top: "27%", d: 8.5, o: -3 },
  { left: "73%", top: "38%", d: 11, o: -6.5 },
  { left: "53%", top: "14%", d: 9.5, o: -1 },
];

function PageContent({ prefix }) {
  return <>
    <span className="svls-book-page-heading" />
    <span className="svls-book-page-lines">
      {PAGE_LINES.map((width, index) => <i key={`${prefix}-${index}`} style={{ "--line-width": width }} />)}
    </span>
    <span className="svls-book-page-mark" />
  </>;
}

function Page({ side }) {
  return <div className={`svls-book-page svls-book-page-${side}`}>
    <PageContent prefix={side} />
  </div>;
}

function Leaf({ dur, delay, lift }) {
  return <span className="svls-book-leaf" style={{ "--dur": `${dur}s`, "--delay": `${delay}s`, "--lift": `${lift}px` }}>
    <span className="svls-book-leaf-face svls-book-leaf-front"><PageContent prefix={`lf${lift}`} /></span>
    <span className="svls-book-leaf-face svls-book-leaf-back"><PageContent prefix={`lb${lift}`} /></span>
  </span>;
}

function Particle({ p }) {
  const cls = ["svls-book-particle", p.star && "is-star", p.v && "is-violet", p.extra && "is-extra"].filter(Boolean).join(" ");
  return <span className={cls} style={{ left: `${p.x}%`, top: `${p.y}%`, "--s": `${p.s}px`, "--d": `${p.d}s`, "--o": `${p.o}s`, "--dx": `${p.dx}px`, "--dy": `${p.dy}px` }} />;
}

/* A back copy of each ring passes behind the book and a front copy (lower half only) passes in front of it. */
function Ring({ n, front }) {
  return <span className={`svls-book-ring svls-book-ring-${n} ${front ? "is-front" : "is-back"}`} aria-hidden="true">
    <i className="arc" />
    <b className="orb" />
  </span>;
}

export default function HolographicBook() {
  const stageRef = useRef(null);

  /* Mouse-following parallax. The dashboard hero already tracks the pointer for a light stage shift;
     this adds eased depth: layers move at different rates and the book itself leans toward the cursor. */
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof window === "undefined") return undefined;
    const hero = stage.closest(".svls-welcome") || stage.parentElement;
    const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const far = stage.querySelector(".svls-book-layer-far");
    const near = stage.querySelector(".svls-book-layer-near");
    const mids = stage.querySelectorAll(".svls-book-layer-mid, .svls-book-layer-front");
    const rig = stage.querySelector(".svls-book-rig");
    if (!hero || !rig) return undefined;

    const target = { x: 0, y: 0 };
    const current = { x: 0, y: 0 };
    let frame = 0;

    const paint = () => {
      const { x, y } = current;
      if (far) far.style.translate = `${(-x * 8).toFixed(2)}px ${(-y * 5).toFixed(2)}px`;
      mids.forEach((layer) => { layer.style.translate = `${(x * 4).toFixed(2)}px ${(y * 3).toFixed(2)}px`; });
      if (near) near.style.translate = `${(x * 14).toFixed(2)}px ${(y * 9).toFixed(2)}px`;
      rig.style.transform = `translate(-50%, -50%) translate3d(${(x * 10).toFixed(2)}px, ${(y * 6).toFixed(2)}px, 0) rotateX(${(-y * 7).toFixed(2)}deg) rotateY(${(x * 13).toFixed(2)}deg)`;
    };
    const clear = () => {
      if (far) far.style.translate = "";
      if (near) near.style.translate = "";
      mids.forEach((layer) => { layer.style.translate = ""; });
      rig.style.transform = "";
    };
    const tick = () => {
      current.x += (target.x - current.x) * 0.075;
      current.y += (target.y - current.y) * 0.075;
      if (Math.abs(target.x - current.x) < 0.002 && Math.abs(target.y - current.y) < 0.002) {
        current.x = target.x; current.y = target.y; frame = 0;
        if (!target.x && !target.y) clear(); else paint();
        return;
      }
      paint();
      frame = requestAnimationFrame(tick);
    };
    const start = () => { if (!frame) frame = requestAnimationFrame(tick); };

    const onMove = (event) => {
      if (event.pointerType === "touch" || media?.matches || stage.classList.contains("is-paused")) return;
      const rect = hero.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      target.x = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width - 0.5) * 2));
      target.y = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height - 0.5) * 2));
      start();
    };
    const onLeave = () => { target.x = 0; target.y = 0; start(); };

    hero.addEventListener("pointermove", onMove);
    hero.addEventListener("pointerleave", onLeave);
    return () => {
      hero.removeEventListener("pointermove", onMove);
      hero.removeEventListener("pointerleave", onLeave);
      if (frame) cancelAnimationFrame(frame);
      clear();
    };
  }, []);

  /* Pause every animation while the hero is off screen or the tab is hidden, so it costs nothing then. */
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof document === "undefined") return undefined;
    let inView = true;
    let tabVisible = !document.hidden;
    const update = () => stage.classList.toggle("is-paused", !(inView && tabVisible));
    const onVisibility = () => { tabVisible = !document.hidden; update(); };
    document.addEventListener("visibilitychange", onVisibility);
    let observer;
    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; update(); }, { threshold: 0.01 });
      observer.observe(stage);
    }
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      observer?.disconnect();
    };
  }, []);

  return <div className="svls-book-stage" ref={stageRef}>
    {/* Far layer: ambient light and slow particles behind the book */}
    <div className="svls-book-layer svls-book-layer-far">
      <span className="svls-book-aura" />
      <span className="svls-book-floor" />
      <span className="svls-book-shadow" />
      {PARTICLES.filter((p) => !p.front).map((p, i) => <Particle key={`pb-${i}`} p={p} />)}
    </div>

    {/* Mid layer: rear half of the orbit rings and the light beam */}
    <div className="svls-book-layer svls-book-layer-mid">
      <Ring n={3} />
      <Ring n={2} />
      <Ring n={1} />
      <span className="svls-book-beam" />
      <span className="svls-book-beam svls-book-beam-core" />
    </div>

    {/* The book: float → sway → pitch are three separate clocks so the motion never repeats in lockstep */}
    <div className="svls-book-rig">
      <div className="svls-book-float">
        <div className="svls-book-sway">
          <div className="svls-book-model">
            <span className="svls-book-cover">
              <i className="svls-book-edge svls-book-edge-cyan" />
              <i className="svls-book-edge svls-book-edge-violet" />
            </span>
            <div className="svls-book-half svls-book-half-left">
              <span className="svls-book-page-stack" />
              <Page side="left" />
            </div>
            <div className="svls-book-half svls-book-half-right">
              <span className="svls-book-page-stack" />
              <Page side="right" />
              {LEAVES.map((leaf) => <Leaf key={leaf.lift} {...leaf} />)}
            </div>
            <span className="svls-book-spine" />
            <span className="svls-book-page-glow" />
            <span className="svls-book-core" />
            {EMITTERS.map((e, i) => <span key={`em-${i}`} className={`svls-book-emit${e.v ? " is-violet" : ""}`} style={{ left: `${e.x}%`, top: `${e.y}%`, "--ex": `${e.ex}px`, "--ey": `${e.ey}px`, "--ez": `${e.ez}px`, "--d": `${e.d}s`, "--o": `${e.o}s` }} />)}
          </div>
        </div>
      </div>
    </div>

    {/* Front layer: the near half of each ring crosses in front of the book */}
    <div className="svls-book-layer svls-book-layer-front">
      <Ring n={3} front />
      <Ring n={2} front />
      <Ring n={1} front />
    </div>

    {/* Near layer: symbols, cubes, glints and foreground particles */}
    <div className="svls-book-layer svls-book-layer-near">
      {PARTICLES.filter((p) => p.front).map((p, i) => <Particle key={`pf-${i}`} p={p} />)}
      {CUBES.map(({ n, c, spin, float, o, left, right, top }) => <span key={n} className={`svls-book-cube svls-book-cube-${n}`} style={{ left, right, top, "--c": `${c}px`, "--spin": `${spin}s`, "--float": `${float}s`, "--o": `${o}s` }}>
        <b><i /><i /><i /><i /><i /><i /></b>
      </span>)}
      {GLINTS.map((g, i) => <span key={`gl-${i}`} className="svls-book-glint" style={{ left: g.left, top: g.top, "--d": `${g.d}s`, "--o": `${g.o}s` }} />)}
      <span className="svls-book-symbol book-symbol-network"><Network size={17} /></span>
      <span className="svls-book-symbol book-symbol-brain"><BrainCircuit size={16} /></span>
      <span className="svls-book-symbol book-symbol-star"><Sparkles size={15} /></span>
    </div>
  </div>;
}
