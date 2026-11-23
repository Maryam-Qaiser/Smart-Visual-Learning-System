import * as THREE from "three";

/* Animated 3D diagrams, one per page. Each builder adds objects to `rig`
   and returns tick(t) -> called every frame with time in seconds. */

const basic = (c, o = 1) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, side: THREE.DoubleSide });
const glow = (c, e = 0.35) => new THREE.MeshStandardMaterial({ color: c, metalness: 0.5, roughness: 0.25, emissive: c, emissiveIntensity: e });
const darkCore = () => new THREE.MeshPhysicalMaterial({ color: 0x302044, metalness: 0.42, roughness: 0.22, clearcoat: 1, emissive: 0xa855f7, emissiveIntensity: 0.22 });
const mix = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), k);
const card = (w, h, c, e = 0.3) => new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.05), glow(c, e));
const ring = (r, c, o, tube = 0.01) => new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, 160), basic(c, o));
const orb = (r, c) => new THREE.Mesh(new THREE.SphereGeometry(r, 20, 20), basic(c, 1));
const stars = (n, rMin, rMax) => {
  const p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = rMin + Math.random() * (rMax - rMin), th = Math.random() * 6.283, ph = Math.acos(2 * Math.random() - 1);
    p[i * 3] = r * Math.sin(ph) * Math.cos(th); p[i * 3 + 1] = r * Math.sin(ph) * Math.sin(th); p[i * 3 + 2] = r * Math.cos(ph);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({ size: 0.02, color: 0x22d3ee, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
};
const core = (r = 0.9) => {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(r, 4), darkCore()));
  g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(r * 1.05, 2), new THREE.MeshBasicMaterial({ color: 0x22d3ee, wireframe: true, transparent: true, opacity: 0.22 })));
  return g;
};

