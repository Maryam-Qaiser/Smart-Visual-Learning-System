import React from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { Network } from "lucide-react";
import { useDocument } from "../lib/DocumentContext.jsx";

/* One slim bar with the three places a learner needs. */
export default function Header() {
  const { doc } = useDocument();
  const { pathname } = useLocation();
  const showUploadButton = pathname !== "/" && pathname !== "/upload";
  const cls = ({ isActive }) => (isActive ? "active" : "");
  return (
    <header className="top">
      <Link className="brand" to="/"><span className="brandicon"><Network /></span><span>SVLS<small>SMART VISUAL LEARNING</small></span></Link>
      <nav aria-label="Main navigation">
        <NavLink to="/" end className={cls}>Home</NavLink>
        <NavLink to="/how-it-works" className={cls}>How it works &amp; demo</NavLink>
        {doc && <NavLink to="/workspace" className={cls}>My workspace</NavLink>}
      </nav>
      {showUploadButton && <Link className="btn small" to="/upload">Upload notes</Link>}
    </header>
  );
}
