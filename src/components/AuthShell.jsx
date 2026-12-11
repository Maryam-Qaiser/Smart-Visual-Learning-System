import React from "react";
import { BookOpen, FileText, Network, Sparkles } from "lucide-react";

export default function AuthShell({ children }) {
  return (
    <section className="auth-page wrap">
      <aside className="auth-visual" aria-label="Your learning space">
        <div className="auth-visual-brand">
          <span className="brandicon"><BookOpen size={20} aria-hidden="true" /></span>
          <span>SVLS<small>SMART VISUAL LEARNING</small></span>
        </div>
        <div className="auth-visual-art" aria-hidden="true">
          <div className="auth-visual-orbit auth-visual-orbit-one" />
          <div className="auth-visual-orbit auth-visual-orbit-two" />
          <div className="auth-visual-core"><Sparkles size={31} /></div>
          <span className="auth-float auth-float-document"><FileText size={19} /></span>
          <span className="auth-float auth-float-map"><Network size={19} /></span>
          <span className="auth-float auth-float-sparkle"><Sparkles size={17} /></span>
        </div>
        <div className="auth-visual-copy">
          <span className="auth-visual-kicker">A CLEARER WAY TO LEARN</span>
          <h2>Your notes,<br />made easier to understand.</h2>
          <p>Bring your study material into one focused space for summaries, visual explanations and practice.</p>
        </div>
        <div className="auth-visual-footer"><span>Understand</span><i /> <span>Explore</span><i /> <span>Practice</span></div>
      </aside>
      <div className="auth-form-region">{children}</div>
    </section>
  );
}