export const BUILD = {
  /* Files fly into the AI core and get converted */
  upload(rig, c1, c2) {
    const c = core(0.95); rig.add(c);
    const r1 = ring(1.7, c1, 0.6); r1.rotation.set(1.1, 0.2, 0); rig.add(r1);
    const r2 = ring(2.1, c2, 0.4); r2.rotation.set(0.4, 1, 0.5); rig.add(r2);
    rig.add(stars(500, 3, 5));
    const files = Array.from({ length: 14 }, (_, i) => { const m = card(0.34, 0.44, i % 2 ? c1 : c2, 0.25); rig.add(m); return m; });
    return (t) => {
      c.rotation.y = t * 0.8;
      c.scale.setScalar(1 + Math.sin(t * 3) * 0.03);
      r1.rotation.z = t * 0.5; r2.rotation.x = 0.4 + t * 0.3;
      files.forEach((m, i) => {
        const p = (t * 0.22 + i / files.length) % 1;
        const a = i * 2.4 + t * 0.15, rad = 3.6 * (1 - p) + 0.9 * p;
        m.position.set(Math.cos(a) * rad, Math.sin(a * 1.3) * 1.3 * (1 - p), Math.sin(a) * rad * 0.5);
        m.scale.setScalar(1 - p * 0.75);
        m.rotation.set(t + i, t * 1.2 + i, 0);
      });
    };
  },

  /* Five scenes lit one after another */
  scenes(rig, c1, c2) {
    const n = 5, items = [];
    for (let i = 0; i < n; i++) {
      const m = card(1.0, 1.45, 0x302044, 0.1); m.position.set((i - 2) * 1.25, 0, Math.abs(i - 2) * -0.25); m.rotation.y = (i - 2) * -0.25; rig.add(m); items.push(m);
    }
    const line = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.015, 0.015), basic(c1, 0.5)); line.position.y = -1.25; rig.add(line);
    const dot = orb(0.1, c2); dot.position.y = -1.25; rig.add(dot);
    rig.add(stars(450, 3, 5));
    return (t) => {
      const act = (t * 0.7) % n;
      items.forEach((m, i) => {
        const d = Math.max(0, 1 - Math.abs(act - i));
        m.material.emissiveIntensity = 0.1 + d * 1.0;
        m.material.emissive.copy(mix(0x302044, c1, d)); m.material.color.copy(mix(0x302044, c2, d));
        m.position.y = d * 0.35 + Math.sin(t + i) * 0.05;
        m.scale.setScalar(1 + d * 0.2);
      });
      dot.position.x = -2.5 + ((t * 0.7) % n) / n * 5 * (n / (n - 1)) - (act > n - 1 ? 0 : 0);
      dot.position.x = Math.min(2.5, dot.position.x);
      rig.rotation.y = Math.sin(t * 0.4) * 0.35;
    };
  },

  /* Concept map: nodes linked to a centre with travelling pulses */
  concept(rig, c1, c2) {
    const centre = core(0.55); rig.add(centre);
    const pos = [[-2.2, 1.2, 0.3], [2.2, 1.2, -0.3], [-2.2, -1.2, -0.3], [2.2, -1.2, 0.3]];
    const nodes = [], pulses = [];
    pos.forEach((p, i) => {
      const n = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 1), glow(i % 2 ? c2 : c1, 0.6)); n.position.set(...p); rig.add(n); nodes.push(n);
      const pts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(...p)];
      rig.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: c1, transparent: true, opacity: 0.55 })));
      const pl = orb(0.07, 0xffffff); rig.add(pl); pulses.push(pl);
    });
    const loop = new THREE.Line(new THREE.BufferGeometry().setFromPoints([pos[0], pos[1], pos[3], pos[2], pos[0]].map((p) => new THREE.Vector3(...p))), new THREE.LineBasicMaterial({ color: c2, transparent: true, opacity: 0.25 }));
    rig.add(loop); rig.add(stars(450, 3, 5));
    return (t) => {
      centre.rotation.y = t; centre.scale.setScalar(1 + Math.sin(t * 3) * 0.05);
      nodes.forEach((n, i) => { n.position.y = pos[i][1] + Math.sin(t * 1.4 + i) * 0.12; n.rotation.y = t; n.scale.setScalar(1 + Math.max(0, Math.sin(t * 2 - i * 1.5)) * 0.25); });
      pulses.forEach((p, i) => { const k = (t * 0.5 + i * 0.25) % 1; p.position.set(pos[i][0] * k, pos[i][1] * k, pos[i][2] * k); });
      rig.rotation.y = Math.sin(t * 0.35) * 0.5; rig.rotation.x = Math.sin(t * 0.25) * 0.12;
    };
  },

  /* Sound waves + equaliser bars */
  voice(rig, c1, c2) {
    const c = core(0.7); rig.add(c);
    const rings = Array.from({ length: 4 }, () => { const r = ring(1, c1, 0.6, 0.015); rig.add(r); return r; });
    const bars = Array.from({ length: 17 }, (_, i) => { const b = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1, 0.14), glow(mix(c1, c2, i / 16).getHex(), 0.5)); b.position.x = (i - 8) * 0.3; rig.add(b); return b; });
    rig.add(stars(400, 3, 5));
    return (t) => {
      c.rotation.y = t; c.scale.setScalar(1 + Math.sin(t * 4) * 0.06);
      rings.forEach((r, i) => { const p = (t * 0.3 + i / 4) % 1; r.scale.setScalar(0.8 + p * 2.6); r.material.opacity = (1 - p) * 0.7; });
      bars.forEach((b, i) => { const h = 0.25 + Math.abs(Math.sin(t * 3 + i * 0.7)) * 1.2 + Math.abs(Math.sin(t * 1.7 + i)) * 0.3; b.scale.y = h; b.position.y = -1.9 + h / 2; });
      rig.rotation.x = -0.12;
    };
  },

  /* Flashcards orbiting and flipping */
  quiz(rig, c1, c2) {
    const c = core(0.6); rig.add(c);
    const r = ring(2.4, c1, 0.3); r.rotation.x = 1.2; rig.add(r);
    const cards = Array.from({ length: 6 }, (_, i) => { const m = card(0.95, 1.3, i % 2 ? c1 : c2, 0.35); rig.add(m); return m; });
    rig.add(stars(450, 3, 5));
    return (t) => {
      c.rotation.y = t * 1.2; c.rotation.x = t * 0.4;
      cards.forEach((m, i) => {
        const a = t * 0.3 + (i / 6) * 6.283;
        m.position.set(Math.cos(a) * 2.5, Math.sin(a) * 0.9, Math.sin(a) * 1.2);
        m.rotation.y = t * 1.0 + i; m.rotation.z = Math.sin(t + i) * 0.15;
      });
    };
  },

  /* Three difficulty layers with a glowing marker moving through */
  levels(rig, c1, c2) {
    const specs = [[2.2, -1.1, c1], [1.65, 0, 0xa855f7], [1.1, 1.1, c2]];
    const discs = specs.map(([r, y, col]) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.1, 64), glow(col, 0.35)));
      const e = ring(r, 0xffffff, 0.5, 0.012); e.rotation.x = Math.PI / 2; g.add(e);
      g.position.y = y; rig.add(g); return g;
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 3.4, 8), basic(0x22d3ee, 0.5)); rig.add(beam);
    const marker = orb(0.16, 0xffffff); rig.add(marker);
    rig.add(stars(450, 3, 5));
    return (t) => {
      discs.forEach((d, i) => { d.rotation.y = t * (0.4 + i * 0.25) * (i % 2 ? -1 : 1); d.position.y = specs[i][1] + Math.sin(t * 1.2 + i) * 0.12; });
      marker.position.y = Math.sin(t * 0.9) * 1.5; marker.scale.setScalar(1 + Math.sin(t * 6) * 0.2);
      rig.rotation.x = 0.35; rig.rotation.y = Math.sin(t * 0.3) * 0.4;
    };
  },

  /* Live bars + trend line */
  dashboard(rig, c1, c2) {
    const n = 7;
    const bars = Array.from({ length: n }, (_, i) => { const b = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1, 0.42), glow(mix(c1, c2, i / (n - 1)).getHex(), 0.45)); b.position.x = (i - 3) * 0.72; rig.add(b); return b; });
    const pts = new Float32Array(n * 3);
    const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.BufferAttribute(pts, 3));
    const line = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 })); rig.add(line);
    const o = ring(2.9, c1, 0.3); o.rotation.x = 1.35; o.position.y = -1.4; rig.add(o);
    rig.add(stars(450, 3, 5));
    return (t) => {
      bars.forEach((b, i) => {
        const h = 0.7 + (Math.sin(t * 1.1 + i * 0.9) + 1) * 0.85;
        b.scale.y = h; b.position.y = -1.4 + h / 2;
        pts[i * 3] = b.position.x; pts[i * 3 + 1] = -1.4 + h + 0.15; pts[i * 3 + 2] = 0.3;
      });
      lg.attributes.position.needsUpdate = true;
      o.rotation.z = t * 0.4;
      rig.rotation.x = -0.25; rig.rotation.y = Math.sin(t * 0.4) * 0.45;
    };
  },

  /* Many pages condense into one summary */
  summary(rig, c1, c2) {
    const n = 9;
    const hub = card(1.3, 1.75, c1, 0.7); rig.add(hub);
    const pages = Array.from({ length: n }, (_, i) => { const m = card(0.9, 1.2, i % 2 ? 0x302044 : c2, 0.25); rig.add(m); return m; });
    rig.add(stars(450, 3, 5));
    return (t) => {
      const k = (Math.sin(t * 0.8) + 1) / 2; // 0 spread -> 1 stacked
      pages.forEach((m, i) => {
        const a = (i / n) * 6.283 + t * 0.2;
        m.position.set(Math.cos(a) * 3 * (1 - k), Math.sin(a) * 1.6 * (1 - k), -0.15 - i * 0.03 + Math.sin(a) * 0.6 * (1 - k));
        m.rotation.set(0, (1 - k) * a * 0.4, (1 - k) * 0.3 * Math.sin(a));
        m.scale.setScalar(1 - k * 0.15);
      });
      hub.scale.setScalar(0.85 + k * 0.3); hub.material.emissiveIntensity = 0.3 + k * 0.9; hub.rotation.y = Math.sin(t * 0.8) * 0.2;
    };
  },

  /* Library carousel */
  library(rig, c1, c2) {
    const n = 9, R = 2.6;
    const c = core(0.55); rig.add(c);
    const cards = Array.from({ length: n }, (_, i) => { const m = card(0.85, 1.15, mix(c1, c2, i / n).getHex(), 0.3); rig.add(m); return m; });
    const base = ring(R, c1, 0.3); base.rotation.x = Math.PI / 2; base.position.y = -1; rig.add(base);
    rig.add(stars(450, 3, 5));
    return (t) => {
      c.rotation.y = t;
      cards.forEach((m, i) => {
        const a = t * 0.35 + (i / n) * 6.283;
        m.position.set(Math.sin(a) * R, Math.sin(t + i) * 0.1, Math.cos(a) * R - R * 0.5);
        m.rotation.y = a; m.scale.setScalar(0.75 + ((Math.cos(a) + 1) / 2) * 0.55);
      });
      rig.rotation.x = 0.12;
    };
  },
};

export const PALETTE = {
  upload: [0x22d3ee, 0xa855f7], scenes: [0x22d3ee, 0xa855f7], concept: [0x22d3ee, 0xa855f7], voice: [0x22d3ee, 0xa855f7],
  quiz: [0x22d3ee, 0xa855f7], levels: [0x22d3ee, 0xa855f7], dashboard: [0x22d3ee, 0xa855f7], summary: [0x22d3ee, 0xa855f7], library: [0x22d3ee, 0xa855f7],
};
