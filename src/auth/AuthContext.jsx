import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  readSession, refreshIdToken, sendPasswordReset, signInFirebase, signOutFirebase,
  signUpFirebase, firebaseConfigured, SESSION_STORAGE_KEY,
} from "./firebaseRest.js";
import { ApiError, apiRequest } from "../lib/api.js";

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

const firebaseUser = (session) => session ? {
  uid: session.localId,
  email: session.email || "",
  full_name: session.displayName || "",
  profile_image: null,
} : null;

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [profileStatus, setProfileStatus] = useState("idle");
  const [profileError, setProfileError] = useState("");
  const [sessionError, setSessionError] = useState("");
  const sessionRef = useRef(null);

  const setCurrentSession = useCallback((nextSession) => {
    sessionRef.current = nextSession;
    setSession(nextSession);
  }, []);

  // The backend profile enriches the Firebase identity; it is not an authentication gate.
  const loadProfile = useCallback(async (expectedSession = sessionRef.current) => {
    if (!expectedSession?.localId) return null;
    const expectedUid = expectedSession.localId;
    setProfileStatus("loading");
    setProfileError("");
    try {
      const token = await refreshIdToken();
      if (!token) throw new ApiError("No Firebase sign-in token is available.", 401);
      const response = await fetch(`${(import.meta.env.VITE_API_URL || "http://localhost:8000").replace(/\/$/, "")}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        let detail = "";
        try { detail = (await response.json()).detail || ""; } catch { /* profile is optional */ }
        throw new ApiError(detail || `Account profile request failed (${response.status}).`, response.status);
      }
      const profile = await response.json();
      if (sessionRef.current?.localId !== expectedUid) return null;
      if (!profile || profile.uid !== expectedUid) throw new ApiError("The account service returned a profile that does not match this sign-in.", 502);
      setUser({ ...firebaseUser(expectedSession), ...profile, uid: expectedUid });
      setProfileStatus("ready");
      return profile;
    } catch (error) {
      if (sessionRef.current?.localId !== expectedUid) return null;
      setUser(firebaseUser(expectedSession));
      setProfileError(error.message || "The account profile is temporarily unavailable.");
      setProfileStatus("unavailable");
      return null;
    }
  }, []);

  const restoreSession = useCallback(async () => {
    setSessionError("");
    const storedSession = readSession();
    setCurrentSession(storedSession);
    setUser(firebaseUser(storedSession));
    setProfileError("");
    setProfileStatus(storedSession ? "loading" : "idle");
    if (!storedSession) return;
    try {
      const token = await refreshIdToken();
      if (!token) {
        setCurrentSession(null);
        setUser(null);
        setProfileStatus("idle");
        return;
      }
      const refreshedSession = readSession();
      setCurrentSession(refreshedSession);
      setUser(firebaseUser(refreshedSession));
      void loadProfile(refreshedSession);
    } catch (error) {
      if (error.code === "SESSION_EXPIRED" || error.code === "SESSION_INVALID") {
        setCurrentSession(null);
        setUser(null);
        setProfileStatus("idle");
        setSessionError(error.message);
      } else {
        // Keep the cached Firebase identity visible if only a profile/network request is unavailable.
        setUser(firebaseUser(sessionRef.current));
        setProfileStatus("unavailable");
        setProfileError(error.message || "Your account profile could not be refreshed.");
      }
    }
  }, [loadProfile, setCurrentSession]);

  useEffect(() => {
    let active = true;
    void restoreSession().finally(() => { if (active) setLoading(false); });
    const expire = () => {
      setCurrentSession(null);
      setUser(null);
      setProfileStatus("idle");
      setProfileError("");
      setSessionError("Your sign-in session expired. Please sign in again.");
    };
    const storageChanged = (event) => { if (event.key === SESSION_STORAGE_KEY) void restoreSession(); };
    window.addEventListener("svls:auth-expired", expire);
    window.addEventListener("storage", storageChanged);
    return () => {
      active = false;
      window.removeEventListener("svls:auth-expired", expire);
      window.removeEventListener("storage", storageChanged);
    };
  }, [restoreSession, setCurrentSession]);

  const login = useCallback(async (email, password) => {
    const authenticatedSession = await signInFirebase(email, password);
    setCurrentSession(authenticatedSession);
    setSessionError("");
    setUser(firebaseUser(authenticatedSession));
    setProfileStatus("loading");
    setProfileError("");
    void loadProfile(authenticatedSession);
    return firebaseUser(authenticatedSession);
  }, [loadProfile, setCurrentSession]);

  const signup = useCallback((name, email, password) => signUpFirebase(name, email, password), []);

  const logout = useCallback(() => {
    try {
      signOutFirebase();
    } catch (error) {
      setSessionError(error.message);
      return { ok: false, error };
    }
    setCurrentSession(null);
    setUser(null);
    setProfileStatus("idle");
    setProfileError("");
    setSessionError("");
    return { ok: true };
  }, [setCurrentSession]);

  const retryProfile = useCallback(async () => Boolean(await loadProfile(sessionRef.current)), [loadProfile]);

  const updateProfile = useCallback(async (full_name, profile_image) => {
    const profile = await apiRequest("/api/users/profile", {
      method: "PUT",
      body: JSON.stringify({ full_name, profile_image }),
    });
    setUser((current) => ({ ...current, ...profile, uid: profile.uid || current?.uid }));
    return profile;
  }, []);

  const value = useMemo(() => ({
    user, session, authenticated: Boolean(session?.localId), loading, profileStatus,
    profileError, sessionError, configured: firebaseConfigured, login, signup, logout,
    retryProfile, updateProfile, resetPassword: sendPasswordReset,
  }), [user, session, loading, profileStatus, profileError, sessionError, login, signup, logout, retryProfile, updateProfile]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
