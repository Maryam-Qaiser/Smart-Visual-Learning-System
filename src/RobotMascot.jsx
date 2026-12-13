import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Square, Volume2, VolumeX } from "lucide-react";
import {
  completeEntranceRotation,
  enableRobotVoice,
  getRobotMode,
  registerRobotSpeaker,
  resetDashboardEntrance,
  setRobotMode,
  setRobotVoiceMuted,
  speakRobotLine,
  startDashboardEntrance,
  stopRobotSpeech,
  stopRobotVoice,
  subscribeRobotMode,
  useRobotVoice,
} from "../lib/robotState.js";
import "./RobotMascot.css";

// The bubble and the spoken voice always use the same string, so what you read is what you hear.
function greetingFor(mode, name) {
  if (mode === "thinking") return "I’m working through your notes…";
  if (mode === "welcoming") return "Hello! Welcome back to Smart Visual Learning System.";
  if (mode === "speaking") return "Ready to learn something new today?";
  if (mode === "explaining") return "Let’s make this easier to understand.";
  if (mode === "idle") return "Ready when you are.";
  return "Hi, " + name + "! 👋";
}

const spokenText = (text) => text.replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/gu, "").trim();
const ENTRANCE_SPIN_SEC = 2.9; // one unhurried 360° turn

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

