import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { KeyRound, LogOut, Mail, Save, Settings as SettingsIcon, UserRound } from "lucide-react";
import { useAuth } from "../../auth/AuthContext.jsx";
import { formatDisplayName } from "../../lib/displayName.js";

export default function UserProfile() {
  const { user, updateProfile, resetPassword, logout } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState(user?.full_name || "");
  const [image, setImage] = useState(user?.profile_image || "");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  useEffect(() => {
    setName(user?.full_name || "");
    setImage(user?.profile_image || "");
    setMessage("");
    setError("");
  }, [user?.uid]);

  async function submit(event) {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError("Enter your name before saving your profile.");
      setMessage("");
      return;
    }
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await updateProfile(cleanName, image.trim() || null);
      setMessage("Your profile has been updated.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function passwordReset() {
    if (resetBusy) return;
    setResetBusy(true);
    setMessage("");
    setError("");
    try {
      await resetPassword(user.email);
      setMessage("If an account exists for this email, Firebase sent a password reset link. Check your inbox.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setResetBusy(false);
    }
  }

  function signOut() {
    const result = logout();
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    navigate("/", { replace: true });
  }

  return (
    <section className="settings-page dashboard-page wrap">
      <header className="dashboard-header">
        <div>
          <span className="dashboard-eyebrow">ACCOUNT & PREFERENCES</span>
          <h1>Settings</h1>
          <p>Manage your profile and sign-in details.</p>
        </div>
      </header>
      <div className="settings-grid">
        <form className="dashboard-section settings-card" onSubmit={submit}>
          <div className="settings-card-head">
            <span><UserRound size={17} /></span>
            <div><h2>Profile information</h2><p>How your name appears in SVLS.</p></div>
          </div>
          <label>
            Full name
            <input id="profile-full-name" name="full_name" autoComplete="name" required maxLength="160" value={name} onChange={(event) => setName(event.target.value)} aria-describedby="profile-name-help" />
            <small className="field-help" id="profile-name-help">Shown on your dashboard welcome and in the top bar.</small>
          </label>
          <label>
            Profile image URL <small>Optional</small>
            <input
              id="profile-image-url"
              name="profile_image"
              type="url"
              maxLength="2048"
              autoComplete="url"
              value={image}
              onChange={(event) => setImage(event.target.value)}
              placeholder="https://…"
            />
            <small className="field-help">Link to a public image. Leave blank to use your initial.</small>
          </label>
          <label htmlFor="profile-email">Email address<input id="profile-email" name="email" type="email" readOnly aria-readonly="true" value={user?.email || ""} /><small className="field-help">Your sign-in email cannot be changed here.</small></label>
          {error && <p className="dashboard-alert" role="alert">{error}</p>}
          {message && <p className="auth-success" role="status">{message}</p>}
          <button className="btn" disabled={busy}>
            <Save size={15} />{busy ? "Saving…" : "Save profile"}
          </button>
        </form>
        <section className="dashboard-section settings-card">
          <div className="settings-card-head">
            <span><KeyRound size={17} /></span>
            <div><h2>Password management</h2><p>Send a secure password reset link to your account email.</p></div>
          </div>
          <button type="button" className="btn" onClick={passwordReset} disabled={resetBusy}>
            <Mail size={15} />{resetBusy ? "Sending…" : "Send password reset email"}
          </button>
          <div className="settings-divider" />
          <div className="settings-card-head">
            <span><SettingsIcon size={17} /></span>
            <div><h2>Account</h2><p>{[formatDisplayName(user?.full_name), user?.email].filter(Boolean).join(" · ")}</p></div>
          </div>
          <Link className="text-action" to="/my-learning">View your learning history</Link>
          <button type="button" className="settings-logout" onClick={signOut}>
            <LogOut size={16} />Sign out of SVLS
          </button>
        </section>
      </div>
    </section>
  );
}
