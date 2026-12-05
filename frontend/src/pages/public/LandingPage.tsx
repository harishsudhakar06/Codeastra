import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileCheck2,
  GitCompareArrows,
  HelpCircle,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Link } from "react-router-dom";
import { PublicFooter } from "../../components/PublicFooter";
import { PublicNavbar } from "../../components/PublicNavbar";
import { RequirementStatusBadge } from "../../components/StatusBadge";

export function LandingPage() {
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
      </main>

      <PublicFooter />
    </div>
  );
}
