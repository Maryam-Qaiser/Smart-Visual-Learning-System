import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { createViewRenderer } from "./glHub.js";
import useNearViewport from "./useNearViewport.js";
import "./ThreeRobot.css";

function addMesh(parent, geometry, material, position, scale, geometries, materials) {
  geometries.add(geometry);
  materials.add(material);
  const mesh = new THREE.Mesh(geometry, material);
  if (position) mesh.position.set(...position);
  if (scale) mesh.scale.set(...scale);
  parent.add(mesh);
  return mesh;
}

export default function ThreeRobot({ name = "Learner" }) {
  const mountRef = useRef(null);
  const hoverRef = useRef(false);
  const near = useNearViewport(mountRef, 280, 1200);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [speech, setSpeech] = useState(`Hi, ${name}! 👋`);

  useEffect(() => {
    setSpeech(`Hi, ${name || "there"}! 👋`);
    const timer = window.setTimeout(() => setSpeech("Ready to explore something new?"), 2800);
    return () => window.clearTimeout(timer);
  }, [name]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || !near) return undefined;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 40);
    camera.position.set(0, 0.04, 6.5);
    camera.lookAt(0, 0.03, 0);

    let renderer;
    try {
      renderer = createViewRenderer();
    } catch {
      setWebglUnavailable(true);
      mount.dataset.webglUnavailable = "true";
      return undefined;
    }
    setWebglUnavailable(false);
    delete mount.dataset.webglUnavailable;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    mount.appendChild(renderer.domElement);
    renderer.domElement.setAttribute("role", "img");
    renderer.domElement.setAttribute("aria-label", "Animated three-dimensional AI learning mascot");

    const geometries = new Set();
    const materials = new Set();
    scene.add(new THREE.HemisphereLight(0xf6f2ff, 0x25204b, 2.3));
    const keyLight = new THREE.DirectionalLight(0xffffff, 3.3);
    keyLight.position.set(2.4, 4, 5);
    scene.add(keyLight);
    const cyanLight = new THREE.PointLight(0x34ddff, 17, 8);
    cyanLight.position.set(-2.3, 0.7, 2.3);
    scene.add(cyanLight);
    const violetLight = new THREE.PointLight(0xa66bff, 20, 8);
    violetLight.position.set(2.2, -0.5, -1.1);
    scene.add(violetLight);

    const pearl = new THREE.MeshPhysicalMaterial({ color: 0xf5f7ff, metalness: 0.32, roughness: 0.24, clearcoat: 0.92, clearcoatRoughness: 0.16 });
    const pearlShade = new THREE.MeshPhysicalMaterial({ color: 0xcbd8ed, metalness: 0.56, roughness: 0.25, clearcoat: 0.8 });
    const face = new THREE.MeshPhysicalMaterial({ color: 0x142139, metalness: 0.5, roughness: 0.17, clearcoat: 1, clearcoatRoughness: 0.08 });
    const cyan = new THREE.MeshStandardMaterial({ color: 0x7cefff, emissive: 0x20c9ff, emissiveIntensity: 2.2, metalness: 0.15, roughness: 0.18 });
    const cyanSoft = new THREE.MeshStandardMaterial({ color: 0x7beeff, emissive: 0x1eb8ef, emissiveIntensity: 0.75, metalness: 0.34, roughness: 0.22 });
    const violet = new THREE.MeshStandardMaterial({ color: 0xd4b8ff, emissive: 0x8049e8, emissiveIntensity: 0.95, metalness: 0.3, roughness: 0.2 });
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
    [pearl, pearlShade, face, cyan, cyanSoft, violet, white].forEach((material) => materials.add(material));

    const robot = new THREE.Group();
    scene.add(robot);
    const head = new THREE.Group();
    head.position.set(0, 0.67, 0);
    robot.add(head);

    addMesh(robot, new THREE.CapsuleGeometry(0.34, 0.46, 5, 16), pearl, [0, -0.43, 0], null, geometries, materials);
    addMesh(robot, new THREE.TorusGeometry(0.3, 0.026, 8, 36), cyanSoft, [0, 0.12, 0], null, geometries, materials).rotation.x = Math.PI / 2;
    addMesh(robot, new THREE.CylinderGeometry(0.11, 0.14, 0.18, 20), pearlShade, [0, 0.24, 0], null, geometries, materials);
    addMesh(robot, new THREE.SphereGeometry(0.15, 24, 18), pearl, [0, 0.04, 0], [1.65, 0.72, 1], geometries, materials);
    addMesh(robot, new THREE.SphereGeometry(0.14, 20, 14), pearl, [-0.17, -1.15, 0.04], [1, 1.3, 1], geometries, materials);
    addMesh(robot, new THREE.SphereGeometry(0.14, 20, 14), pearl, [0.17, -1.15, 0.04], [1, 1.3, 1], geometries, materials);
    addMesh(robot, new THREE.SphereGeometry(0.19, 24, 16), pearlShade, [-0.18, -1.36, 0.12], [1.2, 0.55, 1.45], geometries, materials);
    addMesh(robot, new THREE.SphereGeometry(0.19, 24, 16), pearlShade, [0.18, -1.36, 0.12], [1.2, 0.55, 1.45], geometries, materials);

    const chestBadge = addMesh(robot, new THREE.SphereGeometry(0.16, 24, 18), face, [0, -0.43, 0.326], [1.1, 0.78, 0.27], geometries, materials);
    chestBadge.rotation.z = Math.PI / 4;
    addMesh(robot, new THREE.SphereGeometry(0.055, 18, 14), cyan, [0, -0.43, 0.377], [1, 1.15, 0.4], geometries, materials);

    const shell = addMesh(head, new THREE.SphereGeometry(0.58, 36, 28), pearl, [0, 0.06, 0], [1.02, 1.03, 0.84], geometries, materials);
    shell.rotation.x = -0.04;
    addMesh(head, new THREE.SphereGeometry(0.43, 32, 24), face, [0, 0.03, 0.474], [1, 0.69, 0.2], geometries, materials);
    addMesh(head, new THREE.SphereGeometry(0.075, 22, 16), pearlShade, [-0.565, 0.03, 0], [0.72, 1.1, 1], geometries, materials);
    addMesh(head, new THREE.SphereGeometry(0.075, 22, 16), pearlShade, [0.565, 0.03, 0], [0.72, 1.1, 1], geometries, materials);
    addMesh(head, new THREE.TorusGeometry(0.064, 0.012, 8, 28), cyanSoft, [-0.602, 0.03, 0.005], null, geometries, materials).rotation.y = Math.PI / 2;
    addMesh(head, new THREE.TorusGeometry(0.064, 0.012, 8, 28), violet, [0.602, 0.03, 0.005], null, geometries, materials).rotation.y = Math.PI / 2;

    const eyes = [];
    for (const x of [-0.165, 0.165]) {
      const eye = addMesh(head, new THREE.SphereGeometry(0.082, 24, 18), cyan, [x, 0.075, 0.604], [0.92, 1.24, 0.43], geometries, materials);
      eyes.push(eye);
      addMesh(head, new THREE.SphereGeometry(0.019, 12, 10), white, [x - 0.022, 0.105, 0.639], [0.8, 0.8, 0.5], geometries, materials);
    }
    const smileCurve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.105, -0.105, 0.604), new THREE.Vector3(0, -0.178, 0.624), new THREE.Vector3(0.105, -0.105, 0.604));
    addMesh(head, new THREE.TubeGeometry(smileCurve, 16, 0.012, 7, false), violet, null, null, geometries, materials);
    addMesh(head, new THREE.CylinderGeometry(0.022, 0.03, 0.16, 12), pearlShade, [0, 0.677, 0], null, geometries, materials);
    addMesh(head, new THREE.SphereGeometry(0.06, 18, 14), cyan, [0, 0.77, 0], [1, 1, 0.82], geometries, materials);
    addMesh(head, new THREE.SphereGeometry(0.022, 12, 10), white, [-0.018, 0.79, 0.045], [1, 1, 0.65], geometries, materials);

    const leftArm = new THREE.Group();
    leftArm.position.set(-0.38, -0.18, 0);
    robot.add(leftArm);
    addMesh(leftArm, new THREE.SphereGeometry(0.145, 22, 16), pearlShade, [0, 0, 0], null, geometries, materials);
    addMesh(leftArm, new THREE.CapsuleGeometry(0.086, 0.34, 4, 12), pearl, [0, -0.26, 0], null, geometries, materials);
    addMesh(leftArm, new THREE.SphereGeometry(0.115, 20, 14), pearl, [0, -0.47, 0.015], null, geometries, materials);
    leftArm.rotation.z = -0.28;

    const wavingArm = new THREE.Group();
    wavingArm.position.set(0.38, -0.18, 0);
    robot.add(wavingArm);
    addMesh(wavingArm, new THREE.SphereGeometry(0.145, 22, 16), pearlShade, [0, 0, 0], null, geometries, materials);
    addMesh(wavingArm, new THREE.CapsuleGeometry(0.086, 0.34, 4, 12), pearl, [0, -0.26, 0], null, geometries, materials);
    addMesh(wavingArm, new THREE.SphereGeometry(0.115, 20, 14), pearl, [0, -0.47, 0.015], null, geometries, materials);
    wavingArm.rotation.z = 0.12;

    const haloA = addMesh(scene, new THREE.TorusGeometry(0.88, 0.008, 6, 100), cyanSoft, [0, -0.1, -0.82], null, geometries, materials);
    haloA.rotation.set(1.14, 0.28, -0.16);
    const haloB = addMesh(scene, new THREE.TorusGeometry(1.04, 0.006, 6, 100), violet, [0, -0.1, -0.9], null, geometries, materials);
    haloB.rotation.set(0.92, -0.42, 0.4);

    const particleCount = 28;
    const particlePositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      const angle = (i / particleCount) * Math.PI * 2;
      const radius = 1.16 + (i % 4) * 0.12;
      particlePositions[i * 3] = Math.cos(angle) * radius;
      particlePositions[i * 3 + 1] = Math.sin(angle * 1.7) * 1.24;
      particlePositions[i * 3 + 2] = -0.4 + (i % 5) * 0.18;
    }
    const particleGeometry = new THREE.BufferGeometry();
    particleGeometry.setAttribute("position", new THREE.BufferAttribute(particlePositions, 3));
    geometries.add(particleGeometry);
    const particleMaterial = new THREE.PointsMaterial({ color: 0x8beaff, size: 0.035, transparent: true, opacity: 0.68, depthWrite: false, blending: THREE.AdditiveBlending });
    materials.add(particleMaterial);
    const particles = new THREE.Points(particleGeometry, particleMaterial);
    scene.add(particles);

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || false;
    let frame = 0;
    let visible = false;
    let disposed = false;
    let pointerX = 0;
    let pointerY = 0;
    const startedAt = performance.now();

    const resize = () => {
      const width = Math.max(1, mount.clientWidth);
      const height = Math.max(1, mount.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
      if (reduced) renderer.render(scene, camera);
    };
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    observer?.observe(mount);
    if (!observer) window.addEventListener("resize", resize);
    resize();

    const onPointerMove = (event) => {
      if (reduced || event.pointerType === "touch") return;
      const rect = mount.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointerX = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width - 0.5) * 2));
      pointerY = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height - 0.5) * 2));
    };
    const onPointerEnter = () => { hoverRef.current = true; };
    const onPointerLeave = () => {
      pointerX = 0;
      pointerY = 0;
      hoverRef.current = false;
    };
    mount.addEventListener("pointermove", onPointerMove);
    mount.addEventListener("pointerenter", onPointerEnter);
    mount.addEventListener("pointerleave", onPointerLeave);

    const renderFrame = (now) => {
      frame = 0;
      if (disposed || !visible || reduced || document.hidden) return;
      const elapsed = (now - startedAt) / 1000;
      const idleFloat = Math.sin(elapsed * 1.45) * 0.055;
      robot.position.y = idleFloat;
      robot.rotation.y = pointerX * 0.13 + Math.sin(elapsed * 0.7) * 0.035;
      robot.rotation.x = -pointerY * 0.075 + Math.sin(elapsed * 0.9) * 0.018;
      head.rotation.y = pointerX * 0.2 + Math.sin(elapsed * 0.68) * 0.045;
      head.rotation.x = -pointerY * 0.13 + Math.sin(elapsed * 0.78) * 0.022;
      head.rotation.z = Math.sin(elapsed * 0.55) * 0.018;

      const greetIn = Math.min(1, elapsed / 0.32);
      const greetOut = elapsed < 1.65 ? 1 : Math.max(0, 1 - (elapsed - 1.65) / 0.58);
      const greetingWave = Math.min(greetIn, greetOut);
      const hoverWave = hoverRef.current ? 0.16 : 0;
      wavingArm.rotation.z = 0.12 + greetingWave * (2.15 + Math.sin(elapsed * 10.5) * 0.34) + hoverWave * (0.8 + Math.sin(elapsed * 8) * 0.45);
      wavingArm.rotation.x = pointerX * 0.07;
      leftArm.rotation.z = -0.28 - hoverWave * 0.18;

      const blinkPhase = elapsed % 5.2;
      const blink = blinkPhase > 4.94 && blinkPhase < 5.12
        ? Math.max(0.08, Math.abs((blinkPhase - 5.03) / 0.09))
        : 1;
      eyes.forEach((eye) => { eye.scale.y = 0.101 * blink; });
      haloA.rotation.z += 0.0018;
      haloB.rotation.y -= 0.0012;
      particles.rotation.y = elapsed * 0.035;
      cyanLight.intensity = 15 + Math.sin(elapsed * 2.1) * 1.5;
      renderer.render(scene, camera);
      frame = requestAnimationFrame(renderFrame);
    };
    const start = () => {
      if (disposed || !visible || reduced || document.hidden || frame) return;
      frame = requestAnimationFrame(renderFrame);
    };
    const stop = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    };
    const intersectionObserver = typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (visible) {
          if (reduced) renderer.render(scene, camera);
          else start();
        } else stop();
      }, { threshold: 0.01 })
      : null;
    if (intersectionObserver) intersectionObserver.observe(mount);
    else { visible = true; if (reduced) renderer.render(scene, camera); else start(); }
    const onVisibilityChange = () => {
      if (document.hidden) stop();
      else if (visible) { if (reduced) renderer.render(scene, camera); else start(); }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      disposed = true;
      stop();
      intersectionObserver?.disconnect();
      observer?.disconnect();
      if (!observer) window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      mount.removeEventListener("pointermove", onPointerMove);
      mount.removeEventListener("pointerenter", onPointerEnter);
      mount.removeEventListener("pointerleave", onPointerLeave);
      scene.traverse((object) => {
        if (object.geometry) geometries.add(object.geometry);
        if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach((material) => materials.add(material));
      });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, [near]);

  return <div className={`svls-robot-stage${webglUnavailable ? " is-fallback" : ""}`}>
    <span className="svls-robot-aura" aria-hidden="true" />
    <span className="svls-robot-shadow" aria-hidden="true" />
    <div className="svls-robot-canvas" ref={mountRef}>
      {webglUnavailable && <div className="svls-robot-fallback" aria-hidden="true">
        <span className="robot-fallback-antenna" />
        <span className="robot-fallback-head"><i /><i /><b /></span>
        <span className="robot-fallback-neck" />
        <span className="robot-fallback-body"><i /></span>
        <span className="robot-fallback-arm" />
      </div>}
    </div>
    <div className="svls-robot-speech" role="status" aria-live="polite">{speech}</div>
    <span className="svls-robot-spark robot-spark-one" aria-hidden="true">✦</span>
    <span className="svls-robot-spark robot-spark-two" aria-hidden="true">✧</span>
  </div>;
}
