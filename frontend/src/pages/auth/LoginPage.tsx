import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { PublicNavbar } from "../../components/PublicNavbar";
import { useAuth } from "../../context/AuthContext";
import { useI18n } from "../../context/LanguageContext";

export function LoginPage() {
  const { login } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectFrom = (location.state as { from?: string } | null)?.from;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login(email, password);
      if (redirectFrom && (redirectFrom.startsWith("/app") || redirectFrom.startsWith("/invite/"))) {
        navigate(redirectFrom, { replace: true });
      } else {
        navigate("/app/client-dashboard", { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to sign in.");
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (role: "client" | "team") => {
    setEmail(role === "client" ? "client@clarityflow.demo" : "team@clarityflow.demo");
    setPassword("ClarityDemo123!");
    setError("");
  };

  return (
    <div className="auth-shell">
      <PublicNavbar />
      <div className="auth-body">
        <div className="auth-card">
          <h1 style={{ margin: "0 0 6px", fontSize: "1.45rem", fontWeight: 700 }}>
            {t("authLoginTitle")}
          </h1>
          <p style={{ margin: "0 0 20px", fontSize: "0.9rem", color: "var(--text-secondary)" }}>
            {t("authLoginSubtitle")}
          </p>

          {error && <div className="alert alert-error">{error}</div>}

          <form onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="login-email">{t("authEmail")}</label>
              <input
                id="login-email"
                className="input"
                type="email"
                required
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="field">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <label htmlFor="login-password">{t("authPassword")}</label>
                <Link
                  to="/forgot-password"
                  style={{ fontSize: "0.8rem", color: "var(--accent)", fontWeight: 600 }}
                >
                  {t("authForgot")}
                </Link>
              </div>
              <input
                id="login-password"
                className="input"
                type="password"
                required
                placeholder="Enter your password"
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
              {submitting ? t("authSigningIn") : t("authSignInBtn")}
            </button>
          </form>

          <div
            style={{
              marginTop: 20,
              paddingTop: 16,
              borderTop: "1px solid var(--border-subtle)",
            }}
          >
            <div
              style={{
                fontSize: "0.75rem",
                fontWeight: 700,
                color: "var(--text-muted)",
                textTransform: "uppercase",
                marginBottom: 8,
              }}
            >
              {t("authDemoHeading")}
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ flex: 1 }}
                onClick={() => fillDemo("client")}
              >
                {t("authFillClientDemo")}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ flex: 1 }}
                onClick={() => fillDemo("team")}
              >
                {t("authFillCollabDemo")}
              </button>
            </div>
          </div>

          <p
            style={{
              margin: "18px 0 0",
              textAlign: "center",
              fontSize: "0.875rem",
              color: "var(--text-secondary)",
            }}
          >
            {t("authNewHere")}{" "}
            <Link to="/register" state={{ from: redirectFrom }} style={{ color: "var(--accent)", fontWeight: 600 }}>
              {t("authCreateAccLink")}
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
