import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { PublicFooter } from "../../components/PublicFooter";
import { PublicNavbar } from "../../components/PublicNavbar";
import { useI18n } from "../../context/LanguageContext";

export function LandingPage() {
  const { t } = useI18n();

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <PublicNavbar />

      <main style={{ flex: 1 }}>
        {/* Minimal Hero + Clean Requirements Illustration */}
        <section
          style={{
            background: "var(--bg-surface)",
            borderBottom: "1px solid var(--border-subtle)",
            padding: "64px 0 56px",
          }}
        >
          <div className="container">
            <div className="two-col-grid" style={{ alignItems: "center", gap: 40 }}>
              <div>
                <span className="badge badge-neutral" style={{ marginBottom: 12 }}>
                  {t("landHeroEyebrow")}
                </span>
                <h1
                  style={{
                    margin: "0 0 14px",
                    fontSize: "clamp(1.9rem, 3.4vw, 2.6rem)",
                    lineHeight: 1.15,
                    letterSpacing: "-0.025em",
                    color: "var(--text-primary)",
                  }}
                >
                  {t("landHeroTitle")}
                </h1>
                <p
                  style={{
                    margin: "0 0 26px",
                    fontSize: "1.02rem",
                    color: "var(--text-secondary)",
                    maxWidth: 500,
                    lineHeight: 1.6,
                  }}
                >
                  Follow a clear 5-step flow: create your project, paste or upload requirement documents, review gaps &amp; conflicts, answer clarifying questions, and approve your final brief &amp; PDF.
                </p>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
                  <Link to="/register" className="btn btn-primary">
                    <span>{t("landPrimaryCta")}</span>
                    <ArrowRight size={16} />
                  </Link>
                  <Link to="/login" className="btn btn-secondary">
                    {t("landSignInCta")}
                  </Link>
                </div>
              </div>

              {/* Simple Clean Visual Illustration Related to Requirements */}
              <div
                className="card"
                style={{
                  background: "var(--bg-subtle)",
                  border: "1px solid var(--border-strong)",
                  boxShadow: "var(--shadow-md)",
                  padding: 20,
                }}
              >
                <svg
                  viewBox="0 0 420 250"
                  width="100%"
                  height="auto"
                  role="img"
                  aria-label="Illustration showing unstructured client requirements transformed into confirmed items, flagged gaps, and an approved brief"
                  style={{ display: "block", borderRadius: 10 }}
                >
                  <rect x="0" y="0" width="420" height="250" rx="12" fill="#f0fdf4" />

                  {/* Left Input Document */}
                  <rect x="18" y="34" width="122" height="182" rx="10" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
                  <rect x="30" y="50" width="52" height="8" rx="4" fill="#14532d" />
                  <rect x="30" y="70" width="96" height="6" rx="3" fill="#cbd5e1" />
                  <rect x="30" y="84" width="84" height="6" rx="3" fill="#cbd5e1" />
                  <rect x="30" y="98" width="90" height="6" rx="3" fill="#cbd5e1" />
                  <rect x="30" y="120" width="76" height="6" rx="3" fill="#e2e8f0" />
                  <rect x="30" y="134" width="88" height="6" rx="3" fill="#e2e8f0" />
                  <rect x="30" y="160" width="96" height="36" rx="6" fill="#f8fafc" stroke="#e2e8f0" />
                  <text x="78" y="182" fontSize="9.5" fontWeight="700" fill="#475569" textAnchor="middle" fontFamily="sans-serif">
                    Client Notes / PDF
                  </text>

                  {/* Center Connector */}
                  <path d="M148 125 L182 125" stroke="#15803d" strokeWidth="2.5" strokeLinecap="round" />
                  <polygon points="180,119 192,125 180,131" fill="#15803d" />

                  {/* Right Structured Requirements Cards */}
                  <rect x="200" y="26" width="202" height="58" rx="10" fill="#ffffff" stroke="#15803d" strokeWidth="1.5" />
                  <circle cx="220" cy="55" r="9" fill="#dcfce7" />
                  <path d="M216 55 L219 58 L225 51" stroke="#15803d" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                  <text x="238" y="49" fontSize="11" fontWeight="700" fill="#14532d" fontFamily="sans-serif">Confirmed Scope</text>
                  <rect x="238" y="57" width="138" height="6" rx="3" fill="#bbf7d0" />

                  <rect x="200" y="96" width="202" height="58" rx="10" fill="#ffffff" stroke="#f59e0b" strokeWidth="1.5" />
                  <circle cx="220" cy="125" r="9" fill="#fef3c7" />
                  <text x="220" y="129" fontSize="12" fontWeight="700" fill="#b45309" textAnchor="middle" fontFamily="sans-serif">?</text>
                  <text x="238" y="119" fontSize="11" fontWeight="700" fill="#92400e" fontFamily="sans-serif">Flagged Gaps</text>
                  <rect x="238" y="127" width="122" height="6" rx="3" fill="#fde68a" />

                  <rect x="200" y="166" width="202" height="58" rx="10" fill="#14532d" />
                  <rect x="214" y="182" width="18" height="22" rx="3" fill="#86efac" />
                  <text x="242" y="191" fontSize="11" fontWeight="700" fill="#ffffff" fontFamily="sans-serif">Approved Brief</text>
                  <text x="242" y="206" fontSize="9.5" fill="#bbf7d0" fontFamily="sans-serif">Clear deliverables &amp; PDF</text>
                </svg>
              </div>
            </div>
          </div>
        </section>

        {/* Minimal Visual Strip Related to Requirements (No Full Workflow Dump) */}
        <section style={{ padding: "44px 0" }}>
          <div className="container">
            <div className="three-col-grid" style={{ gap: 20 }}>
              <div className="card" style={{ display: "grid", gap: 12 }}>
                <svg viewBox="0 0 240 84" width="100%" height="84" aria-hidden="true">
                  <rect x="0" y="0" width="240" height="84" rx="8" fill="#f0fdf4" />
                  <rect x="14" y="14" width="212" height="24" rx="6" fill="#ffffff" stroke="#86efac" />
                  <circle cx="28" cy="26" r="5" fill="#15803d" />
                  <rect x="42" y="23" width="120" height="6" rx="3" fill="#14532d" opacity="0.25" />
                  <rect x="14" y="46" width="212" height="24" rx="6" fill="#ffffff" stroke="#86efac" />
                  <circle cx="28" cy="58" r="5" fill="#15803d" />
                  <rect x="42" y="55" width="96" height="6" rx="3" fill="#14532d" opacity="0.25" />
                </svg>
                <h3 style={{ margin: 0, fontSize: "1.02rem" }}>Clear Requirements</h3>
                <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-secondary)" }}>
                  Separate confirmed client requests from open questions and system suggestions.
                </p>
              </div>

              <div className="card" style={{ display: "grid", gap: 12 }}>
                <svg viewBox="0 0 240 84" width="100%" height="84" aria-hidden="true">
                  <rect x="0" y="0" width="240" height="84" rx="8" fill="#fffbeb" />
                  <rect x="16" y="22" width="76" height="40" rx="6" fill="#ffffff" stroke="#f59e0b" />
                  <rect x="26" y="34" width="56" height="6" rx="3" fill="#f59e0b" opacity="0.5" />
                  <rect x="26" y="46" width="40" height="5" rx="2.5" fill="#cbd5e1" />
                  <path d="M96 42 L144 42" stroke="#b45309" strokeWidth="2" strokeDasharray="4 3" />
                  <rect x="148" y="22" width="76" height="40" rx="6" fill="#ffffff" stroke="#dc2626" />
                  <rect x="158" y="34" width="56" height="6" rx="3" fill="#dc2626" opacity="0.45" />
                  <rect x="158" y="46" width="44" height="5" rx="2.5" fill="#cbd5e1" />
                </svg>
                <h3 style={{ margin: 0, fontSize: "1.02rem" }}>Conflict &amp; Impact Check</h3>
                <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-secondary)" }}>
                  Spot contradictions, missing details, and linked requirements before build begins.
                </p>
              </div>

              <div className="card" style={{ display: "grid", gap: 12 }}>
                <svg viewBox="0 0 240 84" width="100%" height="84" aria-hidden="true">
                  <rect x="0" y="0" width="240" height="84" rx="8" fill="#f0fdf4" />
                  <rect x="52" y="10" width="136" height="64" rx="8" fill="#ffffff" stroke="#15803d" strokeWidth="1.5" />
                  <rect x="68" y="22" width="66" height="7" rx="3.5" fill="#14532d" />
                  <rect x="68" y="36" width="102" height="5" rx="2.5" fill="#cbd5e1" />
                  <rect x="68" y="46" width="90" height="5" rx="2.5" fill="#cbd5e1" />
                  <rect x="136" y="54" width="40" height="12" rx="4" fill="#15803d" />
                  <text x="156" y="63" fontSize="7.5" fontWeight="700" fill="#ffffff" textAnchor="middle" fontFamily="sans-serif">PDF</text>
                </svg>
                <h3 style={{ margin: 0, fontSize: "1.02rem" }}>Verified Project Brief</h3>
                <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-secondary)" }}>
                  Approve realistic budget &amp; scope, then export a structured brief for delivery.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