// Soft radial falloff used for the light that spills from the eyes onto the dark face panel (a 2D canvas, no extra WebGL context).
function makeGlowTexture() {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.38, "rgba(255,255,255,.42)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Small 2D-canvas decals (logo, book icons). They are drawn once, never touch WebGL, and are disposed with the robot.
function makeDecalTexture(size, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  draw(canvas.getContext("2d"), size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function drawBookIcon(ctx, cx, cy, w, color, line) {
  const h = w * 0.62;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.lineWidth = line;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, -h * 0.32);
  ctx.quadraticCurveTo(-w * 0.25, -h * 0.62, -w * 0.5, -h * 0.4);
  ctx.lineTo(-w * 0.5, h * 0.45);
  ctx.quadraticCurveTo(-w * 0.25, h * 0.22, 0, h * 0.5);
  ctx.quadraticCurveTo(w * 0.25, h * 0.22, w * 0.5, h * 0.45);
  ctx.lineTo(w * 0.5, -h * 0.4);
  ctx.quadraticCurveTo(w * 0.25, -h * 0.62, 0, -h * 0.32);
  ctx.moveTo(0, -h * 0.32);
  ctx.lineTo(0, h * 0.5);
  ctx.stroke();
  ctx.restore();
}

function makeGlowDiscTexture() {
  return makeDecalTexture(128, (ctx, s) => {
    const gradient = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gradient.addColorStop(0, "rgba(170,120,255,.55)");
    gradient.addColorStop(0.55, "rgba(120,200,255,.22)");
    gradient.addColorStop(1, "rgba(120,200,255,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, s, s);
  });
}

function createRobot(scene, camera, renderer, environment) {
  const mats = [];
  const track = (item) => { mats.push(item); return item; };

  // Pearl-white shell, glossy purple trim, black glass visor.
  const shell = track(new THREE.MeshPhysicalMaterial({ color: 0xf9f7ff, metalness: 0.38, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.12 }));
  const trim = track(new THREE.MeshPhysicalMaterial({ color: 0x7a46d8, metalness: 0.55, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.1, emissive: 0x2a0f66, emissiveIntensity: 0.3 }));
  const dark = track(new THREE.MeshPhysicalMaterial({ color: 0x07060d, metalness: 0.3, roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.08 }));
  const joint = track(new THREE.MeshStandardMaterial({ color: 0x5a36ad, metalness: 0.5, roughness: 0.28 }));
  const cyan = track(new THREE.MeshStandardMaterial({ color: 0x60efff, emissive: 0x00bde8, emissiveIntensity: 1.8, metalness: 0.2, roughness: 0.22 }));
  const eyeBlue = track(new THREE.MeshStandardMaterial({ color: 0x063c62, emissive: 0x0270c4, emissiveIntensity: 0.9, metalness: 0.55, roughness: 0.17 }));
  const iris = track(new THREE.MeshStandardMaterial({ color: 0x001a2a, emissive: 0x16c8ff, emissiveIntensity: 1.2, metalness: 0.1, roughness: 0.2 }));
  const whiteGlow = track(new THREE.MeshBasicMaterial({ color: 0xf2ffff }));
  const mouthMat = track(new THREE.MeshStandardMaterial({ color: 0xf6b3ff, emissive: 0xd070ff, emissiveIntensity: 0.55, metalness: 0, roughness: 0.4, side: THREE.DoubleSide }));
  const blushMat = track(new THREE.MeshStandardMaterial({ color: 0xb87aff, emissive: 0xa45cff, emissiveIntensity: 0.9, metalness: 0, roughness: 0.5 }));
  const haloTexture = track(makeGlowTexture());
  const halo = track(new THREE.MeshBasicMaterial({ map: haloTexture, color: 0x4fe6ff, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  const reflect = (material, intensity) => { material.envMap = environment; material.envMapIntensity = intensity; };
  reflect(shell, 0.62);
  reflect(trim, 0.7);
  reflect(dark, 0.1);
  reflect(joint, 0.35);
  reflect(eyeBlue, 0.2);

  // Decals: SVLS chest logo, white book icon for the earcups, light book icon for the tablet.
  const logoTexture = track(makeDecalTexture(512, (ctx, s) => {
    drawBookIcon(ctx, s / 2, s * 0.3, s * 0.64, "#6d3fc4", 24);
    ctx.font = "900 138px 'Arial Black', Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#6d3fc4";
    ctx.fillText("SVLS", s / 2, s * 0.74);
  }));
  const cupIconTexture = track(makeDecalTexture(256, (ctx, s) => drawBookIcon(ctx, s / 2, s / 2, s * 0.7, "#ffffff", 14)));
  const tabletIconTexture = track(makeDecalTexture(256, (ctx, s) => drawBookIcon(ctx, s / 2, s / 2, s * 0.72, "#f4ecff", 14)));
  const decal = (texture, opacity = 1) => track(new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false }));
  const logoMat = decal(logoTexture);
  const cupIconMat = decal(cupIconTexture, 0.95);
  const tabletIconMat = decal(tabletIconTexture, 0.95);

  const root = new THREE.Group();
  scene.add(root);

  const sphere = (parent, position, scale, material, segments = 32) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, segments, Math.max(16, segments >> 1)), material);
    mesh.position.set(position[0], position[1], position[2]);
    mesh.scale.set(scale[0], scale[1], scale[2]);
    parent.add(mesh);
    return mesh;
  };
  const roundedBox = (parent, position, size, radius, material, segments = 5) => {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(size[0], size[1], size[2], segments, radius), material);
    mesh.position.set(position[0], position[1], position[2]);
    parent.add(mesh);
    return mesh;
  };
  const cylinderBetween = (parent, from, to, radius, material, taper = 0.84) => {
    const start = new THREE.Vector3(from[0], from[1], from[2]);
    const end = new THREE.Vector3(to[0], to[1], to[2]);
    const direction = new THREE.Vector3().subVectors(end, start);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius * taper, radius, direction.length(), 28, 1), material);
    mesh.position.copy(start).add(end).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    parent.add(mesh);
    return mesh;
  };
  const capsuleBetween = (parent, from, to, radius, material) => {
    const start = new THREE.Vector3(from[0], from[1], from[2]);
    const end = new THREE.Vector3(to[0], to[1], to[2]);
    const direction = new THREE.Vector3().subVectors(end, start);
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, Math.max(0.001, direction.length() - radius * 2), 6, 14), material);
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

  /* ---------------- Head: wide pearl shell, black visor, headphones ---------------- */
  const head = new THREE.Group();
  head.position.set(0, 0.74, 0);
  root.add(head);
  sphere(head, [0, 0, 0], [1.2, 0.98, 0.86], shell, 56);
  sphere(head, [0, -0.02, 0.7], [1.02, 0.6, 0.2], trim, 44); // purple edge of the screen
  sphere(head, [0, -0.02, 0.72], [0.98, 0.565, 0.2], dark, 44); // black glass visor
  // Crown plate with a glowing strip.
  const crown = roundedBox(head, [0, 0.93, 0.08], [0.5, 0.1, 0.22], 0.045, trim, 5);
  crown.rotation.x = -0.12;
  const crownGlow = roundedBox(head, [0, 0.9, 0.19], [0.34, 0.03, 0.04], 0.014, cyan, 3);
  crownGlow.rotation.x = -0.12;
  // Headband and big earcups with the book mark.
  const band = new THREE.Mesh(new THREE.TorusGeometry(1.28, 0.065, 14, 72, Math.PI), trim);
  band.scale.set(1, 0.9, 1);
  band.position.set(0, 0.02, -0.02);
  head.add(band);
  [-1, 1].forEach((side) => {
    const cup = new THREE.Group();
    cup.position.set(side * 1.25, -0.02, 0.1);
    cup.rotation.y = -side * 0.72; // angled forward so the purple face and book mark read from the front
    head.add(cup);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.22, 40), shell);
    body.rotation.z = Math.PI / 2;
    cup.add(body);
    const face = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.07, 40), trim);
    face.rotation.z = Math.PI / 2;
    face.position.x = side * 0.12;
    cup.add(face);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.035, 12, 48), cyan);
    ring.rotation.y = Math.PI / 2;
    ring.position.x = side * 0.115;
    cup.add(ring);
    const icon = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), cupIconMat);
    icon.rotation.y = side * Math.PI / 2;
    icon.position.x = side * 0.162;
    cup.add(icon);
  });

  /* ---------------- Face: big glossy eyes, brows, blush, open smile ---------------- */
  const eyes = [];
  const pupils = [];
  const brows = [];
  const haloGeometry = new THREE.PlaneGeometry(1.1, 1.2);
  [-1, 1].forEach((side) => {
    const eye = new THREE.Group();
    eye.position.set(side * 0.43, 0.04, 0.905);
    head.add(eye);
    const spill = new THREE.Mesh(haloGeometry, halo);
    spill.position.z = -0.012;
    spill.renderOrder = 1;
    eye.add(spill);
    sphere(eye, [0, 0, 0], [0.27, 0.285, 0.075], eyeBlue, 40);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.036, 12, 48), cyan);
    rim.scale.set(0.96, 1.02, 1);
    eye.add(rim);
    const pupil = new THREE.Group();
    eye.add(pupil);
    sphere(pupil, [0.005, -0.01, 0.03], [0.205, 0.215, 0.05], iris, 32);
    sphere(pupil, [0.01, -0.012, 0.055], [0.115, 0.125, 0.05], dark, 28);
    sphere(eye, [-0.085, 0.095, 0.11], [0.062, 0.062, 0.03], whiteGlow, 20); // big catch-light
    sphere(eye, [0.085, -0.09, 0.1], [0.03, 0.03, 0.02], whiteGlow, 14); // small catch-light
    eyes.push(eye);
    pupils.push(pupil);
    // Brow: a thin glowing arc above the eye.
    const browPoints = [[-0.17, -0.01, 0], [-0.06, 0.045, 0], [0.07, 0.055, 0], [0.18, 0.0, 0]].map(([x, y, z]) => [x * side, y, z]);
    const brow = new THREE.Group();
    brow.position.set(side * 0.43, 0.37, 0.86);
    brow.userData = { y: 0.37, rz: side * 0.06, side };
    brow.rotation.z = brow.userData.rz;
    head.add(brow);
    tube(brow, browPoints, 0.024, cyan, 16);
    brows.push(brow);
    // Blush: three short glowing slashes on each cheek.
    [-1, 0, 1].forEach((n) => {
      const blush = capsuleBetween(head, [side * (0.66 + n * 0.05) - 0.012, -0.275, 0.835], [side * (0.66 + n * 0.05) + 0.012, -0.33, 0.835], 0.013, blushMat);
      blush.rotation.z += side * 0.25;
    });
  });
  // Open smile, hinged at its top edge so it opens downward when speaking.
  const mouth = new THREE.Group();
  mouth.position.set(0, -0.285, 0.9);
  head.add(mouth);
  const smile = new THREE.Shape();
  smile.moveTo(-0.17, 0);
  smile.quadraticCurveTo(0, -0.035, 0.17, 0);
  smile.bezierCurveTo(0.15, -0.19, -0.15, -0.19, -0.17, 0);
  mouth.add(new THREE.Mesh(new THREE.ShapeGeometry(smile, 24), mouthMat));

  /* ---------------- Torso: pearl body, SVLS chest logo, glowing chest line ---------------- */
  const body = new THREE.Group();
  body.position.y = -0.67;
  root.add(body);
  cylinderBetween(body, [0, 0.46, 0], [0, 0.68, 0], 0.24, joint);
  sphere(body, [0, 0, 0], [0.72, 0.76, 0.54], shell, 48);
  roundedBox(body, [0, 0.04, 0.52], [0.84, 0.62, 0.14], 0.065, shell, 6);
  const chest = new THREE.Group();
  chest.position.set(0, 0.07, 0.595);
  body.add(chest);
  const logo = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), logoMat);
  chest.add(logo);
  tube(body, [[-0.24, -0.2, 0.6], [-0.1, -0.29, 0.605], [0.1, -0.29, 0.605], [0.24, -0.2, 0.6]], 0.015, cyan, 24);
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.05, 12, 48), trim);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = -0.5;
  belt.scale.set(1, 0.78, 1);
  body.add(belt);

  /* ---------------- Arms ---------------- */
  const makeShoulder = (arm, side) => {
    sphere(arm, [0, 0, 0], [0.26, 0.27, 0.26], joint, 28);
    sphere(arm, [side * 0.02, 0.0, 0.02], [0.2, 0.22, 0.2], trim, 28);
  };
  // Viewer-right arm: the greeting wave arm, ending in an open, friendly hand.
  const makeOpenArm = (side) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.74, 0.2, 0.02);
    body.add(arm);
    makeShoulder(arm, side);
    cylinderBetween(arm, [0, -0.06, 0], [side * 0.17, -0.34, 0.02], 0.15, shell);
    sphere(arm, [side * 0.17, -0.34, 0.02], [0.16, 0.16, 0.16], joint, 24);
    cylinderBetween(arm, [side * 0.17, -0.34, 0.02], [side * 0.29, -0.62, 0.07], 0.14, shell);
    cylinderBetween(arm, [side * 0.255, -0.55, 0.06], [side * 0.285, -0.63, 0.07], 0.158, trim, 1);
    const hand = new THREE.Group();
    hand.position.set(side * 0.3, -0.74, 0.1);
    hand.scale.setScalar(1.2);
    arm.add(hand);
    sphere(hand, [0, 0, 0], [0.17, 0.2, 0.1], shell, 32);
    [-1.5, -0.5, 0.5, 1.5].forEach((n) => {
      capsuleBetween(hand, [n * 0.05, -0.12, 0.0], [n * 0.07, -0.27 + Math.abs(n) * 0.012, 0.01], 0.038, shell);
    });
    capsuleBetween(hand, [-side * 0.11, -0.02, 0.02], [-side * 0.22, -0.1, 0.04], 0.04, shell);
    return { arm, hand };
  };
  // Viewer-left arm: bent forward, holding the SVLS tablet.
  const makeTabletArm = (side) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.74, 0.2, 0.02);
    body.add(arm);
    makeShoulder(arm, side);
    cylinderBetween(arm, [0, -0.06, 0], [side * 0.15, -0.34, 0.04], 0.15, shell);
    sphere(arm, [side * 0.15, -0.34, 0.04], [0.16, 0.16, 0.16], joint, 24);
    cylinderBetween(arm, [side * 0.15, -0.34, 0.04], [side * 0.1, -0.52, 0.42], 0.14, shell);
    cylinderBetween(arm, [side * 0.105, -0.47, 0.34], [side * 0.098, -0.52, 0.42], 0.138, trim, 1);
    const hand = new THREE.Group();
    hand.position.set(side * 0.09, -0.57, 0.5);
    arm.add(hand);
    sphere(hand, [0, 0, 0], [0.18, 0.18, 0.17], shell, 32);
    capsuleBetween(hand, [side * 0.1, 0.06, 0.1], [side * 0.03, 0.2, 0.15], 0.04, shell); // thumb over the tablet edge
    const tablet = new THREE.Group();
    tablet.position.set(-0.13, 0.22, -0.02);
    tablet.rotation.set(-0.12, 0.42, 0.26);
    hand.add(tablet);
    roundedBox(tablet, [0, 0, 0], [0.54, 0.7, 0.07], 0.032, trim, 5);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.62), track(new THREE.MeshStandardMaterial({ color: 0x9a6cf0, emissive: 0x6d3fc4, emissiveIntensity: 0.35, metalness: 0.1, roughness: 0.3 })));
    screen.position.z = 0.037;
    tablet.add(screen);
    const tabletIcon = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), tabletIconMat);
    tabletIcon.position.z = 0.04;
    tablet.add(tabletIcon);
    const tabletGlow = roundedBox(tablet, [0, 0, 0.002], [0.57, 0.73, 0.04], 0.02, cyan, 3);
    tabletGlow.scale.set(1, 1, 0.5);
    return { arm, hand };
  };
  const leftArm = makeTabletArm(-1);
  const wavingArm = makeOpenArm(1);

  /* ---------------- Legs: sturdy limbs, purple side panels, big rounded boots ---------------- */
  const legs = [];
  [-1, 1].forEach((side) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.37, -1.25, 0);
    root.add(leg);
    legs.push(leg);
    sphere(leg, [0, 0, 0], [0.26, 0.25, 0.27], joint, 24);
    cylinderBetween(leg, [0, -0.05, 0], [side * 0.03, -0.52, 0], 0.2, shell, 0.92);
    sphere(leg, [side * 0.19, -0.28, 0.02], [0.05, 0.2, 0.11], trim, 20);
    sphere(leg, [side * 0.03, -0.52, 0.02], [0.2, 0.17, 0.21], joint, 24);
    sphere(leg, [side * 0.04, -0.74, 0.12], [0.36, 0.25, 0.44], shell, 44);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.04, 12, 40), trim);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(side * 0.04, -0.6, 0.06);
    cuff.scale.set(1, 1, 0.92);
    leg.add(cuff);
    sphere(leg, [side * 0.04, -0.9, 0.14], [0.35, 0.085, 0.43], trim, 36);
  });

  /* ---------------- A few soft motes, and the holographic platform ---------------- */
  const particles = [];
  const particleMaterials = [cyan, trim];
  for (let index = 0; index < 4; index += 1) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.036 + (index % 3) * 0.012, 12, 8), particleMaterials[index % 2]);
    mesh.userData.phase = index * 1.4;
    mesh.userData.side = index % 2 === 0 ? -1 : 1;
    mesh.userData.radius = 1.3 + (index % 3) * 0.18;
    root.add(mesh);
    particles.push(mesh);
  }

  const platform = new THREE.Group();
  scene.add(platform);
  const platformSpin = new THREE.Group();
  platform.add(platformSpin);
  const discMat = track(new THREE.MeshBasicMaterial({ map: track(makeGlowDiscTexture()), transparent: true, depthWrite: false, toneMapped: false }));
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.9, 48), discMat);
  disc.rotation.x = -Math.PI / 2;
  disc.renderOrder = -2;
  platform.add(disc);
  const ringMat = (color, opacity) => track(new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
  const ring = (inner, outer, material, start = 0, length = Math.PI * 2) => {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 96, 1, start, length), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.renderOrder = -1;
    return mesh;
  };
  platform.add(ring(1.28, 1.31, ringMat(0x9fe9ff, 0.85)));
  platform.add(ring(0.88, 0.9, ringMat(0xc6a3ff, 0.55)));
  platformSpin.add(ring(1.5, 1.54, ringMat(0x7be7ff, 0.9), 0.2, 2.3));
  platformSpin.add(ring(1.5, 1.54, ringMat(0xb58bff, 0.9), Math.PI + 0.2, 2.3));
  platformSpin.add(ring(1.68, 1.7, ringMat(0xffffff, 0.4), 0.9, 1.2));

  const resize = (width, height) => {
    const safeWidth = Math.max(1, width);
    const safeHeight = Math.max(1, height);
    camera.aspect = safeWidth / safeHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(safeWidth, safeHeight, false);
    const fit = Math.min(safeWidth / 260, safeHeight / 175, 0.95);
    const scale = Math.max(0.62, fit);
    root.scale.setScalar(scale);
    platform.scale.setScalar(scale);
    platform.position.y = -2.3 * scale;
  };

  return { root, head, body, eyes, pupils, brows, mouth, chest, antennas: [], leftArm, wavingArm, particles, legs, glow: cyan, irisMat: iris, haloMat: halo, platform, platformSpin, resize, disposeMaterials: mats };
}

