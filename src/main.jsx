import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";
import { DocumentProvider } from "./lib/DocumentContext.jsx";
import { AuthProvider } from "./auth/AuthContext.jsx";
import "./styles.css";
import "./workspace.css";
import "./premium.css";
import "./dashboard-redesign.css";
import "./refinement.css";
import "./mobile.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AuthProvider><DocumentProvider><App /></DocumentProvider></AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);
