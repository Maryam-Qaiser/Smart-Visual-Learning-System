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

function createRobot(scene, camera, renderer, environment) {
  // Premium pearl shell and deep violet hardware, tuned to the supplied SVLS mascot reference.
  const shell = new THREE.MeshPhysicalMaterial({
    color: 0xfaf9ff,
    metalness: 0.24,
    roughness: 0.29,
    clearcoat: 0.92,
    clearcoatRoughness: 0.16,
  });
  const trim = new THREE.MeshPhysicalMaterial({
    color: 0x8050c9,
    metalness: 0.62,
    roughness: 0.27,
    clearcoat: 0.95,
    clearcoatRoughness: 0.14,
    emissive: 0x241044,
    emissiveIntensity: 0.12,
  });
  const trimLight = new THREE.MeshPhysicalMaterial({
    color: 0xb58be5,
    metalness: 0.56,
    roughness: 0.25,
    clearcoat: 0.95,
    emissive: 0x35165e,
    emissiveIntensity: 0.1,
  });
  const dark = new THREE.MeshPhysicalMaterial({
    color: 0x111020,
    metalness: 0.38,
    roughness: 0.16,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
  });
  const joint = new THREE.MeshPhysicalMaterial({ color: 0x30213f, metalness: 0.78, roughness: 0.24, clearcoat: 0.9 });
  const cyan = new THREE.MeshStandardMaterial({
    color: 0x8defff,
    emissive: 0x00a9d2,
    emissiveIntensity: 1.15,
    metalness: 0.14,
    roughness: 0.24,
  });
  const eyeBlue = new THREE.MeshPhysicalMaterial({
    color: 0x07547b,
    emissive: 0x05659e,
    emissiveIntensity: 0.42,
    metalness: 0.28,
    roughness: 0.17,
    clearcoat: 1,
  });
  const iris = new THREE.MeshPhysicalMaterial({
    color: 0x062c45,
    emissive: 0x0aa9df,
    emissiveIntensity: 0.95,
    metalness: 0.12,
    roughness: 0.17,
    clearcoat: 1,
  });
  const pink = new THREE.MeshStandardMaterial({ color: 0xe98acb, emissive: 0xa92d86, emissiveIntensity: 0.32, roughness: 0.34 });
  const haloTexture = makeGlowTexture();
  const halo = new THREE.MeshBasicMaterial({
    map: haloTexture,
    color: 0x58dcf2,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const whiteGlow = new THREE.MeshBasicMaterial({ color: 0xf2ffff, toneMapped: false });

  const makeChestLogoTexture = () => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 320;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(256, 112);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#8050d2";
    ctx.fillStyle = "#8050d2";
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.moveTo(0, 18); ctx.bezierCurveTo(-42, -8, -83, -12, -112, -2);
    ctx.lineTo(-112, 82); ctx.bezierCurveTo(-70, 70, -31, 77, 0, 100);
    ctx.bezierCurveTo(31, 77, 70, 70, 112, 82); ctx.lineTo(112, -2);
    ctx.bezierCurveTo(83, -12, 42, -8, 0, 18); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, 18); ctx.lineTo(0, 99); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-96, 23); ctx.quadraticCurveTo(-58, 17, -25, 37); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(25, 37); ctx.quadraticCurveTo(58, 17, 96, 23); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = "#7040bd";
    ctx.font = "800 82px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("SVLS", 256, 267);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return texture;
  };
  const chestLogoTexture = makeChestLogoTexture();
  const chestLogoMaterial = new THREE.MeshBasicMaterial({ map: chestLogoTexture, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const tabletFaceMaterial = new THREE.MeshPhysicalMaterial({ color: 0x56317f, metalness: 0.5, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08 });
  const tabletScreenMaterial = new THREE.MeshPhysicalMaterial({ color: 0x3d245f, metalness: 0.32, roughness: 0.19, clearcoat: 1 });

  const reflect = (material, intensity) => { material.envMap = environment; material.envMapIntensity = intensity; };
  reflect(shell, 0.72);
  reflect(trim, 0.78);
  reflect(trimLight, 0.72);
  reflect(dark, 0.12);
  reflect(joint, 0.42);
  reflect(eyeBlue, 0.24);
  reflect(tabletFaceMaterial, 0.62);
  reflect(tabletScreenMaterial, 0.38);

  const root = new THREE.Group();
  scene.add(root);

  const sphere = (parent, position, scale, material, segments = 36) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, segments, Math.max(16, segments >> 1)), material);
    mesh.position.set(position[0], position[1], position[2]);
    mesh.scale.set(scale[0], scale[1], scale[2]);
    parent.add(mesh);
    return mesh;
  };

  const roundedBox = (parent, position, size, radius, material, segments = 7) => {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(size[0], size[1], size[2], segments, radius), material);
    mesh.position.set(position[0], position[1], position[2]);
    parent.add(mesh);
    return mesh;
  };

  const cylinderBetween = (parent, from, to, radius, material) => {
    const start = new THREE.Vector3(from[0], from[1], from[2]);
    const end = new THREE.Vector3(to[0], to[1], to[2]);
    const direction = new THREE.Vector3().subVectors(end, start);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.82, radius, direction.length(), 28, 1), material);
    mesh.position.copy(start).add(end).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    parent.add(mesh);
    return mesh;
  };

  const tube = (parent, points, radius, material, segments = 32) => {
    const curve = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(point[0], point[1], point[2])));
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, segments, radius, 8, false), material);
    parent.add(mesh);
    return mesh;
  };

  const capsuleBetween = (parent, from, to, radius, material) => {
    const start = new THREE.Vector3(from[0], from[1], from[2]);
    const end = new THREE.Vector3(to[0], to[1], to[2]);
    const direction = new THREE.Vector3().subVectors(end, start);
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, Math.max(0.001, direction.length() - radius * 2), 6, 16), material);
    mesh.position.copy(start).add(end).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    parent.add(mesh);
    return mesh;
  };

  const makeBookMark = (parent, centerX, centerY, z, width, material, radius = 0.012) => {
    const half = width * 0.5;
    const mid = centerX;
    tube(parent, [
      [mid, centerY - width * 0.22, z], [mid - half * 0.96, centerY - width * 0.32, z],
      [mid - half, centerY + width * 0.28, z], [mid - half * 0.28, centerY + width * 0.18, z],
      [mid, centerY + width * 0.02, z],
    ], radius, material, 22);
    tube(parent, [
      [mid, centerY - width * 0.22, z + 0.002], [mid + half * 0.96, centerY - width * 0.32, z + 0.002],
      [mid + half, centerY + width * 0.28, z + 0.002], [mid + half * 0.28, centerY + width * 0.18, z + 0.002],
      [mid, centerY + width * 0.02, z + 0.002],
    ], radius, material, 22);
    tube(parent, [[mid, centerY - width * 0.2, z + 0.004], [mid, centerY + width * 0.04, z + 0.004]], radius * 0.72, material, 10);
  };

  // --- Smooth pearl helmet with a curved, integrated face window (not a flat box).
  const head = new THREE.Group();
  head.position.set(0, 0.76, 0);
  root.add(head);
  sphere(head, [0, 0, 0], [1.12, 0.91, 0.72], shell, 64);
  sphere(head, [0, -0.28, 0.02], [0.94, 0.58, 0.68], shell, 52);
  sphere(head, [0, -0.035, 0.615], [0.91, 0.565, 0.155], dark, 56);
  // Fine pearl lower lip makes the face window read as a fitted glass visor.
  tube(head, [[-0.78, -0.39, 0.69], [-0.5, -0.49, 0.735], [0, -0.52, 0.755], [0.5, -0.49, 0.735], [0.78, -0.39, 0.69]], 0.018, shell, 40);

  // Purple crown detail and the arched headphone band from the reference design.
  tube(head, [
    [-0.94, 0.34, 0.56], [-0.88, 0.78, 0.59], [-0.57, 1.08, 0.59],
    [0, 1.18, 0.57], [0.57, 1.08, 0.59], [0.88, 0.78, 0.59], [0.94, 0.34, 0.56],
  ], 0.041, trim, 64);
  tube(head, [
    [-0.91, 0.39, 0.61], [-0.83, 0.78, 0.63], [-0.55, 1.03, 0.63],
    [0, 1.11, 0.61], [0.55, 1.03, 0.63], [0.83, 0.78, 0.63], [0.91, 0.39, 0.61],
  ], 0.009, trimLight, 56);
  roundedBox(head, [0, 0.91, 0.465], [0.53, 0.15, 0.15], 0.07, trim, 10);
  roundedBox(head, [0, 0.88, 0.55], [0.31, 0.022, 0.018], 0.01, cyan, 6);

  // Compact, flattened ear-cups sit close to the helmet instead of looking like separate round ears.
  const antennas = [];
  [-1, 1].forEach((side) => {
    sphere(head, [side * 1.055, -0.09, 0.045], [0.205, 0.315, 0.255], shell, 44);
    sphere(head, [side * 1.135, -0.1, 0.17], [0.165, 0.275, 0.155], trim, 44);
    sphere(head, [side * 1.145, -0.1, 0.275], [0.132, 0.225, 0.065], tabletFaceMaterial, 40);
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.023, 12, 56), trimLight);
    outerRing.position.set(side * 1.145, -0.1, 0.325);
    outerRing.scale.set(0.78, 1.04, 1);
    head.add(outerRing);
    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.012, 10, 48), cyan);
    innerRing.position.set(side * 1.15, -0.1, 0.35);
    innerRing.scale.set(0.78, 1.04, 1);
    head.add(innerRing);
    if (side === -1) makeBookMark(head, side * 1.15, -0.1, 0.367, 0.21, whiteGlow, 0.009);

    // These compact hinge fins retain the original secondary-motion channel without adding antenna stalks.
    const hinge = new THREE.Group();
    hinge.position.set(side * 0.91, 0.39, 0.02);
    head.add(hinge);
    sphere(hinge, [0, 0, 0], [0.09, 0.13, 0.1], trim, 24);
    sphere(hinge, [0, 0.025, 0.07], [0.04, 0.055, 0.025], cyan, 20);
    antennas.push(hinge);
  });

  // Smaller glassy eyes leave more breathing room inside the face window.
  const eyes = [];
  const pupils = [];
  const haloGeometry = new THREE.PlaneGeometry(0.62, 0.7);
  [-1, 1].forEach((side) => {
    const eye = new THREE.Group();
    eye.position.set(side * 0.405, 0.075, 0.765);
    eye.scale.set(0.86, 0.86, 0.92);
    head.add(eye);
    const spill = new THREE.Mesh(haloGeometry, halo);
    spill.position.z = -0.018;
    spill.renderOrder = 1;
    eye.add(spill);
    sphere(eye, [0, 0, 0], [0.205, 0.23, 0.065], eyeBlue, 44);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.198, 0.022, 12, 48), cyan);
    rim.scale.set(0.91, 1.06, 1);
    eye.add(rim);
    const pupil = new THREE.Group();
    eye.add(pupil);
    sphere(pupil, [0.008, -0.006, 0.038], [0.143, 0.166, 0.046], iris, 36);
    sphere(pupil, [0.014, -0.012, 0.068], [0.09, 0.112, 0.034], dark, 28);
    sphere(pupil, [-0.048, 0.088, 0.098], [0.039, 0.041, 0.021], whiteGlow, 20);
    sphere(pupil, [0.057, -0.06, 0.098], [0.018, 0.019, 0.012], whiteGlow, 16);
    eyes.push(eye);
    pupils.push(pupil);

    tube(head, [[side * 0.255, 0.32, 0.775], [side * 0.32, 0.375, 0.78], [side * 0.42, 0.395, 0.78], [side * 0.51, 0.375, 0.775], [side * 0.555, 0.34, 0.765]], 0.019, cyan, 24);
    [-0.5, 0.5].forEach((index) => {
      const cheek = roundedBox(head, [side * (0.625 + index * 0.035), -0.245, 0.755], [0.016, 0.064, 0.018], 0.008, pink, 5);
      cheek.rotation.z = side * -0.12;
    });
  });

  // A small happy mouth that can widen vertically in sync with the robot voice.
  const mouth = new THREE.Group();
  mouth.position.set(0, -0.33, 0.765);
  head.add(mouth);
  sphere(mouth, [0, 0, 0], [0.145, 0.085, 0.03], dark, 32);
  sphere(mouth, [0, -0.034, 0.024], [0.095, 0.036, 0.016], pink, 28);
  roundedBox(mouth, [0, 0.045, 0.025], [0.16, 0.014, 0.012], 0.006, whiteGlow, 5);

  // --- Compact rounded torso with an illuminated SVLS chest mark.
  const body = new THREE.Group();
  body.position.y = -0.67;
  root.add(body);
  cylinderBetween(body, [0, 0.47, 0], [0, 0.67, 0], 0.24, joint);
  sphere(body, [0, 0, 0], [0.75, 0.79, 0.59], shell, 52);
  // Print the SVLS mark directly onto the curved chest instead of using a raised plastic badge.
  const chestLogo = new THREE.Mesh(new THREE.PlaneGeometry(0.61, 0.38), chestLogoMaterial);
  chestLogo.position.set(0, 0.04, 0.592);
  body.add(chestLogo);
  const chest = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.018, 10, 48), trim);
  chest.position.set(0, -0.39, 0.555);
  body.add(chest);
  tube(body, [[-0.39, -0.49, 0.51], [-0.25, -0.57, 0.55], [0, -0.6, 0.57], [0.25, -0.57, 0.55], [0.39, -0.49, 0.51]], 0.018, cyan, 32);

  // Arms use rounded armour segments, visible elbow joints, and violet wrist cuffs.
  const makeArm = (side) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.64, 0.18, 0.02);
    body.add(arm);
    sphere(arm, [0, 0, 0.02], [0.225, 0.235, 0.225], trim, 32);
    sphere(arm, [0, 0, 0.16], [0.18, 0.19, 0.12], shell, 28);
    const shoulderRing = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.018, 10, 32), trimLight);
    shoulderRing.position.set(0, -0.02, 0.17);
    arm.add(shoulderRing);
    capsuleBetween(arm, [0, -0.06, 0.02], [side * 0.16, -0.31, 0.045], 0.15, shell);
    sphere(arm, [side * 0.16, -0.31, 0.055], [0.17, 0.17, 0.17], joint, 28);
    const elbowRing = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.018, 10, 32), trim);
    elbowRing.position.set(side * 0.16, -0.31, 0.13);
    arm.add(elbowRing);
    capsuleBetween(arm, [side * 0.16, -0.31, 0.045], [side * 0.28, -0.59, 0.13], 0.145, shell);
    const wrist = new THREE.Group();
    wrist.position.set(side * 0.28, -0.57, 0.13);
    arm.add(wrist);
    const wristRing = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.022, 10, 32), trim);
    wristRing.scale.set(1, 1, 0.72);
    wrist.add(wristRing);
    const hand = new THREE.Group();
    hand.position.set(side * 0.3, -0.65, 0.25);
    arm.add(hand);
    sphere(hand, [0, 0, 0], [0.18, 0.17, 0.13], shell, 36);
    // Four separated, softly tapered fingers create a clear open-palm greeting rather than a mitten.
    [-1, -0.33, 0.33, 1].forEach((offset) => {
      const baseX = side * (0.045 + offset * 0.052);
      const tipX = side * (0.075 + offset * 0.075);
      const tipY = -0.285 + Math.abs(offset) * 0.045;
      capsuleBetween(hand, [baseX, -0.075, 0.05], [tipX, tipY, 0.055], 0.034, shell);
      sphere(hand, [tipX, tipY, 0.055], [0.035, 0.038, 0.035], shell, 20);
    });
    capsuleBetween(hand, [-side * 0.12, 0.015, 0.075], [-side * 0.205, -0.075, 0.09], 0.041, shell);
    return { arm, hand };
  };
  const leftArm = makeArm(-1);
  const wavingArm = makeArm(1);

  // The left hand holds a small purple learning tablet, with a glowing open-book emblem.
  const tablet = new THREE.Group();
  tablet.position.set(-0.29, -0.42, 0.78);
  tablet.rotation.z = 0.14;
  leftArm.arm.add(tablet);
  roundedBox(tablet, [0, 0, 0], [0.66, 0.91, 0.085], 0.075, trim, 10);
  roundedBox(tablet, [0, 0.005, 0.047], [0.585, 0.83, 0.025], 0.055, tabletScreenMaterial, 10);
  roundedBox(tablet, [0, -0.385, 0.064], [0.085, 0.009, 0.007], 0.004, cyan, 5);
  makeBookMark(tablet, 0, 0.015, 0.068, 0.33, whiteGlow, 0.014);
  leftArm.hand.position.set(-0.31, -0.65, 0.91);

  // Short pearl legs and chunky purple-soled boots, matching the toy-like proportions in the reference.
  const legs = [];
  [-1, 1].forEach((side) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.35, -1.22, 0);
    root.add(leg);
    legs.push(leg);
    sphere(leg, [0, 0, 0.015], [0.27, 0.25, 0.28], trim, 28);
    capsuleBetween(leg, [0, -0.04, 0], [side * 0.025, -0.42, 0.015], 0.18, shell);
    sphere(leg, [side * 0.025, -0.43, 0.035], [0.19, 0.16, 0.19], joint, 24);
    sphere(leg, [side * 0.035, -0.64, 0.14], [0.31, 0.23, 0.39], shell, 42);
    sphere(leg, [side * 0.035, -0.79, 0.17], [0.31, 0.075, 0.38], trim, 36);
    // Keep the boot armour clean; the metallic sole is the single strong accent.
    sphere(leg, [side * 0.035, -0.5, 0.255], [0.2, 0.035, 0.035], trimLight, 24);
  });

  // Small soft motes, deliberately subtle so the character remains the focal point.
  const particles = [];
  const particleMaterials = [cyan, trimLight];
  for (let index = 0; index < 5; index += 1) {
    const material = particleMaterials[index % particleMaterials.length];
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.019 + (index % 2) * 0.008, 12, 8), material);
    mesh.userData.phase = index * 1.08;
    mesh.userData.side = index % 2 === 0 ? -1 : 1;
    mesh.userData.radius = 1.25 + (index % 3) * 0.15;
    root.add(mesh);
    particles.push(mesh);
  }

  const resize = (width, height) => {
    const safeWidth = Math.max(1, width);
    const safeHeight = Math.max(1, height);
    camera.aspect = safeWidth / safeHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(safeWidth, safeHeight, false);
    const fit = Math.min(safeWidth / 225, safeHeight / 150, 1.1);
    root.scale.setScalar(Math.max(0.68, fit));
  };

  return {
    root, head, body, eyes, pupils, mouth, chest, antennas, leftArm, wavingArm, particles, legs,
    glow: cyan, irisMat: iris, haloMat: halo, resize,
    disposeMaterials: [shell, trim, trimLight, dark, joint, cyan, eyeBlue, iris, pink, halo, haloTexture, whiteGlow, chestLogoMaterial, chestLogoTexture, tabletFaceMaterial, tabletScreenMaterial],
  };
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
      const waveTarget = greeting ? 1.52 : speakingMode ? 0.68 + Math.sin(t * 1.7) * 0.05 : (mode === "explaining" ? 0.82 : 0.72 + hv * 0.12);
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
        eye.scale.y = 0.9 * blinkScale(index * 0.045) * squint * (1 - 0.1 * m.happy); // retain the smaller, more balanced eye proportions
        eye.scale.x = 0.9 * (1 + 0.035 * m.happy);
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
    camera.position.set(0, 0.08, 7.7);
    camera.lookAt(0, -0.08, 0);
    scene.add(new THREE.HemisphereLight(0xf1edff, 0x302744, 1.35));
    // Soft blue-violet edge light from behind separates the shoulders and head from the background and adds depth.
    const rimLight = new THREE.DirectionalLight(0xb6dfff, 1.05);
    rimLight.position.set(3.2, 2.4, -3.4);
    scene.add(rimLight);
    const keyLight = new THREE.DirectionalLight(0xffffff, 3.3);
    keyLight.position.set(-3.5, 4.4, 5);
    scene.add(keyLight);
    const cyanLight = new THREE.PointLight(0x5ad7f0, 7, 7, 2);
    cyanLight.position.set(2.4, 0.6, 2.4);
    scene.add(cyanLight);
    const violetLight = new THREE.PointLight(0x9b72dc, 8, 8, 2);
    violetLight.position.set(-2.3, -0.7, 1.8);
    scene.add(violetLight);

    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth < 760 ? 1.25 : 1.5));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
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
