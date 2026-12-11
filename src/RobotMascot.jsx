import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { getRobotMode, setRobotMode, subscribeRobotMode } from "../lib/robotState.js";
import "./RobotMascot.css";

function greetingFor(mode, name) {
  if (mode === "thinking") return "I’m working through your notes…";
  if (mode === "welcoming") return "Great to see you, " + name + "!";
  if (mode === "explaining") return "Let’s make this easier to understand.";
  if (mode === "idle") return "Ready when you are.";
  return "Hi, " + name + "! 👋";
}

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
// Frame-rate independent smoothing (same feel at 30, 60 or 120 fps).
const damp = (current, target, rate, dt) => current + (target - current) * (1 - Math.exp(-rate * dt));
// Light damped spring: gives natural lag, overshoot and settle for secondary motion.
const makeSpring = () => ({ x: 0, v: 0 });
const spring = (state, target, stiffness, damping, dt) => {
  state.v += (target - state.x) * stiffness * dt;
  state.v *= Math.exp(-damping * dt);
  state.x += state.v * dt;
  return state.x;
};

const smooth = (x) => x * x * (3 - 2 * x);
// Keyframe track with eased segments, e.g. track(p, [[0, 0], [0.3, 1], [1, 0]]) for p in 0..1.
const track = (p, keys) => {
  for (let i = 1; i < keys.length; i += 1) {
    if (p <= keys[i][0]) {
      const [p0, v0] = keys[i - 1];
      const [p1, v1] = keys[i];
      return v0 + (v1 - v0) * smooth(clamp((p - p0) / (p1 - p0 || 1), 0, 1));
    }
  }
  return keys[keys.length - 1][1];
};
// Soft-plateau wave: crosses the middle quickly and rests at the ends, which reads as natural pauses.
const pause = (s) => Math.tanh(2.4 * s) / Math.tanh(2.4);

// Gesture channels. Every gesture writes offsets into these; the animation loop layers them on top of the idle motion.
const G_KEYS = ["headYaw", "headPitch", "headRoll", "eyeX", "eyeY", "bodyYaw", "bodyRoll", "bodyLean", "rootYaw", "bob", "armLz", "armLx", "armRz", "armRx", "antenna", "breath", "hand", "contact"];
const BELL = [[0, 0], [0.2, 1], [0.8, 1], [1, 0]];

/* Idle choreography: one gesture at a time, with a rest in between. dur: seconds · weight: how often it is picked. */
const GESTURES = [
  { name: "lookAround", dur: 5.2, weight: 3, fn: (p, g) => {
    const s = track(p, [[0, 0], [0.2, -1], [0.42, -1], [0.64, 1], [0.84, 1], [1, 0]]);
    g.headYaw = s * 0.34; g.eyeX = s * 0.9; g.bodyYaw = s * 0.12; g.headPitch = -0.03 * Math.sin(p * Math.PI);
  } },
  { name: "curious", dur: 3.6, weight: 3, fn: (p, g) => {
    const s = track(p, BELL);
    g.headRoll = s * 0.26; g.headPitch = s * 0.07; g.headYaw = s * 0.15; g.eyeX = s * 0.5; g.eyeY = -s * 0.25; g.antenna = s * 0.14;
  } },
  { name: "nod", dur: 2.5, weight: 2, fn: (p, g) => {
    g.headPitch = track(p, [[0, 0], [0.16, 0.2], [0.32, -0.02], [0.52, 0.17], [0.72, -0.01], [1, 0]]);
    g.bob = -0.025 * Math.sin(p * Math.PI * 2); g.eyeY = 0.25 * Math.sin(p * Math.PI);
  } },
  { name: "presentLeft", dur: 4, weight: 2, fn: (p, g) => {
    const s = track(p, BELL);
    g.armLz = -0.5 * s; g.armLx = -0.45 * s; g.headYaw = -0.2 * s; g.eyeX = -0.7 * s; g.bodyYaw = -0.12 * s; g.headRoll = -0.06 * s; g.bodyRoll = 0.03 * s;
  } },
  { name: "presentRight", dur: 4, weight: 2, fn: (p, g) => {
    const s = track(p, BELL);
    g.armRz = 0.5 * s; g.armRx = -0.45 * s; g.headYaw = 0.2 * s; g.eyeX = 0.7 * s; g.bodyYaw = 0.12 * s; g.headRoll = 0.06 * s; g.bodyRoll = -0.03 * s;
  } },
  { name: "shrug", dur: 2.7, weight: 1.5, fn: (p, g) => {
    const s = track(p, [[0, 0], [0.25, 1], [0.6, 1], [1, 0]]);
    g.armLz = -0.3 * s; g.armRz = 0.3 * s; g.bob = 0.04 * s; g.headRoll = 0.07 * s; g.headPitch = 0.05 * s; g.antenna = -0.12 * s;
  } },
  { name: "deepBreath", dur: 4.4, weight: 2, fn: (p, g) => {
    const s = track(p, [[0, 0], [0.42, 1], [0.56, 1], [1, 0]]);
    g.breath = s; g.headPitch = -0.12 * s; g.armLz = -0.12 * s; g.armRz = 0.12 * s; g.bob = 0.05 * s;
  } },
  { name: "miniWave", dur: 3, weight: 1.2, fn: (p, g) => {
    const s = track(p, BELL);
    g.armRz = track(p, [[0, 0], [0.22, 1.45], [0.78, 1.45], [1, 0]]); g.hand = s; g.contact = s; g.headRoll = 0.06 * s; g.headPitch = 0.04 * s;
  } },
  { name: "turn", dur: 5, weight: 2, fn: (p, g) => {
    const r = track(p, [[0, 0], [0.22, -0.7], [0.46, -0.7], [0.74, 0.65], [0.92, 0.65], [1, 0]]);
    g.rootYaw = r; g.headYaw = -r * 0.55; g.bodyYaw = r * 0.15; g.contact = 0.8 * track(p, BELL);
  } },
  { name: "perk", dur: 2.4, weight: 2,
    start: (m) => { m.antennas[0].v += 3.2; m.antennas[1].v -= 3.2; },
    fn: (p, g) => { g.headPitch = -0.06 * Math.sin(p * Math.PI); g.eyeY = -0.3 * Math.sin(p * Math.PI); g.bob = 0.03 * Math.sin(p * Math.PI); } },
];
const pickGesture = (exclude) => {
  const pool = GESTURES.filter((gesture) => gesture.name !== exclude);
  let roll = Math.random() * pool.reduce((sum, gesture) => sum + gesture.weight, 0);
  for (const gesture of pool) { roll -= gesture.weight; if (roll <= 0) return gesture; }
  return pool[0];
};

