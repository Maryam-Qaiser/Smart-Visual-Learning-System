import React, { useId } from "react";
import { motion } from "framer-motion";
import { EASE } from "./motion.jsx";

/* Circular progress that draws itself when scrolled into view. */
export default function ProgressRing({ value, size = 56, stroke = 5, label, children }) {
  const gid = "ring" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const c = size / 2;
  const r = (size - stroke) / 2;
  return (
    <span className="ring" style={{ width: size, height: size }} role="img" aria-label={label || `${value}%`}>
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} aria-hidden="true">
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#22d3ee" />
            <stop offset="1" stopColor="#a855f7" />
          </linearGradient>
        </defs>
        <circle className="ring-track" cx={c} cy={c} r={r} strokeWidth={stroke} />
        <motion.circle
          cx={c} cy={c} r={r} strokeWidth={stroke} fill="none" stroke={`url(#${gid})`} strokeLinecap="round"
          transform={`rotate(-90 ${c} ${c})`}
          initial={{ pathLength: 0 }} whileInView={{ pathLength: Math.max(0.001, value / 100) }}
          viewport={{ once: true, amount: 0.6 }} transition={{ duration: 1.4, ease: EASE, delay: 0.1 }}
        />
      </svg>
      <span className="ring-center" aria-hidden="true">{children}</span>
    </span>
  );
}

/* Horizontal bar fill that grows from 0 to pct when in view. Renders an <em>. */
export function GrowBar({ pct, className = "", delay = 0 }) {
  return (
    <motion.em
      className={className}
      initial={{ width: 0 }} whileInView={{ width: `${pct}%` }}
      viewport={{ once: true, amount: 0.9 }} transition={{ duration: 1.1, ease: EASE, delay }}
    />
  );
}
