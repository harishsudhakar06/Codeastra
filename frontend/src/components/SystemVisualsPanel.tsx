import { ArrowRight, Eye } from "lucide-react";
import React, { useMemo } from "react";
import { useI18n } from "../context/LanguageContext";
import { useProjectWorkspace } from "../context/ProjectContext";
import type { ProjectDetail, Requirement } from "../types";

type SketchKind =
  | "login"
  | "booking"
  | "billing"
  | "inventory"
  | "records"
  | "tracking"
  | "reports"
  | "alerts";

interface ScreenSketchSpec {
  kind: SketchKind;
  title: string;
  purpose: string;
  linkedReqs: Requirement[];
  device: "Desktop" | "Mobile & Desktop";
}

const SKETCH_MATCHERS: Array<{
  kind: SketchKind;
  title: string;
  purpose: string;
  device: "Desktop" | "Mobile & Desktop";
  regex: RegExp;
}> = [
  {
    kind: "login",
    title: "Account Sign-In & Role Portal",
    purpose: "Separates customer, staff, and administrator access securely based on role.",
    device: "Desktop",
    regex: /\b(login|sign in|signup|auth|password|role|rbac|account|sso)\b/i,
  },
  {
    kind: "booking",
    title: "Booking & Appointment Calendar",
    purpose: "Lets users pick available slots, confirm reservations, and see status.",
    device: "Mobile & Desktop",
    regex: /\b(book|booking|appointment|schedule|slot|reserve|reservation|visit)\b/i,
  },
  {
    kind: "billing",
    title: "Checkout, Invoicing & Payments",
    purpose: "Shows itemized totals, invoice GST/tax details, and chosen payment workflow.",
    device: "Mobile & Desktop",
    regex: /\b(pay|payment|invoice|gst|billing|checkout|cart|order|price|pricing|fee|upi|stripe)\b/i,
  },
  {
    kind: "inventory",
    title: "Stock, Catalog & Reorder Console",
    purpose: "Tracks catalogue quantities, SKU stock counts, and low-stock thresholds.",
    device: "Desktop",
    regex: /\b(inventory|stock|sku|catalog|catalogue|product|warehouse|reorder|barcode)\b/i,
  },
  {
    kind: "records",
    title: "Records & Profile Directory",
    purpose: "Central searchable table for patient, student, patron, or customer records.",
    device: "Desktop",
    regex: /\b(record|ehr|patient|student|patron|prescription|lab|profile|grade|certificate|attendance)\b/i,
  },
  {
    kind: "tracking",
    title: "Live Delivery & Milestone Tracker",
    purpose: "Shows step-by-step shipment, dispatch, or pickup progress updates.",
    device: "Mobile & Desktop",
    regex: /\b(track|tracking|delivery|shipment|dispatch|gps|route|driver|fulfillment|pickup)\b/i,
  },
  {
    kind: "reports",
    title: "Analytics, Export & Audit Summary",
    purpose: "Provides downloadable PDF/CSV summaries and operational metrics.",
    device: "Desktop",
    regex: /\b(report|analytics|export|pdf|csv|audit|dashboard|metric|oee)\b/i,
  },
  {
    kind: "alerts",
    title: "Real-Time Alerts & Notifications",
    purpose: "Triggers instant email, SMS, or dashboard alerts when thresholds or delays happen.",
    device: "Mobile & Desktop",
    regex: /\b(alert|notify|notification|sms|email|reminder|threshold|escalation|downtime)\b/i,
  },
];

