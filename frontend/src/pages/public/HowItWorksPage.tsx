import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { PublicFooter } from "../../components/PublicFooter";
import { PublicNavbar } from "../../components/PublicNavbar";

const STEPS = [
  {
    step: "01",
    title: "Project Request Intake",
    detail: "Clients submit unstructured notes, RFP excerpts, timeline targets, and budget ranges.",
  },
  {
    step: "02",
    title: "Context & Domain Identification",
    detail: "ClarityFlow identifies domain signals (Healthcare, FinTech, E-Commerce, SaaS, AI) and compliance standards.",
  },
  {
    step: "03",
    title: "Requirement Extraction & Classification",
    detail: "Sentences are split into functional, non-functional, security, integration, role, and constraint items.",
  },
  {
    step: "04",
    title: "Missing, Ambiguous & Conflict Detection",
    detail: "Rule validation and semantic embeddings flag vague buzzwords, missing specifications, and contradicting goals.",
  },
  {
    step: "05",
    title: "Adaptive Clarification Questions",
    detail: "ClarityFlow generates prioritized questions with curated options tailored to the detected gaps.",
  },
  {
    step: "06",
    title: "Client Answers & Scope Confirmation",
    detail: "Each answer updates requirement status to Confirmed or Client-selected and recalculates the Certainty Score.",
  },
  {
    step: "07",
    title: "Deliverables Checklist Generation",
    detail: "Confirmed requirements map into phased milestones with clear acceptance criteria.",
  },
  {
    step: "08",
    title: "Editable Brief, Copy & PDF Export",
    detail: "Teams refine the synchronized Project Brief and export a clean executive PDF for stakeholder sign-off.",
  },
];

export function HowItWorksPage() {
  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <PublicNavbar />
      <main style={{ flex: 1, padding: "48px 0" }}>
        <div className="container">
          <div style={{ maxWidth: 680, marginBottom: 36 }}>
            <span className="badge badge-confirmed" style={{ marginBottom: 10 }}>
              End-to-End Scoping Pipeline
            </span>
            <h1 style={{ margin: "0 0 12px", fontSize: "2rem", fontWeight: 700 }}>
              How ClarityFlow Turns Ambiguity Into Scoped Deliverables
            </h1>
            <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: "1.05rem" }}>
              Every stage updates PostgreSQL state and audit history so nothing gets lost between
              discovery calls and engineering kickoff.
            </p>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: 18,
              marginBottom: 40,
            }}
          >
            {STEPS.map((s) => (
              <div key={s.step} className="card">
                <div
                  className="mono"
                  style={{
                    fontSize: "0.75rem",
                    fontWeight: 700,
                    color: "var(--accent)",
                    marginBottom: 8,
                  }}
                >
                  STEP {s.step}
                </div>
                <h2 style={{ margin: "0 0 8px", fontSize: "1.05rem", fontWeight: 600 }}>
                  {s.title}
                </h2>
                <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-secondary)" }}>
                  {s.detail}
                </p>
              </div>
            ))}
          </div>

          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <Link to="/register" className="btn btn-primary">
              <span>Create Account & Run Analysis</span>
              <ArrowRight size={16} />
            </Link>
            <Link to="/login" className="btn btn-secondary">
              Open Demo Workspace
            </Link>
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
