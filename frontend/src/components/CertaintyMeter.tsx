export function CertaintyMeter({
  score,
  compact = false,
  label = "Requirement Certainty",
}: {
  score: number;
  compact?: boolean;
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(100, score));
  const color =
    clamped >= 80 ? "var(--success)" : clamped >= 50 ? "var(--warning)" : "var(--danger)";

  return (
    <div style={{ width: "100%" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: compact ? 4 : 6,
          fontSize: compact ? "0.75rem" : "0.8125rem",
        }}
      >
        <span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>{label}</span>
        <span className="mono" style={{ fontWeight: 700, color }}>
          {clamped}%
        </span>
      </div>
      <div
        style={{
          width: "100%",
          height: compact ? 6 : 8,
          background: "var(--border-subtle)",
          borderRadius: 9999,
          overflow: "hidden",
        }}
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          style={{
            width: `${clamped}%`,
            height: "100%",
            background: color,
            borderRadius: 9999,
            transition: "width 0.3s ease",
          }}
        />
      </div>
    </div>
  );
}

export function IntelligenceScorePanel({
  extractionConfidence,
  requirementCompleteness,
  conflictSeverity = 0,
  conflictCount,
  riskCount,
  riskSeverity,
  clarificationProgress,
  deliverableApprovalProgress,
  certaintyScore,
  certaintyExplanation,
  metricsBreakdown,
  pendingQuestionsCount,
  deferredQuestionsCount,
  answeredQuestionsCount,
}: {
  extractionConfidence: number;
  requirementCompleteness: number;
  conflictSeverity?: number;
  conflictCount?: number;
  riskCount?: number;
  riskSeverity?: string;
  clarificationProgress: number;
  deliverableApprovalProgress?: number;
  certaintyScore: number;
  certaintyExplanation?: string;
  metricsBreakdown?: Record<string, { value?: number | null; display?: string; formula?: string }>;
  pendingQuestionsCount?: number;
  deferredQuestionsCount?: number;
  answeredQuestionsCount?: number;
}) {
  const hasQuestionCounts =
    pendingQuestionsCount !== undefined ||
    deferredQuestionsCount !== undefined ||
    answeredQuestionsCount !== undefined;
  const clarDisplay = metricsBreakdown?.clarification_resolution?.display;
  const delivDisplay = metricsBreakdown?.deliverable_approval_progress?.display;
  const riskDisplay = metricsBreakdown?.risk_severity?.display || `${riskCount ?? 0} (${riskSeverity || "None"})`;
  const conflictDisplay = metricsBreakdown?.conflict_severity?.display || `${conflictCount ?? 0} (${conflictSeverity}%)`;

  return (
    <div style={{ display: "grid", gap: 12, width: "100%" }}>
      <div>
        <CertaintyMeter score={certaintyScore} label="Overall Scope Certainty" />
        {certaintyExplanation && (
          <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: 5, lineHeight: 1.45 }}>
            {certaintyExplanation}
          </div>
        )}
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
          gap: 12,
        }}
      >
        <div
          style={{
            padding: "8px 10px",
            borderRadius: 8,
            background: "var(--bg-page)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          <CertaintyMeter score={extractionConfidence} compact label="Extraction Confidence" />
          <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", marginTop: 4 }}>
            {metricsBreakdown?.extraction_confidence?.formula || "Confidence in parsing explicit statements (not completeness)."}
          </div>
        </div>

        <div
          style={{
            padding: "8px 10px",
            borderRadius: 8,
            background: "var(--bg-page)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          <CertaintyMeter score={requirementCompleteness} compact label="Requirement Completeness" />
          <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", marginTop: 4 }}>
            {metricsBreakdown?.requirement_completeness?.formula || "Confirmed scope vs missing specs, inferred items & risks."}
          </div>
        </div>

        <div
          style={{
            padding: "8px 10px",
            borderRadius: 8,
            background: "var(--bg-page)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 4,
              fontSize: "0.75rem",
            }}
          >
            <span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>
              Conflict &amp; Risk Severity
            </span>
            <span
              className="mono"
              style={{
                fontWeight: 700,
                color: conflictSeverity > 0 ? "#BE123C" : "#047857",
              }}
            >
              {conflictDisplay}
            </span>
          </div>
          <div
            style={{
              width: "100%",
              height: 6,
              background: "#E2E8F0",
              borderRadius: 9999,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: `${Math.min(100, conflictSeverity)}%`,
                height: "100%",
                background: conflictSeverity > 0 ? "#BE123C" : "#047857",
              }}
            />
          </div>
          <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", marginTop: 4 }}>
            Identified Risks: <strong>{riskDisplay}</strong>
            {metricsBreakdown?.conflict_severity?.formula ? ` · ${metricsBreakdown.conflict_severity.formula}` : " · Separate from parser confidence."}
          </div>
        </div>

        <div
          style={{
            padding: "8px 10px",
            borderRadius: 8,
            background: "var(--bg-page)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          {clarDisplay === "Not enough information" ? (
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", marginBottom: 4 }}>
              <span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>Clarification Resolution</span>
              <span style={{ fontWeight: 600, color: "var(--text-muted)" }}>Not enough information</span>
            </div>
          ) : (
            <CertaintyMeter score={clarificationProgress} compact label="Clarification Resolution" />
          )}
          <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", marginTop: 4 }}>
            {hasQuestionCounts
              ? `${answeredQuestionsCount ?? 0} answered · ${pendingQuestionsCount ?? 0} pending · ${
                  deferredQuestionsCount ?? 0
                } deferred (unresolved)`
              : "Answered questions vs pending or deferred items."}
          </div>
        </div>

        {deliverableApprovalProgress !== undefined && (
          <div
            style={{
              padding: "8px 10px",
              borderRadius: 8,
              background: "var(--bg-page)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            {delivDisplay === "Not enough information" ? (
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", marginBottom: 4 }}>
                <span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>Deliverable Approval</span>
                <span style={{ fontWeight: 600, color: "var(--text-muted)" }}>Not enough information</span>
              </div>
            ) : (
              <CertaintyMeter score={deliverableApprovalProgress} compact label="Deliverable Approval" />
            )}
            <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", marginTop: 4 }}>
              Explicitly client-approved deliverables (excludes unapproved proposals).
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
