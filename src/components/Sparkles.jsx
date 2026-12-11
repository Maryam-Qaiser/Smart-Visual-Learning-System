import React, { useEffect, useRef } from "react";

// Quiet ambient particles add depth without competing with the learning content.
const COLORS = ["#d8cde7", "#91c3bf", "#b8a4d1", "#c7d9d4"];

function star(ctx, x, y, r) {
  const k = r * 0.22;
  ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x + k, y - k, x + r, y);
  ctx.quadraticCurveTo(x + k, y + k, x, y + r); ctx.quadraticCurveTo(x - k, y + k, x - r, y);
  ctx.quadraticCurveTo(x - k, y - k, x, y - r); ctx.fill();
}

export default function Sparkles() {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, raf = 0, parts = [];
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const build = () => {
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      canvas.style.width = w + "px"; canvas.style.height = h + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round(Math.min(42, (w * h) / 36000));
      parts = Array.from({ length: n }, (_, i) => ({
        x: Math.random() * w, y: Math.random() * h,
        r: i % 12 === 0 ? 2.5 + Math.random() * 2 : 0.7 + Math.random() * 0.8,
        star: i % 12 === 0,
        c: COLORS[(Math.random() * COLORS.length) | 0],
        sp: 0.5 + Math.random() * 1.6, ph: Math.random() * 6.28,
        dy: 0.02 + Math.random() * 0.06,
      }));
    };

    const draw = (t) => {
      raf = 0;
      if (document.hidden) return;
      ctx.clearRect(0, 0, w, h);
      for (const p of parts) {
        const a = reduce ? 0.18 : 0.06 + 0.28 * Math.pow(0.5 + 0.5 * Math.sin(t * 0.001 * p.sp + p.ph), 4);
        ctx.globalAlpha = a; ctx.fillStyle = p.c;
        ctx.shadowColor = p.c; ctx.shadowBlur = p.star ? 4 : 2;
        if (p.star) star(ctx, p.x, p.y, p.r * (0.7 + 0.3 * a));
        else { ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill(); }
        if (!reduce) { p.y += p.dy; if (p.y > h + 10) { p.y = -10; p.x = Math.random() * w; } }
      }
      ctx.globalAlpha = 1;
      if (!reduce && !document.hidden) raf = requestAnimationFrame(draw);
    };

    const start = () => { if (!reduce && !document.hidden && !raf) raf = requestAnimationFrame(draw); };
    const onVisibility = () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else if (reduce) draw(0); else start(); };
    const onResize = () => { build(); if (reduce) draw(0); };
    build();
    if (reduce) draw(0); else start();
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", onResize); document.removeEventListener("visibilitychange", onVisibility); };
  }, []);
  return <canvas ref={ref} className="glitter-layer" aria-hidden="true" />;
}
