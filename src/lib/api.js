import { refreshIdToken, firebaseConfigured, signOutFirebase } from "../auth/firebaseRest.js";

const base = (import.meta.env.VITE_API_URL || "http://localhost:8000").replace(/\/$/, "");
const API_REQUEST_TIMEOUT_MS = 15_000;
export const apiConfigured = Boolean(import.meta.env.VITE_API_URL);

export class ApiError extends Error {
  constructor(message, status, cause) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.cause = cause;
  }
}

/*
 * A browser reports a blocked CORS request and an unreachable server with the same TypeError.
 * A no-cors probe of the public /health route tells them apart: it resolves (opaque) whenever
 * a server answers, regardless of CORS headers, and rejects only when nothing is listening.
 */
async function diagnoseNetworkFailure() {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  if (typeof window !== "undefined" && window.location.protocol === "https:" && base.startsWith("http:")) {
    return { code: "mixed-content", hint: `This page is served over HTTPS but VITE_API_URL (${base}) is plain HTTP, so the browser blocks the request. Use an HTTPS API URL.` };
  }
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4000);
    try {
      await fetch(`${base}/health`, { mode: "no-cors", cache: "no-store", signal: controller.signal });
    } finally {
      window.clearTimeout(timer);
    }
    return { code: "cors-or-blocked", hint: `The server at ${base} is running, but the browser blocked the request. Most likely ${origin} is missing from CORS_ALLOWED_ORIGINS in backend/.env (localhost and 127.0.0.1 count as different origins).` };
  } catch {
    return { code: "server-unreachable", hint: `Nothing answered at ${base}. Start the FastAPI backend (uvicorn app.main:app --port 8000) and check that VITE_API_URL points to it.` };
  }
}

export async function apiRequest(path, options = {}) {
  const { responseType, ...fetchOptions } = options;
  let token;
  try {
    token = await refreshIdToken();
  } catch (error) {
    if (error.code === "SESSION_EXPIRED" || error.code === "SESSION_INVALID") {
      let cleanupError;
      try {
        signOutFirebase();
      } catch (failure) {
        cleanupError = failure;
      }
      window.dispatchEvent(new Event("svls:auth-expired"));
      if (cleanupError) {
        throw new ApiError(
          `${error.message} SVLS could not clear the session from browser storage. ${cleanupError.message}`,
          401,
          cleanupError
        );
      }
    }
    throw error;
  }
  if (!token) {
    window.dispatchEvent(new Event("svls:auth-expired"));
    throw new ApiError("Sign in again to continue.", 401);
  }

  const headers = new Headers(fetchOptions.headers || {});
  headers.set("Authorization", `Bearer ${token}`);
  if (fetchOptions.body && !(fetchOptions.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  let response;
  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, API_REQUEST_TIMEOUT_MS);
  const callerSignal = fetchOptions.signal;
  const abortFromCaller = () => controller.abort(callerSignal.reason);
  if (callerSignal?.aborted) abortFromCaller();
  else callerSignal?.addEventListener("abort", abortFromCaller, { once: true });
  try {
    response = await fetch(`${base}${path}`, { ...fetchOptions, headers, signal: controller.signal });
  } catch (cause) {
    if (timedOut) {
      throw new ApiError(
        "The account service did not respond in time. Your browser-saved learning is still available; try again shortly.",
        0,
        cause
      );
    }
    const reason = await diagnoseNetworkFailure();
    // The failure is still reported as an error; the diagnostic only says which kind it was.
    console.error(`[SVLS] Request to ${base}${path} failed (${reason.code}).`, cause);
    throw new ApiError(
      `SVLS could not reach the account service. ${reason.hint}`,
      0,
      cause
    );
  } finally {
    window.clearTimeout(timeoutId);
    callerSignal?.removeEventListener("abort", abortFromCaller);
  }

  if (response.status === 401) {
    let cleanupError;
    try {
      signOutFirebase();
    } catch (error) {
      cleanupError = error;
    }
    window.dispatchEvent(new Event("svls:auth-expired"));
    throw new ApiError(
      cleanupError
        ? `Your sign-in session expired, but SVLS could not clear it from browser storage. ${cleanupError.message}`
        : "Your sign-in session expired. Please sign in again.",
      401,
      cleanupError
    );
  }

  if (!response.ok) {
    let data = {};
    try {
      data = await response.json();
    } catch {
      // Some server errors do not include a JSON response body.
    }
    throw new ApiError(
      data?.detail || `The account service returned an error (${response.status}). Please try again.`,
      response.status
    );
  }

  if (response.status === 204) return null;
  if (responseType === "blob") {
    try {
      return await response.blob();
    } catch (cause) {
      throw new ApiError("The account service could not return this file.", response.status, cause);
    }
  }
  try {
    return await response.json();
  } catch (cause) {
    throw new ApiError("The account service returned an unreadable response.", response.status, cause);
  }
}

export { firebaseConfigured };
