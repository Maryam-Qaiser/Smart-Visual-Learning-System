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
  [-1, 1].forEach((side) => {
    sphere(head, [side * 1.05, -0.12, 0.03], [0.28, 0.4, 0.33], shell);
    sphere(head, [side * 1.13, -0.12, 0.18], [0.2, 0.29, 0.18], trim);
    const earRing = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 10, 32), cyan);
    earRing.position.set(side * 1.15, -0.12, 0.33);
    earRing.scale.set(0.78, 1.08, 1);
    head.add(earRing);
    cylinderBetween(head, [side * 0.78, 0.74, 0.02], [side * 0.88, 1.05, 0.02], 0.047, trim);
    sphere(head, [side * 0.88, 1.1, 0.02], [0.105, 0.105, 0.105], cyan, 24);
  });

  const eyes = [];
  [-1, 1].forEach((side) => {
    const eye = new THREE.Group();
    eye.position.set(side * 0.39, 0.12, 0.785);
    head.add(eye);
    sphere(eye, [0, 0, 0], [0.225, 0.255, 0.065], eyeBlue, 28);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.038, 10, 32), cyan);
    rim.scale.set(0.83, 1.05, 1);
    eye.add(rim);
    sphere(eye, [0.018, -0.012, 0.046], [0.115, 0.15, 0.055], dark, 24);
    sphere(eye, [-0.055, 0.105, 0.103], [0.045, 0.045, 0.025], whiteGlow, 20);
    eyes.push(eye);
  });
  tube(head, [[-0.17, -0.28, 0.79], [-0.1, -0.35, 0.81], [0, -0.38, 0.82], [0.1, -0.35, 0.81], [0.17, -0.28, 0.79]], 0.022, cyan, 18);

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
  [-1, 1].forEach((side) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.36, -1.23, 0);
    root.add(leg);
    sphere(leg, [0, 0, 0], [0.25, 0.25, 0.27], trim, 24);
    cylinderBetween(leg, [0, -0.06, 0], [side * 0.025, -0.48, 0], 0.17, shell);
    sphere(leg, [side * 0.025, -0.48, 0.03], [0.18, 0.16, 0.19], joint, 22);
    sphere(leg, [side * 0.04, -0.66, 0.13], [0.3, 0.21, 0.39], shell, 28);
    roundedBox(leg, [side * 0.04, -0.79, 0.15], [0.56, 0.1, 0.65], 0.07, trim, 4);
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

  return { root, head, body, eyes, leftArm, wavingArm, particles, resize, disposeMaterials: [shell, trim, dark, joint, cyan, eyeBlue, whiteGlow] };
}

export default function RobotMascot({ name = "Learner" }) {
  const prefersReducedMotion = useReducedMotion();
  const mountRef = useRef(null);
  const modeRef = useRef("idle");
  const pointerRef = useRef({ x: 0, y: 0 });
  const sceneControlsRef = useRef(null);
  const reducedMotionRef = useRef(Boolean(prefersReducedMotion));
  const [unavailable, setUnavailable] = useState(false);
  const [mode, setMode] = useState(() => {
    const savedMode = getRobotMode();
    return savedMode === "idle" ? "waving" : savedMode;
  });

  useEffect(() => subscribeRobotMode(setMode), []);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    if (mode !== "waving") return undefined;
    const timer = window.setTimeout(() => {
      setMode((current) => current === "waving" ? "idle" : current);
    }, prefersReducedMotion ? 0 : 2400);
    return () => window.clearTimeout(timer);
  }, [mode, prefersReducedMotion]);

  useEffect(() => {
    reducedMotionRef.current = Boolean(prefersReducedMotion);
    sceneControlsRef.current?.sync();
  }, [prefersReducedMotion]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return undefined;

    let renderer;
    let robot;
    let observer;
    let rafId = null;
    let disposed = false;
    let visible = true;
    let elapsed = 0;
    let previousFrame = null;
    const pointer = pointerRef.current;
    const toDispose = [];

    const draw = (timestamp) => {
      if (disposed || !renderer || !robot) return;
      if (previousFrame !== null && !reducedMotionRef.current) elapsed += Math.min((timestamp - previousFrame) / 1000, 0.05);
      previousFrame = timestamp;

      if (!reducedMotionRef.current) {
        const t = elapsed;
        const activeWave = modeRef.current === "waving" || modeRef.current === "welcoming";
        const targetY = Math.sin(t * 0.82) * 0.075;
        robot.root.position.y += (targetY - robot.root.position.y) * 0.055;
        robot.root.rotation.y += ((Math.sin(t * 0.43) * 0.075 + pointer.x * 0.15) - robot.root.rotation.y) * 0.045;
        robot.root.rotation.x += ((pointer.y * 0.09) - robot.root.rotation.x) * 0.045;
        robot.body.rotation.z = Math.sin(t * 0.72) * 0.018;
        robot.body.scale.y = 1 + Math.sin(t * 0.9) * 0.012;
        robot.head.rotation.y = Math.sin(t * 0.68) * 0.12 + pointer.x * 0.12;
        robot.head.rotation.x = Math.sin(t * 0.52) * 0.035 - pointer.y * 0.075;
        robot.head.rotation.z = modeRef.current === "thinking" ? -0.1 + Math.sin(t * 0.65) * 0.025 : Math.sin(t * 0.45) * 0.018;
        const waveTarget = activeWave ? 2.1 : (modeRef.current === "explaining" ? -0.12 : 0.035);
        robot.wavingArm.arm.rotation.z += (waveTarget + (activeWave ? Math.sin(t * 7.2) * 0.14 : Math.sin(t * 0.8) * 0.035) - robot.wavingArm.arm.rotation.z) * 0.09;
        robot.wavingArm.hand.rotation.z = activeWave ? Math.sin(t * 7.2 + 0.5) * 0.25 : 0;
        robot.leftArm.arm.rotation.z = -0.04 + Math.sin(t * 0.85 + 1.4) * 0.045 + (modeRef.current === "explaining" ? -0.16 : 0);

        const blink = (offset) => {
          const phase = (t + offset) % 5.8;
          let close = 0;
          if (phase > 4.82 && phase < 5.06) {
            const progress = (phase - 4.82) / 0.24;
            close = Math.sin(progress * Math.PI);
          }
          return Math.max(0.08, 1 - close * 0.94);
        };
        robot.eyes[0].scale.y = blink(0);
        robot.eyes[1].scale.y = blink(0.045);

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
      if (!reducedMotionRef.current && visible && !document.hidden) rafId = window.requestAnimationFrame(draw);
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
  };

  const welcome = () => setRobotMode("welcoming", { durationMs: 2800 });
  const message = greetingFor(mode, name || "Learner");

  return <div className={"svls-robot-stage is-" + mode}>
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
      onPointerMove={handlePointerMove}
      onPointerLeave={resetPointer}
    >
      <span className="svls-robot-art" ref={mountRef} aria-hidden="true" />
      {unavailable && <span className="svls-robot-unavailable">3D mascot is unavailable in this browser.</span>}
    </button>
    <div className="svls-robot-speech" role="status" aria-live="polite" aria-atomic="true">
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={mode + "-" + name} initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={prefersReducedMotion ? undefined : { opacity: 0, y: -3 }} transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}>{message}</motion.span>
      </AnimatePresence>
    </div>
    <span className="svls-robot-spark robot-spark-one" aria-hidden="true">✦</span>
    <span className="svls-robot-spark robot-spark-two" aria-hidden="true">✧</span>
  </div>;
}
