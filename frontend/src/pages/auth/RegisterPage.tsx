import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { PublicNavbar } from "../../components/PublicNavbar";
import { useAuth } from "../../context/AuthContext";
import { useI18n } from "../../context/LanguageContext";

export function RegisterPage() {
  const { register } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectFrom = (location.state as { from?: string } | null)?.from;

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [organization, setOrganization] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await register({
        email,
        full_name: fullName,
        password,
        organization,
        job_title: jobTitle,
      });
      if (redirectFrom && (redirectFrom.startsWith("/app") || redirectFrom.startsWith("/invite/"))) {
        navigate(redirectFrom, { replace: true });
      } else {
        navigate("/app/client-dashboard", { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-shell">
      <PublicNavbar />
      <div className="auth-body">
        <div className="auth-card">
          <h1 style={{ margin: "0 0 6px", fontSize: "1.45rem", fontWeight: 700 }}>
            {t("authRegTitle")}
          </h1>
          <p style={{ margin: "0 0 22px", fontSize: "0.9rem", color: "var(--text-secondary)" }}>
            {t("authRegSubtitle")}
          </p>

          {error && <div className="alert alert-error">{error}</div>}

          <form onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="reg-name">{t("authFullName")}</label>
              <input
                id="reg-name"
                className="input"
                type="text"
                required
                placeholder="Maya Lin"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="reg-email">{t("authEmail")}</label>
              <input
                id="reg-email"
                className="input"
                type="email"
                required
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div className="field">
                <label htmlFor="reg-org">{t("authOrg")}</label>
                <input
                  id="reg-org"
                  className="input"
                  type="text"
                  placeholder="Acme Corp"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="reg-title">{t("authJobTitle")}</label>
                <input
                  id="reg-title"
                  className="input"
                  type="text"
                  placeholder="Product Lead"
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="reg-password">{t("authPassword")}</label>
              <input
                id="reg-password"
                className="input"
                type="password"
                required
                minLength={8}
                placeholder="At least 8 characters with letters & numbers"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: "100%" }}
              disabled={submitting}
            >
              {submitting ? t("authCreatingBtn") : t("authCreateBtn")}
            </button>
          </form>

          <p
            style={{
              margin: "18px 0 0",
              textAlign: "center",
              fontSize: "0.875rem",
              color: "var(--text-secondary)",
            }}
          >
            {t("authAlreadyAcc")}{" "}
            <Link to="/login" state={{ from: redirectFrom }} style={{ color: "var(--accent)", fontWeight: 600 }}>
              {t("navSignIn")}
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
