import { Link } from "react-router-dom";
import { BrandLogo } from "./BrandLogo";

export function PublicFooter() {
  return (
    <footer
      style={{
        borderTop: "1px solid var(--border-subtle)",
        background: "var(--bg-surface)",
        padding: "40px 0",
        marginTop: 48,
      }}
    >
      <div
        className="container"
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 20,
        }}
      >
        <div>
          <BrandLogo />
          <p style={{ margin: "8px 0 0", fontSize: "0.875rem", color: "var(--text-muted)" }}>
            Domain-Adaptive Requirements Intelligence & Project Scoping Platform.
          </p>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 20, fontSize: "0.875rem" }}>
          <Link to="/" className="pub-link">
            Overview
          </Link>
          <Link to="/features" className="pub-link">
            Product Features
          </Link>
          <Link to="/how-it-works" className="pub-link">
            How It Works
          </Link>
          <Link to="/login" className="pub-link">
            Sign In
          </Link>
          <Link to="/register" className="pub-link">
            Register
          </Link>
        </div>
      </div>
    </footer>
  );
}
