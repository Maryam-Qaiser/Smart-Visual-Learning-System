import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

const ThemeContext = createContext(null);
const THEME_KEY = "svls.theme.preference.v1";
const OPTIONS = new Set(["light", "dark", "system"]);

function readPreference() {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    return OPTIONS.has(saved) ? saved : "dark";
  } catch {
    return "dark";
  }
}

function readSystemTheme() {
  return typeof window !== "undefined"
    && window.matchMedia?.("(prefers-color-scheme: light)").matches
    ? "light"
    : "dark";
}

export function ThemeProvider({ children }) {
  const [preference, setPreferenceState] = useState(readPreference);
  const [systemTheme, setSystemTheme] = useState(readSystemTheme);
  const theme = preference === "system" ? systemTheme : preference;

  const setPreference = useCallback((nextPreference) => {
    if (OPTIONS.has(nextPreference)) setPreferenceState(nextPreference);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return undefined;
    const query = window.matchMedia("(prefers-color-scheme: light)");
    const update = (event) => setSystemTheme(event.matches ? "light" : "dark");
    setSystemTheme(query.matches ? "light" : "dark");
    if (query.addEventListener) query.addEventListener("change", update);
    else query.addListener?.(update);
    return () => {
      if (query.removeEventListener) query.removeEventListener("change", update);
      else query.removeListener?.(update);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.themePreference = preference;
    root.style.colorScheme = theme;
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.content = theme === "light" ? "#F8F7FC" : "#100c18";
    try { window.localStorage.setItem(THEME_KEY, preference); } catch { /* Theme remains active for this page view. */ }
  }, [preference, theme]);

  useEffect(() => {
    const syncPreference = (event) => {
      if (event.key !== THEME_KEY) return;
      setPreferenceState(OPTIONS.has(event.newValue) ? event.newValue : "dark");
    };
    window.addEventListener("storage", syncPreference);
    return () => window.removeEventListener("storage", syncPreference);
  }, []);

  const value = useMemo(() => ({ preference, setPreference, theme }), [preference, setPreference, theme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used inside ThemeProvider.");
  return context;
}
