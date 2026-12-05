import {
  BellRing,
  CheckSquare,
  Cpu,
  FileDown,
  Lock,
  MessageSquareMore,
  ShieldAlert,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";
import { PublicFooter } from "../../components/PublicFooter";
import { PublicNavbar } from "../../components/PublicNavbar";

const FEATURES = [
  {
    icon: Cpu,
    title: "Hybrid NLP Requirements Engine",
    desc: "Combines deterministic domain rules, sentence-embedding semantic deduplication, and an optional LLM API layer with zero single-provider lock-in.",
  },
  {
    icon: ShieldAlert,
    title: "Ambiguity & Contradiction Detection",
    desc: "Flags unquantified terms ('fast', 'scalable', 'soon') and contradictory constraints (e.g., offline-only vs real-time sync) before engineering begins.",
  },
  {
    icon: MessageSquareMore,
    title: "Adaptive Clarification Centre",
    desc: "Generates targeted questions with domain-specific options. Client selections immediately update requirement status and certainty scores.",
  },
  {
    icon: CheckSquare,
    title: "Traceable Deliverables Checklist",
    desc: "Maps confirmed requirements into phased delivery milestones with acceptance criteria and live completion tracking.",
  },
  {
    icon: FileDown,
    title: "Editable Project Brief & PDF Export",
    desc: "Edit any brief section, resync from updated requirements, copy structured markdown to clipboard, or export a formatted PDF via ReportLab.",
  },
  {
    icon: Users,
    title: "Client & Project-Team Workspaces",
    desc: "Dedicated dashboards for clients and delivery teams with role-protected routes, audit history, and real-time notifications.",
  },
  {
    icon: Lock,
    title: "Production-Ready Authentication",
    desc: "Bcrypt password hashing, PostgreSQL-backed session revocation on logout, and cryptographic password-reset tokens.",
  },
  {
    icon: BellRing,
    title: "Certainty Score & Audit History",
    desc: "Transparent 0–100% Requirement Certainty Score alongside an immutable timeline of every scoping decision.",
  },
];

export function FeaturesPage() {
  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <PublicNavbar />
      <main style={{ flex: 1, padding: "48px 0" }}>
        <div className="container">
          <div style={{ maxWidth: 680, marginBottom: 36 }}>
            <span className="badge badge-client_selected" style={{ marginBottom: 10 }}>
              Platform Capabilities
            </span>
            <h1 style={{ margin: "0 0 12px", fontSize: "2rem", fontWeight: 700 }}>
              Structured Requirements Intelligence from Intake to Sign-Off
            </h1>
            <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: "1.05rem" }}>
              Every component of ClarityFlow is designed to eliminate scope creep, uncover hidden
              constraints early, and keep client and engineering teams aligned.
            </p>
          </div>

          <div className="three-col-grid" style={{ marginBottom: 40 }}>
            {FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <div key={f.title} className="card">
                  <div
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 8,
                      background: "var(--accent-soft)",
                      color: "var(--accent)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      marginBottom: 12,
                    }}
                  >
                    <Icon size={19} />
                  </div>
                  <h2 style={{ margin: "0 0 8px", fontSize: "1.05rem", fontWeight: 600 }}>
                    {f.title}
                  </h2>
                  <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-secondary)" }}>
                    {f.desc}
                  </p>
                </div>
              );
            })}
          </div>

          <div
            className="card"
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 16,
            }}
          >
            <div>
              <h3 style={{ margin: "0 0 4px", fontSize: "1.1rem" }}>
                Try ClarityFlow with our pre-loaded Telehealth & FinTech projects
              </h3>
              <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: "0.9rem" }}>
                Sign in with one click on the login screen using the Client or Project Team demo
                account.
              </p>
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <Link to="/login" className="btn btn-secondary">
                Sign In
              </Link>
              <Link to="/register" className="btn btn-primary">
                Create Free Account
              </Link>
            </div>
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
