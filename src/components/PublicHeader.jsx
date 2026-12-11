import React, { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { Menu, Network, X } from "lucide-react";
import { useAuth } from "../auth/AuthContext.jsx";
import ThemeToggle from "./ThemeToggle.jsx";

export default function PublicHeader() {
  const { authenticated } = useAuth();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const cls = ({ isActive }) => (isActive ? "active" : "");

  useEffect(() => setMenuOpen(false), [pathname]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    document.body.classList.add("navigation-open");
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.body.classList.remove("navigation-open");
    };
  }, [menuOpen]);

  return (
    <header className={`public-header${menuOpen ? " menu-open" : ""}`}>
      <Link className="brand" to="/" onClick={() => setMenuOpen(false)}>
        <span className="brandicon"><Network /></span>
        <span>SVLS<small>SMART VISUAL LEARNING</small></span>
      </Link>
      <nav id="public-navigation" aria-label="Public navigation">
        <div className="public-nav-links">
          <NavLink to="/" end className={cls} onClick={() => setMenuOpen(false)}>Home</NavLink>
          <NavLink to="/how-it-works" className={cls} onClick={() => setMenuOpen(false)}>How It Works</NavLink>
          <NavLink to="/demo" className={cls} onClick={() => setMenuOpen(false)}>Demo</NavLink>
        </div>
        <div className="public-actions">
          <ThemeToggle compact />
          {authenticated ? <Link className="btn small" to="/dashboard" onClick={() => setMenuOpen(false)}>Open Dashboard</Link> : <>
            <Link className="public-login" to="/login" onClick={() => setMenuOpen(false)}>Login</Link>
            <Link className="btn small" to="/signup" onClick={() => setMenuOpen(false)}>Sign Up</Link>
          </>}
        </div>
      </nav>
      <button
        type="button"
        className="public-menu-toggle"
        aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
        aria-expanded={menuOpen}
        aria-controls="public-navigation"
        onClick={() => setMenuOpen((open) => !open)}
      >
        {menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
      </button>
    </header>
  );
}
