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

const ENTRANCE_DURATION_SEC = 2.05;

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const damp = (current, target, rate, dt) => current + (target - current) * (1 - Math.exp(-rate * dt));
const smootherstep = (progress) => progress * progress * progress * (progress * (progress * 6 - 15) + 10);

// Reuse a single WebGL renderer for the mascot across StrictMode remounts and route
// navigations so we never exceed browser WebGL context limits or force context loss.
let cachedRenderer = null;

function acquireRobotRenderer() {
  if (cachedRenderer) {
    const gl = cachedRenderer.getContext?.();
    if (!gl || gl.isContextLost()) {
      try { cachedRenderer.dispose(); } catch { /* ignore stale renderer */ }
      cachedRenderer.domElement.remove();
      cachedRenderer = null;
      cachedEnvironment = null;
    }
  }
  if (!cachedRenderer) {
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.className = "svls-robot-webgl";
    renderer.domElement.setAttribute("aria-hidden", "true");
    cachedRenderer = renderer;
  }
  return cachedRenderer;
}

function disposeMaterial(material) {
  if (!material) return;
  for (const [key, value] of Object.entries(material)) {
    if (key !== "envMap" && value && value.isTexture && typeof value.dispose === "function") {
      value.dispose();
    }
  }
  if (typeof material.dispose === "function") material.dispose();
}

function greetingFor(mode, name) {
  if (mode === "thinking") return "I’m working through your notes…";
  if (mode === "welcoming") return "Great to see you, " + name + "!";
  if (mode === "speaking") return "Ready to explore your notes?";
  if (mode === "explaining") return "Let’s make this easier to understand.";
  if (mode === "idle") return "Ready when you are.";
  if (mode === "entrance_rotation") return "";
  return "Hi, " + name + "! 👋";
}

// Studio-style reflection environment generated in code (no image assets). Cached with the shared renderer.
let cachedEnvironment = null;

function acquireEnvironment(renderer) {
  if (cachedEnvironment) return cachedEnvironment;
  try {
    const generator = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    cachedEnvironment = generator.fromScene(room, 0.04).texture;
    generator.dispose();
    room.dispose?.();
  } catch {
    cachedEnvironment = null; // the robot still renders with direct lights only
  }
  return cachedEnvironment;
}

