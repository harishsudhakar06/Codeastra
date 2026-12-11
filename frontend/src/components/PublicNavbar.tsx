import { Menu, X } from "lucide-react";
import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "../context/LanguageContext";
import { BrandLogo } from "./BrandLogo";
import { PreferencesBar } from "./PreferencesBar";

export function PublicNavbar() {
  const { user } = useAuth();
  const { t } = useI18n();
  const [mobileOpen, setMobileOpen] = useState(false);

  const dashboardPath = "/app/client-dashboard";

  return (
    <header className="pub-nav">
      <div className="container pub-nav-inner">
        <Link to="/" aria-label="ClarityFlow Home">
          <BrandLogo />
        </Link>

        <nav className="pub-links pub-links-desktop" aria-label="Primary">
          <NavLink to="/" end className={({ isActive }) => `pub-link ${isActive ? "active" : ""}`}>
            {t("navOverview")}
          </NavLink>
          <NavLink
            to="/features"
            className={({ isActive }) => `pub-link ${isActive ? "active" : ""}`}
          >
            {t("navFeatures")}
          </NavLink>
          <NavLink
            to="/how-it-works"
            className={({ isActive }) => `pub-link ${isActive ? "active" : ""}`}
          >
            {t("navHowItWorks")}
          </NavLink>
        </nav>

        <div className="pub-links pub-links-desktop" style={{ gap: 12 }}>
          <PreferencesBar compact />
          {user ? (
            <Link to={dashboardPath} className="btn btn-primary">
              {t("navOpenWorkspace")}
            </Link>
          ) : (
            <>
              <Link to="/login" className="btn btn-ghost">
                {t("navSignIn")}
              </Link>
              <Link to="/register" className="btn btn-primary">
                {t("navGetStarted")}
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          className="btn btn-ghost mobile-only"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
        >
          {mobileOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>

      {mobileOpen && (
        <div
          style={{
            borderTop: "1px solid var(--border-subtle)",
            background: "var(--bg-surface)",
            padding: "16px 24px",
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <Link to="/" className="pub-link" onClick={() => setMobileOpen(false)}>
            {t("navOverview")}
          </Link>
          <Link to="/features" className="pub-link" onClick={() => setMobileOpen(false)}>
            {t("navFeatures")}
          </Link>
          <Link to="/how-it-works" className="pub-link" onClick={() => setMobileOpen(false)}>
            {t("navHowItWorks")}
          </Link>
          <div style={{ paddingTop: 4 }}>
            <PreferencesBar compact />
          </div>
          <div style={{ display: "flex", gap: 10, paddingTop: 6 }}>
            {user ? (
              <Link to={dashboardPath} className="btn btn-primary" style={{ flex: 1 }}>
                {t("navOpenWorkspace")}
              </Link>
            ) : (
              <>
                <Link to="/login" className="btn btn-secondary" style={{ flex: 1 }}>
                  {t("navSignIn")}
                </Link>
                <Link to="/register" className="btn btn-primary" style={{ flex: 1 }}>
                  {t("navGetStarted")}
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
