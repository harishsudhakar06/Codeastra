import { AlertTriangle, CheckCircle2, Coins, HelpCircle, ShieldAlert, TrendingDown } from "lucide-react";
import type { BudgetAssessment } from "../types";

interface BudgetAssessmentCardProps {
  assessment?: BudgetAssessment | null;
  technicalView?: boolean;
  compact?: boolean;
}

const STATUS_STYLES: Record<
  string,
  { badgeClass: string; borderColor: string; bg: string; icon: typeof CheckCircle2 }
> = {
  Realistic: {
    badgeClass: "badge-confirmed",
    borderColor: "var(--success)",
    bg: "var(--accent-soft)",
    icon: CheckCircle2,
  },
  Tight: {
    badgeClass: "badge-ambiguous",
    borderColor: "#B45309",
    bg: "var(--warning-soft)",
    icon: AlertTriangle,
  },
  Underestimated: {
    badgeClass: "badge-missing",
    borderColor: "#B45309",
    bg: "var(--warning-soft)",
    icon: TrendingDown,
  },
  Unrealistic: {
    badgeClass: "badge-conflicting",
    borderColor: "var(--danger)",
    bg: "var(--bg-card)",
    icon: ShieldAlert,
  },
  "Insufficient Information": {
    badgeClass: "badge-neutral",
    borderColor: "var(--border-subtle)",
    bg: "var(--bg-page)",
    icon: HelpCircle,
  },
};

export function BudgetAssessmentCard({
  assessment,
  technicalView = false,
  compact = false,
}: BudgetAssessmentCardProps) {
  if (!assessment) return null;

  const meta =
    STATUS_STYLES[assessment.feasibility_status] || STATUS_STYLES["Insufficient Information"];
  const StatusIcon = meta.icon;

  return (
    <section
      className="card card-compact"
      aria-label="Intelligent Budget Feasibility Assessment"
      style={{
        marginBottom: 18,
        borderLeft: `4px solid ${meta.borderColor}`,
        background: meta.bg,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 10,
          marginBottom: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Coins size={18} color="var(--accent)" />
          <h2 style={{ margin: 0, fontSize: "1.05rem" }}>
            Budget Feasibility &amp; Scope Cost Assessment
          </h2>
        </div>
        <span
          className={`badge ${meta.badgeClass}`}
          style={{ display: "inline-flex", alignItems: "center", gap: 5, fontWeight: 700 }}
        >
          <StatusIcon size={13} />
          <span>{assessment.feasibility_status}</span>
        </span>
      </div>

      {/* 3 Core Numbers: Client Budget | Estimated Range | Difference */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
          gap: 10,
          marginBottom: 12,
        }}
      >
        <div className="card card-compact" style={{ background: "var(--bg-card)", margin: 0 }}>
          <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", fontWeight: 600 }}>
            Client Budget
          </div>
          <div style={{ fontSize: "1rem", fontWeight: 700, marginTop: 2 }}>
            {assessment.client_budget_display}
          </div>
        </div>
        <div className="card card-compact" style={{ background: "var(--bg-card)", margin: 0 }}>
          <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", fontWeight: 600 }}>
            Estimated Project Budget ({assessment.currency})
          </div>
          <div style={{ fontSize: "1rem", fontWeight: 700, color: "var(--accent)", marginTop: 2 }}>
            {assessment.estimated_range_display}
          </div>
        </div>
        <div className="card card-compact" style={{ background: "var(--bg-card)", margin: 0 }}>
          <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", fontWeight: 600 }}>
            Budget Variance Analysis
          </div>
          <div style={{ fontSize: "0.86rem", color: "var(--text-primary)", marginTop: 2 }}>
            {assessment.difference_summary}
          </div>
        </div>
      </div>

      {/* Joint Timeline & Budget Check */}
      <div
        style={{
          padding: "8px 12px",
          borderRadius: 8,
          background: "var(--bg-card)",
          border: "1px solid var(--border-subtle)",
          fontSize: "0.86rem",
          marginBottom: compact ? 8 : 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6, marginBottom: 4 }}>
          <strong>Timeline &amp; Budget Joint Achievability:</strong>
          <span
            className={`badge ${
              assessment.timeline_budget_joint_assessment === "achievable"
                ? "badge-confirmed"
                : assessment.timeline_budget_joint_assessment === "tight_tradeoff"
                ? "badge-ambiguous"
                : assessment.timeline_budget_joint_assessment === "not_jointly_achievable"
                ? "badge-conflicting"
                : "badge-neutral"
            }`}
          >
            {assessment.timeline_budget_joint_assessment === "achievable"
              ? "Achievable"
              : assessment.timeline_budget_joint_assessment === "tight_tradeoff"
              ? "Tight Tradeoff"
              : assessment.timeline_budget_joint_assessment === "not_jointly_achievable"
              ? "Not Jointly Achievable"
              : "Insufficient Information"}
          </span>
        </div>
        <div>{assessment.timeline_budget_explanation}</div>
      </div>

      {!compact && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
            gap: 12,
            marginBottom: 10,
          }}
        >
          <div className="card card-compact" style={{ background: "var(--bg-card)", margin: 0 }}>
            <strong style={{ fontSize: "0.85rem", display: "block", marginBottom: 6 }}>
              Main Factors Increasing Cost
            </strong>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: "0.82rem", color: "var(--text-secondary)", display: "grid", gap: 3 }}>
              {assessment.cost_drivers.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
            {assessment.high_cost_items.length > 0 && (
              <div style={{ marginTop: 8, fontSize: "0.78rem", color: "var(--text-muted)" }}>
                <strong>Higher-Cost Scope Items:</strong> {assessment.high_cost_items.join(" · ")}
              </div>
            )}
          </div>

          <div className="card card-compact" style={{ background: "var(--bg-card)", margin: 0 }}>
            <strong style={{ fontSize: "0.85rem", display: "block", marginBottom: 6 }}>
              Suggested Ways to Reduce Cost
            </strong>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: "0.82rem", color: "var(--text-secondary)", display: "grid", gap: 3 }}>
              {assessment.cost_reduction_suggestions.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Assumptions & Transparent Non-Binding Disclaimer */}
      <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", display: "grid", gap: 3 }}>
        {!compact && assessment.assumptions.length > 0 && (
          <div>
            <strong>Estimation Assumptions:</strong> {assessment.assumptions.join(" ")}
          </div>
        )}
        {technicalView && assessment.parameters_used && (
          <div className="mono" style={{ fontSize: "0.74rem" }}>
            Profile: {String(assessment.parameters_used.domain || "Core Default")} · Base $
            {String(assessment.parameters_used.base_setup_cost_usd || "-")} · /Mod $
            {String(assessment.parameters_used.per_module_cost_usd || "-")} · /Role $
            {String(assessment.parameters_used.per_role_cost_usd || "-")} · /Int $
            {String(assessment.parameters_used.per_integration_cost_usd || "-")}
          </div>
        )}
        <div>
          <em>{assessment.disclaimer}</em>
        </div>
      </div>
    </section>
  );
}
