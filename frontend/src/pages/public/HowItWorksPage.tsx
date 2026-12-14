import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { PublicFooter } from "../../components/PublicFooter";
import { PublicNavbar } from "../../components/PublicNavbar";

const STEPS = [
  {
    step: "01",
    title: "Create Project",
    detail: "Name your project, identify the client or business, and pick an industry profile or Auto-detect.",
  },
  {
    step: "02",
    title: "Add Client Request",
    detail: "Paste an email, notes, or upload a PDF/DOCX/TXT document—with optional timeline and currency-aware budget—and run AI Analysis.",
  },
  {
    step: "03",
    title: "Review Analysis",
    detail: "Inspect confirmed requirements, assumptions, missing gaps, conflicts, dependency impacts, budget feasibility, and visual sketches.",
  },
  {
    step: "04",
    title: "Clarify Questions",
    detail: "Answer targeted clarification questions one at a time with domain-tailored options, or defer open decisions transparently without marking them solved.",
  },
  {
    step: "05",
    title: "Project Brief & Handover",
    detail: "Review the complete structured brief and deliverables, approve project scope, export formatted PDF or Markdown, and hand over to Developer Mode.",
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
