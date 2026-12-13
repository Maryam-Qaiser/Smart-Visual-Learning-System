import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  readSession, refreshIdToken, sendPasswordReset, signInFirebase, signOutFirebase, updateFirebaseDisplayName, writeSession,
  signUpFirebase, firebaseConfigured, SESSION_STORAGE_KEY,
} from "./firebaseRest.js";
import { apiConfigured, ApiError, apiRequest } from "../lib/api.js";
import { getActivityEvents, recordActivity, setDashboardScope } from "../lib/dashboardStore.js";

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

function localDateKey(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

async function recordLoginActivity(authSession) {
  const uid = authSession?.localId;
  if (!uid) return;

  // The dashboard store is scoped per Firebase account, so one account's logins
  // never affect another account's streak on the same browser.
  setDashboardScope(uid);
  const today = localDateKey();
  if (!today) return;

  const alreadyRecordedLocally = getActivityEvents().some((event) =>
    event?.type === "login" && localDateKey(event.at) === today
  );
  if (!alreadyRecordedLocally) {
    recordActivity("login", { source: "auth" });
  }

  // Keep a per-account/per-day sync marker. If the API is temporarily offline,
  // no marker is written, so a later app visit can retry the server save.
  if (!apiConfigured) return;
  const syncKey = `svls.login-activity.synced.${encodeURIComponent(uid)}.${today}`;
  try {
    if (window.localStorage.getItem(syncKey) === "1") return;
  } catch { /* local-only streak remains available when storage is restricted */ }

  try {
    await apiRequest("/api/activity", {
      method: "POST",
      body: JSON.stringify({ activity_type: "login", metadata: { local_date: today, source: "auth" } }),
    });
    try { window.localStorage.setItem(syncKey, "1"); } catch { /* sync marker is an optimization */ }
  } catch {
    // Authentication must remain successful even when the optional activity API is offline.
  }
}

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
      let profile = await response.json();
      if (sessionRef.current?.localId !== expectedUid) return null;
      if (!profile || profile.uid !== expectedUid) throw new ApiError("The account service returned a profile that does not match this sign-in.", 502);

      const pendingProfileName = expectedSession.pendingProfileName;
      let pendingSync = false;
      if (pendingProfileName) {
        try {
          profile = await apiRequest("/api/users/profile", {
            method: "PUT",
            body: JSON.stringify({ full_name: pendingProfileName, profile_image: profile.profile_image || null }),
          });
          if (sessionRef.current?.localId !== expectedUid) return null;
          const storedSession = readSession();
          if (storedSession?.localId === expectedUid && storedSession.pendingProfileName === pendingProfileName) {
            const syncedSession = { ...storedSession };
            delete syncedSession.pendingProfileName;
            writeSession(syncedSession);
            setCurrentSession(syncedSession);
          }
        } catch (error) {
          if (sessionRef.current?.localId !== expectedUid) return null;
          pendingSync = true;
          profile = { ...profile, full_name: pendingProfileName };
          setProfileError("Your name is saved to Firebase and will sync with SVLS when the account service is available.");
        }
      }

      const latestSession = readSession() || expectedSession;
      setUser({ ...firebaseUser(latestSession), ...profile, uid: expectedUid });
      setProfileStatus(pendingSync ? "unavailable" : "ready");
      return profile;
    } catch (error) {
      if (sessionRef.current?.localId !== expectedUid) return null;
      setUser(firebaseUser(expectedSession));
      setProfileError(error.message || "The account profile is temporarily unavailable.");
      setProfileStatus("unavailable");
      return null;
    }
  }, [setCurrentSession]);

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
      void recordLoginActivity(refreshedSession);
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
    void recordLoginActivity(authenticatedSession);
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
    const cleanName = String(full_name || "").trim();
    if (!cleanName || cleanName.length > 160) throw new Error("Enter a name with 1 to 160 characters.");

    let profile;
    try {
      profile = await apiRequest("/api/users/profile", {
        method: "PUT",
        body: JSON.stringify({ full_name: cleanName, profile_image }),
      });
    } catch (apiError) {
      // Keep the name usable when the API or database is temporarily unavailable.
      // The pending value is stored in the signed-in session and retried by loadProfile.
      if (apiError.status !== 0 && apiError.status < 500) throw apiError;
      let firebaseSession;
      try {
        firebaseSession = await updateFirebaseDisplayName(cleanName);
      } catch (firebaseError) {
        throw new Error(`SVLS could not save your name. Account service: ${apiError.message} Firebase: ${firebaseError.message}`);
      }

      const pendingSession = { ...firebaseSession, displayName: cleanName, pendingProfileName: cleanName };
      writeSession(pendingSession);
      setCurrentSession(pendingSession);
      setUser((current) => ({
        ...firebaseUser(pendingSession),
        ...current,
        full_name: cleanName,
        profile_image: profile_image ?? current?.profile_image ?? null,
      }));
      setProfileStatus("unavailable");
      setProfileError("Your name is saved to Firebase and will sync with SVLS when the account service is available.");
      return { uid: pendingSession.localId, email: pendingSession.email, full_name: cleanName, profile_image, syncPending: true };
    }

    let firebaseSyncError = null;
    try {
      const firebaseSession = await updateFirebaseDisplayName(cleanName);
      const syncedSession = { ...firebaseSession };
      delete syncedSession.pendingProfileName;
      writeSession(syncedSession);
      setCurrentSession(syncedSession);
    } catch (error) {
      firebaseSyncError = error;
    }

    const storedSession = readSession();
    if (storedSession?.pendingProfileName) {
      const syncedSession = { ...storedSession };
      delete syncedSession.pendingProfileName;
      writeSession(syncedSession);
      setCurrentSession(syncedSession);
    }
    setUser((current) => ({ ...current, ...profile, full_name: cleanName, uid: profile.uid || current?.uid }));
    setProfileStatus("ready");
    setProfileError("");
    return { ...profile, full_name: cleanName, firebaseSyncPending: Boolean(firebaseSyncError) };
  }, [setCurrentSession]);

  const value = useMemo(() => ({
    user, session, authenticated: Boolean(session?.localId), loading, profileStatus,
    profileError, sessionError, configured: firebaseConfigured, login, signup, logout,
    retryProfile, updateProfile, resetPassword: sendPasswordReset,
  }), [user, session, loading, profileStatus, profileError, sessionError, login, signup, logout, retryProfile, updateProfile]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