function createRobot(scene, camera, renderer) {
  const shell = new THREE.MeshPhysicalMaterial({
    color: 0xf2efff,
    metalness: 0.62,
    roughness: 0.24,
    clearcoat: 0.9,
    clearcoatRoughness: 0.17,
  });
  const trim = new THREE.MeshPhysicalMaterial({
    color: 0x8754e8,
    metalness: 0.68,
    roughness: 0.23,
    clearcoat: 1,
    emissive: 0x29105d,
    emissiveIntensity: 0.32,
  });
  const dark = new THREE.MeshPhysicalMaterial({
    color: 0x111427,
    metalness: 0.48,
    roughness: 0.18,
    clearcoat: 1,
    clearcoatRoughness: 0.1,
  });
  const joint = new THREE.MeshStandardMaterial({ color: 0x27253b, metalness: 0.75, roughness: 0.3 });
  const cyan = new THREE.MeshStandardMaterial({
    color: 0x60efff,
    emissive: 0x00bde8,
    emissiveIntensity: 1.8,
    metalness: 0.2,
    roughness: 0.22,
  });
  const eyeBlue = new THREE.MeshStandardMaterial({
    color: 0x063c62,
    emissive: 0x005ca8,
    emissiveIntensity: 0.7,
    metalness: 0.55,
    roughness: 0.17,
  });
  const whiteGlow = new THREE.MeshBasicMaterial({ color: 0xd8ffff });

  const root = new THREE.Group();
  scene.add(root);

  const sphere = (parent, position, scale, material, segments = 32) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, segments, Math.max(16, segments >> 1)), material);
    mesh.position.set(position[0], position[1], position[2]);
    mesh.scale.set(scale[0], scale[1], scale[2]);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    parent.add(mesh);
    return mesh;
  };

  const roundedBox = (parent, position, size, radius, material, segments = 5) => {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(size[0], size[1], size[2], segments, radius), material);
    mesh.position.set(position[0], position[1], position[2]);
    parent.add(mesh);
    return mesh;
  };

  const cylinderBetween = (parent, from, to, radius, material) => {
    const start = new THREE.Vector3(from[0], from[1], from[2]);
    const end = new THREE.Vector3(to[0], to[1], to[2]);
    const direction = new THREE.Vector3().subVectors(end, start);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.82, radius, direction.length(), 20, 1), material);
    mesh.position.copy(start).add(end).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    parent.add(mesh);
    return mesh;
  };

  const tube = (parent, points, radius, material, segments = 28) => {
    const curve = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(point[0], point[1], point[2])));
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, segments, radius, 8, false), material);
    parent.add(mesh);
    return mesh;
  };

  const head = new THREE.Group();
  head.position.set(0, 0.76, 0);
  root.add(head);
  sphere(head, [0, 0, 0], [1.13, 0.91, 0.73], shell, 40);
  roundedBox(head, [0, -0.04, 0.65], [1.76, 0.88, 0.2], 0.28, dark, 7);
  roundedBox(head, [0, -0.5, 0.53], [1.58, 0.12, 0.17], 0.055, shell, 5);

  // Side audio pods and their cyan/purple concentric details.
  const antennas = [];
  [-1, 1].forEach((side) => {
    sphere(head, [side * 1.05, -0.12, 0.03], [0.28, 0.4, 0.33], shell);
    sphere(head, [side * 1.13, -0.12, 0.18], [0.2, 0.29, 0.18], trim);
    const earRing = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 10, 32), cyan);
    earRing.position.set(side * 1.15, -0.12, 0.33);
    earRing.scale.set(0.78, 1.08, 1);
    head.add(earRing);
    const antenna = new THREE.Group();
    antenna.position.set(side * 0.78, 0.74, 0.02);
    head.add(antenna);
    cylinderBetween(antenna, [0, 0, 0], [side * 0.1, 0.31, 0], 0.047, trim);
    sphere(antenna, [side * 0.1, 0.36, 0], [0.105, 0.105, 0.105], cyan, 24);
    antennas.push(antenna);
  });

  const eyes = [];
  const pupils = [];
  [-1, 1].forEach((side) => {
    const eye = new THREE.Group();
    eye.position.set(side * 0.39, 0.12, 0.785);
    head.add(eye);
    sphere(eye, [0, 0, 0], [0.225, 0.255, 0.065], eyeBlue, 28);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.038, 10, 32), cyan);
    rim.scale.set(0.83, 1.05, 1);
    eye.add(rim);
    const pupil = new THREE.Group();
    eye.add(pupil);
    sphere(pupil, [0.018, -0.012, 0.046], [0.115, 0.15, 0.055], dark, 24);
    sphere(pupil, [-0.055, 0.105, 0.103], [0.045, 0.045, 0.025], whiteGlow, 20);
    eyes.push(eye);
    pupils.push(pupil);
  });
  const mouth = tube(head, [[-0.17, -0.28, 0.79], [-0.1, -0.35, 0.81], [0, -0.38, 0.82], [0.1, -0.35, 0.81], [0.17, -0.28, 0.79]], 0.022, cyan, 18);

  // Flexible neck and rounded torso.
  const body = new THREE.Group();
  body.position.y = -0.67;
  root.add(body);
  cylinderBetween(body, [0, 0.46, 0], [0, 0.67, 0], 0.26, joint);
  sphere(body, [0, 0, 0], [0.73, 0.75, 0.56], shell, 36);
  roundedBox(body, [0, 0.03, 0.5], [0.91, 0.66, 0.16], 0.24, shell, 6);
  const chest = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.037, 10, 40), trim);
  chest.position.set(0, 0.06, 0.605);
  body.add(chest);
  // Open-book mark built from two glowing page strokes.
  tube(body, [[-0.16, -0.02, 0.63], [-0.16, 0.16, 0.63], [-0.02, 0.12, 0.64], [0, 0.07, 0.64], [0.02, 0.12, 0.64], [0.16, 0.16, 0.63], [0.16, -0.02, 0.63], [0.02, 0.02, 0.64], [0, 0.07, 0.64], [-0.02, 0.02, 0.64], [-0.16, -0.02, 0.63]], 0.014, cyan, 40);
  sphere(body, [0, -0.35, 0.5], [0.42, 0.08, 0.08], trim, 24);

  // Articulated arms. The viewer-right arm pivots at the shoulder for the greeting wave.
  const makeArm = (side) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.65, 0.19, 0.02);
    body.add(arm);
    sphere(arm, [0, 0, 0], [0.25, 0.26, 0.25], trim, 24);
    sphere(arm, [0, 0, 0.14], [0.16, 0.17, 0.15], shell, 24);
    cylinderBetween(arm, [0, -0.05, 0], [side * 0.17, -0.32, 0.01], 0.14, shell);
    sphere(arm, [side * 0.17, -0.32, 0.01], [0.17, 0.17, 0.17], joint, 24);
    cylinderBetween(arm, [side * 0.17, -0.32, 0.01], [side * 0.3, -0.61, 0.07], 0.125, shell);
    const hand = new THREE.Group();
    hand.position.set(side * 0.31, -0.68, 0.1);
    arm.add(hand);
    sphere(hand, [0, 0, 0], [0.17, 0.19, 0.14], shell, 24);
    [-1, 0, 1].forEach((offset) => {
      cylinderBetween(hand, [side * 0.03, 0.05, 0.05], [side * (0.13 + Math.abs(offset) * 0.045), 0.17 - Math.abs(offset) * 0.035, 0.06], 0.043, shell);
      sphere(hand, [side * (0.13 + Math.abs(offset) * 0.045), 0.17 - Math.abs(offset) * 0.035, 0.06], [0.045, 0.05, 0.045], shell, 16);
    });
    sphere(hand, [-side * 0.12, -0.03, 0.1], [0.06, 0.11, 0.055], shell, 18);
    return { arm, hand };
  };
  const leftArm = makeArm(-1);
  const wavingArm = makeArm(1);

  // Short articulated legs and magnetic-looking boots.
  const legs = [];
  [-1, 1].forEach((side) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.36, -1.23, 0);
    root.add(leg);
    legs.push(leg);
    sphere(leg, [0, 0, 0], [0.25, 0.25, 0.27], trim, 24);
    cylinderBetween(leg, [0, -0.06, 0], [side * 0.025, -0.48, 0], 0.17, shell);
    sphere(leg, [side * 0.025, -0.48, 0.03], [0.18, 0.16, 0.19], joint, 22);
    sphere(leg, [side * 0.04, -0.66, 0.13], [0.3, 0.21, 0.39], shell, 28);
    roundedBox(leg, [side * 0.04, -0.79, 0.15], [0.56, 0.1, 0.65], 0.07, trim, 4);
  });

  // A few lightweight emissive motes rise around the character.
  const particles = [];
  const particleMaterials = [cyan, trim];
  for (let index = 0; index < 10; index += 1) {
    const material = particleMaterials[index % particleMaterials.length];
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.036 + (index % 3) * 0.012, 12, 8), material);
    mesh.userData.phase = index * 0.91;
    mesh.userData.side = index % 2 === 0 ? -1 : 1;
    mesh.userData.radius = 1.18 + (index % 3) * 0.18;
    root.add(mesh);
    particles.push(mesh);
  }

  const resize = (width, height) => {
    const safeWidth = Math.max(1, width);
    const safeHeight = Math.max(1, height);
    camera.aspect = safeWidth / safeHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(safeWidth, safeHeight, false);
    const fit = Math.min(safeWidth / 250, safeHeight / 160, 1.08);
    root.scale.setScalar(Math.max(0.68, fit));
  };

  return { root, head, body, eyes, pupils, mouth, chest, antennas, leftArm, wavingArm, particles, legs, glow: cyan, resize, disposeMaterials: [shell, trim, dark, joint, cyan, eyeBlue, whiteGlow] };
}

