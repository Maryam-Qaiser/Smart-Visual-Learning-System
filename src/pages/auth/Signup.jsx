import React, { useRef, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext.jsx";
import { emailPattern, sendVerificationEmail } from "../../auth/firebaseRest.js";

function passwordError(password) {
  if (password.length < 8) return "Use a password with at least 8 characters.";
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return "Include at least one letter and one number in your password.";
  }
  return "";
}

export default function Signup() {
  const { signup, configured, sessionError } = useAuth();
  const navigate = useNavigate();
  const submitting = useRef(false);
  const [form, setForm] = useState({ name: "", email: "", password: "", confirm: "" });
  const [error, setError] = useState("");
  const [verification, setVerification] = useState(null);
  const [verificationError, setVerificationError] = useState("");
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const update = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
  };

  async function submit(event) {
    event.preventDefault();
    if (submitting.current) return;
    setError("");

    const name = form.name.trim();
    const email = form.email.trim();
    if (!name) {
      setError("Enter your full name.");
      return;
    }
    if (name.length > 160) {
      setError("Your full name must be 160 characters or fewer.");
      return;
    }
    if (!emailPattern.test(email)) {
      setError("Enter a valid email address.");
      return;
    }
    const passwordMessage = passwordError(form.password);
    if (passwordMessage) {
      setError(passwordMessage);
      return;
    }
    if (form.password !== form.confirm) {
      setError("The passwords do not match.");
      return;
    }

    submitting.current = true;
    setBusy(true);
    try {
      const result = await signup(name, email, form.password);
      setVerification(result);
      setVerificationError(result.verificationError);
    } catch (requestError) {
      setError(requestError.message || "SVLS could not create your account.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function resendVerification() {
    if (!verification?.verificationToken || resending) return;
    setResending(true);
    setVerificationError("");
    try {
      await sendVerificationEmail(verification.verificationToken);
      setVerification((current) => ({ ...current, verificationSent: true }));
    } catch (requestError) {
      setVerification((current) => ({ ...current, verificationSent: false }));
      setVerificationError(requestError.message || "Could not send the verification email. Try again.");
    } finally {
      setResending(false);
    }
  }

  return (
    <section className="auth-page wrap">
      <form className="auth-card" onSubmit={submit} noValidate>
        <span className="dashboard-eyebrow">START LEARNING</span>
        <h1>Create your account</h1>
        <p>Create an account to sign in. Notes and quiz progress are temporary in Phase 1.</p>
        {sessionError && <p className="dashboard-alert" role="alert">{sessionError}</p>}
        {verification ? (
          <div className="auth-success" role="status">
            <b>
              {verification.verificationSkipped
                ? "Development account created"
                : verification.verificationSent ? "Check your email" : "Your account was created"}
            </b>
            <p>
              {verification.verificationSkipped
                ? "Email verification is skipped for this local development session. You can sign in now."
                : verification.verificationSent
                ? `We sent a verification link to ${verification.email}. Open it, then sign in.`
                : `We couldn’t send the verification link to ${verification.email}. You can retry below.`}
            </p>
            {!verification.verificationSkipped && verificationError && (
              <p className="dashboard-alert" role="alert">{verificationError}</p>
            )}
            {!verification.verificationSkipped && (
              <button
                type="button"
                className="btn ghost"
                onClick={resendVerification}
                disabled={resending}
              >
                {resending ? "Sending…" : "Resend verification email"}
              </button>
            )}
            <button type="button" className="btn" onClick={() => navigate("/login")}>Go to sign in</button>
          </div>
        ) : (
          <>
            {!configured && <p className="dashboard-alert">Add Firebase settings from .env.example to enable registration.</p>}
            {error && <p className="dashboard-alert" role="alert">{error}</p>}
            <label>
              Full name
              <input
                required
                maxLength="160"
                autoComplete="name"
                value={form.name}
                onChange={update("name")}
              />
            </label>
            <label>
              Email
              <input
                required
                type="email"
                maxLength="254"
                autoComplete="email"
                value={form.email}
                onChange={update("email")}
              />
            </label>
            <label>
              Password
              <span className="auth-password-field">
                <input
                  required
                  type={showPassword ? "text" : "password"}
                  minLength="8"
                  autoComplete="new-password"
                  value={form.password}
                  onChange={update("password")}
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
              <small>At least 8 characters, including a letter and a number.</small>
            </label>
            <label>
              Confirm password
              <span className="auth-password-field">
                <input
                  required
                  type={showConfirm ? "text" : "password"}
                  autoComplete="new-password"
                  value={form.confirm}
                  onChange={update("confirm")}
                />
                <button
                  type="button"
                  className="auth-password-toggle"
                  aria-label={showConfirm ? "Hide confirmation" : "Show confirmation"}
                  aria-pressed={showConfirm}
                  onClick={() => setShowConfirm((value) => !value)}
                >
                  {showConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </span>
            </label>
            <button className="btn" disabled={busy || !configured}>
              {busy ? "Creating account…" : "Create account"}
            </button>
            <p className="auth-switch">Already registered? <Link to="/login">Sign in</Link></p>
          </>
        )}
      </form>
    </section>
  );
}

