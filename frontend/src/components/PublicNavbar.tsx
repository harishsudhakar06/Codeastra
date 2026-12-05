import { Menu, X } from "lucide-react";
import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { BrandLogo } from "./BrandLogo";

export function PublicNavbar() {
  const { user } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const dashboardPath =
    user?.role === "team" ? "/app/team-dashboard" : "/app/client-dashboard";

  return (
    <header className="pub-nav">
      <div className="container pub-nav-inner">
        <Link to="/" aria-label="ClarityFlow Home">
          <BrandLogo />
        </Link>

        <nav className="pub-links pub-links-desktop" aria-label="Primary">
          <NavLink to="/" end className={({ isActive }) => `pub-link ${isActive ? "active" : ""}`}>
            Overview
          </NavLink>
          <NavLink
            to="/features"
            className={({ isActive }) => `pub-link ${isActive ? "active" : ""}`}
          >
            Features
          </NavLink>
          <NavLink
            to="/how-it-works"
            className={({ isActive }) => `pub-link ${isActive ? "active" : ""}`}
          >
            How It Works
          </NavLink>
        </nav>

        <div className="pub-links pub-links-desktop">
          {user ? (
            <Link to={dashboardPath} className="btn btn-primary">
              Open Workspace
            </Link>
          ) : (
            <>
              <Link to="/login" className="btn btn-ghost">
                Sign In
              </Link>
              <Link to="/register" className="btn btn-primary">
                Get Started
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
            background: "#fff",
            padding: "16px 24px",
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <Link to="/" className="pub-link" onClick={() => setMobileOpen(false)}>
            Overview
          </Link>
          <Link to="/features" className="pub-link" onClick={() => setMobileOpen(false)}>
            Features
          </Link>
          <Link to="/how-it-works" className="pub-link" onClick={() => setMobileOpen(false)}>
            How It Works
          </Link>
          <div style={{ display: "flex", gap: 10, paddingTop: 6 }}>
            {user ? (
              <Link to={dashboardPath} className="btn btn-primary" style={{ flex: 1 }}>
                Open Workspace
              </Link>
            ) : (
              <>
                <Link to="/login" className="btn btn-secondary" style={{ flex: 1 }}>
                  Sign In
                </Link>
                <Link to="/register" className="btn btn-primary" style={{ flex: 1 }}>
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
