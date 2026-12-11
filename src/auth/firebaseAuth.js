import {
  createUserWithEmailAndPassword,
  sendEmailVerification as sendFirebaseEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from "firebase/auth";
import { auth, firebaseConfigured } from "../firebase/config.js";

export { firebaseConfigured };
export const skipEmailVerification = Boolean(
  import.meta.env.DEV && import.meta.env.VITE_SKIP_EMAIL_VERIFICATION === "true"
);
export const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
let registrationInProgress = false;

export const isRegistrationInProgress = () => registrationInProgress;

const errorMessages = {
  EMAIL_ALREADY_IN_USE: "An account already exists for this email. Sign in or reset your password.",
  INVALID_EMAIL: "Enter a valid email address.",
  INVALID_CREDENTIAL: "Email or password is incorrect.",
  INVALID_CREDENTIALS: "Email or password is incorrect.",
  USER_NOT_FOUND: "Email or password is incorrect.",
  WRONG_PASSWORD: "Email or password is incorrect.",
  USER_DISABLED: "This account has been disabled. Contact support for help.",
  WEAK_PASSWORD: "Choose a stronger password with at least 8 characters.",
  TOO_MANY_REQUESTS: "Too many attempts. Wait a little while and try again.",
  OPERATION_NOT_ALLOWED: "Email and password sign-in is not enabled for this Firebase project.",
  EXPIRED_ACTION_CODE: "This email link has expired. Request a new one and try again.",
  INVALID_ACTION_CODE: "This email link is invalid or has already been used.",
  NETWORK_REQUEST_FAILED: "Could not reach Firebase. Check your internet connection and try again.",
};

export class FirebaseAuthError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = "FirebaseAuthError";
    this.code = code;
    Object.assign(this, details);
  }
}

function requireAuth() {
  if (!firebaseConfigured || !auth) {
    throw new FirebaseAuthError(
      "FIREBASE_NOT_CONFIGURED",
      "Add the Firebase web app settings to the frontend .env file before signing in."
    );
  }
}

function normalizeError(error) {
  if (error instanceof FirebaseAuthError) return error;
  const firebaseCode = String(error?.code || "FIREBASE_REQUEST_FAILED").replace(/^auth\//, "");
  const code = firebaseCode.toUpperCase().replaceAll("-", "_");
  return new FirebaseAuthError(
    code,
    errorMessages[code] || "Firebase couldn’t complete the request. Check your details and try again.",
    { cause: error }
  );
}

export async function sendVerificationEmail(firebaseUser) {
  requireAuth();
  if (!firebaseUser?.uid) {
    throw new FirebaseAuthError("VERIFICATION_SESSION_MISSING", "Sign in again before requesting a verification email.");
  }
  try {
    await sendFirebaseEmailVerification(firebaseUser);
  } catch (error) {
    throw normalizeError(error);
  }
}

export async function signUpFirebase(name, email, password) {
  requireAuth();
  let accountUser = null;
  registrationInProgress = true;
  try {
    const credential = await createUserWithEmailAndPassword(auth, email, password);
    accountUser = credential.user;
    await updateProfile(accountUser, { displayName: name });

    let verificationSent = false;
    let verificationError = "";
    if (!skipEmailVerification) {
      try {
        await sendVerificationEmail(accountUser);
        verificationSent = true;
      } catch (error) {
        verificationError = error.message;
      }
    }

    return {
      email: accountUser.email || email,
      verificationRequired: !skipEmailVerification,
      verificationSkipped: skipEmailVerification,
      verificationUser: accountUser,
      verificationSent,
      verificationError,
    };
  } catch (error) {
    throw normalizeError(error);
  } finally {
    // Registration always returns to the public sign-in flow, including local bypass mode.
    if (accountUser && auth.currentUser?.uid === accountUser.uid) {
      try {
        await signOut(auth);
      } catch {
        // Firebase's local auth state will be reconciled by onAuthStateChanged in AuthProvider.
      }
    }
    registrationInProgress = false;
  }
}

export async function signInFirebase(email, password) {
  requireAuth();
  let accountUser;
  try {
    const credential = await signInWithEmailAndPassword(auth, email, password);
    accountUser = credential.user;

    if (!skipEmailVerification && !accountUser.emailVerified) {
      let verificationSent = true;
      let verificationError = "";
      try {
        await sendVerificationEmail(accountUser);
      } catch (error) {
        verificationSent = false;
        verificationError = error.message;
      }
      await signOut(auth);
      throw new FirebaseAuthError(
        "EMAIL_NOT_VERIFIED",
        verificationSent
          ? "Your email is not verified yet. We sent a new verification link."
          : "Your email is not verified yet, and we couldn’t send a verification link. Use the option below to retry.",
        {
          email: accountUser.email || email,
          verificationUser: accountUser,
          verificationSent,
          verificationError,
        }
      );
    }

    return accountUser;
  } catch (error) {
    throw normalizeError(error);
  }
}

export async function refreshIdToken(forceRefresh = false) {
  if (!firebaseConfigured || !auth?.currentUser) return null;
  try {
    return await auth.currentUser.getIdToken(forceRefresh);
  } catch (error) {
    const normalized = normalizeError(error);
    if (["INVALID_USER_TOKEN", "USER_TOKEN_EXPIRED", "USER_DISABLED", "USER_NOT_FOUND"].includes(normalized.code)) {
      throw new FirebaseAuthError("SESSION_EXPIRED", "Your sign-in session expired. Please sign in again.", { cause: error });
    }
    throw normalized;
  }
}

export async function sendPasswordReset(email) {
  requireAuth();
  try {
    await sendPasswordResetEmail(auth, email);
  } catch (error) {
    const normalized = normalizeError(error);
    // Avoid revealing whether a Firebase account exists for the submitted email.
    if (normalized.code === "USER_NOT_FOUND") return;
    throw normalized;
  }
}

export async function signOutFirebase() {
  if (auth?.currentUser) await signOut(auth);
}
