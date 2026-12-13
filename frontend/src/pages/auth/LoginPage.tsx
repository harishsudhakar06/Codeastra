import { Sparkles } from "lucide-react";
import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { PublicNavbar } from "../../components/PublicNavbar";
import { useAuth } from "../../context/AuthContext";
import { useI18n } from "../../context/LanguageContext";

export function LoginPage() {
  const { login, demoLogin, demoDeveloperLogin } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectFrom = (location.state as { from?: string } | null)?.from;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);

  const navigateForUserRole = (role?: string) => {
    const isDev = ["developer", "team", "admin"].includes((role || "").toLowerCase());
    if (redirectFrom && (redirectFrom.startsWith("/app") || redirectFrom.startsWith("/invite/"))) {
      if (!isDev && redirectFrom.startsWith("/app/team-dashboard")) {
        navigate("/app/client-dashboard", { replace: true });
        return;
      }
      navigate(redirectFrom, { replace: true });
      return;
    }
    navigate(isDev ? "/app/team-dashboard" : "/app/client-dashboard", { replace: true });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const loggedUser = await login(email, password);
      navigateForUserRole(loggedUser.role);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to sign in.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async (mode: "customer" | "developer") => {
    setError("");
    setDemoBusy(true);
    try {
      const demoUser = mode === "developer" ? await demoDeveloperLogin() : await demoLogin();
      navigateForUserRole(demoUser.role);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Demo login failed.");
    } finally {
      setDemoBusy(false);
    }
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
              disabled={submitting || demoBusy}
            >
              {submitting ? t("authSigningIn") : t("authSignInBtn")}
            </button>
          </form>

          <div
            style={{
              marginTop: 14,
              paddingTop: 14,
              borderTop: "1px solid var(--border-subtle)",
              display: "grid",
              gap: 8,
            }}
          >
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={submitting || demoBusy}
                onClick={() => void handleDemoLogin("customer")}
              >
                <Sparkles size={15} />
                <span>{demoBusy ? "Signing in..." : "Try Customer Demo"}</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={submitting || demoBusy}
                onClick={() => void handleDemoLogin("developer")}
              >
                <Sparkles size={15} />
                <span>{demoBusy ? "Signing in..." : "Try Developer Demo"}</span>
              </button>
            </div>
            <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", textAlign: "center" }}>
              Customer: <span className="mono">client@clarityflow.demo</span> / <span className="mono">ClarityDemo123!</span>
              {" · "}
              Developer: <span className="mono">developer@clarityflow.demo</span> / <span className="mono">ClarityDevDemo123!</span>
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
