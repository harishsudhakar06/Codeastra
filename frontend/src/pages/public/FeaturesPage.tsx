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
    title: "Adaptive 5-Step Clarification Flow",
    desc: "Guides you one question at a time across topic sets with domain-specific options, or defer open decisions transparently without marking them solved.",
  },
  {
    icon: CheckSquare,
    title: "Traceable Deliverables Checklist",
    desc: "Maps confirmed requirements into phased delivery milestones with acceptance criteria inside the Step 5 brief workspace.",
  },
  {
    icon: FileDown,
    title: "Editable Project Brief & PDF Export",
    desc: "Edit any brief section, resync from updated requirements, export Markdown, approve project scope, or download a formatted PDF via ReportLab.",
  },
  {
    icon: Users,
    title: "Customer Mode & Developer Handover",
    desc: "Public sign-up creates customer accounts. Invite developers with expiring links or hand over an approved brief to unlock technical IDs, dependency graphs, and snapshot history.",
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
                Walk Through the Full 5-Step Flow in a Clean Workspace
              </h3>
              <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: "0.9rem" }}>
                Sign in with your account or open the Demo Sandbox (starts clean at 0 projects) to test all 5 steps from project creation through PDF export.
              </p>
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <Link to="/login" className="btn btn-secondary">
                Sign In / Demo Sandbox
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