function createRobot(scene, camera, renderer, environment) {
  const reflect = (intensity) => (environment ? { envMap: environment, envMapIntensity: intensity } : {});
  const shell = new THREE.MeshPhysicalMaterial({
    color: 0xf2efff,
    metalness: 0.56,
    roughness: 0.2,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
    sheen: 0.45,
    sheenColor: new THREE.Color(0xb9a2ff),
    sheenRoughness: 0.5,
    ...reflect(0.38),
  });
  const trim = new THREE.MeshPhysicalMaterial({
    color: 0x8754e8,
    metalness: 0.68,
    roughness: 0.2,
    clearcoat: 1,
    clearcoatRoughness: 0.1,
    emissive: 0x29105d,
    emissiveIntensity: 0.32,
    ...reflect(0.65),
  });
  const dark = new THREE.MeshPhysicalMaterial({
    color: 0x111427,
    metalness: 0.36,
    roughness: 0.12,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    ...reflect(0.4),
  });
  const joint = new THREE.MeshStandardMaterial({ color: 0x27253b, metalness: 0.75, roughness: 0.3, ...reflect(0.45) });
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
  const iris = new THREE.MeshStandardMaterial({ color: 0x0f6fc0, emissive: 0x0b78d6, emissiveIntensity: 0.7, metalness: 0.3, roughness: 0.2 });
  const irisDeep = new THREE.MeshStandardMaterial({ color: 0x08335c, emissive: 0x00417a, emissiveIntensity: 0.5, metalness: 0.4, roughness: 0.2 });
  const irisGlow = new THREE.MeshStandardMaterial({ color: 0x60efff, emissive: 0x00bde8, emissiveIntensity: 1.1, metalness: 0.2, roughness: 0.25 });
  const whiteGlow = new THREE.MeshBasicMaterial({ color: 0xd8ffff });
  const softWhite = new THREE.MeshBasicMaterial({ color: 0xd8ffff, transparent: true, opacity: 0.6, depthWrite: false });
  const glass = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.08, depthWrite: false });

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

  // A ring whose axis follows a direction (wrist cuffs).
  const ringAlong = (parent, position, direction, radius, tubeRadius, material) => {
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, tubeRadius, 10, 36), material);
    mesh.position.set(position[0], position[1], position[2]);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(direction[0], direction[1], direction[2]).normalize());
    parent.add(mesh);
    return mesh;
  };

  const head = new THREE.Group();
  head.position.set(0, 0.76, 0);
  root.add(head);
  sphere(head, [0, 0, 0], [1.13, 0.91, 0.73], shell, 48);
  // Polished bezel framing the dark glass visor, plus a faint reflection streak across the glass.
  roundedBox(head, [0, -0.04, 0.625], [1.88, 0.99, 0.19], 0.31, shell, 7);
  roundedBox(head, [0, -0.04, 0.65], [1.76, 0.88, 0.2], 0.28, dark, 7);
  const glare = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.07), glass);
  glare.position.set(-0.55, 0.31, 0.753);
  glare.rotation.z = -0.32;
  head.add(glare);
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
    sphere(antenna, [0, 0.01, 0], [0.095, 0.05, 0.095], joint, 20);
    cylinderBetween(antenna, [0, 0, 0], [side * 0.1, 0.31, 0], 0.047, trim);
    sphere(antenna, [side * 0.1, 0.36, 0], [0.105, 0.105, 0.105], cyan, 24);
    antennas.push(antenna);
  });

  // Eyes: recessed socket, domed eyeball, layered iris and pupil, with highlights fixed to the eye
  // (they stay put like a real reflection while the iris moves) and an eyelid used for expressions.
  const eyes = [];
  const pupils = [];
  const lids = [];
  [-1, 1].forEach((side) => {
    const eye = new THREE.Group();
    eye.position.set(side * 0.39, 0.12, 0.785);
    head.add(eye);
    sphere(eye, [0, 0, -0.012], [0.248, 0.278, 0.05], dark, 28);
    sphere(eye, [0, 0, 0], [0.225, 0.255, 0.065], eyeBlue, 32);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.038, 10, 32), cyan);
    rim.scale.set(0.83, 1.05, 1);
    eye.add(rim);
    const pupil = new THREE.Group();
    eye.add(pupil);
    sphere(pupil, [0.01, -0.01, 0.04], [0.17, 0.2, 0.05], iris, 32);
    sphere(pupil, [0.012, -0.012, 0.058], [0.135, 0.165, 0.05], irisDeep, 28);
    sphere(pupil, [0.014, -0.014, 0.074], [0.085, 0.11, 0.045], dark, 24);
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.012, 8, 24, Math.PI * 0.7), irisGlow);
    arc.position.set(0.01, -0.012, 0.07);
    arc.rotation.z = -Math.PI / 2 - Math.PI * 0.35;
    arc.scale.set(0.86, 1.05, 1);
    pupil.add(arc);
    sphere(eye, [-0.07, 0.1, 0.112], [0.05, 0.05, 0.022], whiteGlow, 20);
    sphere(eye, [0.075, -0.095, 0.104], [0.022, 0.022, 0.015], softWhite, 16);
    const lid = sphere(eye, [0, 0.56, 0.1], [0.262, 0.17, 0.07], dark, 24);
    lid.visible = false;
    eyes.push(eye);
    pupils.push(pupil);
    lids.push(lid);
  });
  // The mouth pivots about its own centre, so scaling it opens/widens it without sliding it.
  const mouth = new THREE.Group();
  mouth.position.set(0, -0.31, 0.8);
  head.add(mouth);
  tube(mouth, [[-0.17, 0.03, -0.01], [-0.1, -0.04, 0.01], [0, -0.07, 0.02], [0.1, -0.04, 0.01], [0.17, 0.03, -0.01]], 0.022, cyan, 18);

  // Flexible neck and rounded torso.
  const body = new THREE.Group();
  body.position.y = -0.67;
  root.add(body);
  cylinderBetween(body, [0, 0.46, 0], [0, 0.67, 0], 0.26, joint);
  sphere(body, [0, 0, 0], [0.73, 0.75, 0.56], shell, 40);
  roundedBox(body, [0, 0.03, 0.5], [0.91, 0.66, 0.16], 0.24, shell, 6);
  // Chest: an inset dark display behind the ring so the glowing book mark reads like a screen.
  const display = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 40), dark);
  display.rotation.x = Math.PI / 2;
  display.position.set(0, 0.06, 0.585);
  body.add(display);
  const chest = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.037, 10, 48), trim);
  chest.position.set(0, 0.06, 0.605);
  body.add(chest);
  // Open-book mark built from two glowing page strokes.
  tube(body, [[-0.16, -0.02, 0.63], [-0.16, 0.16, 0.63], [-0.02, 0.12, 0.64], [0, 0.07, 0.64], [0.02, 0.12, 0.64], [0.16, 0.16, 0.63], [0.16, -0.02, 0.63], [0.02, 0.02, 0.64], [0, 0.07, 0.64], [-0.02, 0.02, 0.64], [-0.16, -0.02, 0.63]], 0.014, cyan, 40);
  sphere(body, [0, -0.35, 0.5], [0.42, 0.08, 0.08], trim, 24);
  // Waist belt: a slim trim ring that follows the torso's section.
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.03, 10, 56), trim);
  belt.rotation.x = Math.PI / 2;
  belt.position.set(0, -0.5, 0);
  belt.scale.set(1, 0.76, 1);
  body.add(belt);

  // Articulated arms. The viewer-right arm pivots at the shoulder for the greeting wave.
  const makeArm = (side) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.65, 0.19, 0.02);
    body.add(arm);
    sphere(arm, [0, 0, 0], [0.25, 0.26, 0.25], trim, 28);
    sphere(arm, [0, 0, 0.14], [0.16, 0.17, 0.15], shell, 24);
    cylinderBetween(arm, [0, -0.05, 0], [side * 0.17, -0.32, 0.01], 0.14, shell);
    sphere(arm, [side * 0.17, -0.32, 0.01], [0.17, 0.17, 0.17], joint, 24);
    cylinderBetween(arm, [side * 0.17, -0.32, 0.01], [side * 0.3, -0.61, 0.07], 0.125, shell);
    ringAlong(arm, [side * 0.294, -0.595, 0.068], [side * 0.13, -0.29, 0.06], 0.108, 0.026, trim); // wrist cuff
    const hand = new THREE.Group();
    hand.position.set(side * 0.31, -0.68, 0.1);
    arm.add(hand);
    sphere(hand, [0, 0, 0], [0.17, 0.19, 0.14], shell, 28);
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
  [-1, 1].forEach((side) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.36, -1.23, 0);
    root.add(leg);
    sphere(leg, [0, 0, 0], [0.25, 0.25, 0.27], trim, 24);
    cylinderBetween(leg, [0, -0.06, 0], [side * 0.025, -0.48, 0], 0.17, shell);
    sphere(leg, [side * 0.025, -0.48, 0.03], [0.18, 0.16, 0.19], joint, 22);
    sphere(leg, [side * 0.04, -0.66, 0.13], [0.3, 0.21, 0.39], shell, 32);
    roundedBox(leg, [side * 0.04, -0.79, 0.15], [0.56, 0.1, 0.65], 0.07, trim, 4);
    roundedBox(leg, [side * 0.04, -0.79, 0.475], [0.4, 0.024, 0.03], 0.012, cyan, 3); // thin sole accent
  });

  // A few lightweight emissive motes rise around the character.
  const particles = [];
  const particleMaterials = [cyan, trim];
  for (let index = 0; index < 7; index += 1) {
    const material = particleMaterials[index % particleMaterials.length];
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.025 + (index % 3) * 0.008, 12, 8), material);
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

  return {
    root, head, body, eyes, pupils, lids, mouth, chest, antennas, leftArm, wavingArm, particles, glow: cyan, resize,
    disposeMaterials: [shell, trim, dark, joint, cyan, eyeBlue, iris, irisDeep, irisGlow, whiteGlow, softWhite, glass],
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
  const modeRef = useRef("idle");
  const pointerRef = useRef({ x: 0, y: 0 });
  const hoverRef = useRef(false);
  const voiceSpeakingRef = useRef(false);
  const nameRef = useRef(name || "Learner");
  const sceneControlsRef = useRef(null);
  const reducedMotionRef = useRef(initialReduced);
  const entranceCompletedRef = useRef(initialReduced);
  const [unavailable, setUnavailable] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [mode, setMode] = useState(() => getRobotMode());
  const voice = useRobotVoice();
  const [entranceCompleted, setEntranceCompleted] = useState(() => (
    initialReduced || !["idle", "entrance_rotation"].includes(getRobotMode())
  ));

  useEffect(() => subscribeRobotMode((nextMode) => {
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

  // The sequence in robotState asks the mascot for each line, so the bubble text and the spoken text are always the same string.
  useEffect(() => {
    const unregister = registerRobotSpeaker((line) => speakRobotLine(greetingFor(line, nameRef.current)));
    return () => {
      unregister();
      stopRobotSpeech();
    };
  }, []);

  useEffect(() => {
    entranceCompletedRef.current = initialReduced;
    setEntranceCompleted(initialReduced);
    startDashboardEntrance({ reducedMotion: initialReduced });
    return () => {
      resetDashboardEntrance();
    };
    // Run once per Dashboard mount so re-renders or name updates do not restart the entrance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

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
    let observer;
    let rafId = null;
    let disposed = false;
    let contextLost = false;
    let visible = true;
    let elapsed = 0;
    let previousFrame = null;
    let entranceElapsed = 0;
    let entranceDone = false;
    let lastMode = modeRef.current;
    let baseYaw = 0;
    const expr = { squash: 0, tilt: 0, lid: 0 };
    const blink = { next: 1.5 + Math.random() * 2, startedAt: -1, duration: 0.16, doubleAt: null };
    const pointer = pointerRef.current;
    const toDispose = [];

    const draw = (timestamp) => {
      if (disposed || contextLost || !renderer || !robot) return;
      const dt = previousFrame !== null && !reducedMotionRef.current
        ? Math.min((timestamp - previousFrame) / 1000, 0.05)
        : 0;
      elapsed += dt;
      previousFrame = timestamp;

      if (!reducedMotionRef.current) {
        const t = elapsed;
        const activeMode = modeRef.current;
        if (activeMode === "entrance_rotation" && lastMode !== "entrance_rotation") {
          entranceElapsed = 0;
          entranceDone = false;
        }
        lastMode = activeMode;

        const inEntrance = activeMode === "entrance_rotation";
        const greeting = activeMode === "waving" || activeMode === "welcoming";
        const speaking = activeMode === "speaking";
        const talking = voiceSpeakingRef.current || speaking; // lip movement follows the actual audio when there is any
        const thinking = activeMode === "thinking";
        const explaining = activeMode === "explaining";
        const hovering = hoverRef.current;

        let entranceYaw = 0;
        let turnLift = 0;
        let turnPitch = 0;
        let turnArmPoise = 0;
        let cyanGlowBoost = 0;

        if (inEntrance) {
          entranceElapsed += dt;
          const progress = clamp(entranceElapsed / ENTRANCE_DURATION_SEC, 0, 1);
          const easedTurn = smootherstep(progress);
          const turnEnvelope = Math.sin(progress * Math.PI);
          entranceYaw = easedTurn * Math.PI * 2;
          turnLift = turnEnvelope * 0.095;
          turnPitch = turnEnvelope * 0.045;
          turnArmPoise = turnEnvelope * 0.14;
          cyanGlowBoost = turnEnvelope * 0.4;

          if (progress >= 1 && !entranceDone) {
            entranceDone = true;
            entranceYaw = 0;
            completeEntranceRotation();
          }
        }

        const targetY = Math.sin(t * 0.82) * (hovering ? 0.105 : 0.12) + turnLift;
        robot.root.position.y = damp(robot.root.position.y, targetY, 4.2, dt);
        if (stage) {
          const lift = clamp((robot.root.position.y / 0.15 + 1) / 2, 0, 1);
          stage.style.setProperty("--robot-shadow-x", (1.1 - lift * 0.27).toFixed(3));
          stage.style.setProperty("--robot-shadow-y", (1.02 - lift * 0.08).toFixed(3));
          stage.style.setProperty("--robot-shadow-opacity", (0.86 - lift * 0.3 + (hovering ? 0.025 : 0)).toFixed(3));
        }

        const targetBaseYaw = inEntrance
          ? 0
          : Math.sin(t * 0.43) * 0.075 + pointer.x * 0.17 + (hovering ? 0.035 : 0);
        baseYaw = damp(baseYaw, targetBaseYaw, inEntrance ? 7.5 : 3.6, dt);
        robot.root.rotation.y = baseYaw + entranceYaw;

        const targetRootX = inEntrance
          ? turnPitch
          : pointer.y * 0.105 + (greeting ? -0.02 : 0);
        robot.root.rotation.x = damp(robot.root.rotation.x, targetRootX, 4.2, dt);

        const targetBodyRoll = inEntrance
          ? 0
          : Math.sin(t * 0.72) * 0.022 + (greeting ? -0.024 : hovering ? -0.012 : 0);
        robot.body.rotation.z = damp(robot.body.rotation.z, targetBodyRoll, 5, dt);
        robot.body.scale.y = 1 + Math.sin(t * 0.9) * 0.016;

        const targetHeadY = inEntrance
          ? 0
          : greeting || speaking
            ? pointer.x * 0.08
            : Math.sin(t * 0.68) * 0.105 + pointer.x * (hovering ? 0.17 : 0.12);
        const targetHeadX = inEntrance
          ? turnPitch * 0.5
          : Math.sin(t * 0.52) * 0.045 - pointer.y * 0.1 + (greeting ? 0.035 : talking ? Math.sin(t * 2.8) * 0.032 : 0);
        const targetHeadZ = inEntrance
          ? 0
          : thinking
            ? -0.1 + Math.sin(t * 0.65) * 0.025
            : Math.sin(t * 0.45) * 0.025 + (greeting ? 0.055 : speaking ? 0.028 : hovering ? -0.025 : 0);
        robot.head.rotation.y = damp(robot.head.rotation.y, targetHeadY, inEntrance ? 8 : 5.5, dt);
        robot.head.rotation.x = damp(robot.head.rotation.x, targetHeadX, inEntrance ? 8 : 5.5, dt);
        robot.head.rotation.z = damp(robot.head.rotation.z, targetHeadZ, inEntrance ? 8 : 5.5, dt);

        const waveTarget = inEntrance
          ? 0.04 + turnArmPoise
          : greeting
            ? 2.1 + Math.sin(t * 7.2) * 0.14
            : speaking
              ? 0.24 + Math.sin(t * 2.5) * 0.045
              : explaining
                ? -0.12 + Math.sin(t * 0.8) * 0.035
                : (hovering ? 0.16 : 0.035) + Math.sin(t * 0.8) * 0.035;
        robot.wavingArm.arm.rotation.z = damp(robot.wavingArm.arm.rotation.z, waveTarget, 6.2, dt);

        const handTarget = greeting ? Math.sin(t * 7.2 + 0.5) * 0.25 : speaking ? Math.sin(t * 3.1) * 0.06 : 0;
        robot.wavingArm.hand.rotation.z = damp(robot.wavingArm.hand.rotation.z, handTarget, 8.5, dt);

        const leftTarget = inEntrance
          ? -0.04 - turnArmPoise
          : -0.04 + Math.sin(t * 0.85 + 1.4) * 0.045 + (explaining ? -0.16 : speaking ? -0.08 : 0);
        robot.leftArm.arm.rotation.z = damp(robot.leftArm.arm.rotation.z, leftTarget, 6, dt);
        robot.leftArm.arm.position.y = 0.19 + Math.sin(t * 0.86 + 1.2) * 0.018;
        robot.wavingArm.arm.position.y = 0.19 + Math.sin(t * 0.86 + 0.4) * 0.018;

        robot.antennas.forEach((antenna, index) => {
          const targetAntenna = Math.sin(t * 1.12 + index * 1.5) * 0.055 + (inEntrance ? 0 : pointer.x * 0.018);
          antenna.rotation.z = damp(antenna.rotation.z, targetAntenna, 7, dt);
        });

        robot.chest.scale.setScalar(1 + Math.sin(t * 2.1) * 0.025 + (greeting ? 0.015 : speaking ? 0.01 : 0));
        robot.glow.emissiveIntensity = 1.8 + Math.sin(t * 2.1) * 0.08 + cyanGlowBoost + (greeting ? 0.16 : 0);

        const targetMouthY = thinking
          ? 0.82 + Math.sin(t * 0.7) * 0.035
          : talking
            ? 0.9 + Math.abs(Math.sin(t * 6.4)) * 0.26 * (0.65 + 0.35 * Math.sin(t * 1.9))
            : greeting
              ? 1.12
              : 1;
        robot.mouth.scale.y = damp(robot.mouth.scale.y, targetMouthY, 10, dt);
        robot.mouth.scale.x = damp(robot.mouth.scale.x, thinking ? 0.9 : greeting || talking ? 1.1 : 1, 6, dt);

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
        // Expression layer: kind eyes while greeting/talking, a half-lowered lid when thinking.
        expr.squash = damp(expr.squash, greeting || talking ? 0.07 : hovering ? 0.04 : 0, 6, dt);
        expr.tilt = damp(expr.tilt, thinking ? 0.08 : greeting || talking ? -0.06 : 0, 5, dt);
        expr.lid = damp(expr.lid, thinking ? 0.38 : explaining ? 0.14 : 0, 5, dt);
        robot.eyes.forEach((eye, index) => {
          eye.scale.y = blinkScale(index * 0.045) * (1 - expr.squash);
          eye.rotation.z = (index === 0 ? -1 : 1) * expr.tilt;
          const lid = robot.lids[index];
          lid.visible = expr.lid > 0.012;
          lid.position.y = 0.56 - expr.lid * 0.4;
        });
        robot.pupils.forEach((pupil, index) => {
          const targetPupilX = inEntrance ? 0 : Math.sin(t * 0.72 + index * 0.65) * 0.012 + pointer.x * (hovering ? 0.035 : 0.018);
          const targetPupilY = inEntrance ? 0 : Math.cos(t * 0.56 + index * 0.7) * 0.008 - pointer.y * (hovering ? 0.022 : 0.01);
          pupil.position.x = damp(pupil.position.x, targetPupilX, 9, dt);
          pupil.position.y = damp(pupil.position.y, targetPupilY, 9, dt);
        });

        robot.particles.forEach((particle, index) => {
          const angle = t * (0.32 + index * 0.012) + particle.userData.phase;
          particle.position.set(
            Math.cos(angle) * particle.userData.radius,
            -0.12 + Math.sin(angle * 1.23) * 1.15,
            0.42 + Math.sin(angle) * 0.22,
          );
        });
      }

      renderer.render(scene, camera);
      if (!reducedMotionRef.current && visible && !document.hidden && !contextLost) {
        rafId = window.requestAnimationFrame(draw);
      } else {
        rafId = null;
      }
    };

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
    camera.position.set(0, 0.05, 8.8);
    camera.lookAt(0, -0.04, 0);
    scene.add(new THREE.HemisphereLight(0xe7e4ff, 0x29203d, 1.35));
    const keyLight = new THREE.DirectionalLight(0xffffff, 3.1);
    keyLight.position.set(-3.5, 4.4, 5);
    scene.add(keyLight);
    const cyanLight = new THREE.PointLight(0x38dfff, 13, 8, 2);
    cyanLight.position.set(2.4, 0.6, 2.4);
    scene.add(cyanLight);
    const violetLight = new THREE.PointLight(0x9a55ff, 15, 8, 2);
    violetLight.position.set(-2.3, -0.7, 1.8);
    scene.add(violetLight);
    const rimLight = new THREE.DirectionalLight(0x8fdcff, 1.5);
    rimLight.position.set(3.2, 2.4, -3.4);
    scene.add(rimLight);

    try {
      renderer = acquireRobotRenderer();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth < 760 ? 1.25 : 1.5));
      mount.appendChild(renderer.domElement);
      robot = createRobot(scene, camera, renderer, acquireEnvironment(renderer));
      const bounds = mount.getBoundingClientRect();
      robot.resize(bounds.width, bounds.height);

      const handleContextLost = (event) => {
        event.preventDefault();
        contextLost = true;
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
        previousFrame = null;
      };
      const handleContextRestored = () => {
        contextLost = false;
        sceneControlsRef.current?.sync();
      };
      renderer.domElement.addEventListener("webglcontextlost", handleContextLost);
      renderer.domElement.addEventListener("webglcontextrestored", handleContextRestored);
      toDispose.push(() => {
        renderer.domElement.removeEventListener("webglcontextlost", handleContextLost);
        renderer.domElement.removeEventListener("webglcontextrestored", handleContextRestored);
      });

      const resizeScene = (box) => {
        const size = box && Number.isFinite(box.width) ? box : mount.getBoundingClientRect();
        if (size && robot && !contextLost) {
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

      const handleVisibility = () => controls.sync();
      document.addEventListener("visibilitychange", handleVisibility);
      toDispose.push(() => document.removeEventListener("visibilitychange", handleVisibility));

      const controls = {
        sync() {
          if (disposed || contextLost || !renderer) return;
          if (observer) {
            const rect = mount.getBoundingClientRect();
            visible = rect.bottom > 0 && rect.top < window.innerHeight;
          }
          if (reducedMotionRef.current && robot) {
            robot.root.rotation.set(0, 0, 0);
            robot.root.position.set(0, 0, 0);
            robot.head.rotation.set(0, 0, 0);
            robot.body.rotation.set(0, 0, 0);
            robot.wavingArm.arm.rotation.z = 0.035;
            robot.wavingArm.hand.rotation.z = 0;
            robot.leftArm.arm.rotation.z = -0.04;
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
        robot.disposeMaterials.forEach(disposeMaterial);
        scene.clear();
        robot = null;
      }
      if (renderer) {
        renderer.renderLists?.dispose?.();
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
        robot.disposeMaterials.forEach(disposeMaterial);
        scene.clear();
      }
      if (renderer) {
        renderer.renderLists?.dispose?.();
        if (renderer.domElement.parentNode === mount) {
          mount.removeChild(renderer.domElement);
        }
      }
    };
  }, []);

  const handlePointerMove = (event) => {
    if (prefersReducedMotion || event.pointerType === "touch") return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    pointerRef.current.x = Math.max(-1, Math.min(1, ((event.clientX - bounds.left) / bounds.width - 0.5) * 2));
    pointerRef.current.y = Math.max(-1, Math.min(1, ((event.clientY - bounds.top) / bounds.height - 0.5) * 2));
  };

  const resetPointer = () => {
    pointerRef.current.x = 0;
    pointerRef.current.y = 0;
    hoverRef.current = false;
    setHovered(false);
  };

  const handlePointerEnter = () => {
    hoverRef.current = true;
    setHovered(true);
  };

  const welcome = () => {
    if (modeRef.current === "entrance_rotation") return;
    setRobotMode("waving", { durationMs: 2400, returnTo: "idle" });
  };

  const showSpeech = (entranceCompleted && mode !== "entrance_rotation") || mode === "thinking" || mode === "explaining";
  const message = showSpeech ? greetingFor(mode, name || "Learner") : "";

  return <div className={"svls-robot-stage is-" + mode + (hovered ? " is-hovered" : "")}>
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
      onPointerMove={handlePointerMove}
      onPointerLeave={resetPointer}
    >
      <span className="svls-robot-art" ref={mountRef} aria-hidden="true" />
      {unavailable && <span className="svls-robot-unavailable">3D mascot is unavailable in this browser.</span>}
    </button>
    <VoiceControls />
    <div className="svls-robot-speechstack">
    <AnimatePresence initial={false}>
      {showSpeech && (
        <motion.div
          key="speech-bubble"
          className="svls-robot-speech"
          role="status"
          aria-live="polite"
          aria-atomic="true"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 8, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0, y: 4, scale: 0.97 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.34, ease: [0.22, 1, 0.36, 1] }}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={mode}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] }}
            >
              {message}
            </motion.span>
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
    </div>
    <span className="svls-robot-spark robot-spark-one" aria-hidden="true">✦</span>
    <span className="svls-robot-spark robot-spark-two" aria-hidden="true">✧</span>
  </div>;
}
