import React, { useState } from "react";
import { Link } from "react-router-dom";
import { FlaskConical, UploadCloud } from "lucide-react";
import { SAMPLES } from "../lib/demoData.js";
import LearningWorkspace from "../components/workspace/LearningWorkspace.jsx";

/* How SVLS works: the same workspace, fed with predefined sample topics. Never mixed with real uploads. */
export default function Demo() {
  const [sampleId, setSampleId] = useState(SAMPLES[0].id);
  const sample = SAMPLES.find((s) => s.id === sampleId);
  return (
    <>
      <section className="demo-intro wrap" aria-labelledby="demo-title"><div><span className="eyebrow">INTERACTIVE SAMPLE</span><h1 id="demo-title">Explore a sample learning workspace.</h1><p>Try the learning tools with prepared content. This sample stays separate from your account and uploaded files.</p></div><Link className="btn" to="/signup">Create an account <UploadCloud size={15}/></Link></section>
      <div className="demo-banner" role="note">
        <FlaskConical size={16} aria-hidden="true" />
        <span><b>Demo.</b> These are predefined sample topics that show how SVLS works. Your own notes are never mixed with them.</span>
        <div className="demo-switch" role="group" aria-label="Choose a sample topic">
          {SAMPLES.map((s) => <button key={s.id} type="button" aria-pressed={s.id === sampleId} className={s.id === sampleId ? "on" : ""} onClick={() => setSampleId(s.id)}>{s.title.replace(" in Operating Systems", "")}</button>)}
        </div>
      </div>
      <LearningWorkspace analysis={sample} headerExtra={<Link className="btn small" to="/signup"><UploadCloud size={15} /> Use your own notes</Link>} />
      <section className="demo-cta wrap"><div><b>Ready to learn with your own material?</b><p>Create an account to save your documents and progress.</p></div><Link className="btn" to="/signup">Get Started</Link></section>
    </>
  );
}
