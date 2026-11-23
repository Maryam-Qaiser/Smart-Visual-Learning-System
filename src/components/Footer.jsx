import React from "react";
import { Network } from "lucide-react";

export default function Footer() {
  return (
    <footer className="footer wrap">
      <div className="brand"><span className="brandicon"><Network /></span><span>SVLS<small>SMART VISUAL LEARNING</small></span></div>
      <p>Making complex ideas easier to understand,<br />one visual at a time.</p>
      <span>© 2026 SVLS</span>
    </footer>
  );
}
