import React, { useEffect, useRef, useState } from "react";
import { Laptop2, Moon, Palette, Sun } from "lucide-react";
import { useTheme } from "../theme/ThemeContext.jsx";

const CHOICES = [
  { id: "light", label: "Light", detail: "Arctic Aurora", icon: Sun },
  { id: "dark", label: "Dark", detail: "Futuristic Purple", icon: Moon },
  { id: "system", label: "System", detail: "Follow operating system", icon: Laptop2 },
];

export default function ThemeSwitcher() {
  const { preference, setPreference } = useTheme();
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);
  const triggerRef = useRef(null);
  const current = CHOICES.find((choice) => choice.id === preference) || CHOICES[1];
  const CurrentIcon = current.icon;

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event) => {
      if (!wrapperRef.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  function chooseTheme(nextTheme) {
    setPreference(nextTheme);
    setOpen(false);
    triggerRef.current?.focus();
  }

  return (
    <div className="theme-switcher" ref={wrapperRef}>
      <button
        ref={triggerRef}
        type="button"
        className="theme-switcher-trigger"
        aria-label={`Theme: ${current.label}. Choose appearance.`}
        aria-expanded={open}
        aria-controls="svls-theme-options"
        title={`Appearance: ${current.label}`}
        onClick={() => setOpen((value) => !value)}
      >
        <CurrentIcon size={17} aria-hidden="true" />
        <span>Theme</span>
      </button>
      {open && (
        <div className="theme-switcher-menu" id="svls-theme-options" role="group" aria-label="Choose appearance">
          <span className="theme-switcher-title">Appearance</span>
          {CHOICES.map(({ id, label, detail, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={`theme-choice${preference === id ? " selected" : ""}`}
              aria-pressed={preference === id}
              onClick={() => chooseTheme(id)}
            >
              <span className={`theme-choice-icon theme-choice-icon-${id}`}><Icon size={16} aria-hidden="true" /></span>
              <span className="theme-choice-copy"><b>{label}</b><small>{detail}</small></span>
              {preference === id && <span className="theme-choice-check" aria-hidden="true">✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