function VoiceControls() {
  const voice = useRobotVoice();
  if (!voice.supported) return null;
  const { muted, speaking, needsGesture } = voice;
  return <div className={"svls-robot-voice" + (speaking ? " is-speaking" : "") + (muted ? " is-muted" : "")} role="group" aria-label="Robot voice">
    {needsGesture && !muted && <button type="button" className="svls-voice-enable" onClick={enableRobotVoice}><Volume2 size={13} aria-hidden="true" />Enable voice</button>}
    {speaking && <button type="button" className="svls-voice-btn" onClick={stopRobotVoice} aria-label="Stop speech" title="Stop speech"><Square size={11} aria-hidden="true" /></button>}
    <button
      type="button"
      className="svls-voice-btn svls-voice-main"
      onClick={() => setRobotVoiceMuted(!muted)}
      aria-pressed={muted}
      aria-label={muted ? "Unmute robot voice" : "Mute robot voice"}
      title={muted ? "Unmute robot voice" : "Mute robot voice"}
    >
      {muted ? <VolumeX size={14} aria-hidden="true" /> : <Volume2 size={14} aria-hidden="true" />}
      {speaking && <span className="svls-voice-eq" aria-hidden="true"><i /><i /><i /></span>}
    </button>
  </div>;
}

export default function RobotMascot({ name = "Learner" }) {
  const prefersReducedMotion = useReducedMotion();
  const initialReduced = Boolean(
    prefersReducedMotion ?? (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches)
  );
  const mountRef = useRef(null);
  const modeRef = useRef(getRobotMode());
  const pointerRef = useRef({ x: 0, y: 0, at: -1e9, active: false });
  const hoverRef = useRef(false);
  const stageRef = useRef(null);
  const sceneControlsRef = useRef(null);
  const reducedMotionRef = useRef(initialReduced);
  const entranceCompletedRef = useRef(initialReduced);
  const nameRef = useRef(name || "Learner");
  const voiceSpeakingRef = useRef(false);
  const voice = useRobotVoice();
  const [unavailable, setUnavailable] = useState(false);
  const [mode, setMode] = useState(() => getRobotMode());
  // The bubble stays hidden while the robot does its opening turn; it appears with the greeting.
  const [entranceCompleted, setEntranceCompleted] = useState(() => initialReduced || !["idle", "entrance_rotation"].includes(getRobotMode()));

  useEffect(() => subscribeRobotMode((nextMode) => {
    modeRef.current = nextMode;
    setMode(nextMode);
    if (nextMode === "entrance_rotation") {
      entranceCompletedRef.current = false;
      setEntranceCompleted(false);
    } else if (nextMode === "welcoming" || nextMode === "speaking" || nextMode === "waving") {
      entranceCompletedRef.current = true;
      setEntranceCompleted(true);
    }
  }), []);

  useEffect(() => { nameRef.current = name || "Learner"; }, [name]);
  useEffect(() => { voiceSpeakingRef.current = voice.speaking; }, [voice.speaking]);

  // robotState asks the mascot for each greeting line, so the bubble text and the spoken text are always the same string.
  useEffect(() => {
    const unregister = registerRobotSpeaker((line) => speakRobotLine(spokenText(greetingFor(line, nameRef.current))));
    return () => {
      unregister();
      stopRobotSpeech(); // leaving the Dashboard silences the robot (document narration is never touched)
    };
  }, []);

  // Entrance: natural pose -> 360° turn -> greeting wave + voice -> idle. Runs once per mount (name changes do not restart it).
  useEffect(() => {
    entranceCompletedRef.current = initialReduced;
    setEntranceCompleted(initialReduced);
    startDashboardEntrance({ reducedMotion: initialReduced });
    return () => { resetDashboardEntrance(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const reduced = Boolean(prefersReducedMotion);
    reducedMotionRef.current = reduced;
    if (reduced && !entranceCompletedRef.current && (modeRef.current === "idle" || modeRef.current === "entrance_rotation")) {
      entranceCompletedRef.current = true;
      setEntranceCompleted(true);
      startDashboardEntrance({ reducedMotion: true });
    }
    sceneControlsRef.current?.sync();
  }, [prefersReducedMotion]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return undefined;
    const stage = mount.closest(".svls-robot-stage");

    let renderer;
    let robot;
    let pmrem;
    let envTarget;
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
      entranceStart: -1,
      entranceDone: false,
      lastMode: "idle",
      modeStart: 0,
      waveAmp: 0,
      happy: 0,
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
      const inEntrance = mode === "entrance_rotation";
      const speakingMode = mode === "speaking";
      const talking = voiceSpeakingRef.current || speakingMode; // the mouth follows real audio when there is any
      if (mode !== m.lastMode) { m.lastMode = mode; m.modeStart = t; }
      const modeAge = t - m.modeStart;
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
      else if (greeting || inEntrance || speakingMode) { lookX = 0; lookY = 0.05; } // eye contact while greeting
      const eyeX = clamp((lookX + g.eyeX) * (1 - g.contact), -1.15, 1.15);
      const eyeY = clamp((lookY + g.eyeY) * (1 - g.contact), -1.15, 1.15);
      // Eyes move first, the head follows a beat later.
      m.eye.x = damp(m.eye.x, eyeX, 11, dt);
      m.eye.y = damp(m.eye.y, eyeY, 11, dt);
      m.look.x = damp(m.look.x, lookX, 3.2, dt);
      m.look.y = damp(m.look.y, lookY, 3.2, dt);

      // --- Entrance: one slow eased 360° turn (small wind-up, gentle lift, arms opening a little), then hand over to the greeting.
      let spin = 0;
      let spinBob = 0;
      let introArm = 0;
      if (inEntrance) {
        if (m.entranceStart < 0) m.entranceStart = t;
        const p = clamp((t - m.entranceStart) / ENTRANCE_SPIN_SEC, 0, 1);
        spin = track(p, [[0, 0], [0.08, -0.035], [1, 1]]) * Math.PI * 2;
        spinBob = Math.sin(p * Math.PI) * 0.12;
        introArm = Math.sin(p * Math.PI) * 0.35;
        if (p >= 1 && !m.entranceDone) { m.entranceDone = true; completeEntranceRotation(); }
      } else {
        m.entranceStart = -1;
        m.entranceDone = false;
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
      m.rootYaw = damp(m.rootYaw, (pause(Math.sin(t * 0.43)) * 0.3 + Math.sin(t * 0.9 + 0.5) * 0.05) * (0.2 + 0.8 * m.amp) + m.look.x * 0.1 + hv * 0.035 + g.rootYaw, 3, dt);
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
      m.happy = damp(m.happy, greeting || speakingMode || hv > 0.5 ? 1 : 0, 6, dt);
      robot.irisMat.emissiveIntensity = 1.2 + Math.sin(t * 2.3) * 0.12 + (talking ? 0.25 : 0) + (inEntrance ? 0.2 : 0);
      robot.haloMat.opacity = 0.46 + Math.sin(t * 2.3 + 0.6) * 0.05 + m.happy * 0.06;

      // --- Head: damped springs give a slight lag and settle; head partly counter-rotates the body sway.
      const headYaw = spring(m.headYaw, pause(Math.sin(t * 0.5 + 0.7)) * 0.14 + m.look.x * (0.15 + hv * 0.05) + g.headYaw - m.rootYaw * 0.35, 26, 6.4, dt);
      const headPitch = spring(m.headPitch, Math.sin(t * 0.52) * 0.05 + m.look.y * 0.11 + breath * 0.01 + (greeting ? 0.035 : 0) + (talking ? Math.sin(t * 2.6) * 0.035 : 0) + hv * 0.03 + g.headPitch, 22, 6, dt);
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
      const leftZ = -0.04 + Math.sin(t * 0.85 + 1.4) * 0.08 + (mode === "explaining" ? -0.16 : speakingMode ? -0.12 : 0) + g.armLz - introArm;
      robot.leftArm.arm.rotation.z = damp(robot.leftArm.arm.rotation.z, leftZ, 5, dt);
      robot.leftArm.arm.rotation.x = leftLag + breath * 0.012;
      robot.leftArm.arm.position.y = 0.19 + Math.sin(t * 0.86 + 1.2) * 0.018 + breath * 0.008;
      // The wave starts at full energy and eases to a slower, smaller wave if the greeting line is long.
      m.waveAmp = damp(m.waveAmp, greeting ? (modeAge < 2.6 ? 1 : 0.4) : 0, 3, dt);
      const waveTarget = greeting ? 2.1 : speakingMode ? 0.5 + Math.sin(t * 1.7) * 0.05 : (mode === "explaining" ? -0.12 : 0.035 + hv * 0.125);
      const waveJitter = greeting ? Math.sin(t * 7.2) * 0.14 * m.waveAmp : Math.sin(t * 0.8) * 0.07 + g.hand * Math.sin(t * 7.2) * 0.14;
      robot.wavingArm.arm.rotation.z = damp(robot.wavingArm.arm.rotation.z, waveTarget + waveJitter + g.armRz + introArm, 5.7, dt);
      robot.wavingArm.arm.rotation.x = rightLag + breath * 0.012;
      robot.wavingArm.arm.position.y = 0.19 + Math.sin(t * 0.86 + 0.4) * 0.018 + breath * 0.008;
      robot.wavingArm.hand.rotation.z = greeting ? Math.sin(t * 7.2 + 0.5) * 0.25 * m.waveAmp : g.hand * Math.sin(t * 7.2 + 0.5) * 0.25;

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
        eye.scale.y = blinkScale(index * 0.045) * squint * (1 - 0.1 * m.happy); // happy eyes sit slightly lower and wider
        eye.scale.x = 1 + 0.035 * m.happy;
        eye.rotation.y = m.eye.x * 0.16;
        eye.rotation.x = m.eye.y * 0.1;
      });
      robot.pupils.forEach((pupil, index) => {
        pupil.position.x = Math.sin(t * 0.72 + index * 0.65) * 0.01 + m.eye.x * 0.04;
        pupil.position.y = Math.cos(t * 0.56 + index * 0.7) * 0.008 - m.eye.y * 0.028;
      });
      const syllable = Math.abs(Math.sin(t * 9.5)) * (0.65 + 0.35 * Math.sin(t * 3.3));
      const mouthTarget = talking ? 1.15 + syllable * 0.75 : mode === "thinking" ? 0.82 + Math.sin(t * 0.7) * 0.035 : greeting ? 1.1 : 1 + hv * 0.04 + g.hand * 0.08;
      robot.mouth.scale.y = damp(robot.mouth.scale.y, mouthTarget, talking ? 16 : 7, dt);
      robot.mouth.scale.x = damp(robot.mouth.scale.x, 1 + (talking ? 0.05 : 0) + m.happy * 0.08, 6, dt);

      robot.platformSpin.rotation.y = t * 0.45; // slow turn of the holographic platform rings
      robot.brows.forEach((brow) => {
        brow.position.y = brow.userData.y + m.happy * 0.03 + (talking ? Math.max(0, Math.sin(t * 3.1)) * 0.012 : 0) + (mode === "thinking" ? 0.025 : 0);
        brow.rotation.z = brow.userData.rz + (mode === "thinking" ? brow.userData.side * 0.12 : 0);
      });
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
    scene.add(new THREE.HemisphereLight(0xe7e4ff, 0x29203d, 1.5));
    // Soft blue-violet edge light from behind separates the shoulders and head from the background and adds depth.
    const rimLight = new THREE.DirectionalLight(0x9fd8ff, 1.2);
    rimLight.position.set(3.2, 2.4, -3.4);
    scene.add(rimLight);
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
      // Generated in code (no image files): gives the pearl shell something to reflect.
      pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnvironment = new RoomEnvironment();
      envTarget = pmrem.fromScene(roomEnvironment, 0.04);
      roomEnvironment.dispose();
      renderer.domElement.className = "svls-robot-webgl";
      renderer.domElement.setAttribute("aria-hidden", "true");
      mount.appendChild(renderer.domElement);
      robot = createRobot(scene, camera, renderer, envTarget.texture);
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
      envTarget?.dispose();
      pmrem?.dispose();
      if (renderer) {
        renderer.dispose();
        renderer.domElement.remove();
        renderer = null;
      }
      setUnavailable(true);
      startDashboardEntrance({ reducedMotion: true }); // no 3D, but the greeting text and voice still run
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
      envTarget?.dispose();
      pmrem?.dispose();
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

  // A click is a user gesture, so it also unlocks speech if the browser blocked the automatic greeting.
  const welcome = () => {
    if (modeRef.current === "entrance_rotation") return;
    if (voice.needsGesture && !voice.muted) { enableRobotVoice(); return; }
    setRobotMode("waving", { durationMs: 2400, returnTo: "idle" });
    speakRobotLine(spokenText(greetingFor("waving", name || "Learner")));
  };
  const showSpeech = (entranceCompleted && mode !== "entrance_rotation") || mode === "thinking" || mode === "explaining";
  const message = showSpeech ? greetingFor(mode, name || "Learner") : "";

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
    <VoiceControls />
    <div className="svls-robot-speech" data-visible={showSpeech ? "true" : "false"} aria-hidden={showSpeech ? undefined : "true"} role="status" aria-live="polite" aria-atomic="true">
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={mode + "-" + name} initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={prefersReducedMotion ? undefined : { opacity: 0, y: -5 }} transition={{ duration: prefersReducedMotion ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}>{message}</motion.span>
      </AnimatePresence>
    </div>
    <span className="svls-robot-spark robot-spark-one" aria-hidden="true">✦</span>
    <span className="svls-robot-spark robot-spark-two" aria-hidden="true">✧</span>
  </div>;
}
