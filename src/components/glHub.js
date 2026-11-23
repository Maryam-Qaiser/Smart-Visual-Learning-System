import * as THREE from "three";

/* One shared WebGL context for the whole app.
   Every 3D scene used to create its own WebGLRenderer (2 per page, browsers cap ~16).
   Now each scene gets a lightweight "view renderer" with the same API the scenes already use
   (setSize, setPixelRatio, render, dispose, domElement). It renders into the single shared
   renderer and copies the pixels into its own cheap 2D canvas. The shared renderer is created
   on first use and released a few seconds after the last view is disposed. */
let shared = null;
let users = 0;
let idleTimer = 0;

function acquire() {
  clearTimeout(idleTimer);
  if (!shared) {
    const r = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    r.setPixelRatio(1);
    r.setClearColor(0x000000, 0);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.domElement.addEventListener("webglcontextlost", (e) => e.preventDefault());
    shared = r;
  }
  users += 1;
  return shared;
}

function release() {
  users = Math.max(0, users - 1);
  if (users > 0) return;
  idleTimer = setTimeout(() => {
    if (shared && users === 0) { shared.dispose(); shared.forceContextLoss(); shared = null; }
  }, 4000);
}

export function createViewRenderer() {
  acquire(); // throws if WebGL is unavailable, same as `new WebGLRenderer` did
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  let ratio = 1;
  let released = false;
  return {
    domElement: canvas,
    outputColorSpace: THREE.SRGBColorSpace, // shared renderer already uses sRGB
    setPixelRatio(r) { ratio = r; },
    setClearColor() {},
    setSize(w, h) {
      canvas.width = Math.max(1, Math.round(w * ratio));
      canvas.height = Math.max(1, Math.round(h * ratio));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    },
    render(scene, camera) {
      if (!shared || released) return;
      const pw = canvas.width, ph = canvas.height;
      const el = shared.domElement;
      if (el.width < pw || el.height < ph) shared.setSize(Math.max(el.width, pw), Math.max(el.height, ph), false);
      shared.setViewport(0, 0, pw, ph);
      shared.setScissor(0, 0, pw, ph);
      shared.setScissorTest(true);
      shared.render(scene, camera);
      ctx.clearRect(0, 0, pw, ph);
      // WebGL's origin is bottom-left; our region sits at the bottom of the shared canvas.
      ctx.drawImage(el, 0, el.height - ph, pw, ph, 0, 0, pw, ph);
    },
    dispose() { if (!released) { released = true; release(); } },
    forceContextLoss() {},
  };
}
