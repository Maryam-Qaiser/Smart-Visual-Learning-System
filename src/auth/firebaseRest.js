const SESSION_KEY = "svls.firebase.session.v1";
const apiKey = import.meta.env.VITE_FIREBASE_API_KEY || "";
const FIREBASE_REQUEST_TIMEOUT_MS = 15_000;

export const SESSION_STORAGE_KEY = SESSION_KEY;
export const firebaseConfigured = Boolean(apiKey && import.meta.env.VITE_FIREBASE_PROJECT_ID);
export const skipEmailVerification = Boolean(
  import.meta.env.DEV && import.meta.env.VITE_SKIP_EMAIL_VERIFICATION === "true"
);
export const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const errorMessages = {
  EMAIL_EXISTS: "An account already exists for this email. Sign in or reset your password.",
  INVALID_EMAIL: "Enter a valid email address.",
  INVALID_LOGIN_CREDENTIALS: "Email or password is incorrect.",
  EMAIL_NOT_FOUND: "Email or password is incorrect.",
  INVALID_PASSWORD: "Email or password is incorrect.",
  USER_DISABLED: "This account has been disabled. Contact support for help.",
  WEAK_PASSWORD: "Choose a stronger password with at least 8 characters.",
  TOO_MANY_ATTEMPTS_TRY_LATER: "Too many attempts. Wait a little while and try again.",
  OPERATION_NOT_ALLOWED: "This sign-in method is not enabled for the Firebase project.",
  EXPIRED_OOB_CODE: "This email link has expired. Request a new one and try again.",
  INVALID_OOB_CODE: "This email link is invalid or has already been used.",
  RESET_PASSWORD_EXCEED_LIMIT: "Too many password reset requests. Try again later.",
  QUOTA_EXCEEDED: "This service is temporarily unavailable. Try again later.",
};

export class FirebaseAuthError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = "FirebaseAuthError";
    this.code = code;
    Object.assign(this, details);
  }
}

function storageError(cause) {
  return new FirebaseAuthError(
    "SESSION_STORAGE_ERROR",
    "SVLS could not access browser storage for your sign-in session. Check your browser storage settings and try again.",
    { cause }
  );
}

export function writeSession(session) {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch (error) {
    throw storageError(error);
  }
}

export function readSession() {
  let raw;
  try {
    raw = localStorage.getItem(SESSION_KEY);
  } catch (error) {
    throw storageError(error);
  }
  if (!raw) return null;

  let session;
  try {
    session = JSON.parse(raw);
  } catch {
    writeSession(null);
    return null;
  }

  const valid = session
    && typeof session.idToken === "string"
    && session.idToken.length > 0
    && typeof session.refreshToken === "string"
    && session.refreshToken.length > 0
    && typeof session.localId === "string"
    && session.localId.length > 0
    && typeof session.email === "string"
    && Number.isFinite(session.expiresAt);
  if (!valid) {
    writeSession(null);
    return null;
  }
  return session;
}

async function readFirebaseResponse(response) {
  let data;
  try {
    data = await response.json();
  } catch (cause) {
    if (response.ok) {
      throw new FirebaseAuthError("INVALID_RESPONSE", "Firebase returned an unreadable response.", { cause });
    }
    data = {};
  }

  if (!response.ok) {
    const code = String(data?.error?.message || "FIREBASE_REQUEST_FAILED").split(":")[0].trim();
    throw new FirebaseAuthError(
      code,
      errorMessages[code] || "Firebase couldn’t complete the request. Check your details and try again."
    );
  }
  return data;
}

