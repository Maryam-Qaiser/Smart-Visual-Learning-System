import React, { useRef, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext.jsx";
import { emailPattern, sendVerificationEmail } from "../../auth/firebaseRest.js";

export default function Login() {
  const { login, configured, sessionError } = useAuth();
  const navigate = useNavigate();
  const submitting = useRef(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [verification, setVerification] = useState(null);
  const [verificationMessage, setVerificationMessage] = useState("");
  const [verificationError, setVerificationError] = useState("");
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (submitting.current) return;
    setError("");
    setVerification(null);
    setVerificationMessage("");
    setVerificationError("");
    const normalizedEmail = email.trim();
    if (!emailPattern.test(normalizedEmail)) {
      setError("Enter a valid email address.");
      return;
    }
    if (!password) {
      setError("Enter your password.");
      return;
    }

    submitting.current = true;
    setBusy(true);
    try {
      await login(normalizedEmail, password);
      navigate("/dashboard", { replace: true });
    } catch (requestError) {
      if (requestError.code === "EMAIL_NOT_VERIFIED") {
        setVerification({
          email: requestError.email || normalizedEmail,
          token: requestError.verificationToken,
        });
        setVerificationMessage(
          requestError.verificationSent
            ? "We sent a fresh verification link. Check your inbox, then sign in again."
            : "Your email is not verified, and the link could not be sent. Retry below."
        );
        setVerificationError(requestError.verificationError || "");
      } else {
        setError(requestError.message || "SVLS could not sign you in.");
      }
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function resendVerification() {
    if (!verification?.token || resending) return;
    setResending(true);
    setVerificationError("");
    try {
      await sendVerificationEmail(verification.token);
      setVerificationMessage(`A verification link was sent to ${verification.email}.`);
    } catch (requestError) {
      setVerificationError(requestError.message || "Could not send the verification email. Try again.");
    } finally {
      setResending(false);
    }
  }

  return (
    <section className="auth-page wrap">
      <form className="auth-card" onSubmit={submit} noValidate>
        <span className="dashboard-eyebrow">WELCOME BACK</span>
        <h1>Sign in to SVLS</h1>
        <p>Sign in to your learning space and upload notes when you are ready.</p>
        {!configured && <p className="dashboard-alert">Add Firebase settings from .env.example to enable sign-in.</p>}
        {sessionError && <p className="dashboard-alert" role="alert">{sessionError}</p>}
        {error && <p className="dashboard-alert" role="alert">{error}</p>}
        {verificationMessage && <p className="auth-success" role="status">{verificationMessage}</p>}
        {verificationError && <p className="dashboard-alert" role="alert">{verificationError}</p>}
        <label>
          Email address
          <input
            required
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label>
          Password
          <span className="auth-password-field">
            <input
              required
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <button
              type="button"
              className="auth-password-toggle"
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              onClick={() => setShowPassword((value) => !value)}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </span>
        </label>
        <div className="auth-link-row"><Link to="/forgot-password">Forgot password?</Link></div>
        <button className="btn" disabled={busy || !configured}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
        {verification && (
          <button
            type="button"
            className="btn ghost"
            onClick={resendVerification}
            disabled={resending || !verification.token}
          >
            {resending ? "Sending…" : "Resend verification email"}
          </button>
        )}
        <p className="auth-switch">New to SVLS? <Link to="/signup">Create an account</Link></p>
      </form>
    </section>
  );
}



