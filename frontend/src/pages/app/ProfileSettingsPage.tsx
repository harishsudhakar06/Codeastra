import React, { useState } from "react";
import { api } from "../../api/client";
import { PreferencesBar } from "../../components/PreferencesBar";
import { useAuth } from "../../context/AuthContext";
import { useI18n } from "../../context/LanguageContext";

export function ProfileSettingsPage() {
  const { user, refreshUser } = useAuth();
  const { t } = useI18n();

  const [fullName, setFullName] = useState(user?.full_name || "");
  const [organization, setOrganization] = useState(user?.organization || "");
  const [jobTitle, setJobTitle] = useState(user?.job_title || "");
  const [prefs, setPrefs] = useState<Record<string, boolean>>(
    user?.notification_preferences || {
      email_clarifications: true,
      email_brief_updates: true,
      in_app_alerts: true,
    }
  );
  const [profileMsg, setProfileMsg] = useState("");
  const [profileErr, setProfileErr] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwMsg, setPwMsg] = useState("");
  const [pwErr, setPwErr] = useState("");
  const [savingPw, setSavingPw] = useState(false);

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg("");
    setProfileErr("");
    setSavingProfile(true);
    try {
      await api.updateProfile({
        full_name: fullName,
        organization,
        job_title: jobTitle,
        notification_preferences: prefs,
      });
      await refreshUser();
      setProfileMsg("Profile and notification preferences updated.");
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : "Failed to update profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg("");
    setPwErr("");
    setSavingPw(true);
    try {
      const res = await api.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setPwMsg(res.message);
    } catch (err) {
      setPwErr(err instanceof Error ? err.message : "Failed to change password.");
    } finally {
      setSavingPw(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t("settingsPageTitle")}</h1>
          <p className="page-subtitle">
            Manage account details, language &amp; theme appearance, notification preferences, and security credentials.
          </p>
        </div>
      </div>

      <div className="card card-compact" style={{ marginBottom: 20, display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 14 }}>
        <div>
          <h2 className="card-title">{t("settingsPrefCardTitle")}</h2>
          <div style={{ fontSize: "0.875rem", color: "var(--text-secondary)", marginTop: 4 }}>
            {t("settingsPrefCardDesc")}
          </div>
        </div>
        <PreferencesBar />
      </div>

      <div className="two-col-grid">
        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 16 }}>
            Account Information
          </h2>
          {profileErr && <div className="alert alert-error">{profileErr}</div>}
          {profileMsg && <div className="alert alert-success">{profileMsg}</div>}

          <form onSubmit={handleProfileSave}>
            <div className="field">
              <label htmlFor="prof-email">Email Address</label>
              <input id="prof-email" className="input" value={user?.email || ""} disabled />
            </div>

            <div className="field">
              <label htmlFor="prof-role">Account Role</label>
              <input
                id="prof-role"
                className="input"
                value={user?.role === "team" ? "Project Team" : "Client"}
                disabled
              />
            </div>

            <div className="field">
              <label htmlFor="prof-name">Full Name</label>
              <input
                id="prof-name"
                className="input"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div className="field">
                <label htmlFor="prof-org">Organization</label>
                <input
                  id="prof-org"
                  className="input"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="prof-title">Job Title</label>
                <input
                  id="prof-title"
                  className="input"
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                />
              </div>
            </div>

            <div style={{ margin: "8px 0 18px" }}>
              <div style={{ fontSize: "0.8125rem", fontWeight: 600, marginBottom: 8 }}>
                Notification Preferences
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: "0.875rem" }}>
                <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.email_clarifications)}
                    onChange={(e) =>
                      setPrefs((p) => ({ ...p, email_clarifications: e.target.checked }))
                    }
                  />
                  <span>Alert when new clarification questions are generated</span>
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.email_brief_updates)}
                    onChange={(e) =>
                      setPrefs((p) => ({ ...p, email_brief_updates: e.target.checked }))
                    }
                  />
                  <span>Notify when Project Briefs are updated or exported</span>
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.in_app_alerts)}
                    onChange={(e) =>
                      setPrefs((p) => ({ ...p, in_app_alerts: e.target.checked }))
                    }
                  />
                  <span>Show unread badge alerts in workspace sidebar</span>
                </label>
              </div>
            </div>

            <button type="submit" className="btn btn-primary" disabled={savingProfile}>
              {savingProfile ? "Saving..." : "Save Profile"}
            </button>
          </form>
        </div>

        <div className="card" style={{ alignSelf: "start" }}>
          <h2 className="card-title" style={{ marginBottom: 16 }}>
            Change Password
          </h2>
          {pwErr && <div className="alert alert-error">{pwErr}</div>}
          {pwMsg && <div className="alert alert-success">{pwMsg}</div>}

          <form onSubmit={handlePasswordChange}>
            <div className="field">
              <label htmlFor="pw-current">Current Password</label>
              <input
                id="pw-current"
                className="input"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="pw-new">New Password</label>
              <input
                id="pw-new"
                className="input"
                type="password"
                required
                minLength={8}
                placeholder="At least 8 chars with letters & numbers"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>

            <button type="submit" className="btn btn-secondary" disabled={savingPw}>
              {savingPw ? "Updating..." : "Update Password"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
