import React, { useEffect, useState } from "react";
import { api } from "../../api/client";
import { PreferencesBar } from "../../components/PreferencesBar";
import { useAuth } from "../../context/AuthContext";
import { useI18n } from "../../context/LanguageContext";
import type { BudgetEstimationConfig, ExpertAdminOut, ExpertProfileOut } from "../../types";

export function ProfileSettingsPage() {
  const { user, refreshUser } = useAuth();
  const { t } = useI18n();
  const isDirectoryAdmin = ["admin", "team"].includes((user?.role || "").toLowerCase());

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

  // Admin-managed Verified Expert Directory & Knowledge entries
  const [experts, setExperts] = useState<(ExpertAdminOut | ExpertProfileOut)[]>([]);
  const [expName, setExpName] = useState("");
  const [expPhone, setExpPhone] = useState("");
  const [expDomain, setExpDomain] = useState("Healthcare and Hospitals");
  const [expSpec, setExpSpec] = useState("");
  const [expLoc, setExpLoc] = useState("");
  const [expYears, setExpYears] = useState(5);
  const [expVerified, setExpVerified] = useState(true);
  const [expConsent, setExpConsent] = useState(true);
  const [expMsg, setExpMsg] = useState("");
  const [expErr, setExpErr] = useState("");

  // Admin-configurable Budget Estimation Parameters
  const [budgetConfigs, setBudgetConfigs] = useState<BudgetEstimationConfig[]>([]);
  const [savingBudgetDom, setSavingBudgetDom] = useState<string | null>(null);
  const [budgetMsg, setBudgetMsg] = useState("");
  const [budgetErr, setBudgetErr] = useState("");

  useEffect(() => {
    api
      .listExperts({ include_unverified: isDirectoryAdmin })
      .then((list) => setExperts(list))
      .catch(() => {});
    if (isDirectoryAdmin) {
      api
        .listBudgetConfigs()
        .then(setBudgetConfigs)
        .catch(() => {});
    }
  }, [isDirectoryAdmin]);

  const handleCreateExpert = async (e: React.FormEvent) => {
    e.preventDefault();
    setExpErr("");
    setExpMsg("");
    try {
      await api.createExpert({
        full_name: expName,
        phone_number: expPhone,
        domain: expDomain,
        specialization: expSpec,
        location: expLoc,
        experience_years: expYears,
        is_verified: expVerified,
        consent_to_list: expConsent,
      });
      setExpName("");
      setExpPhone("");
      setExpSpec("");
      setExpLoc("");
      setExpMsg("Expert profile saved to directory.");
      const updated = await api.listExperts({ include_unverified: isDirectoryAdmin });
      setExperts(updated);
    } catch (err) {
      setExpErr(err instanceof Error ? err.message : "Failed to save expert profile.");
    }
  };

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

      {isDirectoryAdmin && (
        <div className="card" style={{ marginTop: 20 }}>
          <h2 className="card-title" style={{ marginBottom: 6 }}>
            Verified Expert Directory (Administrator)
          </h2>
          <p style={{ margin: "0 0 14px", fontSize: "0.85rem", color: "var(--text-secondary)" }}>
            Add only verified, consenting domain specialists. The Help Assistant displays phone numbers exclusively when both Verified and Consent to List are checked.
          </p>
          {expErr && <div className="alert alert-error">{expErr}</div>}
          {expMsg && <div className="alert alert-success">{expMsg}</div>}
          <form onSubmit={handleCreateExpert} style={{ display: "grid", gap: 10, marginBottom: 16 }}>
            <div className="form-two-col">
              <input
                className="input"
                placeholder="Expert Full Name"
                required
                value={expName}
                onChange={(e) => setExpName(e.target.value)}
              />
              <input
                className="input"
                placeholder="Verified Phone Number"
                required
                value={expPhone}
                onChange={(e) => setExpPhone(e.target.value)}
              />
            </div>
            <div className="form-two-col">
              <input
                className="input"
                placeholder="Domain (e.g. Banking and Financial Services)"
                required
                value={expDomain}
                onChange={(e) => setExpDomain(e.target.value)}
              />
              <input
                className="input"
                placeholder="Specialization (e.g. Application Security & MFA)"
                value={expSpec}
                onChange={(e) => setExpSpec(e.target.value)}
              />
            </div>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
              <input
                className="input"
                style={{ width: 180 }}
                placeholder="Location (optional)"
                value={expLoc}
                onChange={(e) => setExpLoc(e.target.value)}
              />
              <input
                className="input"
                style={{ width: 110 }}
                type="number"
                min={0}
                max={60}
                value={expYears}
                onChange={(e) => setExpYears(Number(e.target.value) || 0)}
              />
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.84rem" }}>
                <input type="checkbox" checked={expVerified} onChange={(e) => setExpVerified(e.target.checked)} />
                <span>Verified</span>
              </label>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.84rem" }}>
                <input type="checkbox" checked={expConsent} onChange={(e) => setExpConsent(e.target.checked)} />
                <span>Consent to list</span>
              </label>
              <button type="submit" className="btn btn-primary btn-sm">
                Add Expert Contact
              </button>
            </div>
          </form>

          {experts.length > 0 && (
            <div style={{ display: "grid", gap: 8 }}>
              {experts.map((exp) => (
                <div
                  key={exp.id}
                  className="card card-compact"
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, background: "var(--bg-page)" }}
                >
                  <div>
                    <strong>{exp.full_name}</strong> · <span className="mono">{exp.phone_number}</span>
                    <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>
                      {exp.domain} {exp.specialization ? `· ${exp.specialization}` : ""} ({exp.experience_years} yrs)
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() =>
                      void api.deleteExpert(exp.id).then(() =>
                        api.listExperts({ include_unverified: true }).then(setExperts)
                      )
                    }
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {isDirectoryAdmin && (
        <div className="card" style={{ marginTop: 20 }}>
          <h2 className="card-title" style={{ marginBottom: 6 }}>
            Administrator Budget Estimation Parameters
          </h2>
          <p style={{ margin: "0 0 14px", fontSize: "0.86rem", color: "var(--text-secondary)" }}>
            Configure domain cost baselines used by the Budget Feasibility Engine (internal USD units automatically converted to the project&apos;s selected currency).
          </p>
          {budgetErr && <div className="alert alert-error">{budgetErr}</div>}
          {budgetMsg && <div className="alert alert-success">{budgetMsg}</div>}
          <div style={{ display: "grid", gap: 10 }}>
            {budgetConfigs.map((cfg) => (
              <div
                key={cfg.id}
                className="card card-compact"
                style={{ background: "var(--bg-page)", display: "grid", gap: 8 }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <strong>{cfg.domain}</strong>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={savingBudgetDom === cfg.domain}
                    onClick={async () => {
                      setSavingBudgetDom(cfg.domain);
                      setBudgetErr("");
                      setBudgetMsg("");
                      try {
                        const updated = await api.updateBudgetConfig(cfg.domain, {
                          base_setup_cost_usd: cfg.base_setup_cost_usd,
                          per_module_cost_usd: cfg.per_module_cost_usd,
                          per_role_cost_usd: cfg.per_role_cost_usd,
                          per_integration_cost_usd: cfg.per_integration_cost_usd,
                          security_compliance_multiplier: cfg.security_compliance_multiplier,
                        });
                        setBudgetConfigs((prev) =>
                          prev.map((item) => (item.domain === cfg.domain ? updated : item))
                        );
                        setBudgetMsg(`Saved estimation parameters for "${cfg.domain}".`);
                      } catch (err) {
                        setBudgetErr(err instanceof Error ? err.message : "Failed to save budget parameters.");
                      } finally {
                        setSavingBudgetDom(null);
                      }
                    }}
                  >
                    {savingBudgetDom === cfg.domain ? "Saving..." : "Save Parameters"}
                  </button>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8 }}>
                  <label style={{ fontSize: "0.78rem" }}>
                    Base Cost ($)
                    <input
                      type="number"
                      className="input"
                      value={cfg.base_setup_cost_usd}
                      onChange={(e) =>
                        setBudgetConfigs((prev) =>
                          prev.map((p) =>
                            p.domain === cfg.domain ? { ...p, base_setup_cost_usd: Number(e.target.value) || 0 } : p
                          )
                        )
                      }
                    />
                  </label>
                  <label style={{ fontSize: "0.78rem" }}>
                    Per Module ($)
                    <input
                      type="number"
                      className="input"
                      value={cfg.per_module_cost_usd}
                      onChange={(e) =>
                        setBudgetConfigs((prev) =>
                          prev.map((p) =>
                            p.domain === cfg.domain ? { ...p, per_module_cost_usd: Number(e.target.value) || 0 } : p
                          )
                        )
                      }
                    />
                  </label>
                  <label style={{ fontSize: "0.78rem" }}>
                    Per Role ($)
                    <input
                      type="number"
                      className="input"
                      value={cfg.per_role_cost_usd}
                      onChange={(e) =>
                        setBudgetConfigs((prev) =>
                          prev.map((p) =>
                            p.domain === cfg.domain ? { ...p, per_role_cost_usd: Number(e.target.value) || 0 } : p
                          )
                        )
                      }
                    />
                  </label>
                  <label style={{ fontSize: "0.78rem" }}>
                    Per Integration ($)
                    <input
                      type="number"
                      className="input"
                      value={cfg.per_integration_cost_usd}
                      onChange={(e) =>
                        setBudgetConfigs((prev) =>
                          prev.map((p) =>
                            p.domain === cfg.domain ? { ...p, per_integration_cost_usd: Number(e.target.value) || 0 } : p
                          )
                        )
                      }
                    />
                  </label>
                  <label style={{ fontSize: "0.78rem" }}>
                    Security Mult.
                    <input
                      type="number"
                      step="0.05"
                      min="1"
                      max="3"
                      className="input"
                      value={cfg.security_compliance_multiplier}
                      onChange={(e) =>
                        setBudgetConfigs((prev) =>
                          prev.map((p) =>
                            p.domain === cfg.domain
                              ? { ...p, security_compliance_multiplier: Number(e.target.value) || 1 }
                              : p
                          )
                        )
                      }
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
