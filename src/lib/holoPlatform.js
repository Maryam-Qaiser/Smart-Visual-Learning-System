import * as THREE from "three";

/* Stationary circular holographic platform: layered metallic base, a shader-drawn grid with travelling light pulses,
   glowing energy nodes at selected intersections, and rim rings with a moving light sweep. Its lighting runs on its own
   clock (uTime) and does not depend on the caps in any way. */

const GRID_CELL = 0.5;

const RING_VERTEX = `
  varying vec2 vPos;
  void main() {
    #ifdef USE_XZ
      vPos = position.xz;
    #else
      vPos = position.xy;
    #endif
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const RING_FRAGMENT = `
  uniform float uTime; uniform float uSpeed; uniform float uIntensity; uniform float uSharp;
  uniform vec3 uColorA; uniform vec3 uColorB;
  varying vec2 vPos;
  void main() {
    float a = atan(vPos.y, vPos.x);
    vec3 base = mix(uColorA, uColorB, 0.5 + 0.5 * sin(a + 0.9));
    float sweep = pow(max(0.0, cos(a - uTime * uSpeed)), uSharp);
    float sweep2 = pow(max(0.0, cos(a - uTime * uSpeed * 0.62 + 3.14159)), uSharp * 1.6) * 0.55;
    vec3 col = base * (0.62 + 1.7 * sweep + 1.1 * sweep2) * uIntensity;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createRingMaterial({ colorA = 0xa061ff, colorB = 0x36d6ff, speed = 1.1, intensity = 1, sharp = 16, xz = false } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uSpeed: { value: speed }, uIntensity: { value: intensity }, uSharp: { value: sharp },
      uColorA: { value: new THREE.Color(colorA) }, uColorB: { value: new THREE.Color(colorB) },
    },
    defines: xz ? { USE_XZ: "" } : {},
    vertexShader: RING_VERTEX,
    fragmentShader: RING_FRAGMENT,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

const GRID_FRAGMENT = `
  uniform float uTime; uniform float uRadius; uniform float uCell;
  uniform vec3 uPurple; uniform vec3 uCyan; uniform vec3 uNodes[10];
  varying vec2 vPos;
  const float TAU = 6.2831853;
  float gridLine(float v) {
    float d = abs(fract(v - 0.5) - 0.5) / max(fwidth(v), 1e-4);
    return 1.0 - min(d / 0.9, 1.0);
  }
  float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
  void main() {
    vec2 p = vPos;
    float R = uRadius;
    float r = length(p) / R;
    vec2 g = p / uCell;
    float gx = gridLine(g.x);
    float gy = gridLine(g.y);
    float grid = max(gx, gy);

    // Depth: the surface sits below the raised rim, so it darkens toward the edge (inner shadow) and lines fade a little.
    float inset = smoothstep(1.0, 0.8, r);
    float depthShade = 0.5 + 0.5 * inset;

    // Occasional soft waves spreading outward from the centre, alternating purple and cyan.
    float wave = 0.0;
    vec3 waveCol = vec3(0.0);
    for (int i = 0; i < 3; i++) {
      float cycle = uTime * 0.11 + float(i) / 3.0;
      float ph = fract(cycle);
      float d = (r - ph * 1.1) / 0.1;
      float w = exp(-d * d) * pow(1.0 - ph, 1.3);
      wave += w;
      waveCol += mix(uPurple, uCyan, mod(float(i), 2.0)) * w;
    }
    // Light pulses travelling along individual grid lines (each active line has its own phase and direction).
    float flow = 0.0;
    vec3 flowCol = vec3(0.0);
    float ix = floor(g.x + 0.5);
    float iy = floor(g.y + 0.5);
    float hx = hash(ix + 3.1);
    float hy = hash(iy + 11.7);
    float tx = fract(uTime * (0.07 + 0.05 * hx) + hx) * 2.5 - 1.25;
    float ty = fract(uTime * (0.07 + 0.05 * hy) + hy) * 2.5 - 1.25;
    float fx = exp(-pow((p.y / R - tx) / 0.14, 2.0)) * step(0.45, hx) * gx;
    float fy = exp(-pow((p.x / R - ty) / 0.14, 2.0)) * step(0.45, hy) * gy;
    flow = fx + fy;
    flowCol = mix(uPurple, uCyan, hx) * fx + mix(uCyan, uPurple, hy) * fy;

    // A slow soft sweep rotating around the grid.
    float a = atan(p.y, p.x);
    float da = abs(mod(a - uTime * 0.55 + 3.14159, TAU) - 3.14159);
    float sweep = exp(-da * da / 0.12) * smoothstep(0.2, 0.95, r);

    vec3 lineCol = mix(uPurple, uCyan, smoothstep(-0.8, 0.8, p.x / R + 0.25 * sin(uTime * 0.2)));
    vec3 lines = lineCol * grid * (0.42 + 0.9 * sweep) * depthShade;
    lines += waveCol * grid * 1.1 + flowCol * 1.15;

    // Glowing nodes at selected intersections: soft core + halo, tinted rather than white.
    float nodes = 0.0;
    for (int i = 0; i < 10; i++) {
      vec2 d = p - uNodes[i].xy;
      float k = 0.5 + 0.5 * sin(uTime * 1.2 + uNodes[i].z);
      float dd = dot(d, d);
      nodes += (0.45 + 0.55 * k) * (exp(-dd / 0.0032) + 0.3 * exp(-dd / 0.045));
    }
    vec3 nodeCol = mix(uCyan, vec3(0.78, 0.7, 1.0), 0.45);

    vec3 base = mix(vec3(0.03, 0.02, 0.11), vec3(0.08, 0.05, 0.25), 1.0 - r * 0.8) * depthShade;
    vec3 col = base + lines * 0.75 + nodeCol * nodes * 0.8 + mix(uPurple, uCyan, 0.5) * wave * 0.07;
    col = min(col, vec3(0.95));   // keep lines coloured, never blown out to white
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createHoloPlatform(environment) {
  const group = new THREE.Group();
  const materials = [];
  const timed = [];
  const track = (material) => { materials.push(material); return material; };

  // One thin, single-layer circular slab. Its top face is at TOP; everything else hangs below or sits flush on it.
  const TOP = 0.1;
  const THICKNESS = 0.26;
  const SLAB_RADIUS = 3.6;
  const metal = track(new THREE.MeshPhysicalMaterial({ color: 0x3b2294, metalness: 0.85, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.15, emissive: 0x2a1470, emissiveIntensity: 0.85, envMap: environment, envMapIntensity: 0.9 }));
  const slab = new THREE.Mesh(new THREE.CylinderGeometry(SLAB_RADIUS, SLAB_RADIUS + 0.02, THICKNESS, 128), metal);
  slab.position.y = TOP - THICKNESS / 2;
  group.add(slab);

  // Flat holographic grid surface, flush with the top of the slab (shader; local xy of the circle maps to the platform plane).
  const GRID_RADIUS = 3.42;
  const nodes = [[-4, 2], [3, 3], [0, -4], [5, -1], [-2, -3], [2, 4], [-5, -2], [3, -4], [-3, 4], [0, 1]]
    .map(([a, b], index) => new THREE.Vector3(a * GRID_CELL, b * GRID_CELL, index * 1.7));
  const gridMaterial = track(new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uRadius: { value: GRID_RADIUS }, uCell: { value: GRID_CELL },
      uPurple: { value: new THREE.Color(0x9a52ff) }, uCyan: { value: new THREE.Color(0x35d4ff) }, uNodes: { value: nodes },
    },
    vertexShader: RING_VERTEX,
    fragmentShader: GRID_FRAGMENT,
  }));
  timed.push(gridMaterial);
  const grid = new THREE.Mesh(new THREE.CircleGeometry(GRID_RADIUS, 128), gridMaterial);
  grid.rotation.x = -Math.PI / 2;
  grid.position.y = TOP + 0.003;
  group.add(grid);

  // Slim glowing rim around the edge: purple→cyan gradient with a moving light sweep (flat, flush with the surface).
  const rimMaterial = track(createRingMaterial({ speed: 0.8, intensity: 0.62, sharp: 10, colorA: 0xa061ff, colorB: 0x3fd0ff }));
  timed.push(rimMaterial);
  const rim = new THREE.Mesh(new THREE.RingGeometry(GRID_RADIUS, SLAB_RADIUS - 0.02, 180), rimMaterial);
  rim.rotation.x = -Math.PI / 2;
  rim.position.y = TOP + 0.004;
  rim.renderOrder = 2;
  group.add(rim);

  // Thin glowing line on the side of the slab, plus a fine edge highlight on the top edge.
  const sideMaterial = track(createRingMaterial({ speed: -0.6, intensity: 0.6, sharp: 8, xz: true, colorA: 0xb47bff, colorB: 0x34c8ff }));
  timed.push(sideMaterial);
  const side = new THREE.Mesh(new THREE.CylinderGeometry(SLAB_RADIUS + 0.005, SLAB_RADIUS + 0.025, 0.035, 128, 1, true), sideMaterial);
  side.position.y = TOP - THICKNESS * 0.55;
  side.renderOrder = 2;
  group.add(side);
  const edgeMaterial = track(new THREE.MeshStandardMaterial({ color: 0xb9a0ff, emissive: 0x8a5cff, emissiveIntensity: 1.0, metalness: 0.6, roughness: 0.3 }));
  const edge = new THREE.Mesh(new THREE.TorusGeometry(SLAB_RADIUS, 0.011, 8, 180), edgeMaterial);
  edge.rotation.x = Math.PI / 2;
  edge.position.y = TOP;
  group.add(edge);

  // Soft purple/cyan light on the floor beneath, and a thin mirror line of the rim just outside the slab.
  const FLOOR = TOP - THICKNESS - 0.01;
  const hazeCanvas = document.createElement("canvas");
  hazeCanvas.width = hazeCanvas.height = 128;
  const hazeContext = hazeCanvas.getContext("2d");
  const gradient = hazeContext.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(150,90,255,.5)");
  gradient.addColorStop(0.5, "rgba(90,120,255,.16)");
  gradient.addColorStop(1, "rgba(60,80,255,0)");
  hazeContext.fillStyle = gradient;
  hazeContext.fillRect(0, 0, 128, 128);
  const hazeTexture = new THREE.CanvasTexture(hazeCanvas);
  hazeTexture.colorSpace = THREE.SRGBColorSpace;
  const hazeMaterial = track(new THREE.MeshBasicMaterial({ map: hazeTexture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  materials.push(hazeTexture);
  const haze = new THREE.Mesh(new THREE.CircleGeometry(6.4, 64), hazeMaterial);
  haze.rotation.x = -Math.PI / 2;
  haze.position.y = FLOOR;
  haze.renderOrder = -1;
  group.add(haze);

  const floorMaterial = track(makeBandMaterial(3.7, 1.0, 0, 0.5));
  timed.push(floorMaterial);
  const floorGlow = new THREE.Mesh(new THREE.RingGeometry(2.7, 4.7, 160), floorMaterial);
  floorGlow.rotation.x = -Math.PI / 2;
  floorGlow.position.y = FLOOR + 0.002;
  floorGlow.renderOrder = 0;
  group.add(floorGlow);
  const reflectionMaterial = track(createRingMaterial({ speed: -0.7, intensity: 0.45, sharp: 3, colorA: 0xa061ff, colorB: 0x36d6ff }));
  timed.push(reflectionMaterial);
  const reflection = new THREE.Mesh(new THREE.RingGeometry(SLAB_RADIUS + 0.05, SLAB_RADIUS + 0.13, 160), reflectionMaterial);
  reflection.rotation.x = -Math.PI / 2;
  reflection.position.y = FLOOR + 0.004;
  reflection.renderOrder = 0;
  group.add(reflection);

  return {
    group,
    update(time) { timed.forEach((material) => { material.uniforms.uTime.value = time; }); },
    dispose() { materials.forEach((item) => item.dispose?.()); group.traverse((object) => object.geometry?.dispose?.()); },
  };
}

/* Upper orbital ring (separate from the platform). Layers, all in the caps' orbit plane and at the caps' orbit radius:
   1. a lit 3D tube (real torus) so the ring has volume and catches the scene lights,
   2. a flat gradient band on top of the tube with a brighter inner light strip,
   3. a wide, soft outer glow ribbon,
   all driven by one shader: purple→cyan gradient, short light streaks with fading tails, and faint chevron arrows that
   point the way the caps travel. Colours are kept below 1.0 so additive blending never burns out to white. */
const BAND_FRAGMENT = `
  uniform float uTime; uniform float uRadius; uniform float uHalf; uniform float uMode; uniform float uSpeed;
  varying vec2 vPos;
  const float TAU = 6.2831853;
  float wrap(float x) { return mod(x + 3.14159265, TAU) - 3.14159265; }
  void main() {
    float r = length(vPos);
    float v = (r - uRadius) / uHalf;                  // -1 (inner edge) .. 1 (outer edge)
    float a = atan(vPos.y, vPos.x);                   // increases in the caps' direction of travel
    float av = abs(v);
    vec3 purple = vec3(0.60, 0.30, 0.98);
    vec3 cyan = vec3(0.16, 0.78, 1.0);
    float g = 0.5 + 0.5 * sin(a * 1.0 - uTime * 0.35 + 0.6);
    vec3 grad = mix(purple, cyan, smoothstep(0.62, 1.0, g));

    float alpha; vec3 col;
    if (uMode < 0.5) {
      // soft outer glow: wide falloff, very low strength
      float k = exp(-av * av * 2.6);
      float breathe = 0.85 + 0.15 * sin(uTime * 1.1 + a * 2.0);
      alpha = k * 0.22 * breathe;
      col = grad * alpha;
      gl_FragColor = vec4(col, alpha);
      return;
    }
    // main band: soft body + brighter inner strip
    float body = smoothstep(1.0, 0.3, av) * 0.22;
    float strip = exp(-pow(v / 0.2, 2.0)) * 0.95;
    float lum = body + strip;
    vec3 light = grad * lum;
    // light streaks (short comets with a fading tail), a few at different speeds
    float streak = 0.0;
    for (int i = 0; i < 4; i++) {
      float sp = uSpeed * (1.6 + 0.5 * float(i));
      float head = uTime * sp + float(i) * 1.5708 + 0.4;
      float d = mod(head - a, TAU);
      float across = exp(-pow((v + 0.25 * sin(float(i) * 2.0)) / 0.34, 2.0));
      streak += exp(-d * 5.5) * smoothstep(0.0, 0.03, d) * across;
    }
    light += mix(grad, vec3(0.9, 0.95, 1.0), 0.45) * streak * 1.0;
    // chevron arrows pointing along the direction of travel (between the caps)
    float arrows = 0.0;
    for (int i = 0; i < 3; i++) {
      float centre = uTime * uSpeed + float(i) * 2.0943951 + 1.0472;
      for (int j = 0; j < 2; j++) {
        float s = wrap(a - centre + float(j) * 0.085) * uRadius;   // arc length relative to the arrow tip
        float w = v * uHalf;
        float line = (s + 1.35 * abs(w));
        float shape = exp(-pow(line / 0.02, 2.0)) * smoothstep(0.95, 0.35, av);
        arrows += shape * (j == 0 ? 1.0 : 0.5);
      }
    }
    light += vec3(0.86, 0.9, 1.0) * arrows * 1.0;
    // ease intensity off so the sum stays in a colourful range instead of clipping to white
    light = light / (1.0 + 0.55 * light);
    float alpha2 = clamp(max(light.r, max(light.g, light.b)), 0.0, 1.0);
    gl_FragColor = vec4(light, alpha2);
  }
`;

function makeBandMaterial(radius, half, mode, speed) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uRadius: { value: radius }, uHalf: { value: half }, uMode: { value: mode }, uSpeed: { value: speed } },
    vertexShader: RING_VERTEX,
    fragmentShader: BAND_FRAGMENT,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

export function createOrbitRing(radius, speed) {
  const group = new THREE.Group();
  const timed = [];
  const disposables = [];
  const geometries = [];

  // 1. Lit tube: gives the ring real volume and a bright rim where the scene lights hit it.
  const tubeMaterial = new THREE.MeshStandardMaterial({ color: 0x8a4dff, emissive: 0x6a30e0, emissiveIntensity: 1.1, metalness: 0.35, roughness: 0.4 });
  disposables.push(tubeMaterial);
  const tubeGeometry = new THREE.TorusGeometry(radius, 0.03, 16, 320);
  geometries.push(tubeGeometry);
  const tube = new THREE.Mesh(tubeGeometry, tubeMaterial);
  tube.rotation.x = Math.PI / 2;
  group.add(tube);

  // 2. Glowing band riding on the tube (gradient, inner light strip, streaks, arrows).
  const bandHalf = 0.17;
  const band = makeBandMaterial(radius, bandHalf, 1, speed);
  const bandGeometry = new THREE.RingGeometry(radius - bandHalf, radius + bandHalf, 280, 1);
  geometries.push(bandGeometry);
  const bandMesh = new THREE.Mesh(bandGeometry, band);
  bandMesh.rotation.x = -Math.PI / 2;
  bandMesh.position.y = 0.04;
  group.add(bandMesh);

  // 3. Soft outer glow ribbon, slightly below the band.
  const glowHalf = 0.5;
  const glow = makeBandMaterial(radius, glowHalf, 0, speed);
  const glowGeometry = new THREE.RingGeometry(radius - glowHalf, radius + glowHalf, 240, 1);
  geometries.push(glowGeometry);
  const glowMesh = new THREE.Mesh(glowGeometry, glow);
  glowMesh.rotation.x = -Math.PI / 2;
  glowMesh.position.y = 0.0;
  group.add(glowMesh);

  timed.push(band, glow);
  disposables.push(band, glow);
  return {
    group,
    update(time) { timed.forEach((m) => { m.uniforms.uTime.value = time; }); },
    dispose() { disposables.forEach((m) => m.dispose()); geometries.forEach((g) => g.dispose()); },
  };
}

/* How close the ring's moving light streaks are to a point on the ring (ring angle `a`, same convention the band shader
   uses). 0 = far, 1 = a streak is right on it. The caps use this to pick up a reflection as a streak passes them. */
export function orbitTrailHit(time, speed, a) {
  const TAU = Math.PI * 2;
  let hit = 0;
  for (let i = 0; i < 4; i += 1) {
    const head = time * speed * (1.6 + 0.5 * i) + i * 1.5708 + 0.4;
    let d = (head - a) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    hit += Math.exp(-(d * d) / 0.11);
  }
  return Math.min(hit, 1);
}
