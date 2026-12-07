import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileCheck2,
  GitCompareArrows,
  HelpCircle,
  Layers,
  Play,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api/client";
import { PublicFooter } from "../../components/PublicFooter";
import { PublicNavbar } from "../../components/PublicNavbar";
import { RequirementStatusBadge } from "../../components/StatusBadge";
import type { ClarificationMode, DemoSample, PublicDemoAnalysis, RequirementStatus } from "../../types";

export function LandingPage() {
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
            background: "#FFFFFF",
            borderBottom: "1px solid var(--border-subtle)",
            padding: "68px 0 60px",
          }}
        >
          <div className="container">
            <div className="two-col-grid" style={{ alignItems: "center", gap: 40 }}>
              <div>
                <span className="badge badge-client_selected" style={{ marginBottom: 14 }}>
                  Domain-Adaptive Requirements Intelligence
                </span>
                <h1
                  style={{
                    margin: "0 0 16px",
                    fontSize: "clamp(2rem, 3.6vw, 2.75rem)",
                    lineHeight: 1.15,
                    letterSpacing: "-0.03em",
                    color: "var(--text-primary)",
                  }}
                >
                  Turn ambiguous project requests into verified, exportable briefs.
                </h1>
                <p
                  style={{
                    margin: "0 0 28px",
                    fontSize: "1.0625rem",
                    color: "var(--text-secondary)",
                    maxWidth: 560,
                  }}
                >
                  ClarityFlow analyzes incoming client briefs, separates confirmed scope from
                  system-generated suggestions, surfaces contradictions and missing specifications,
                  and guides stakeholders through adaptive clarification until deliverables are ready.
                </p>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
                  <Link to="/register" className="btn btn-primary">
                    <span>Start Scoping a Project</span>
                    <ArrowRight size={16} />
                  </Link>
                  <Link to="/login" className="btn btn-secondary">
                    Sign In to Demo Workspace
                  </Link>
                  <Link to="/how-it-works" className="btn btn-ghost">
                    See the 10-Step Workflow
                  </Link>
                </div>
              </div>

              {/* Concrete Structured Preview Card */}
              <div
                className="card"
                style={{
                  background: "#F8FAFC",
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
                    <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", fontWeight: 600 }}>
                      SAMPLE INTELLIGENCE OUTPUT
                    </div>
                    <div style={{ fontWeight: 700, fontSize: "0.95rem" }}>
                      Telehealth Patient Intake Portal
                    </div>
                  </div>
                  <span className="mono badge badge-missing">Certainty: 48%</span>
                </div>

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
                <ShieldCheck size={22} color="#047857" />
                <h3 style={{ margin: "12px 0 6px", fontSize: "1.05rem" }}>
                  Strict Provenance Separation
                </h3>
                <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-secondary)" }}>
                  Seven explicit states — Confirmed, Client-selected, Missing, Ambiguous,
                  Conflicting, Unresolved, and Suggested — keep every stakeholder aligned.
                </p>
              </div>

              <div className="card">
                <GitCompareArrows size={22} color="#BE123C" />
                <h3 style={{ margin: "12px 0 6px", fontSize: "1.05rem" }}>
                  Conflict & Gap Detection
                </h3>
                <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-secondary)" }}>
                  Rule-based validation, semantic embeddings, and optional LLM analysis catch
                  contradictions like anonymous access alongside RBAC admin dashboards.
                </p>
              </div>

              <div className="card">
                <FileCheck2 size={22} color="#4338CA" />
                <h3 style={{ margin: "12px 0 6px", fontSize: "1.05rem" }}>
                  Deliverables & PDF Export
                </h3>
                <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-secondary)" }}>
                  Clarification answers automatically update requirements, deliverables checklists,
                  certainty scores, and the editable Project Brief ready for PDF download.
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
                background: "#FFFFFF",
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

        {/* Live Interactive Round 2 Requirements Intelligence Sandbox */}
        <section style={{ padding: "52px 0", background: "#FFFFFF", borderTop: "1px solid var(--border-subtle)" }}>
          <div className="container">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 16, marginBottom: 20 }}>
              <div>
                <span className="badge badge-client_selected" style={{ marginBottom: 8 }}>
                  LIVE INTERACTIVE SANDBOX
                </span>
                <h2 style={{ margin: 0, fontSize: "1.65rem" }}>
                  Test ClarityFlow on Real Ambiguous Client Requests
                </h2>
                <p style={{ margin: "6px 0 0", color: "var(--text-secondary)", maxWidth: 680 }}>
                  Switch across domains or edit any prompt below. ClarityFlow separates client-confirmed facts,
                  highlights ambiguous wording directly in the source text, proposes ordering/workflow alternatives,
                  and generates wireframe concepts tagged with strict provenance.
                </p>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {(["guided", "quick", "autonomous"] as ClarificationMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`btn btn-sm ${demoMode === m ? "btn-primary" : "btn-secondary"}`}
                    onClick={() => {
                      setDemoMode(m);
                      void runLiveDemo(demoTitle, demoText, m);
                    }}
                  >
                    {m === "guided" ? "Guided Mode" : m === "quick" ? "Quick Batch" : "Autonomous Draft-First"}
                  </button>
                ))}
              </div>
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
              <div className="card" style={{ background: "#F8FAFC" }}>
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
                      background: "#FFFFFF",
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
                  <span>{demoLoading ? "Analyzing..." : "Run Live Intelligence Demo"}</span>
                </button>
                {demoError && <div className="alert alert-error" style={{ marginTop: 10 }}>{demoError}</div>}
              </div>

              <div className="card">
                {!demoResult ? (
                  <p style={{ margin: 0, color: "var(--text-muted)" }}>
                    {demoLoading ? "Running Requirements Intelligence..." : "Select a sample or enter a prompt to analyze."}
                  </p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                      <div>
                        <div style={{ fontSize: "0.74rem", fontWeight: 700, color: "var(--text-muted)" }}>
                          DETECTED DOMAIN
                        </div>
                        <div style={{ fontWeight: 700, fontSize: "1rem" }}>{demoResult.domain}</div>
                      </div>
                      <span className="badge badge-missing mono">
                        Scope Certainty: {demoResult.certainty_score}%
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
                              activeSpan?.code === req.code ? "#EFF6FF" : "var(--bg-page)",
                            border:
                              activeSpan?.code === req.code
                                ? "1px solid var(--accent)"
                                : "1px solid var(--border-subtle)",
                            cursor: "pointer",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 3 }}>
                            <span className="mono" style={{ fontSize: "0.74rem", fontWeight: 700 }}>
                              {req.code}
                            </span>
                            <RequirementStatusBadge status={req.status as RequirementStatus} />
                            <strong style={{ fontSize: "0.85rem" }}>{req.title}</strong>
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