function SketchWireframeSvg({ kind, title }: { kind: SketchKind; title: string }) {
  return (
    <svg
      viewBox="0 0 280 150"
      width="100%"
      height="138"
      role="img"
      aria-label={`${title} layout illustration (not final design)`}
      style={{
        borderRadius: 8,
        border: "1px solid var(--border-subtle)",
        background: "var(--bg-page)",
        display: "block",
      }}
    >
      {/* Window chrome */}
      <rect x="0" y="0" width="280" height="20" fill="#14532d" />
      <circle cx="12" cy="10" r="3" fill="#86efac" />
      <circle cx="22" cy="10" r="3" fill="#bbf7d0" />
      <circle cx="32" cy="10" r="3" fill="#dcfce7" />
      <text x="46" y="13" fontSize="8" fill="#ffffff" fontFamily="sans-serif">
        {title.slice(0, 32)}
      </text>

      {kind === "login" && (
        <g>
          <rect x="75" y="34" width="130" height="100" rx="6" fill="#ffffff" stroke="#d1d5db" />
          <rect x="92" y="48" width="96" height="14" rx="3" fill="#f0fdf4" stroke="#86efac" />
          <rect x="92" y="68" width="96" height="14" rx="3" fill="#f0fdf4" stroke="#86efac" />
          <rect x="92" y="92" width="96" height="18" rx="4" fill="#15803d" />
          <text x="140" y="104" fontSize="8" fill="#ffffff" textAnchor="middle" fontFamily="sans-serif">
            Sign In
          </text>
        </g>
      )}

      {kind === "booking" && (
        <g>
          <rect x="14" y="32" width="150" height="104" rx="6" fill="#ffffff" stroke="#d1d5db" />
          <rect x="24" y="44" width="40" height="24" rx="4" fill="#f0fdf4" stroke="#15803d" />
          <rect x="70" y="44" width="40" height="24" rx="4" fill="#f3f4f6" />
          <rect x="116" y="44" width="40" height="24" rx="4" fill="#f3f4f6" />
          <rect x="24" y="76" width="132" height="46" rx="4" fill="#f9fafb" stroke="#e5e7eb" />
          <rect x="174" y="32" width="92" height="104" rx="6" fill="#f0fdf4" stroke="#bbf7d0" />
          <rect x="184" y="102" width="72" height="20" rx="4" fill="#15803d" />
          <text x="220" y="115" fontSize="8" fill="#ffffff" textAnchor="middle" fontFamily="sans-serif">
            Confirm Slot
          </text>
        </g>
      )}

      {kind === "billing" && (
        <g>
          <rect x="14" y="32" width="160" height="104" rx="6" fill="#ffffff" stroke="#d1d5db" />
          <line x1="24" y1="54" x2="164" y2="54" stroke="#e5e7eb" />
          <line x1="24" y1="74" x2="164" y2="74" stroke="#e5e7eb" />
          <line x1="24" y1="94" x2="164" y2="94" stroke="#e5e7eb" />
          <rect x="24" y="104" width="90" height="18" rx="4" fill="#f0fdf4" stroke="#86efac" />
          <rect x="182" y="32" width="84" height="104" rx="6" fill="#f0fdf4" stroke="#15803d" />
          <rect x="192" y="98" width="64" height="22" rx="4" fill="#15803d" />
          <text x="224" y="112" fontSize="8" fill="#ffffff" textAnchor="middle" fontFamily="sans-serif">
            Generate Invoice
          </text>
        </g>
      )}

      {kind === "inventory" && (
        <g>
          <rect x="14" y="32" width="80" height="42" rx="5" fill="#f0fdf4" stroke="#86efac" />
          <rect x="100" y="32" width="80" height="42" rx="5" fill="#fffbeb" stroke="#fcd34d" />
          <rect x="186" y="32" width="80" height="42" rx="5" fill="#ffffff" stroke="#d1d5db" />
          <rect x="14" y="82" width="252" height="54" rx="5" fill="#ffffff" stroke="#d1d5db" />
          <line x1="24" y1="100" x2="256" y2="100" stroke="#e5e7eb" />
          <line x1="24" y1="118" x2="256" y2="118" stroke="#e5e7eb" />
        </g>
      )}

      {kind === "records" && (
        <g>
          <rect x="14" y="30" width="180" height="18" rx="4" fill="#ffffff" stroke="#d1d5db" />
          <rect x="200" y="30" width="66" height="18" rx="4" fill="#15803d" />
          <rect x="14" y="56" width="252" height="80" rx="6" fill="#ffffff" stroke="#d1d5db" />
          <rect x="24" y="66" width="36" height="28" rx="4" fill="#f0fdf4" stroke="#86efac" />
          <rect x="70" y="68" width="180" height="8" rx="2" fill="#e5e7eb" />
          <rect x="70" y="82" width="130" height="8" rx="2" fill="#e5e7eb" />
          <line x1="24" y1="104" x2="256" y2="104" stroke="#e5e7eb" />
        </g>
      )}

      {kind === "tracking" && (
        <g>
          <rect x="14" y="32" width="252" height="104" rx="6" fill="#ffffff" stroke="#d1d5db" />
          <line x1="44" y1="74" x2="236" y2="74" stroke="#15803d" strokeWidth="3" />
          <circle cx="44" cy="74" r="9" fill="#15803d" />
          <circle cx="140" cy="74" r="9" fill="#15803d" />
          <circle cx="236" cy="74" r="9" fill="#f0fdf4" stroke="#15803d" strokeWidth="2" />
          <text x="44" y="96" fontSize="7" fill="#374151" textAnchor="middle" fontFamily="sans-serif">
            Submitted
          </text>
          <text x="140" y="96" fontSize="7" fill="#374151" textAnchor="middle" fontFamily="sans-serif">
            In Progress
          </text>
          <text x="236" y="96" fontSize="7" fill="#374151" textAnchor="middle" fontFamily="sans-serif">
            Completed
          </text>
        </g>
      )}

      {kind === "reports" && (
        <g>
          <rect x="14" y="32" width="252" height="104" rx="6" fill="#ffffff" stroke="#d1d5db" />
          <rect x="34" y="88" width="24" height="34" rx="2" fill="#86efac" />
          <rect x="72" y="68" width="24" height="54" rx="2" fill="#16a34a" />
          <rect x="110" y="52" width="24" height="70" rx="2" fill="#15803d" />
          <rect x="148" y="76" width="24" height="46" rx="2" fill="#166534" />
          <rect x="194" y="48" width="58" height="20" rx="4" fill="#f0fdf4" stroke="#15803d" />
          <text x="223" y="61" fontSize="7" fill="#15803d" textAnchor="middle" fontFamily="sans-serif">
            Export PDF
          </text>
        </g>
      )}

      {kind === "alerts" && (
        <g>
          <rect x="18" y="34" width="244" height="28" rx="5" fill="#fffbeb" stroke="#f59e0b" />
          <rect x="18" y="68" width="244" height="28" rx="5" fill="#f0fdf4" stroke="#15803d" />
          <rect x="18" y="102" width="244" height="28" rx="5" fill="#ffffff" stroke="#d1d5db" />
        </g>
      )}
    </svg>
  );
}

