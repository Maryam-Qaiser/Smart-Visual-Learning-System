import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/* Graduation cap built from real geometry: a rounded square mortarboard, a tapered crown with a gold band,
   a gold button, a twisted three-strand braided cord and a tassel (gold collar + fringe) that swings on its own pivot. */

/* Glow is injected into the existing physical materials' emissive term only (no geometry changes):
   - purple emissive along the mortarboard edges, with cyan on two selected edges,
   - a soft violet sheen across the top face,
   - a purple fresnel rim on the crown and board,
   - uHit: a reflection that lights the cap when the ring's light streak passes it,
   - uGlow: overall strength, driven per cap (stronger on the foreground cap). */
function patchGlow(material, kind) {
  const uniforms = { uGlow: { value: 1 }, uHit: { value: 0 } };
  material.userData.glow = uniforms;
  material.customProgramCacheKey = () => `svls-cap-glow-${kind}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGlow = uniforms.uGlow;
    shader.uniforms.uHit = uniforms.uHit;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vObjPos;\nvarying vec3 vObjNormal;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvObjPos = position;\nvObjNormal = normal;");
    const common = "#include <common>\nuniform float uGlow;\nuniform float uHit;\nvarying vec3 vObjPos;\nvarying vec3 vObjNormal;";
    const head = `
      vec3 glowPurple = vec3(0.55, 0.25, 1.0);
      vec3 glowCyan = vec3(0.2, 0.78, 1.0);
      float fres = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.6);
      vec3 glowAdd = vec3(0.0);
    `;
    const board = `
      float edge = max(abs(vObjPos.x), abs(vObjPos.z)) / 0.85;
      float top = smoothstep(0.6, 0.95, vObjNormal.y);
      float rimEdge = smoothstep(0.8, 0.99, edge);
      float cyanMask = smoothstep(-0.2, 0.6, (vObjPos.x + vObjPos.z) / 1.2);
      float sheen = 0.5 + 0.5 * (vObjPos.x * 0.55 - vObjPos.z * 0.35) / 0.85;
      glowAdd += mix(glowPurple, glowCyan, cyanMask * 0.6) * rimEdge * 0.55;
      glowAdd += vec3(0.30, 0.14, 0.75) * top * (0.025 + 0.06 * sheen);
      glowAdd += glowPurple * fres * 0.1 * (1.0 - top);
      glowAdd += mix(vec3(0.55, 0.5, 1.0), glowCyan, 0.5) * uHit * (0.06 + 0.3 * rimEdge) * (0.45 + 0.55 * top);
    `;
    const crown = `
      float side = smoothstep(-0.5, 0.7, vObjPos.x / 0.6);
      glowAdd += mix(glowPurple, glowCyan, side * 0.55) * fres * 0.5;
      glowAdd += vec3(0.2, 0.1, 0.5) * 0.04;
      glowAdd += mix(vec3(0.55, 0.5, 1.0), glowCyan, 0.5) * uHit * (0.06 + 0.35 * fres);
    `;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", common)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${head}${kind === "board" ? board : crown}\ntotalEmissiveRadiance += glowAdd * uGlow;`);
  };
}

export function setCapGlow(materials, glow, hit) {
  materials.board.userData.glow.uGlow.value = glow;
  materials.board.userData.glow.uHit.value = hit;
  materials.crown.userData.glow.uGlow.value = glow;
  materials.crown.userData.glow.uHit.value = hit;
}

export function createCapMaterials(environment) {
  const board = new THREE.MeshPhysicalMaterial({ color: 0x3a128f, metalness: 0.35, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.22, emissive: 0x12033d, emissiveIntensity: 0.35 });
  const crown = new THREE.MeshPhysicalMaterial({ color: 0x230a5c, metalness: 0.3, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.3, emissive: 0x14043f, emissiveIntensity: 0.45 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xe8a23a, metalness: 0.92, roughness: 0.28 });
  const tassel = new THREE.MeshStandardMaterial({ color: 0x9a4cff, metalness: 0.15, roughness: 0.42, emissive: 0x3b0f8f, emissiveIntensity: 0.45 });
  [[board, 0.16], [crown, 0.3], [gold, 0.9], [tassel, 0.35]].forEach(([material, intensity]) => {
    material.envMap = environment;
    material.envMapIntensity = intensity;
  });
  patchGlow(board, "board");
  patchGlow(crown, "crown");
  return { board, crown, gold, tassel, all: [board, crown, gold, tassel] };
}

// Several strands twisted around one centre curve, merged into a single geometry (one draw call).
function braidGeometry(curve, { strands = 3, twists = 9, radius = 0.022, tube = 0.0165, segments = 72 } = {}) {
  const frames = curve.computeFrenetFrames(segments, false);
  const parts = [];
  for (let strand = 0; strand < strands; strand += 1) {
    const points = [];
    for (let i = 0; i <= segments; i += 1) {
      const u = i / segments;
      const angle = u * twists * Math.PI * 2 + (strand / strands) * Math.PI * 2;
      const centre = curve.getPointAt(u);
      const offset = frames.normals[i].clone().multiplyScalar(Math.cos(angle) * radius).add(frames.binormals[i].clone().multiplyScalar(Math.sin(angle) * radius));
      points.push(centre.add(offset));
    }
    parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), segments * 2, tube, 6, false));
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  return merged;
}

