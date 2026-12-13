import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";
import { DocumentProvider } from "./lib/DocumentContext.jsx";
import { AuthProvider } from "./auth/AuthContext.jsx";
import { ThemeProvider } from "./lib/ThemeContext.jsx";
import "./styles.css";
import "./workspace.css";
import "./premium.css";
import "./dashboard-redesign.css";
import "./refinement.css";
import "./workspace-polish.css";
import "./dashboard-polish.css";
import "./theme.css";
import "./settings.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ThemeProvider><AuthProvider><DocumentProvider><App /></DocumentProvider></AuthProvider></ThemeProvider>
    </BrowserRouter>
  </React.StrictMode>
);
