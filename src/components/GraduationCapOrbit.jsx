import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createCapMaterials, createGraduationCap, setCapGlow } from "../lib/graduationCapModel.js";
import { createHoloPlatform, createOrbitRing, orbitTrailHit } from "../lib/holoPlatform.js";
import "./GraduationCapOrbit.css";

/* Dashboard hero: three graduation caps share ONE circular orbit, 120° apart, above a stationary holographic platform.
   Orbit: for cap i, angle θi = t·ω + i·2π/3, position = (R·sin θ, y, R·cos θ). +z points at the camera, so the cap
   at θ = 0 is the foreground cap. Perspective projection then makes the near cap largest and the far cap smallest;
   a small extra scale/brightness term makes that depth read clearly. Nothing here is a rotating group. */

const ORBIT_RADIUS = 3.5;
const ORBIT_HEIGHT = 2.85;
const ORBIT_SPEED = 0.36; // rad/s → one full lap ≈ 17.5 s, each cap takes the front every ≈ 5.8 s
const CAP_COUNT = 3;
const CAP_BASE_SCALE = 1.2;
const RING_HEIGHT_OFFSET = -0.34; // the ring runs through the crowns, so the caps visibly ride on it


function createGlowTexture(inner, outer) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export default function GraduationCapOrbit({ className = "" }) {
  const hostRef = useRef(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch (error) {
      setFailed(true);
      return undefined;
    }
    const mobile = window.matchMedia("(max-width: 760px)").matches;
    const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.className = "svls-cap-orbit__canvas";
    renderer.domElement.setAttribute("aria-hidden", "true");
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
    const lookAt = new THREE.Vector3(0, 1.45, 0);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment();
    const envTarget = pmrem.fromScene(envScene, 0.04);
    envScene.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });

    // Lights: cool key from above-front, purple rim from behind, cyan + violet glow from the platform itself.
    scene.add(new THREE.HemisphereLight(0xb9a4ff, 0x1a0b45, 0.55));
    const key = new THREE.DirectionalLight(0xe8dcff, 1.0);
    key.position.set(-3.5, 8, 6);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x8a5bff, 1.3);
    rim.position.set(4, 4, -6);
    scene.add(rim);
    const cyanGlow = new THREE.PointLight(0x35d4ff, 14, 11, 1.6);
    cyanGlow.position.set(-2.4, 0.9, 2.2);
    scene.add(cyanGlow);
    const violetGlow = new THREE.PointLight(0xa05bff, 16, 11, 1.6);
    violetGlow.position.set(2.4, 0.9, -1.2);
    scene.add(violetGlow);

    const platform = createHoloPlatform(envTarget.texture);
    scene.add(platform.group);

    // Upper orbital ring: same radius and height as the caps' path, completely separate from the platform below.
    const orbitRing = createOrbitRing(ORBIT_RADIUS, ORBIT_SPEED);
    orbitRing.group.position.y = ORBIT_HEIGHT + RING_HEIGHT_OFFSET;
    orbitRing.group.renderOrder = 3;
    scene.add(orbitRing.group);

    // Each cap gets its own materials so its glow can be driven independently (foreground cap stronger, ring reflections).
    const glowTexture = createGlowTexture("rgba(150,95,255,.55)", "rgba(120,80,255,0)");
    const shadowTexture = createGlowTexture("rgba(8,2,30,.75)", "rgba(8,2,30,0)");
    const caps = Array.from({ length: CAP_COUNT }, (_, index) => {
      const materials = createCapMaterials(envTarget.texture);
      const cap = createGraduationCap(materials, index * 2.1);
      scene.add(cap.group);
      // Soft ambient halo behind the cap; only really visible on the foreground cap.
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, toneMapped: false }));
      halo.renderOrder = 2;
      scene.add(halo);
      // Soft contact shadow cast onto the platform by this cap.
      const shadowMaterial = new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false, toneMapped: false });
      const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 32), shadowMaterial);
      shadow.rotation.x = -Math.PI / 2;
      shadow.renderOrder = 1;
      scene.add(shadow);
      return { ...cap, materials, halo, shadow, offset: (index / CAP_COUNT) * Math.PI * 2, last: new THREE.Vector3(), initialised: false };
    });


    const fit = () => {
      const width = Math.max(host.clientWidth, 1);
      const height = Math.max(host.clientHeight, 1);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      const fov = THREE.MathUtils.degToRad(camera.fov);
      const halfWidth = 5.0; // platform + orbit + cap half-width
      const halfHeight = 3.9; // base to the top of the highest cap
      const distance = Math.max(halfWidth / (Math.tan(fov / 2) * camera.aspect), halfHeight / Math.tan(fov / 2));
      camera.position.set(0, lookAt.y + 0.7 + distance * 0.15, distance);
      camera.lookAt(lookAt);
      camera.updateProjectionMatrix();
    };

    const frame = (time, dt) => {
      platform.update(time);
      orbitRing.update(time);
      cyanGlow.intensity = 13 + Math.sin(time * 1.7) * 3;
      violetGlow.intensity = 15 + Math.sin(time * 1.3 + 1.2) * 3;
      caps.forEach((cap, index) => {
        const theta = time * ORBIT_SPEED + cap.offset;
        const sin = Math.sin(theta);
        const cos = Math.cos(theta);
        const bob = Math.sin(time * 1.25 + index * 2.1) * 0.09;
        const x = ORBIT_RADIUS * sin;
        const z = ORBIT_RADIUS * cos;
        const y = ORBIT_HEIGHT + bob;
        cap.group.position.set(x, y, z);
        // Front-ness 1 at the foreground, 0 at the back: drives a gentle extra scale on top of perspective.
        const front = (cos + 1) / 2;
        const scale = CAP_BASE_SCALE * (0.86 + 0.3 * front);
        cap.group.scale.setScalar(scale);
        // Caps keep their mortarboard facing the viewer and swing slightly with the orbit tangent; a slow tilt adds life.
        cap.group.rotation.set(Math.sin(time * 0.9 + index) * 0.03, -theta * 0.28 + Math.sin(time * 0.6 + index * 1.4) * 0.06, Math.cos(time * 0.8 + index * 1.9) * 0.035);
        const vx = cap.initialised ? (x - cap.last.x) / Math.max(dt, 1e-3) : 0;
        const vz = cap.initialised ? (z - cap.last.z) / Math.max(dt, 1e-3) : 0;
        cap.last.set(x, y, z);
        cap.initialised = true;
        // Lighting: foreground cap glows more; a ring light streak passing the cap adds a reflection on its surface.
        const hit = orbitTrailHit(time, ORBIT_SPEED, theta - Math.PI / 2);
        setCapGlow(cap.materials, 0.5 + 0.55 * Math.pow(front, 1.6), hit);
        cap.halo.position.set(x, y - 0.25, z - 0.5);
        cap.halo.scale.setScalar(4.6 * scale);
        cap.halo.material.opacity = 0.03 + 0.2 * Math.pow(front, 2.2);
        cap.update(Math.min(dt, 0.05), time, THREE.MathUtils.clamp(vx, -3, 3), THREE.MathUtils.clamp(vz, -3, 3));
        cap.shadow.position.set(x, 0.118, z);
        const spread = 1.05 * scale * (1 - bob * 0.5);
        cap.shadow.scale.set(spread, spread, spread);
        cap.shadow.material.opacity = 0.45 + 0.35 * front;
      });
      renderer.render(scene, camera);
    };

    let reduced = reducedQuery.matches;
    let raf = 0;
    let running = false;
    let visible = true;
    let clock = 0;
    let last = 0;
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      clock += dt;
      frame(clock, dt);
    };
    const start = () => {
      if (running || reduced || !visible || document.hidden) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };
    const drawStill = () => {
      if (!reduced) return;
      // Reduced motion: one composed frame, no loop. Caps sit at their 120° positions.
      clock = 1.2;
      caps.forEach((cap) => { cap.initialised = false; });
      frame(clock, 1 / 60);
    };

    fit();
    clock = reduced ? 1.2 : 0;
    frame(clock, 1 / 60);
    start();

    const resizeObserver = new ResizeObserver(() => { fit(); if (!running) frame(clock, 1 / 60); });
    resizeObserver.observe(host);
    const visibility = new IntersectionObserver((entries) => {
      visible = entries[0]?.isIntersecting ?? true;
      if (visible) start(); else stop();
    }, { threshold: 0 });
    visibility.observe(host);
    const onVisibility = () => { if (document.hidden) stop(); else start(); };
    document.addEventListener("visibilitychange", onVisibility);
    const onMotion = (event) => {
      reduced = event.matches;
      if (reduced) { stop(); drawStill(); } else start();
    };
    reducedQuery.addEventListener?.("change", onMotion);
    const onContextLost = (event) => { event.preventDefault(); stop(); };
    const onContextRestored = () => { start(); };
    renderer.domElement.addEventListener("webglcontextlost", onContextLost);
    renderer.domElement.addEventListener("webglcontextrestored", onContextRestored);

    return () => {
      stop();
      resizeObserver.disconnect();
      visibility.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      reducedQuery.removeEventListener?.("change", onMotion);
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      renderer.domElement.removeEventListener("webglcontextrestored", onContextRestored);
      scene.traverse((object) => { object.geometry?.dispose?.(); });
      caps.forEach((cap) => cap.shadow.material.dispose());
      shadowTexture.dispose();
      caps.forEach((cap) => { cap.materials.all.forEach((material) => material.dispose()); cap.halo.material.dispose(); });
      glowTexture.dispose();
      platform.dispose();
      orbitRing.dispose();
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <div className={`svls-cap-orbit ${className}`.trim()} ref={hostRef} role="img" aria-label="Three graduation caps orbiting a holographic learning platform" data-failed={failed || undefined}>
      {failed && <div className="svls-cap-orbit__fallback" aria-hidden="true" />}
    </div>
  );
}
