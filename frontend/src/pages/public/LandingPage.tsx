import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileCheck2,
  GitCompareArrows,
  HelpCircle,
  Layers,
  Lock,
  MessageSquareMore,
  Play,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api/client";
import { PublicFooter } from "../../components/PublicFooter";
import { PublicNavbar } from "../../components/PublicNavbar";
import { RequirementStatusBadge } from "../../components/StatusBadge";
import { useI18n } from "../../context/LanguageContext";
import type { ClarificationMode, DemoSample, PublicDemoAnalysis, RequirementStatus } from "../../types";

export function LandingPage() {
  const { t, translateDomain, translateSystemText } = useI18n();
  const [samples, setSamples] = useState<DemoSample[]>([]);
  const [selectedSampleId, setSelectedSampleId] = useState<string>("retail-bookstore");
  const [demoTitle, setDemoTitle] = useState("Campus Retail Bookstore Website");
  const [demoText, setDemoText] = useState(
    "I need a modern website for my bookstore. Students should be able to buy books online. It should be ready quickly."
  );
  const [demoMode, setDemoMode] = useState<ClarificationMode>("guided");
  const [demoResult, setDemoResult] = useState<PublicDemoAnalysis | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState("");
  const [activeSpan, setActiveSpan] = useState<{ start: number; end: number; code: string } | null>(null);

  const runLiveDemo = async (
    titleVal: string,
    textVal: string,
    modeVal: ClarificationMode
  ) => {
    if (textVal.trim().length < 5) return;
    setDemoLoading(true);
    setDemoError("");
    setActiveSpan(null);
    try {
      const res = await api.publicDemoAnalyze({
        project_title: titleVal,
        raw_text: textVal,
        clarification_mode: modeVal,
      });
      setDemoResult(res);
    } catch (err) {
      setDemoError(err instanceof Error ? err.message : "Failed to run live demo analysis.");
    } finally {
      setDemoLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    api
      .getPublicSamples()
      .then((list) => {
        if (!active || list.length === 0) return;
        setSamples(list);
        const first = list[0];
        setSelectedSampleId(first.id);
        setDemoTitle(first.title);
        setDemoText(first.raw_text);
        void runLiveDemo(first.title, first.raw_text, "guided");
      })
      .catch(() => {
        if (active) {
          void runLiveDemo(
            "Campus Retail Bookstore Website",
            "I need a modern website for my bookstore. Students should be able to buy books online. It should be ready quickly.",
            "guided"
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSelectSample = (sample: DemoSample) => {
    setSelectedSampleId(sample.id);
    setDemoTitle(sample.title);
    setDemoText(sample.raw_text);
    void runLiveDemo(sample.title, sample.raw_text, demoMode);
  };

  const renderHighlightedPrompt = (text: string) => {
    if (!activeSpan || activeSpan.start < 0 || activeSpan.end <= activeSpan.start || activeSpan.end > text.length) {
      return <span>{text}</span>;
    }
    return (
      <>
        <span>{text.slice(0, activeSpan.start)}</span>
        <mark
          style={{
            background: "#FEF08A",
            color: "#1E293B",
            padding: "1px 3px",
            borderRadius: 4,
            fontWeight: 600,
          }}
        >
          {text.slice(activeSpan.start, activeSpan.end)}
        </mark>
        <span>{text.slice(activeSpan.end)}</span>
      </>
    );
  };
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
                  <a href="#live-demo" className="btn btn-ghost">
                    {t("landTryDemoCta")}
                  </a>
                </div>
              </div>

              {/* Concrete Structured Preview Card */}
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
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: 14,
                    paddingBottom: 12,
                    borderBottom: "1px solid var(--border-subtle)",
                  }}
                >
                  <div>
                    <div style={{ fontSize: "0.75rem", color: "var(--accent)", fontWeight: 700, marginBottom: 4 }}>
                      HOW CLARITYFLOW WORKS
                    </div>
                    <div style={{ fontWeight: 700, fontSize: "0.95rem" }}>
                      Messy note &rarr; Targeted questions &rarr; Clear brief
                    </div>
                  </div>
                  <span className="badge badge-confirmed">Sample Output</span>
                </div>

                {/* Plain 3-stage offline SVG illustration */}
                <svg
                  viewBox="0 0 360 72"
                  width="100%"
                  height="68"
                  role="img"
                  aria-label="Messy client note turns into targeted clarification questions and a clear approved project brief"
                  style={{ marginBottom: 12, display: "block" }}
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

                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div className="card card-compact" style={{ padding: 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                      <strong style={{ fontSize: "0.85rem" }}>
                        REQ-001 Digital patient intake & insurance upload
                      </strong>
                      <RequirementStatusBadge status="confirmed" />
                    </div>
                  </div>
                  <div className="card card-compact" style={{ padding: 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                      <strong style={{ fontSize: "0.85rem" }}>
                        REQ-004 &ldquo;Make portal fast, modern, and seamless&rdquo;
                      </strong>
                      <RequirementStatusBadge status="ambiguous" />
                    </div>
                  </div>
                  <div className="card card-compact" style={{ padding: 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                      <strong style={{ fontSize: "0.85rem" }}>
                        REQ-005 No-login links vs role-based patient history
                      </strong>
                      <RequirementStatusBadge status="conflicting" />
                    </div>
                  </div>
                  <div className="card card-compact" style={{ padding: 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                      <strong style={{ fontSize: "0.85rem" }}>
                        REQ-008 Immutable PHI Access Audit Trail
                      </strong>
                      <RequirementStatusBadge status="suggested" />
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: 4 }}>
                      System recommendation — never marked confirmed without client approval.
                    </div>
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

            <div
              className="card"
              style={{
                marginTop: 28,
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 16,
                background: "var(--bg-surface)",
              }}
            >
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                <span style={{ fontSize: "0.85rem", fontWeight: 600, marginRight: 6 }}>
                  Tracked States:
                </span>
                <RequirementStatusBadge status="confirmed" />
                <RequirementStatusBadge status="client_selected" />
                <RequirementStatusBadge status="missing" />
                <RequirementStatusBadge status="ambiguous" />
                <RequirementStatusBadge status="conflicting" />
                <RequirementStatusBadge status="unresolved" />
                <RequirementStatusBadge status="suggested" />
              </div>
              <Link to="/features" className="btn btn-secondary btn-sm">
                Explore All Capabilities
              </Link>
            </div>
          </div>
        </section>

        {/* Interactive Sample Request Analyzer */}
        <section id="live-demo" style={{ padding: "52px 0", background: "var(--bg-surface)", borderTop: "1px solid var(--border-subtle)" }}>
          <div className="container">
            <div style={{ marginBottom: 20 }}>
              <span className="badge badge-neutral" style={{ marginBottom: 8 }}>
                {t("landDemoTitle")}
              </span>
              <h2 style={{ margin: 0, fontSize: "1.55rem" }}>
                See How ClarityFlow Surfaces Gaps &amp; Conflicts Before Build Starts
              </h2>
              <p style={{ margin: "6px 0 0", color: "var(--text-secondary)", maxWidth: 680 }}>
                {t("landDemoSubtitle")}
              </p>
            </div>

            {samples.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
                {samples.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`btn btn-sm ${selectedSampleId === s.id ? "btn-primary" : "btn-secondary"}`}
                    onClick={() => handleSelectSample(s)}
                  >
                    <Layers size={14} />
                    <span>{s.title}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="two-col-grid" style={{ alignItems: "start", gap: 20 }}>
              <div className="card" style={{ background: "var(--bg-subtle)" }}>
                <div className="field">
                  <label htmlFor="demo-title">Project Context Title</label>
                  <input
                    id="demo-title"
                    className="input"
                    value={demoTitle}
                    onChange={(e) => setDemoTitle(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="demo-raw">Client Request Input (Click any requirement on the right to highlight its source span)</label>
                  <textarea
                    id="demo-raw"
                    className="textarea"
                    rows={4}
                    value={demoText}
                    onChange={(e) => setDemoText(e.target.value)}
                  />
                </div>
                {demoResult && (
                  <div
                    style={{
                      padding: "10px 12px",
                      borderRadius: 8,
                      background: "var(--bg-surface)",
                      border: "1px solid var(--border-subtle)",
                      fontSize: "0.86rem",
                      lineHeight: 1.55,
                      marginBottom: 12,
                    }}
                  >
                    <div style={{ fontSize: "0.74rem", fontWeight: 700, color: "var(--text-muted)", marginBottom: 4 }}>
                      SOURCE EVIDENCE TRACE {activeSpan ? `(${activeSpan.code} highlighted)` : "(click a requirement to highlight)"}
                    </div>
                    <div>{renderHighlightedPrompt(demoResult.raw_text)}</div>
                  </div>
                )}
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={demoLoading || demoText.trim().length < 5}
                  onClick={() => void runLiveDemo(demoTitle, demoText, demoMode)}
                >
                  <Play size={15} />
                  <span>{demoLoading ? t("landDemoAnalyzing") : t("landDemoAnalyzeBtn")}</span>
                </button>
                {demoError && <div className="alert alert-error" style={{ marginTop: 10 }}>{demoError}</div>}
              </div>

              <div className="card">
                {!demoResult ? (
                  <p style={{ margin: 0, color: "var(--text-muted)" }}>
                    {demoLoading ? t("landDemoAnalyzing") : "Select a sample or enter a prompt to analyze."}
                  </p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                      <div>
                        <div style={{ fontSize: "0.74rem", fontWeight: 700, color: "var(--text-muted)" }}>
                          DETECTED DOMAIN
                        </div>
                        <div style={{ fontWeight: 700, fontSize: "1rem" }}>{translateDomain(demoResult.domain)}</div>
                      </div>
                      <span className="badge badge-missing mono">
                        {t("dashAvgCertainty")}: {demoResult.certainty_score}%
                      </span>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 290, overflowY: "auto" }}>
                      {demoResult.requirements.slice(0, 7).map((req) => (
                        <button
                          key={req.code}
                          type="button"
                          onClick={() =>
                            setActiveSpan(
                              typeof req.source_start === "number" && req.source_start >= 0
                                ? { start: req.source_start, end: req.source_end ?? req.source_start, code: req.code }
                                : null
                            )
                          }
                          style={{
                            textAlign: "left",
                            padding: "8px 10px",
                            borderRadius: 8,
                            background:
                              activeSpan?.code === req.code ? "var(--accent-soft)" : "var(--bg-page)",
                            border:
                              activeSpan?.code === req.code
                                ? "1px solid var(--accent)"
                                : "1px solid var(--border-subtle)",
                            color: "var(--text-primary)",
                            cursor: "pointer",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 3 }}>
                            <span className="mono" style={{ fontSize: "0.74rem", fontWeight: 700 }}>
                              {req.code}
                            </span>
                            <RequirementStatusBadge status={req.status as RequirementStatus} />
                            <strong style={{ fontSize: "0.85rem" }}>{translateSystemText(req.title)}</strong>
                          </div>
                          <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)" }}>
                            {req.description}
                          </div>
                        </button>
                      ))}
                    </div>

                    {demoResult.alternatives.length > 0 && (
                      <div style={{ paddingTop: 10, borderTop: "1px solid var(--border-subtle)" }}>
                        <div style={{ fontSize: "0.76rem", fontWeight: 700, color: "var(--text-muted)", marginBottom: 6 }}>
                          ALTERNATIVE INTERPRETATIONS ({demoResult.alternatives.length}) — SUGGESTED FOR CLIENT CONFIRMATION
                        </div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {demoResult.alternatives.map((alt) => (
                            <span key={alt.id} className="badge badge-suggested" style={{ fontSize: "0.75rem" }}>
                              {alt.title}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {demoResult.prototype_concepts.length > 0 && (
                      <div>
                        <div style={{ fontSize: "0.76rem", fontWeight: 700, color: "var(--text-muted)", marginBottom: 6 }}>
                          PROTOTYPE CONCEPTS ({demoResult.prototype_concepts.length}) — MODE: {demoMode.toUpperCase()}
                        </div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {demoResult.prototype_concepts.map((c) => (
                            <span key={c.id} className="badge badge-client_selected" style={{ fontSize: "0.75rem" }}>
                              {c.title}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
