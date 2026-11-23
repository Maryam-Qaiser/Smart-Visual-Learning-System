import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { createViewRenderer } from "./glHub.js";
import useNearViewport from "./useNearViewport.js";

export default function ThreeHero() {
  const mountRef = useRef(null);
  const near = useNearViewport(mountRef);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || !near) return undefined;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(0, 0, 8);

    let renderer;
    try { renderer = createViewRenderer(); }
    catch { mount.dataset.webglUnavailable = "true"; return undefined; }
    delete mount.dataset.webglUnavailable;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xd8c9ea, 1.8));
    const keyLight = new THREE.PointLight(0xa855f7, 38, 18);
    keyLight.position.set(3, 3, 5);
    scene.add(keyLight);
    const cyanLight = new THREE.PointLight(0x22d3ee, 24, 15);
    cyanLight.position.set(-4, -2, 2);
    scene.add(cyanLight);

    const rig = new THREE.Group();
    scene.add(rig);

    const coreGeo = new THREE.IcosahedronGeometry(1.28, 5);
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: 0x302044, metalness: 0.42, roughness: 0.22,
      transmission: 0.18, thickness: 1.2, clearcoat: 1,
      emissive: 0x7130a8, emissiveIntensity: 0.34
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    rig.add(core);

    const wire = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.34, 2),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, wireframe: true, transparent: true, opacity: 0.28 })
    );
    rig.add(wire);

    const ringMat = (color, opacity) => new THREE.MeshBasicMaterial({
      color, transparent: true, opacity, side: THREE.DoubleSide
    });
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(1.78, 0.012, 8, 180), ringMat(0x22d3ee, 0.72));
    ringA.rotation.set(1.05, 0.18, 0.2);
    rig.add(ringA);
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(2.08, 0.008, 8, 180), ringMat(0xa855f7, 0.55));
    ringB.rotation.set(0.35, 1.0, 0.72);
    rig.add(ringB);
    const ringC = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.006, 8, 160), ringMat(0xd8c9ea, 0.4));
    ringC.rotation.set(1.4, 0.7, 1.25);
    rig.add(ringC);

    const particleCount = 950;
    const positions = new Float32Array(particleCount * 3);
    const colors = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      const r = 2.35 + Math.random() * 1.9;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = r * Math.cos(phi);
      const t = Math.random();
      colors[i * 3] = 0.13 + 0.53 * t;
      colors[i * 3 + 1] = 0.82 - 0.49 * t;
      colors[i * 3 + 2] = 0.93 + 0.05 * t;
    }
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    particleGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const particles = new THREE.Points(particleGeo, new THREE.PointsMaterial({
      size: 0.018, vertexColors: true, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    rig.add(particles);

    const cubes = [];
    const cubeMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee, metalness: 0.65, roughness: 0.22,
      emissive: 0x7130a8, emissiveIntensity: 0.25
    });
    for (let i = 0; i < 7; i++) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.14 + (i % 3) * 0.04, 0.14 + (i % 3) * 0.04, 0.14 + (i % 3) * 0.04), cubeMat);
      const a = (i / 7) * Math.PI * 2;
      mesh.position.set(Math.cos(a) * (2.6 + (i % 2) * 0.35), Math.sin(a) * 1.8, (i % 3 - 1) * 0.55);
      mesh.rotation.set(a, a * 0.7, a * 0.35);
      rig.add(mesh);
      cubes.push({ mesh, baseY: mesh.position.y });
    }

    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let visible = false;
    let disposed = false;
    let pointerX = 0, pointerY = 0, scrollProgress = 0;
    const onScroll = () => {
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      scrollProgress = Math.min(1, Math.max(0, window.scrollY / max));
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    const onPointer = (e) => {
      const rect = mount.getBoundingClientRect();
      pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 0.28;
      pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 0.2;
    };
    mount.addEventListener("pointermove", onPointer);

    const resize = () => {
      const w = Math.max(1, mount.clientWidth);
      const h = Math.max(1, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(mount);

    const renderFrame = () => {
      frame = 0;
      if (disposed || !visible || reduced || document.hidden) return;
      const t = reduced ? 0 : performance.now() * 0.00035;
      rig.rotation.y += reduced ? 0 : 0.0014;
      rig.rotation.x = THREE.MathUtils.lerp(rig.rotation.x, pointerY + Math.sin(t) * 0.08, 0.025);
      rig.rotation.y = THREE.MathUtils.lerp(rig.rotation.y, t * 0.65 + pointerX, 0.018);
      core.rotation.y = t * 0.9;
      // Scroll storytelling: the core expands from "source" to "understanding".
      const phase = Math.min(1, scrollProgress * 2.6);
      const pulse = reduced ? 0 : Math.sin(t * 3.5) * 0.025;
      core.scale.setScalar(1 + phase * 0.16 + pulse);
      wire.scale.setScalar(1 + phase * 0.12);
      ringA.scale.setScalar(1 + phase * 0.2);
      ringB.scale.setScalar(1 + phase * 0.12);
      keyLight.intensity = 30 + phase * 18;
      cyanLight.intensity = 18 + (1 - phase) * 12;
      wire.rotation.x = -t * 0.3;
      ringA.rotation.z += reduced ? 0 : 0.0018;
      ringB.rotation.x += reduced ? 0 : 0.0012;
      ringC.rotation.y -= reduced ? 0 : 0.001;
      particles.rotation.y = -t * 0.25;
      cubes.forEach(({ mesh, baseY }, i) => {
        mesh.rotation.x += reduced ? 0 : 0.004 + i * 0.0002;
        mesh.rotation.y += reduced ? 0 : 0.006;
        mesh.position.y = baseY + (reduced ? 0 : Math.sin(t * 3 + i) * 0.08);
      });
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
    const intersectionObserver = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) start(); else stop();
    }, { threshold: 0.01 });
    intersectionObserver.observe(mount);
    const onVisibilityChange = () => {
      if (document.hidden) stop(); else start();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    if (reduced) renderer.render(scene, camera);

    return () => {
      disposed = true;
      stop();
      intersectionObserver.disconnect();
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("scroll", onScroll);
      mount.removeEventListener("pointermove", onPointer);
      scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((mat) => mat.dispose());
        }
      });
      renderer.dispose();
      renderer.forceContextLoss();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, [near]);

  return <div className="three-hero-canvas" ref={mountRef} aria-label="Animated 3D AI learning core" role="img" />;
}