export default function RobotMascot({ name = "Learner" }) {
  const prefersReducedMotion = useReducedMotion();
  const mountRef = useRef(null);
  const modeRef = useRef("idle");
  const pointerRef = useRef({ x: 0, y: 0, at: -1e9, active: false });
  const hoverRef = useRef(false);
  const stageRef = useRef(null);
  const sceneControlsRef = useRef(null);
  const reducedMotionRef = useRef(Boolean(prefersReducedMotion));
  const [unavailable, setUnavailable] = useState(false);
  // Load intro: one full turn, then the wave + "Hi". Skipped for reduced motion. Logic lives in refs; the state only drives the speech text.
  const [intro, setIntro] = useState(() => typeof window !== "undefined" && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  const introActiveRef = useRef(intro);
  const introDoneRef = useRef(null);
  const [mode, setMode] = useState(() => {
    const savedMode = getRobotMode();
    return savedMode === "idle" ? (introActiveRef.current ? "idle" : "welcoming") : savedMode;
  });

  introDoneRef.current = () => { introActiveRef.current = false; setIntro(false); setMode("waving"); };

  useEffect(() => subscribeRobotMode(setMode), []);

  useEffect(() => {
    if (!introActiveRef.current && getRobotMode() === "idle") setRobotMode("welcoming", { durationMs: 2800 });
  }, []);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    if (mode !== "waving" && mode !== "welcoming") return undefined;
    const greetingMode = mode;
    const timer = window.setTimeout(() => {
      setMode((current) => current === greetingMode ? "idle" : current);
    }, greetingMode === "welcoming" ? 2800 : 2400);
    return () => window.clearTimeout(timer);
  }, [mode, prefersReducedMotion]);

  useEffect(() => {
    reducedMotionRef.current = Boolean(prefersReducedMotion);
    sceneControlsRef.current?.sync();
  }, [prefersReducedMotion]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return undefined;
    const stage = mount.closest(".svls-robot-stage");

    let renderer;
    let robot;
    let observer;
    let rafId = null;
    let disposed = false;
    let visible = true;
    let elapsed = 0;
    let previousFrame = null;
    const blink = { next: 1.5 + Math.random() * 2, startedAt: -1, duration: 0.16, doubleAt: null };
    const toDispose = [];

    const ptr = pointerRef.current;
    // Mutable motion state lives here (not in React state) so the loop never triggers a re-render.
    const m = {
      hover: 0,
      attention: 0,
      amp: 0,
      rootYaw: 0,
      introDone: false,
      gesture: null,
      lastGesture: "",
      nextGesture: 3.4,
      nextWander: 1.2,
      look: { x: 0, y: 0 },
      eye: { x: 0, y: 0 },
      wander: { x: 0, y: 0 },
      headYaw: makeSpring(),
      headPitch: makeSpring(),
      headRoll: makeSpring(),
      antennas: [makeSpring(), makeSpring()],
      arms: [makeSpring(), makeSpring()],
      legs: [makeSpring(), makeSpring()],
    };
    const g = Object.fromEntries(G_KEYS.map((key) => [key, 0]));
    const cssVars = {};
    const setStageVar = (name, value) => {
      if (!stage || cssVars[name] === value) return;
      cssVars[name] = value;
      stage.style.setProperty(name, value);
    };

    const animate = (t, dt, now) => {
      const mode = modeRef.current;
      const greeting = mode === "waving" || mode === "welcoming";
      const hovering = hoverRef.current;
      m.hover = damp(m.hover, hovering ? 1 : 0, 4.5, dt);
      const hv = m.hover;

      // --- Attention: follow the cursor on desktop, otherwise let the gaze drift slowly.
      let px = 0;
      let py = 0;
      let live = false;
      if (ptr.active && now - ptr.at < 4500) {
        const box = mount.getBoundingClientRect();
        const reach = Math.max(360, window.innerWidth * 0.4);
        px = clamp((ptr.x - (box.left + box.width / 2)) / reach, -1, 1);
        py = clamp((ptr.y - (box.top + box.height * 0.4)) / (reach * 0.7), -1, 1);
        live = true;
      }
      m.attention = damp(m.attention, live ? 1 : 0, 2.2, dt);
      if (t >= m.nextWander) {
        m.wander.x = (Math.random() - 0.5) * 1.2;
        m.wander.y = (Math.random() - 0.5) * 0.6;
        m.nextWander = t + 1.3 + Math.random() * 2.6;
      }

      // --- Choreography: one idle gesture at a time with a rest between; they fade out for greeting/thinking/explaining.
      m.amp = damp(m.amp, mode === "idle" ? 1 : 0, 5, dt);
      G_KEYS.forEach((key) => { g[key] = 0; });
      if (!m.gesture && mode === "idle" && t >= m.nextGesture) {
        const def = pickGesture(m.lastGesture);
        m.gesture = { def, start: t };
        def.start?.(m);
      }
      if (m.gesture) {
        const p = (t - m.gesture.start) / m.gesture.def.dur;
        if (p >= 1) {
          m.lastGesture = m.gesture.def.name;
          m.gesture = null;
          m.nextGesture = t + 0.9 + Math.random() * 2;
        } else {
          m.gesture.def.fn(p, g);
        }
      }
      G_KEYS.forEach((key) => { g[key] *= m.amp; });
      const calm = 1 - 0.6 * m.attention; // gaze-based gestures yield to the cursor
      g.headYaw *= calm; g.eyeX *= calm; g.eyeY *= calm; g.bodyYaw *= calm;

      let lookX = px * m.attention + m.wander.x * (1 - m.attention);
      let lookY = py * m.attention + m.wander.y * (1 - m.attention);
      if (mode === "thinking") { lookX = -0.4; lookY = -0.35; }
      else if (greeting || introActiveRef.current) { lookX = 0; lookY = 0.05; } // eye contact while greeting
      const eyeX = clamp((lookX + g.eyeX) * (1 - g.contact), -1.15, 1.15);
      const eyeY = clamp((lookY + g.eyeY) * (1 - g.contact), -1.15, 1.15);
      // Eyes move first, the head follows a beat later.
      m.eye.x = damp(m.eye.x, eyeX, 11, dt);
      m.eye.y = damp(m.eye.y, eyeY, 11, dt);
      m.look.x = damp(m.look.x, lookX, 3.2, dt);
      m.look.y = damp(m.look.y, lookY, 3.2, dt);

      // --- Intro: a single eased 360° turn (with a small wind-up, lift and open arms), then hand over to the wave.
      let spin = 0;
      let spinBob = 0;
      let introArm = 0;
      if (introActiveRef.current) {
        const p = clamp((t - 0.5) / 1.9, 0, 1);
        spin = track(p, [[0, 0], [0.1, -0.04], [1, 1]]) * Math.PI * 2;
        spinBob = Math.sin(p * Math.PI) * 0.12;
        introArm = Math.sin(p * Math.PI) * 0.35;
        if (t >= 2.4 && !m.introDone) { m.introDone = true; introDoneRef.current?.(); }
      }

      // --- Floating: separate clocks for lift, drift, sway and pitch so the motion never repeats in lockstep.
      const fa = t * 0.82;
      const fb = t * 1.37 + 1.1;
      const fx = t * 0.37 + 0.8;
      const y = Math.sin(fa) * 0.15 + Math.sin(fb) * 0.05 + hv * 0.03 + g.bob + spinBob;
      const vy = Math.cos(fa) * 0.82 * 0.15 + Math.cos(fb) * 1.37 * 0.05;
      const vx = Math.cos(fx) * 0.37 * 0.085;
      const { root, head, body } = robot;
      root.position.set(Math.sin(fx) * 0.085, y, 0);
      m.rootYaw = damp(m.rootYaw, pause(Math.sin(t * 0.43)) * 0.3 + Math.sin(t * 0.9 + 0.5) * 0.05 + m.look.x * 0.1 + hv * 0.035 + g.rootYaw, 3, dt);
      root.rotation.y = m.rootYaw + spin;
      root.rotation.x = damp(root.rotation.x, m.look.y * 0.04 - vy * 0.2 + Math.sin(t * 0.58) * 0.07, 3, dt);
      root.rotation.z = damp(root.rotation.z, -vx * 3 + Math.sin(t * 0.5 + 0.3) * 0.05, 3, dt);

      if (stage) {
        const lift = clamp((y / 0.3 + 1) / 2, 0, 1);
        setStageVar("--robot-shadow-x", (1.1 - lift * 0.27).toFixed(3));
        setStageVar("--robot-shadow-y", (1.02 - lift * 0.08).toFixed(3));
        setStageVar("--robot-shadow-opacity", (0.86 - lift * 0.3 + hv * 0.025).toFixed(3));
        setStageVar("--robot-px", m.look.x.toFixed(2));
        setStageVar("--robot-py", m.look.y.toFixed(2));
        // The WebGL canvas plane itself tilts in CSS 3D, like the book's rig leaning toward the cursor.
        setStageVar("--robot-ry", (m.rootYaw * 20 + m.look.x * 2).toFixed(2));
        setStageVar("--robot-rx", (-m.look.y * 2.2 - vy * 10).toFixed(2));
        setStageVar("--robot-tx", (m.look.x * 5).toFixed(1));
        setStageVar("--robot-tz", (hv * 16).toFixed(1));
      }

      // --- Body: breathing with volume preservation, sway, and a lagging follow of the head's yaw.
      const breath = Math.sin(t * 1.3);
      const swell = breath * 0.022 + g.breath * 0.03;
      body.scale.set(1 - swell * 0.4, 1 + swell, 1 - swell * 0.4);
      body.rotation.z = damp(body.rotation.z, Math.sin(t * 0.72) * 0.04 - hv * 0.012 + g.bodyRoll, 4, dt);
      body.rotation.y = damp(body.rotation.y, m.headYaw.x * 0.3 + g.bodyYaw, 2.4, dt);
      body.rotation.x = damp(body.rotation.x, 0.012 + breath * 0.008 + Math.sin(t * 0.58 + 1) * 0.025 + hv * 0.025 + g.bodyLean, 3, dt);
      robot.chest.scale.setScalar(1 + breath * 0.02 + Math.sin(t * 2.1) * 0.012 + g.breath * 0.05 + (greeting ? 0.012 : 0));
      robot.glow.emissiveIntensity = 1.8 + breath * 0.1 + Math.sin(t * 2.1) * 0.05;

      // --- Head: damped springs give a slight lag and settle; head partly counter-rotates the body sway.
      const headYaw = spring(m.headYaw, pause(Math.sin(t * 0.5 + 0.7)) * 0.14 + m.look.x * (0.15 + hv * 0.05) + g.headYaw - m.rootYaw * 0.35, 26, 6.4, dt);
      const headPitch = spring(m.headPitch, Math.sin(t * 0.52) * 0.05 + m.look.y * 0.11 + breath * 0.01 + (greeting ? 0.035 : 0) + hv * 0.03 + g.headPitch, 22, 6, dt);
      const rollTarget = mode === "thinking"
        ? -0.1 + Math.sin(t * 0.65) * 0.03
        : Math.sin(t * 0.45) * 0.05 + (greeting ? 0.045 : 0) - hv * 0.025 + g.headRoll;
      const headRoll = spring(m.headRoll, rollTarget - body.rotation.z * 0.5 - m.headYaw.v * 0.03, 20, 5.5, dt);
      head.rotation.set(headPitch, headYaw, headRoll);

      // --- Antennas follow through with a gentle overshoot, each on its own clock.
      robot.antennas.forEach((antenna, index) => {
        const side = index === 0 ? -1 : 1;
        const follow = spring(m.antennas[index], -side * (vy * 0.9 + g.antenna) + m.headYaw.v * 0.06, 38, 4.6, dt);
        antenna.rotation.z = Math.sin(t * (1.12 + index * 0.17) + index * 1.5) * 0.07 + follow;
      });

      // --- Arms: independent sway, soft lag against the float, shoulders rise with the breath, plus gesture poses.
      const leftLag = spring(m.arms[0], -vy * 0.25 + Math.sin(t * 0.6 + 0.8) * 0.05 + g.armLx, 16, 3.4, dt);
      const rightLag = spring(m.arms[1], -vy * 0.25 + Math.sin(t * 0.67 + 2.1) * 0.05 + g.armRx, 16, 3.4, dt);
      const leftZ = -0.04 + Math.sin(t * 0.85 + 1.4) * 0.08 + (mode === "explaining" ? -0.16 : 0) + g.armLz - introArm;
      robot.leftArm.arm.rotation.z = damp(robot.leftArm.arm.rotation.z, leftZ, 5, dt);
      robot.leftArm.arm.rotation.x = leftLag + breath * 0.012;
      robot.leftArm.arm.position.y = 0.19 + Math.sin(t * 0.86 + 1.2) * 0.018 + breath * 0.008;
      const waveTarget = greeting ? 2.1 : (mode === "explaining" ? -0.12 : 0.035 + hv * 0.125);
      const waveJitter = greeting ? Math.sin(t * 7.2) * 0.14 : Math.sin(t * 0.8) * 0.07 + g.hand * Math.sin(t * 7.2) * 0.14;
      robot.wavingArm.arm.rotation.z = damp(robot.wavingArm.arm.rotation.z, waveTarget + waveJitter + g.armRz + introArm, 5.7, dt);
      robot.wavingArm.arm.rotation.x = rightLag + breath * 0.012;
      robot.wavingArm.arm.position.y = 0.19 + Math.sin(t * 0.86 + 0.4) * 0.018 + breath * 0.008;
      robot.wavingArm.hand.rotation.z = greeting ? Math.sin(t * 7.2 + 0.5) * 0.25 : g.hand * Math.sin(t * 7.2 + 0.5) * 0.25;

      // --- Legs dangle weightlessly from the hips.
      robot.legs.forEach((leg, index) => {
        const side = index === 0 ? -1 : 1;
        leg.rotation.x = spring(m.legs[index], -vy * 0.8 + Math.sin(t * 0.86 + side * 0.9) * 0.06, 14, 3.4, dt);
      });

      // --- Face: eyes lead the gaze, blink, soft squint on hover, mouth eased between expressions.
      if (t >= blink.next) {
        blink.startedAt = t;
        blink.duration = 0.14 + Math.random() * 0.055;
        blink.next = t + 3.2 + Math.random() * 3.5;
        blink.doubleAt = Math.random() < 0.16 ? t + 0.3 : null;
      }
      if (blink.doubleAt !== null && t >= blink.doubleAt) {
        blink.startedAt = t;
        blink.duration = 0.14 + Math.random() * 0.045;
        blink.doubleAt = null;
      }
      const blinkScale = (offset) => {
        const progress = (t - blink.startedAt - offset) / blink.duration;
        const close = progress >= 0 && progress <= 1 ? Math.sin(progress * Math.PI) : 0;
        return Math.max(0.07, 1 - close * 0.94);
      };
      const squint = 1 - hv * 0.05;
      robot.eyes.forEach((eye, index) => {
        eye.scale.y = blinkScale(index * 0.045) * squint;
        eye.rotation.y = m.eye.x * 0.16;
        eye.rotation.x = m.eye.y * 0.1;
      });
      robot.pupils.forEach((pupil, index) => {
        pupil.position.x = Math.sin(t * 0.72 + index * 0.65) * 0.01 + m.eye.x * 0.04;
        pupil.position.y = Math.cos(t * 0.56 + index * 0.7) * 0.008 - m.eye.y * 0.028;
      });
      const mouthTarget = mode === "thinking" ? 0.82 + Math.sin(t * 0.7) * 0.035 : greeting ? 1.1 : 1 + hv * 0.04 + g.hand * 0.08;
      robot.mouth.scale.y = damp(robot.mouth.scale.y, mouthTarget, 7, dt);

      robot.particles.forEach((particle, index) => {
        const angle = t * (0.5 + index * 0.02) + particle.userData.phase;
        particle.position.set(
          Math.cos(angle) * particle.userData.radius,
          -0.12 + Math.sin(angle * 1.23) * 1.15,
          0.1 + Math.sin(angle) * particle.userData.radius * 0.85,
        );
      });

      // --- Ambient light drifts; the key light shifts with attention and sway so highlights slide across the clearcoat.
      keyLight.position.set(-3.5 + m.look.x * 1.2 + m.rootYaw * 2, 4.4 - m.look.y * 0.6, 5);
      cyanLight.position.set(2.4 + Math.sin(t * 0.3) * 0.6, 0.6 + Math.cos(t * 0.23) * 0.45, 2.4);
      violetLight.position.set(-2.3 + Math.cos(t * 0.27) * 0.6, -0.7 + Math.sin(t * 0.21) * 0.4, 1.8);
    };

    const draw = (timestamp) => {
      if (disposed || !renderer || !robot) return;
      const reduced = reducedMotionRef.current;
      const dt = previousFrame !== null && !reduced ? Math.min((timestamp - previousFrame) / 1000, 0.05) : 0;
      previousFrame = timestamp;
      if (!reduced) {
        elapsed += dt;
        animate(elapsed, dt, timestamp);
      }
      renderer.render(scene, camera);
      if (!reduced && visible && !document.hidden) rafId = window.requestAnimationFrame(draw);
      else rafId = null;
    };

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
    camera.position.set(0, 0.05, 8.8);
    camera.lookAt(0, -0.04, 0);
    scene.add(new THREE.HemisphereLight(0xe7e4ff, 0x29203d, 2.1));
    const keyLight = new THREE.DirectionalLight(0xffffff, 3.1);
    keyLight.position.set(-3.5, 4.4, 5);
    scene.add(keyLight);
    const cyanLight = new THREE.PointLight(0x38dfff, 13, 8, 2);
    cyanLight.position.set(2.4, 0.6, 2.4);
    scene.add(cyanLight);
    const violetLight = new THREE.PointLight(0x9a55ff, 15, 8, 2);
    violetLight.position.set(-2.3, -0.7, 1.8);
    scene.add(violetLight);

    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth < 760 ? 1.25 : 1.5));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.setClearColor(0x000000, 0);
      renderer.domElement.className = "svls-robot-webgl";
      renderer.domElement.setAttribute("aria-hidden", "true");
      mount.appendChild(renderer.domElement);
      robot = createRobot(scene, camera, renderer);
      const bounds = mount.getBoundingClientRect();
      robot.resize(bounds.width, bounds.height);

      const resizeScene = (box) => {
        const size = box && Number.isFinite(box.width) ? box : mount.getBoundingClientRect();
        if (size && robot) {
          robot.resize(size.width, size.height);
          if (rafId === null) renderer.render(scene, camera);
        }
      };
      if (window.ResizeObserver) {
        const resizeObserver = new window.ResizeObserver((entries) => {
          const box = entries[0]?.contentRect;
          resizeScene(box);
        });
        resizeObserver.observe(mount);
        toDispose.push(() => resizeObserver.disconnect());
      } else {
        window.addEventListener("resize", resizeScene);
        toDispose.push(() => window.removeEventListener("resize", resizeScene));
      }

      const onWindowPointerMove = (event) => {
        if (event.pointerType === "touch" || reducedMotionRef.current) return;
        const pointerState = pointerRef.current;
        pointerState.x = event.clientX;
        pointerState.y = event.clientY;
        pointerState.at = performance.now();
        pointerState.active = true;
      };
      const onWindowLeave = () => { pointerRef.current.active = false; };
      window.addEventListener("pointermove", onWindowPointerMove, { passive: true });
      document.documentElement.addEventListener("mouseleave", onWindowLeave);
      toDispose.push(() => {
        window.removeEventListener("pointermove", onWindowPointerMove);
        document.documentElement.removeEventListener("mouseleave", onWindowLeave);
      });

      const handleVisibility = () => controls.sync();
      document.addEventListener("visibilitychange", handleVisibility);
      toDispose.push(() => document.removeEventListener("visibilitychange", handleVisibility));

      const controls = {
        sync() {
          if (disposed || !renderer) return;
          if (observer) {
            const bounds = mount.getBoundingClientRect();
            visible = bounds.bottom > 0 && bounds.top < window.innerHeight;
          }
          if (reducedMotionRef.current || !visible || document.hidden) {
            if (rafId !== null) window.cancelAnimationFrame(rafId);
            rafId = null;
            previousFrame = null;
            renderer.render(scene, camera);
          } else if (rafId === null) {
            previousFrame = null;
            rafId = window.requestAnimationFrame(draw);
          }
        },
      };
      sceneControlsRef.current = controls;

      if ("IntersectionObserver" in window) {
        observer = new window.IntersectionObserver((entries) => {
          visible = Boolean(entries[0]?.isIntersecting);
          controls.sync();
        }, { threshold: 0.01 });
        observer.observe(mount);
      }

      setUnavailable(false);
      controls.sync();
    } catch {
      observer?.disconnect();
      toDispose.forEach((cleanup) => cleanup());
      sceneControlsRef.current = null;
      if (robot) {
        scene.traverse((object) => {
          if (object.geometry) object.geometry.dispose();
        });
        robot.disposeMaterials.forEach((material) => material.dispose());
        robot = null;
      }
      if (renderer) {
        renderer.dispose();
        renderer.domElement.remove();
        renderer = null;
      }
      setUnavailable(true);
    }

    return () => {
      disposed = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      toDispose.forEach((cleanup) => cleanup());
      sceneControlsRef.current = null;
      if (robot) {
        scene.traverse((object) => {
          if (object.geometry) object.geometry.dispose();
        });
        robot.disposeMaterials.forEach((material) => material.dispose());
      }
      if (renderer) {
        renderer.dispose();
        renderer.forceContextLoss();
        renderer.domElement.remove();
      }
    };
  }, []);

  // Hover is a DOM attribute (read by CSS and the animation loop) so it never re-renders React.
  const handlePointerEnter = (event) => {
    if (event.pointerType === "touch") return;
    hoverRef.current = true;
    stageRef.current?.setAttribute("data-hovered", "true");
  };

  const handlePointerLeave = () => {
    hoverRef.current = false;
    stageRef.current?.setAttribute("data-hovered", "false");
  };

  const welcome = () => setRobotMode("welcoming", { durationMs: 2800 });
  const message = intro ? "Initializing…" : greetingFor(mode, name || "Learner");

  return <div ref={stageRef} className={"svls-robot-stage is-" + mode}>
    <span className="svls-robot-aura" aria-hidden="true" />
    <span className="svls-robot-shadow" aria-hidden="true" />
    <span className="svls-robot-orbit robot-orbit-one" aria-hidden="true" />
    <span className="svls-robot-orbit robot-orbit-two" aria-hidden="true" />
    <button
      type="button"
      className="svls-robot-canvas"
      aria-label={"Say hello to " + (name || "your learning robot")}
      title="Say hello"
      onClick={welcome}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
    >
      <span className="svls-robot-art" ref={mountRef} aria-hidden="true" />
      {unavailable && <span className="svls-robot-unavailable">3D mascot is unavailable in this browser.</span>}
    </button>
    <div className="svls-robot-speech" role="status" aria-live="polite" aria-atomic="true">
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={(intro ? "intro-" : mode + "-") + name} initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={prefersReducedMotion ? undefined : { opacity: 0, y: -5 }} transition={{ duration: prefersReducedMotion ? 0 : 0.32, ease: [0.22, 1, 0.36, 1] }}>{message}</motion.span>
      </AnimatePresence>
    </div>
    <span className="svls-robot-spark robot-spark-one" aria-hidden="true">✦</span>
    <span className="svls-robot-spark robot-spark-two" aria-hidden="true">✧</span>
  </div>;
}
