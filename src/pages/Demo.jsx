import React, { useState } from "react";
import { Link } from "react-router-dom";
import { FlaskConical, UploadCloud } from "lucide-react";
import { SAMPLES } from "../lib/demoData.js";
import LearningWorkspace from "../components/workspace/LearningWorkspace.jsx";

/* How SVLS works: the same workspace, fed with predefined sample topics. Never mixed with real uploads. */
const DEMO_SAMPLES = SAMPLES.filter((sample) => sample.id !== "sample-cpu");

export default function Demo() {
  const [sampleId, setSampleId] = useState(DEMO_SAMPLES[0].id);
  const sample = DEMO_SAMPLES.find((s) => s.id === sampleId);
  return (
    <>
      <section className="demo-intro wrap" aria-labelledby="demo-title"><div><span className="eyebrow">INTERACTIVE SAMPLE</span><h1 id="demo-title">Explore a sample learning workspace.</h1><p>Try the learning tools with prepared content. This sample stays separate from your account and uploaded files.</p></div><Link className="btn" to="/signup">Create an account <UploadCloud size={15}/></Link></section>
      
      <LearningWorkspace analysis={sample} headerExtra={<Link className="btn small" to="/signup"><UploadCloud size={15} /> Use your own notes</Link>} />
      <section className="demo-cta wrap"><div><b>Ready to learn with your own material?</b><p>Create an account to save your documents and progress.</p></div><Link className="btn" to="/signup">Get Started</Link></section>
    </>
  );
}
