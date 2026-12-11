import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertCircle, ArrowRight, BookOpen, Check, KeyRound, Loader2, LogOut, Mail, Moon, Pencil, Save, Sun, UserRound, X } from "lucide-react";
import { useAuth } from "../../auth/AuthContext.jsx";
import ThemeToggle from "../../components/ThemeToggle.jsx";

export default function UserProfile() {
  const { user, updateProfile, resetPassword, logout } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState(user?.full_name || "");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [profileError, setProfileError] = useState("");
  const [passwordMessage, setPasswordMessage] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [signOutError, setSignOutError] = useState("");

  useEffect(() => {
    if (!editing) setName(user?.full_name || "");
  }, [user?.uid, user?.full_name, editing]);

  function startEditing() {
    setName(user?.full_name || "");
    setProfileMessage("");
    setProfileError("");
    setEditing(true);
  }

  function cancelEditing() {
    setName(user?.full_name || "");
    setProfileMessage("");
    setProfileError("");
    setEditing(false);
  }

  async function saveName(event) {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setProfileError("Enter your full name before saving.");
      setProfileMessage("");
      return;
    }

    setSaving(true);
    setProfileError("");
    setProfileMessage("");
    try {
      // Keep any existing profile image value without exposing picture settings here.
      const result = await updateProfile(cleanName, user?.profile_image || null);
      setName(cleanName);
      setEditing(false);
      setProfileMessage(result?.syncPending
        ? "Your name is saved to your sign-in account. SVLS will sync it when the account service is available."
        : result?.firebaseSyncPending
          ? "Your name is saved to SVLS, but Firebase could not update the sign-in profile."
          : "Your name has been saved.");
    } catch (requestError) {
      setProfileError(requestError.message || "Your name could not be saved. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function sendPasswordReset() {
    if (resetting || !user?.email) return;
    setResetting(true);
    setPasswordMessage("");
    setPasswordError("");
    try {
      await resetPassword(user.email);
      setPasswordMessage("If an account exists for this email, Firebase sent a password reset link. Check your inbox.");
    } catch (requestError) {
      setPasswordError(requestError.message || "The password reset email could not be sent. Try again.");
    } finally {
      setResetting(false);
    }
  }

  function signOut() {
    if (!window.confirm("Are you sure you want to sign out of SVLS?")) return;
    setSignOutError("");
    const result = logout();
    if (!result.ok) {
      setSignOutError(result.error.message || "SVLS could not sign you out. Try again.");
      return;
    }
    navigate("/login", { replace: true });
  }

  return (
    <section className="settings-page dashboard-page wrap">
      <header className="dashboard-header settings-header">
        <div>
          <span className="dashboard-eyebrow">ACCOUNT & PREFERENCES</span>
          <h1>Settings</h1>
          <p>Manage your account, appearance, and learning shortcuts.</p>
        </div>
      </header>

      <div className="dashboard-section settings-card settings-card--single">
        <section className="settings-group" aria-labelledby="settings-account-title">
          <SectionHeading icon={UserRound} id="settings-account-title" title="Account information" description="Update the name shown across your SVLS account." />
          <form className="settings-form" onSubmit={saveName}>
            <div className="settings-field">
              <label htmlFor="profile-full-name">Full name</label>
              <div className="settings-field-control">
                <input
                  id="profile-full-name"
                  name="full_name"
                  autoComplete="name"
                  required
                  maxLength="160"
                  value={name}
                  readOnly={!editing}
                  aria-readonly={!editing}
                  aria-describedby="profile-name-help"
                  onChange={(event) => setName(event.target.value)}
                />
                {!editing && <button type="button" className="settings-inline-edit" onClick={startEditing}><Pencil size={15} aria-hidden="true" />Edit</button>}
              </div>
              <small className="field-help" id="profile-name-help">This name appears in your dashboard and account menu.</small>
            </div>

            <div className="settings-field">
              <label htmlFor="profile-email">Email address</label>
              <input id="profile-email" name="email" type="email" readOnly aria-readonly="true" value={user?.email || ""} />
              <small className="field-help">Your registered sign-in email cannot be changed here.</small>
            </div>

            {editing && <div className="settings-form-actions">
              <button className="btn" type="submit" disabled={saving || !name.trim()}>
                {saving ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <Save size={16} aria-hidden="true" />}
                {saving ? "Saving…" : "Save name"}
              </button>
              <button className="settings-secondary-button" type="button" onClick={cancelEditing} disabled={saving}><X size={15} aria-hidden="true" />Cancel</button>
            </div>}
            {profileError && <SettingsNotice tone="error" message={profileError} />}
            {profileMessage && <SettingsNotice tone="success" message={profileMessage} />}
          </form>
        </section>

        <div className="settings-divider" />

        <section className="settings-group" aria-labelledby="settings-password-title">
          <SectionHeading icon={KeyRound} id="settings-password-title" title="Reset password" description="Send a secure password reset link to your registered email." />
          <div className="settings-row-action">
            <span className="settings-row-detail"><Mail size={16} aria-hidden="true" />{user?.email || "Your registered email"}</span>
            <button type="button" className="btn" onClick={sendPasswordReset} disabled={resetting || !user?.email}>
              {resetting ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <Mail size={16} aria-hidden="true" />}
              {resetting ? "Sending…" : "Send reset link"}
            </button>
          </div>
          {passwordError && <SettingsNotice tone="error" message={passwordError} />}
          {passwordMessage && <SettingsNotice tone="success" message={passwordMessage} />}
        </section>

        <div className="settings-divider" />

        <section className="settings-group" aria-labelledby="settings-appearance-title">
          <SectionHeading icon={Sun} id="settings-appearance-title" title="Appearance" description="Choose the theme used throughout your learning space." />
          <div className="settings-row-action settings-appearance-row">
            <span className="settings-row-detail"><Moon size={16} aria-hidden="true" />Dark mode</span>
            <ThemeToggle />
          </div>
        </section>

        <div className="settings-divider" />

        <section className="settings-group" aria-labelledby="settings-learning-title">
          <SectionHeading icon={BookOpen} id="settings-learning-title" title="My Learning" description="Return to your documents, activity, and quiz progress." />
          <Link className="settings-learning-link" to="/my-learning"><span>View My Learning</span><ArrowRight size={17} aria-hidden="true" /></Link>
        </section>

        <div className="settings-divider settings-divider--bottom" />

        <div className="settings-signout-row">
          <div>
            <strong>Sign out</strong>
            <p>End your current SVLS session on this device.</p>
          </div>
          <button type="button" className="settings-logout" onClick={signOut}><LogOut size={16} aria-hidden="true" />Sign out</button>
        </div>
        {signOutError && <SettingsNotice tone="error" message={signOutError} />}
      </div>
    </section>
  );
}

function SectionHeading({ icon: Icon, id, title, description }) {
  return (
    <div className="settings-card-head">
      <span><Icon size={18} aria-hidden="true" /></span>
      <div><h2 id={id}>{title}</h2><p>{description}</p></div>
    </div>
  );
}

function SettingsNotice({ tone, message }) {
  const raw = String(message || "");
  const technical = tone === "error" && /(localhost:\d+|uvicorn|vite_api_url|cors|connection refused|failed to fetch|nothing answered at)/i.test(raw);
  const friendly = technical
    ? "SVLS couldn’t reach the account service. Check the connection and try again."
    : raw.length > 180
      ? "SVLS couldn’t complete this request. Please try again in a moment."
      : raw;
  return (
    <div className={`settings-notice is-${tone}`} role={tone === "error" ? "alert" : "status"}>
      <span>{tone === "success" ? <Check size={15} aria-hidden="true" /> : <AlertCircle size={15} aria-hidden="true" />}</span>
      <div>
        <p>{friendly}</p>
        {technical && <details><summary>Details</summary><p>{raw}</p></details>}
      </div>
    </div>
  );
}
