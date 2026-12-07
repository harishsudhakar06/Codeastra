import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { PublicFooter } from "../../components/PublicFooter";
import { PublicNavbar } from "../../components/PublicNavbar";

const STEPS = [
  {
    step: "01",
    title: "Start a Project",
    detail: "Name your project, note the client or organization, and optionally select a domain profile.",
  },
  {
    step: "02",
    title: "Analyze the Client Request",
    detail: "Paste an email, RFP, meeting notes, or rough idea—with optional timeline and budget constraints—and click Analyze Request.",
  },
  {
    step: "03",
    title: "Review the Analysis",
    detail: "Inspect confirmed scope, assumptions, missing information, conflicts, dependencies, and risks—and edit any requirement inline without forced checkmarks.",
  },
  {
    step: "04",
    title: "Clarify Requirements",
    detail: "Answer targeted questions explaining why each gap matters, mark essential decisions, or skip nonessential questions cleanly.",
  },
  {
    step: "05",
    title: "Generate the Project Brief",
    detail: "Produce a complete structured brief covering functional and non-functional scope, assumptions, dependencies, risks, acceptance criteria, and open decisions.",
  },
  {
    step: "06",
    title: "Export and Track Versions",
    detail: "Download a professionally formatted PDF brief, preserve unresolved items transparently, and compare changes across versions.",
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
