import React, { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext.jsx";
import { emailPattern } from "../../auth/firebaseRest.js";

export default function ForgotPassword() {
  const { resetPassword, configured, sessionError } = useAuth();
  const submitting = useRef(false);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (submitting.current) return;
    setMessage("");
    setError("");

    const normalizedEmail = email.trim();
    if (!emailPattern.test(normalizedEmail)) {
      setError("Enter a valid email address.");
      return;
    }

    submitting.current = true;
    setBusy(true);
    try {
      await resetPassword(normalizedEmail);
      setMessage("If an account exists for this email, Firebase sent a password reset link. Check your inbox.");
    } catch (requestError) {
      setError(requestError.message || "SVLS could not send the password reset email.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="auth-page wrap">
      <form className="auth-card" onSubmit={submit} noValidate>
        <span className="dashboard-eyebrow">ACCOUNT RECOVERY</span>
        <h1>Reset password</h1>
        <p>We’ll email you a secure reset link.</p>
        {sessionError && <p className="dashboard-alert" role="alert">{sessionError}</p>}
        {error && <p className="dashboard-alert" role="alert">{error}</p>}
        {message && <p className="auth-success" role="status">{message}</p>}
        <label>
          Email
          <input
            required
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <button className="btn" disabled={busy || !configured}>
          {busy ? "Sending…" : "Send reset link"}
        </button>
        <p className="auth-switch"><Link to="/login">Back to sign in</Link></p>
      </form>
    </section>
  );
}
