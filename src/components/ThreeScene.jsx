import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { createViewRenderer } from './glHub.js';
import useNearViewport from './useNearViewport.js';

const PALETTES = {
  workflow: [0x22d3ee, 0xa855f7], upload: [0x22d3ee, 0xa855f7],
  analyze: [0x22d3ee, 0xa855f7], summary: [0x22d3ee, 0xa855f7],
  visual: [0x22d3ee, 0xa855f7], voice: [0x22d3ee, 0xa855f7],
  practice: [0x22d3ee, 0xa855f7], dashboard: [0x22d3ee, 0xa855f7],
  library: [0x22d3ee, 0xa855f7], cta: [0x22d3ee, 0xa855f7],
};

export default function ThreeScene({ variant = 'workflow' }) {
  const host = useRef(null);
  const near = useNearViewport(host);
  useEffect(() => {
    const root = host.current;
    if (!root || !near) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(0, 0, 10);
    let renderer;
    try { renderer = createViewRenderer(); }
    catch { root.dataset.webglUnavailable = "true"; return undefined; }
    delete root.dataset.webglUnavailable;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
    renderer.setSize(root.clientWidth || 600, root.clientHeight || 360);
    renderer.setClearColor(0x000000, 0);
    root.appendChild(renderer.domElement);
    const group = new THREE.Group(); scene.add(group);
    const [c1, c2] = PALETTES[variant] || PALETTES.workflow;
    const mat = (color, opacity = .8, roughness = .28, metalness = .35) => new THREE.MeshStandardMaterial({ color, roughness, metalness, transparent: opacity < 1, opacity, emissive: color, emissiveIntensity: .18 });
    const m1 = mat(c1), m2 = mat(c2), glass = new THREE.MeshPhysicalMaterial({ color: c1, metalness: .25, roughness: .18, transmission: .15, transparent: true, opacity: .65, emissive: c1, emissiveIntensity: .12 });
    const add = (geo, material, x, y, z = 0, sx = 1, sy = sx, sz = sx) => { const o = new THREE.Mesh(geo, material); o.position.set(x,y,z); o.scale.set(sx,sy,sz); group.add(o); return o; };
    const sphere = new THREE.SphereGeometry(.24, 24, 16), box = new THREE.BoxGeometry(.72,.92,.12), torus = new THREE.TorusGeometry(1.2,.018,8,100);
    const line = (pts, color = c1, opacity = .42) => { const g = new THREE.BufferGeometry().setFromPoints(pts.map(p=>new THREE.Vector3(...p))); const o = new THREE.Line(g,new THREE.LineBasicMaterial({color,transparent:true,opacity})); group.add(o); return o; };
    const addRing = (radius, color, x=0,y=0,z=-.5, tilt=0) => { const r = new THREE.Mesh(new THREE.TorusGeometry(radius,.018,8,96),mat(color,.48)); r.position.set(x,y,z); r.rotation.x=tilt; group.add(r); return r; };

    if (variant === 'workflow' || variant === 'analyze') {
      const count = variant === 'workflow' ? 5 : 9;
      const pts=[];
      for(let i=0;i<count;i++){ const x=(i-(count-1)/2)*1.25, y=Math.sin(i*1.25)*.42; pts.push([x,y,0]); add(sphere,i%2?m2:m1,x,y,0,.36,.36,.36); add(new THREE.SphereGeometry(.045,8,8),glass,x,y,.32,1,1,1); }
      for(let i=0;i<pts.length-1;i++) line([pts[i],pts[i+1]],i%2?c2:c1,.55);
      addRing(2.4,c2,0,0,-.8,.24);
    } else if (variant === 'upload') {
      for(let i=0;i<3;i++){ const o=add(box,i===1?m2:glass,-1.15+i*.95,.12-i*.35,i*.12,.85,.85,.85); o.rotation.z=(i-1)*-.13; }
      addRing(2.1,c1,.1,0,-.9,.5); add(sphere,m1,1.85,.7,.25,.28,.28,.28);
    } else if (variant === 'summary') {
      for(let i=0;i<3;i++){const o=add(new THREE.BoxGeometry(1.55,2.05,.08),i===1?glass:m2,-.95+i*.55,0,i*.09);o.rotation.y=(i-1)*.15;o.rotation.z=(i-1)*-.06;}
      for(let i=0;i<4;i++) add(new THREE.BoxGeometry(.48,.045,.025),m1,.05, .58-i*.32,.4,1,1,1);
      addRing(1.8,c2,.2,0,-.8,.3);
    } else if (variant === 'visual') {
      const pts=[[0,0,0],[-2,1,0],[2,1,0],[-2,-1,0],[2,-1,0],[0,1.7,0],[0,-1.7,0]];
      pts.forEach((p,i)=>add(sphere,i===0?m2:m1,...p,i===0?.62:.34,i===0?.62:.34,i===0?.62:.34));
      [[0,1],[0,2],[0,3],[0,4],[1,5],[2,5],[3,6],[4,6],[1,3],[2,4]].forEach(([a,b],i)=>line([pts[a],pts[b]],i%2?c2:c1,.48));
      addRing(2.25,c1,0,0,-.9,.4);
    } else if (variant === 'voice') {
      for(let i=0;i<23;i++){const x=(i-11)*.19,h=.18+Math.abs(Math.sin(i*.57))*1.25;const o=add(new THREE.BoxGeometry(.075,h,.08),i%3===0?m2:m1,x,0,0,1,1,1);o.userData.waveH=h;o.userData.waveI=i;}
      addRing(1.55,c2,0,0,-.7,1.2);
    } else if (variant === 'practice') {
      for(let i=0;i<3;i++){const o=add(new THREE.BoxGeometry(1.45,1.85,.12),i===1?glass:m1,(i-1)*1.05,0,Math.abs(i-1)*-.28);o.rotation.y=(i-1)*-.28;o.rotation.z=(i-1)*.07;}
      add(sphere,m2,1.65,.95,.5,.22,.22,.22); addRing(2.2,c1,0,0,-.8,.25);
    } else if (variant === 'dashboard') {
      [1.1,2,1.45,2.8,2.15,3.2,2.5].forEach((h,i)=>{const o=add(new THREE.BoxGeometry(.34,h,.18),i%2?m1:m2,(i-3)*.52,-.6+h/2,0);o.userData.bar=h;});
      addRing(2.6,c2,0,0,-1,.2);
    } else if (variant === 'library') {
      for(let i=0;i<5;i++){const o=add(new THREE.BoxGeometry(.62,.82,.16),i%2?m2:glass,(i-2)*.8,Math.sin(i)*.4,0);o.rotation.y=(i-2)*.12;o.rotation.z=(i-2)*.04;}
      addRing(2.25,c1,0,0,-.8,.4);
    } else {
      const knot=add(new THREE.TorusKnotGeometry(1.25,.22,120,12,2,3),glass,0,0,0,1,1,1);knot.material=glass;
      addRing(2.1,c1,0,0,-.7,.45); addRing(2.55,c2,0,0,-.9,1.1);
    }
    // A restrained starfield gives each section a shared visual language.
    const starGeo=new THREE.BufferGeometry(), positions=[];
    for(let i=0;i<90;i++) positions.push((Math.random()-.5)*10,(Math.random()-.5)*5,(Math.random()-.5)*2-1.5);
    starGeo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    const stars=new THREE.Points(starGeo,new THREE.PointsMaterial({color:c1,size:.025,transparent:true,opacity:.65}));scene.add(stars);
    scene.add(new THREE.AmbientLight(0xffffff,1.35)); const light=new THREE.PointLight(c1,18,18);light.position.set(2,3,5);scene.add(light);
    let frame=0, visible=false, raf=0, disposed=false;
    const renderFrame=()=>{raf=0;if(disposed||!visible||reduced||document.hidden)return;frame+=.008;group.rotation.y=Math.sin(frame*.6)*.13;group.rotation.x=Math.cos(frame*.4)*.055;group.position.y=Math.sin(frame)*.09;stars.rotation.z=frame*.025;group.children.forEach(o=>{if(o.userData.waveH){o.scale.y=1+Math.sin(frame*2+o.userData.waveI*.55)*.22;}});renderer.render(scene,camera);raf=requestAnimationFrame(renderFrame);};
    const start=()=>{if(!disposed&&visible&&!reduced&&!document.hidden&&!raf)raf=requestAnimationFrame(renderFrame);};
    const stop=()=>{if(raf)cancelAnimationFrame(raf);raf=0;};
    const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;if(visible)start();else stop();},{threshold:.01});observer.observe(root);
    const onVisibility=()=>{if(document.hidden)stop();else start();};document.addEventListener('visibilitychange',onVisibility);
    const resize=()=>{const w=root.clientWidth||600,h=root.clientHeight||360;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);if(reduced)renderer.render(scene,camera);};
    const ro=new ResizeObserver(resize);ro.observe(root);resize();
    if(reduced)renderer.render(scene,camera);
    return()=>{disposed=true;stop();document.removeEventListener('visibilitychange',onVisibility);observer.disconnect();ro.disconnect();scene.traverse(o=>{o.geometry?.dispose();if(o.material){if(Array.isArray(o.material))o.material.forEach(m=>m.dispose());else o.material.dispose();}});renderer.dispose();renderer.forceContextLoss();if(renderer.domElement.parentNode===root)root.removeChild(renderer.domElement);};
  },[variant,near]);
  return <div className={`three-scene scene-${variant}`} ref={host} aria-hidden="true" />;
}
