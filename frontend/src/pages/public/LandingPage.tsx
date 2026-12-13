import {
  ArrowRight,
  Clock,
  FileCheck2,
  GitCompareArrows,
  HelpCircle,
  Lock,
  MessageSquareMore,
  ShieldCheck,
  Users,
} from "lucide-react";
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
        {/* Hero */}
        <section
          style={{
            background: "var(--bg-surface)",
            borderBottom: "1px solid var(--border-subtle)",
            padding: "68px 0 60px",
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
                    margin: "0 0 16px",
                    fontSize: "clamp(1.9rem, 3.3vw, 2.55rem)",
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
                    maxWidth: 560,
                  }}
                >
                  {t("landHeroDesc")}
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

              {/* Clean 3-Stage Process Visual Card */}
              <div
                className="card"
                style={{
                  background: "var(--bg-subtle)",
                  border: "1px solid var(--border-strong)",
                  boxShadow: "var(--shadow-md)",
                }}
              >
                <div
                  style={{
                    marginBottom: 14,
                    paddingBottom: 12,
                    borderBottom: "1px solid var(--border-subtle)",
                  }}
                >
                  <div style={{ fontSize: "0.75rem", color: "var(--accent)", fontWeight: 700, marginBottom: 4 }}>
                    HOW CLARITYFLOW WORKS
                  </div>
                  <div style={{ fontWeight: 700, fontSize: "0.95rem" }}>
                    Messy note &rarr; Targeted questions &rarr; Clear brief
                  </div>
                </div>

                {/* Plain 3-stage offline SVG illustration */}
                <svg
                  viewBox="0 0 360 72"
                  width="100%"
                  height="72"
                  role="img"
                  aria-label="Messy client note turns into targeted clarification questions and a clear approved project brief"
                  style={{ marginBottom: 14, display: "block" }}
                >
                  <rect x="2" y="10" width="96" height="52" rx="8" fill="#ffffff" stroke="#d1d5db" />
                  <text x="50" y="33" fontSize="9" fontWeight="700" fill="#111827" textAnchor="middle" fontFamily="sans-serif">Messy Note</text>
                  <text x="50" y="47" fontSize="7" fill="#6b7280" textAnchor="middle" fontFamily="sans-serif">Email / rough idea</text>
                  <path d="M104 36 L124 36" stroke="#15803d" strokeWidth="2.5" />
                  <rect x="130" y="10" width="98" height="52" rx="8" fill="#fffbeb" stroke="#f59e0b" />
                  <text x="179" y="33" fontSize="9" fontWeight="700" fill="#b45309" textAnchor="middle" fontFamily="sans-serif">Questions</text>
                  <text x="179" y="47" fontSize="7" fill="#6b7280" textAnchor="middle" fontFamily="sans-serif">Gaps &amp; conflicts</text>
                  <path d="M234 36 L254 36" stroke="#15803d" strokeWidth="2.5" />
                  <rect x="260" y="10" width="98" height="52" rx="8" fill="#f0fdf4" stroke="#15803d" strokeWidth="1.5" />
                  <text x="309" y="33" fontSize="9" fontWeight="700" fill="#15803d" textAnchor="middle" fontFamily="sans-serif">Clear Brief</text>
                  <text x="309" y="47" fontSize="7" fill="#166534" textAnchor="middle" fontFamily="sans-serif">Scope + PDF export</text>
                </svg>

                <div style={{ display: "grid", gap: 8, fontSize: "0.86rem", color: "var(--text-secondary)" }}>
                  <div className="card card-compact" style={{ padding: "10px 12px" }}>
                    <strong>1. Plain-language intake:</strong> Paste emails, voice notes, or goals — no technical jargon needed.
                  </div>
                  <div className="card card-compact" style={{ padding: "10px 12px" }}>
                    <strong>2. Honest gap detection:</strong> Missing policies, conflicts, and open questions are separated from confirmed scope.
                  </div>
                  <div className="card card-compact" style={{ padding: "10px 12px" }}>
                    <strong>3. Ready-to-share brief:</strong> Review deliverables, history, budget feasibility, and export a clean PDF brief.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Differentiators */}
        <section style={{ padding: "56px 0" }}>
          <div className="container">
            <div style={{ marginBottom: 32 }}>
              <h2 style={{ margin: "0 0 8px", fontSize: "1.5rem", fontWeight: 700 }}>
                Built for Real Scoping Discipline
              </h2>
              <p style={{ margin: 0, color: "var(--text-secondary)", maxWidth: 640 }}>
                Every requirement carries explicit provenance so delivery teams never confuse an AI
                assumption with a client commitment.
              </p>
            </div>

            <div className="three-col-grid">
              <div className="card">
                <MessageSquareMore size={22} color="var(--accent)" />
                <h3 style={{ margin: "12px 0 6px", fontSize: "1.05rem" }}>
                  1. Describe your idea
                </h3>
                <p style={{ margin: 0, fontSize: "0.95rem", color: "var(--text-secondary)" }}>
                  Paste a client email, meeting notes, or plain sentences. We check your exact words against domain rules without inventing unrequested scope.
                </p>
              </div>

              <div className="card">
                <HelpCircle size={22} color="var(--warning)" />
                <h3 style={{ margin: "12px 0 6px", fontSize: "1.05rem" }}>
                  2. Answer targeted questions
                </h3>
                <p style={{ margin: 0, fontSize: "0.95rem", color: "var(--text-secondary)" }}>
                  Review grouped sets of 3 easy questions (&ldquo;Why we ask&rdquo; + examples). Anything marked &ldquo;Not sure yet&rdquo; stays listed honestly as open.
                </p>
              </div>

              <div className="card">
                <FileCheck2 size={22} color="var(--accent)" />
                <h3 style={{ margin: "12px 0 6px", fontSize: "1.05rem" }}>
                  3. Get your verified brief
                </h3>
                <p style={{ margin: 0, fontSize: "0.95rem", color: "var(--text-secondary)" }}>
                  Download a clean structured PDF and track requirement change impacts across every linked deliverable.
                </p>
              </div>
            </div>

            {/* Before / After + Business Owners vs Developers + Change Impact Example */}
            <div className="two-col-grid" style={{ marginTop: 28, gap: 20 }}>
              <div className="card">
                <span className="badge badge-confirmed" style={{ marginBottom: 8 }}>BEFORE / AFTER EXAMPLE</span>
                <h3 style={{ margin: "0 0 8px", fontSize: "1.08rem" }}>One vague request &rarr; concrete scope gaps</h3>
                <div style={{ padding: 10, borderRadius: 8, background: "var(--bg-page)", border: "1px solid var(--border-subtle)", fontSize: "0.9rem", marginBottom: 10 }}>
                  &ldquo;I need a fast website for my shop where customers order online. No online payment.&rdquo;
                </div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: "0.9rem", color: "var(--text-secondary)", display: "grid", gap: 4 }}>
                  <li><strong>Confirmed:</strong> Online product browsing and order submission.</li>
                  <li><strong>Honored constraint:</strong> Cash on delivery / offline payment (no false Stripe gateway spam).</li>
                  <li><strong>Flagged unclear:</strong> &ldquo;Fast&rdquo; lacks measurable target speed; catalogue size unstated.</li>
                </ul>
              </div>

              <div className="card">
                <span className="badge badge-missing" style={{ marginBottom: 8 }}>CHANGE IMPACT EXAMPLE</span>
                <h3 style={{ margin: "0 0 8px", fontSize: "1.08rem" }}>Change one requirement, see only what breaks</h3>
                <p style={{ margin: "0 0 10px", fontSize: "0.9rem", color: "var(--text-secondary)" }}>
                  Updating <strong>Checkout Payment Rule</strong> traces explicit PostgreSQL dependency links:
                </p>
                <div style={{ fontSize: "0.86rem", padding: 10, borderRadius: 8, background: "var(--accent-soft)", border: "1px solid var(--border-subtle)" }}>
                  Checkout Payment &rarr; <strong>Review needed:</strong> Invoice &amp; Tax Module &rarr; <strong>Possibly affected:</strong> Customer Order Receipt PDF
                </div>
              </div>
            </div>

            <div className="two-col-grid" style={{ marginTop: 20, gap: 20 }}>
              <div className="card">
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <Users size={18} color="var(--accent)" />
                  <h3 style={{ margin: 0, fontSize: "1.05rem" }}>For business owners</h3>
                </div>
                <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-secondary)" }}>
                  Plain-English questions, visual system sketches, open-item tracking, scope approval controls, and downloadable bilingual/localized PDF briefs.
                </p>
              </div>
              <div className="card">
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <GitCompareArrows size={18} color="var(--accent)" />
                  <h3 style={{ margin: 0, fontSize: "1.05rem" }}>For developers &amp; teams</h3>
                </div>
                <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-secondary)" }}>
                  Switch on Technical view via invite link for REQ IDs, source quotes, dependency links, Given/When/Then criteria, and full requirement snapshots.
                </p>
              </div>
            </div>

            <div className="three-col-grid" style={{ marginTop: 20 }}>
              <div className="card card-compact">
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, marginBottom: 4 }}>
                  <Clock size={16} color="var(--accent)" /> How long does it take?
                </div>
                <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--text-secondary)" }}>
                  Under 5 minutes to inspect gaps and answer your first topic set of 3 decisions.
                </p>
              </div>
              <div className="card card-compact">
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, marginBottom: 4 }}>
                  <Lock size={16} color="var(--accent)" /> Is my project private?
                </div>
                <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--text-secondary)" }}>
                  Yes. Every project enforces server-side membership checks—only the owner and invited developers can view it.
                </p>
              </div>
              <div className="card card-compact">
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, marginBottom: 4 }}>
                  <ShieldCheck size={16} color="var(--accent)" /> Can I pause &amp; continue?
                </div>
                <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--text-secondary)" }}>
                  Yes. Answers autosave immediately and your dashboard resumes right where you left off.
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
