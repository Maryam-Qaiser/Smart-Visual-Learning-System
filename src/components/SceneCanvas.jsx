import React, { lazy, Suspense } from "react";

const ThreeScene = lazy(() => import("./ThreeScene.jsx"));

export default function SceneCanvas(props) {
  return <Suspense fallback={<div className="three-scene scene-pending" aria-hidden="true" />}><ThreeScene {...props} /></Suspense>;
}