export function SystemVisualsPanel({ project }: { project: ProjectDetail }) {
  const { t } = useI18n();
  const { technicalView } = useProjectWorkspace();
  const { sketches, flowSteps } = useMemo(() => {
    const activeReqs = (project.requirements || []).filter(
      (r) => (r.approval_status || "") !== "rejected" && r.status !== "suggested"
    );
    const matched: ScreenSketchSpec[] = [];
    for (const matcher of SKETCH_MATCHERS) {
      const hits = activeReqs.filter((r) =>
        matcher.regex.test(`${r.title} ${r.description}`)
      );
      if (hits.length > 0) {
        matched.push({
          kind: matcher.kind,
          title: matcher.title,
          purpose: matcher.purpose,
          linkedReqs: hits.slice(0, 3),
          device: matcher.device,
        });
      }
    }

    const steps = ["Client submits request"];
    if (matched.some((m) => m.kind === "login")) steps.push("Role sign-in");
    if (matched.some((m) => m.kind === "records" || m.kind === "booking" || m.kind === "inventory")) {
      steps.push("Core workflow action");
    }
    if (matched.some((m) => m.kind === "tracking" || m.kind === "alerts")) {
      steps.push("Status update & alerts");
    }
    if (matched.some((m) => m.kind === "billing" || m.kind === "reports")) {
      steps.push("Payment / report output");
    }
    if (steps.length === 1) {
      steps.push("Staff review", "Confirmed record & export");
    }

    return { sketches: matched, flowSteps: steps };
  }, [project.requirements]);

  if (sketches.length === 0) {
    return null;
  }

  return (
    <section className="card" style={{ marginBottom: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Eye size={18} style={{ color: "var(--accent)" }} />
          <div>
            <h2 className="card-title" style={{ margin: 0 }}>
              {t("visTitle")}
            </h2>
            <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "var(--text-secondary)" }}>
              {t("visSubtitle")}
            </p>
          </div>
        </div>
        <span className="badge badge-suggested">{t("visNotFinal")}</span>
      </div>

      {/* User-flow diagram */}
      <div
        role="region"
        aria-label={`Suggested user flow: ${flowSteps.join(" then ")}`}
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 8,
          padding: "10px 14px",
          borderRadius: 10,
          background: "var(--accent-soft)",
          border: "1px solid var(--border-subtle)",
          marginBottom: 14,
        }}
      >
        <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--accent)" }}>
          {t("visFlowHeading")}:
        </span>
        {flowSteps.map((st, idx) => (
          <React.Fragment key={st}>
            <span
              style={{
                padding: "4px 10px",
                borderRadius: 6,
                background: "var(--bg-surface)",
                border: "1px solid var(--border-strong)",
                fontSize: "0.82rem",
                fontWeight: 600,
              }}
            >
              {idx + 1}. {st}
            </span>
            {idx < flowSteps.length - 1 && <ArrowRight size={14} style={{ color: "var(--accent)" }} />}
          </React.Fragment>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: 12 }}>
        {sketches.map((sk) => (
          <div
            key={sk.kind}
            className="card card-compact"
            style={{ background: "var(--bg-page)", display: "grid", gap: 8 }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "center" }}>
              <strong style={{ fontSize: "0.9rem" }}>{sk.title}</strong>
              <span className="badge badge-neutral" style={{ fontSize: "0.7rem" }}>
                {sk.device}
              </span>
            </div>
            <SketchWireframeSvg kind={sk.kind} title={sk.title} />
            <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>
              <strong>What this is for:</strong> {sk.purpose}
            </div>
            <div style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>
              <strong>Based on:</strong>{" "}
              {sk.linkedReqs
                .map((r) => (technicalView || project.my_role === "developer" ? `${r.code} (${r.title})` : r.title))
                .join("; ")}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