async function fetchFirebase(url, options) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FIREBASE_REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (cause) {
    if (controller.signal.aborted) {
      throw new FirebaseAuthError(
        "NETWORK_TIMEOUT",
        "Firebase did not respond in time. Check your connection and try again.",
        { cause }
      );
    }
    throw cause;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function postFirebase(endpoint, payload) {
  if (!firebaseConfigured) {
    throw new FirebaseAuthError(
      "FIREBASE_NOT_CONFIGURED",
      "Add the Firebase web settings to the frontend .env file before signing in."
    );
  }

  let response;
  try {
    response = await fetchFirebase(
      `https://identitytoolkit.googleapis.com/v1/${endpoint}?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    );
  } catch (cause) {
    if (cause instanceof FirebaseAuthError) throw cause;
    throw new FirebaseAuthError(
      "NETWORK_ERROR",
      "Could not reach Firebase. Check your internet connection and try again.",
      { cause }
    );
  }
  return readFirebaseResponse(response);
}

export async function sendVerificationEmail(idToken) {
  await postFirebase("accounts:sendOobCode", { requestType: "VERIFY_EMAIL", idToken });
}

export async function signUpFirebase(name, email, password) {
  const account = await postFirebase("accounts:signUp", {
    email,
    password,
    displayName: name,
    returnSecureToken: true,
  });
  if (!account.idToken) {
    throw new FirebaseAuthError("INVALID_RESPONSE", "Firebase created the account but did not return a verification session.");
  }

  let verificationSent = false;
  let verificationError = "";
  if (!skipEmailVerification) {
    try {
      await sendVerificationEmail(account.idToken);
      verificationSent = true;
    } catch (error) {
      verificationError = error.message;
    }
  }

  return {
    email: account.email || email,
    verificationRequired: !skipEmailVerification,
    verificationSkipped: skipEmailVerification,
    verificationToken: skipEmailVerification ? null : account.idToken,
    verificationSent,
    verificationError,
  };
}

export async function signInFirebase(email, password) {
  const account = await postFirebase("accounts:signInWithPassword", {
    email,
    password,
    returnSecureToken: true,
  });
  if (!account.idToken || !account.refreshToken || !account.localId) {
    throw new FirebaseAuthError("INVALID_RESPONSE", "Firebase returned an incomplete sign-in session. Try again.");
  }
  let displayName = account.displayName || "";
  if (!skipEmailVerification) {
    const lookup = await postFirebase("accounts:lookup", { idToken: account.idToken });
    const profile = lookup.users?.[0];
    if (!profile) {
      throw new FirebaseAuthError("INVALID_RESPONSE", "Firebase could not confirm the account details. Try signing in again.");
    }

    if (!profile.emailVerified) {
      let verificationSent = true;
      let verificationError = "";
      try {
        await sendVerificationEmail(account.idToken);
      } catch (error) {
        verificationSent = false;
        verificationError = error.message;
      }
      throw new FirebaseAuthError(
        "EMAIL_NOT_VERIFIED",
        verificationSent
          ? "Your email is not verified yet. We sent a new verification link."
          : "Your email is not verified yet, and we couldn’t send a verification link. Use the option below to retry.",
        {
          email: account.email || email,
          verificationToken: account.idToken,
          verificationSent,
          verificationError,
        }
      );
    }
    displayName = profile.displayName || displayName;
  }

  const session = {
    idToken: account.idToken,
    refreshToken: account.refreshToken,
    expiresAt: Date.now() + Number(account.expiresIn || 3600) * 1000,
    localId: account.localId,
    email: account.email || email,
    displayName,
  };
  writeSession(session);
  return session;
}

export async function updateFirebaseDisplayName(value) {
  const displayName = String(value || "").trim();
  if (!displayName || displayName.length > 160) {
    throw new FirebaseAuthError("INVALID_DISPLAY_NAME", "Enter a name with 1 to 160 characters.");
  }

  const idToken = await refreshIdToken();
  const session = readSession();
  if (!idToken || !session) {
    throw new FirebaseAuthError("SESSION_EXPIRED", "Sign in again to update your name.");
  }

  const account = await postFirebase("accounts:update", {
    idToken,
    displayName,
    returnSecureToken: true,
  });
  if (account.localId && account.localId !== session.localId) {
    throw new FirebaseAuthError("INVALID_RESPONSE", "Firebase returned a profile for a different account.");
  }

  const expiresIn = Number(account.expiresIn);
  const updatedSession = {
    ...session,
    idToken: account.idToken || idToken,
    refreshToken: account.refreshToken || session.refreshToken,
    expiresAt: Number.isFinite(expiresIn) && expiresIn > 0 ? Date.now() + expiresIn * 1000 : session.expiresAt,
    localId: account.localId || session.localId,
    email: account.email || session.email,
    displayName: account.displayName || displayName,
  };
  writeSession(updatedSession);
  return updatedSession;
}

async function refreshRequest(refreshToken) {
  let response;
  try {
    response = await fetchFirebase(
      `https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken }),
      }
    );
  } catch (cause) {
    if (cause instanceof FirebaseAuthError) throw cause;
    throw new FirebaseAuthError(
      "NETWORK_ERROR",
      "Could not refresh your sign-in session because Firebase is unreachable. Check your connection and retry.",
      { cause }
    );
  }
  return readFirebaseResponse(response);
}

let refreshInFlight = null;

export function refreshIdToken() {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = refreshIdTokenOnce().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

async function refreshIdTokenOnce() {
  const session = readSession();
  if (!session) return null;
  if (!session.refreshToken) {
    writeSession(null);
    throw new FirebaseAuthError("SESSION_EXPIRED", "Your sign-in session expired. Please sign in again.");
  }
  if (session.expiresAt > Date.now() + 60_000) return session.idToken;
  if (!firebaseConfigured) {
    throw new FirebaseAuthError(
      "FIREBASE_NOT_CONFIGURED",
      "Firebase settings are missing, so your sign-in session could not be refreshed."
    );
  }

  let data;
  try {
    data = await refreshRequest(session.refreshToken);
  } catch (error) {
    if (["TOKEN_EXPIRED", "INVALID_REFRESH_TOKEN", "INVALID_GRANT", "USER_DISABLED", "USER_NOT_FOUND"].includes(error.code)) {
      writeSession(null);
      throw new FirebaseAuthError("SESSION_EXPIRED", "Your sign-in session expired. Please sign in again.", { cause: error });
    }
    throw error;
  }

  const expiresIn = Number(data.expires_in);
  if (!data.id_token || !data.refresh_token || !data.user_id || !Number.isFinite(expiresIn) || expiresIn <= 0) {
    writeSession(null);
    throw new FirebaseAuthError("SESSION_INVALID", "Firebase returned an invalid session. Please sign in again.");
  }
  const nextSession = {
    ...session,
    idToken: data.id_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + expiresIn * 1000,
    localId: data.user_id,
  };
  writeSession(nextSession);
  return nextSession.idToken;
}

export async function sendPasswordReset(email) {
  try {
    await postFirebase("accounts:sendOobCode", { requestType: "PASSWORD_RESET", email });
  } catch (error) {
    if (["EMAIL_NOT_FOUND", "USER_NOT_FOUND"].includes(error.code)) return;
    throw error;
  }
}

export function signOutFirebase() {
  writeSession(null);
}
