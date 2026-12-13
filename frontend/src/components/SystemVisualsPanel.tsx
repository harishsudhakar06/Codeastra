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
          <circle cx="32" cy="48" r="5" fill="#f59e0b" />
          <rect x="44" y="43" width="140" height="8" rx="2" fill="#fde68a" />
          <rect x="18" y="68" width="244" height="28" rx="5" fill="#f0fdf4" stroke="#15803d" />
          <circle cx="32" cy="82" r="5" fill="#15803d" />
          <rect x="44" y="77" width="160" height="8" rx="2" fill="#86efac" />
          <rect x="18" y="102" width="244" height="28" rx="5" fill="#ffffff" stroke="#d1d5db" />
          <circle cx="32" cy="116" r="5" fill="#6b7280" />
          <rect x="44" y="111" width="120" height="8" rx="2" fill="#e5e7eb" />
        </g>
      )}
    </svg>
  );
}

function CommonLayoutTemplateSvg({ projectType, title }: { projectType: string; title: string }) {
  const isDesign = /logo|brand|poster|design/i.test(projectType);
  return (
    <svg
      viewBox="0 0 560 175"
      width="100%"
      height="156"
      role="img"
      aria-label={`Common template layout for ${title}`}
      style={{
        borderRadius: 10,
        border: "1px solid var(--border-subtle)",
        background: "var(--bg-page)",
        display: "block",
      }}
    >
      <rect x="0" y="0" width="560" height="24" fill="#14532d" />
      <circle cx="14" cy="12" r="3.5" fill="#86efac" />
      <circle cx="26" cy="12" r="3.5" fill="#bbf7d0" />
      <text x="42" y="15.5" fontSize="9" fill="#ffffff" fontWeight="bold" fontFamily="sans-serif">
        {isDesign ? "Brand & Logo Concept Board" : `${title.slice(0, 36)} — Common Layout Template`}
      </text>
      {isDesign ? (
        <g>
          <rect x="18" y="36" width="190" height="122" rx="8" fill="#ffffff" stroke="#15803d" />
          <circle cx="113" cy="86" r="28" fill="#f0fdf4" stroke="#15803d" strokeWidth="2.5" />
          <polygon points="113,66 130,98 96,98" fill="#15803d" />
          <text x="113" y="138" fontSize="9" fill="#111827" fontWeight="bold" textAnchor="middle" fontFamily="sans-serif">
            Primary Vector Mark
          </text>
          <rect x="224" y="36" width="150" height="56" rx="6" fill="#14532d" />
          <text x="299" y="68" fontSize="9" fill="#ffffff" textAnchor="middle" fontFamily="sans-serif">
            Dark Surface Variant
          </text>
          <rect x="224" y="102" width="150" height="56" rx="6" fill="#f0fdf4" stroke="#86efac" />
          <text x="299" y="134" fontSize="9" fill="#15803d" textAnchor="middle" fontFamily="sans-serif">
            Icon &amp; Mobile Badge
          </text>
          <rect x="388" y="36" width="154" height="122" rx="8" fill="#ffffff" stroke="#d1d5db" />
          <rect x="404" y="52" width="32" height="32" rx="6" fill="#15803d" />
          <rect x="444" y="52" width="32" height="32" rx="6" fill="#166534" />
          <rect x="484" y="52" width="32" height="32" rx="6" fill="#f0fdf4" stroke="#d1d5db" />
          <rect x="404" y="96" width="120" height="10" rx="3" fill="#e5e7eb" />
          <rect x="404" y="114" width="90" height="10" rx="3" fill="#e5e7eb" />
        </g>
      ) : (
        <g>
          {/* Sidebar */}
          <rect x="10" y="32" width="104" height="132" rx="6" fill="#14532d" />
          <rect x="20" y="46" width="84" height="14" rx="4" fill="#166534" />
          <rect x="20" y="68" width="76" height="10" rx="3" fill="#22c55e" opacity="0.45" />
          <rect x="20" y="86" width="68" height="10" rx="3" fill="#ffffff" opacity="0.2" />
          <rect x="20" y="104" width="72" height="10" rx="3" fill="#ffffff" opacity="0.2" />
          {/* Main workspace */}
          <rect x="124" y="32" width="424" height="38" rx="6" fill="#f0fdf4" stroke="#bbf7d0" />
          <rect x="136" y="44" width="140" height="12" rx="3" fill="#15803d" />
          <rect x="446" y="40" width="88" height="22" rx="4" fill="#15803d" />
          <rect x="124" y="78" width="134" height="86" rx="6" fill="#ffffff" stroke="#d1d5db" />
          <rect x="268" y="78" width="134" height="86" rx="6" fill="#ffffff" stroke="#d1d5db" />
          <rect x="412" y="78" width="136" height="86" rx="6" fill="#ffffff" stroke="#d1d5db" />
          <rect x="136" y="92" width="78" height="10" rx="3" fill="#86efac" />
          <rect x="136" y="110" width="106" height="8" rx="2" fill="#e5e7eb" />
          <rect x="136" y="124" width="90" height="8" rx="2" fill="#e5e7eb" />
          <rect x="280" y="92" width="84" height="10" rx="3" fill="#86efac" />
          <rect x="280" y="110" width="104" height="8" rx="2" fill="#e5e7eb" />
          <rect x="424" y="92" width="74" height="10" rx="3" fill="#fcd34d" />
          <rect x="424" y="110" width="104" height="8" rx="2" fill="#e5e7eb" />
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

    const fallbackSpecs: Array<ScreenSketchSpec> = [
      { kind: "login", title: "Account Sign-In & Role Portal", purpose: "Separates customer, staff, and administrator access securely based on role.", linkedReqs: activeReqs.slice(0, 2), device: "Desktop" },
      { kind: "records", title: "Core Records & Management View", purpose: "Central searchable table for managing primary items and statuses.", linkedReqs: activeReqs.slice(0, 2), device: "Desktop" },
      { kind: "tracking", title: "Live Workflow & Progress Tracker", purpose: "Shows step-by-step progress updates from submission to completion.", linkedReqs: activeReqs.slice(0, 2), device: "Mobile & Desktop" },
      { kind: "reports", title: "Summary & PDF Export Console", purpose: "Provides downloadable summaries and status overview.", linkedReqs: activeReqs.slice(0, 2), device: "Desktop" },
    ];
    for (const fb of fallbackSpecs) {
      if (matched.length >= 4) break;
      if (!matched.some((m) => m.kind === fb.kind)) {
        matched.push(fb);
      }
    }

    const cappedSketches = matched.slice(0, 4);

    const steps = ["Client submits request"];
    if (cappedSketches.some((m) => m.kind === "login")) steps.push("Role sign-in");
    if (cappedSketches.some((m) => m.kind === "records" || m.kind === "booking" || m.kind === "inventory")) {
      steps.push("Core workflow action");
    }
    if (cappedSketches.some((m) => m.kind === "tracking" || m.kind === "alerts")) {
      steps.push("Status update & alerts");
    }
    if (cappedSketches.some((m) => m.kind === "billing" || m.kind === "reports")) {
      steps.push("Payment / report output");
    }
    if (steps.length === 1) {
      steps.push("Staff review", "Confirmed record & export");
    }

    return { sketches: cappedSketches, flowSteps: steps };
  }, [project.requirements]);

  const projectTypeStr = String((project.detected_context as Record<string, unknown> | undefined)?.project_type || project.domain || "");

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

      {/* Basic Common Template Preview */}
      <div
        className="card card-compact"
        style={{ marginBottom: 14, background: "var(--bg-page)", border: "1px solid var(--border-subtle)" }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8 }}>
          <strong style={{ fontSize: "0.9rem" }}>Basic Common System Template</strong>
          <span className="badge badge-neutral">{projectTypeStr || "Web Application"}</span>
        </div>
        <CommonLayoutTemplateSvg projectType={projectTypeStr} title={project.title} />
      </div>

      {/* Up to 4 Requirement-Derived Sketches */}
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