export function createGraduationCap(materials, phase = 0) {
  const cap = new THREE.Group();
  const lean = new THREE.Group(); // leans the whole cap toward the camera so the mortarboard face reads
  lean.rotation.x = 0.17;
  cap.add(lean);

  // Mortarboard: rounded slab with a thin gold piping layer around the edge.
  const board = new THREE.Mesh(new RoundedBoxGeometry(1.7, 0.07, 1.7, 5, 0.03), materials.board);
  lean.add(board);
  const piping = new THREE.Mesh(new RoundedBoxGeometry(1.715, 0.014, 1.715, 3, 0.007), materials.gold);
  piping.position.y = -0.004;
  lean.add(piping);

  // Crown: slightly tapered, with a gold band and two thin lips at its base.
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.6, 0.55, 64, 1), materials.crown);
  crown.position.y = -0.31;
  lean.add(crown);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.612, 0.612, 0.1, 64, 1, true), materials.gold);
  band.position.y = -0.53;
  lean.add(band);
  [-0.48, -0.58].forEach((y) => {
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.612, 0.013, 10, 80), materials.gold);
    lip.rotation.x = Math.PI / 2;
    lip.position.y = y;
    lean.add(lip);
  });

  // Button + braided cord running to the front-right corner, where the tassel hangs.
  const button = new THREE.Mesh(new THREE.SphereGeometry(0.075, 24, 16), materials.gold);
  button.scale.y = 0.6;
  button.position.y = 0.05;
  lean.add(button);
  const pivot = new THREE.Vector3(0.8, 0.02, 0.4);
  const cordCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.075, 0), new THREE.Vector3(0.3, 0.066, 0.1), new THREE.Vector3(0.58, 0.05, 0.26), pivot]);
  lean.add(new THREE.Mesh(braidGeometry(cordCurve, { twists: 10 }), materials.gold));

  // Tassel: hanging braid, gold collar and bead, purple fringe as one instanced mesh.
  const tassel = new THREE.Group();
  tassel.position.copy(pivot);
  lean.add(tassel);
  const hang = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.012, -0.12, 0.006), new THREE.Vector3(0, -0.26, 0)]);
  tassel.add(new THREE.Mesh(braidGeometry(hang, { twists: 4, segments: 36 }), materials.gold));
  const bead = new THREE.Mesh(new THREE.SphereGeometry(0.058, 20, 14), materials.gold);
  bead.scale.y = 1.15;
  bead.position.y = -0.3;
  tassel.add(bead);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.085, 0.055, 24), materials.gold);
  collar.position.y = -0.37;
  tassel.add(collar);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.085, 0.3, 20), materials.tassel);
  core.position.y = -0.51;
  tassel.add(core);
  const strandCount = 28;
  const fringe = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.019, 0.3, 3, 6), materials.tassel, strandCount);
  const dummy = new THREE.Object3D();
  const length = 0.36;
  for (let i = 0; i < strandCount; i += 1) {
    const phi = (i / strandCount) * Math.PI * 2;
    const tilt = 0.09 + (i % 3) * 0.03;
    const direction = new THREE.Vector3(Math.sin(tilt) * Math.cos(phi), -Math.cos(tilt), Math.sin(tilt) * Math.sin(phi));
    dummy.position.set(Math.cos(phi) * 0.062, -0.4, Math.sin(phi) * 0.062).addScaledVector(direction, (length + 0.04) / 2);
    dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
    dummy.scale.set(1, (length + 0.04) / 0.34 * (0.94 + (i % 4) * 0.025), 1);
    dummy.updateMatrix();
    fringe.setMatrixAt(i, dummy.matrix);
  }
  tassel.add(fringe);

  // Damped spring pendulum: idle sway plus inertia from the cap's own motion (the tassel lags behind).
  const swing = { ax: 0, vx: 0, az: 0, vz: 0 };
  const update = (dt, t, velocityX, velocityZ) => {
    const targetZ = Math.sin(t * 1.55 + phase) * 0.06 - velocityX * 0.2;
    const targetX = Math.cos(t * 1.2 + phase * 1.7) * 0.045 + velocityZ * 0.2;
    const stiffness = 34;
    const damping = 3.4;
    swing.vz += (-stiffness * (swing.az - targetZ) - damping * swing.vz) * dt;
    swing.az += swing.vz * dt;
    swing.vx += (-stiffness * (swing.ax - targetX) - damping * swing.vx) * dt;
    swing.ax += swing.vx * dt;
    tassel.rotation.set(swing.ax, 0, swing.az);
  };
  return { group: cap, update };
}
