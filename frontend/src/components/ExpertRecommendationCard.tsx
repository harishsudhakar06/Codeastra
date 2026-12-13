import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Clock, Phone, ShieldAlert, ShieldCheck, UserCheck } from "lucide-react";
import React, { useState } from "react";
import type { ExpertRecommendation, ProjectReadiness } from "../types";

export function ReadinessAssessmentCard({
  readiness,
  compact = false,
}: {
  readiness?: ProjectReadiness | null;
  compact?: boolean;
}) {
  const [expanded, setExpanded] = useState(!compact);
  if (!readiness) return null;

  const state = readiness.readiness_state;
  const badgeClass =
    state === "Ready for development planning"
      ? "badge-confirmed"
      : state === "Ready with outstanding decisions"
      ? "badge-client_selected"
      : state === "Needs further clarification"
      ? "badge-ambiguous"
      : "badge-conflicting";

  const icon =
    state === "Ready for development planning" ? (
      <CheckCircle2 size={16} style={{ color: "var(--accent)" }} />
    ) : state === "Ready with outstanding decisions" ? (
      <Clock size={16} style={{ color: "var(--accent)" }} />
    ) : (
      <ShieldAlert size={16} style={{ color: state === "Not ready due to critical unresolved issues" ? "var(--danger)" : "var(--warning)" }} />
    );

  return (
    <div
      className="card card-compact"
      style={{
        marginBottom: 16,
        borderLeft: `4px solid ${
          state === "Ready for development planning"
            ? "var(--accent)"
            : state === "Not ready due to critical unresolved issues"
            ? "var(--danger)"
            : "var(--warning)"
        }`,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {icon}
            <strong style={{ fontSize: "0.95rem" }}>Project Readiness &amp; Health</strong>
            <span className={`badge ${badgeClass}`}>{state}</span>
            {readiness.health_status && (
              <span
                className={`badge ${
                  readiness.health_status === "Healthy"
                    ? "badge-confirmed"
                    : readiness.health_status === "At Risk"
                    ? "badge-conflicting"
                    : "badge-ambiguous"
                }`}
              >
                Health: {readiness.health_status}
              </span>
            )}
          </div>
          <p style={{ margin: "4px 0 0", fontSize: "0.86rem", color: "var(--text-secondary)" }}>
            {readiness.summary}
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          <span>{expanded ? "Hide Details" : "Readiness Checks"}</span>
        </button>
      </div>

      {expanded && (
        <div style={{ marginTop: 12, display: "grid", gap: 10 }}>
          {readiness.blocking_reasons.length > 0 && (
            <div className="alert alert-error" style={{ margin: 0, flexDirection: "column", alignItems: "flex-start", gap: 4 }}>
              <strong>Blocking Issues Before Development:</strong>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: "0.84rem" }}>
                {readiness.blocking_reasons.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            </div>
          )}

          {readiness.warnings.length > 0 && (
            <div style={{ fontSize: "0.84rem", color: "var(--text-secondary)", background: "var(--bg-page)", padding: "8px 12px", borderRadius: 8, border: "1px solid var(--border-subtle)" }}>
              <strong>Decisions & Risks Still Open:</strong>
              <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                {readiness.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 8 }}>
            {readiness.checks.map((chk) => (
              <div
                key={chk.dimension}
                style={{
                  padding: "8px 10px",
                  borderRadius: 8,
                  border: "1px solid var(--border-subtle)",
                  background: "var(--bg-card)",
                  fontSize: "0.8rem",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700 }}>
                  {chk.status === "pass" ? (
                    <CheckCircle2 size={14} style={{ color: "var(--accent)" }} />
                  ) : chk.status === "fail" ? (
                    <ShieldAlert size={14} style={{ color: "var(--danger)" }} />
                  ) : (
                    <AlertTriangle size={14} style={{ color: "var(--warning)" }} />
                  )}
                  <span>{chk.dimension}</span>
                </div>
                <div style={{ color: "var(--text-secondary)", marginTop: 3 }}>{chk.detail}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function ExpertRecommendationCard({
  rec,
  isOwner = true,
  compact = false,
  technicalView = false,
  busy = false,
  onDecision,
}: {
  rec: ExpertRecommendation;
  isOwner?: boolean;
  compact?: boolean;
  technicalView?: boolean;
  busy?: boolean;
  onDecision?: (recKey: string, decision: "active" | "acknowledged" | "deferred" | "dismissed") => void;
}) {
  const [expanded, setExpanded] = useState(!compact);

  return (
    <div
      className="card card-compact"
      style={{
        marginBottom: compact ? 10 : 14,
        background: "var(--accent-soft)",
        border: "1px solid var(--border-strong)",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span className={`badge ${rec.importance === "important" ? "badge-ambiguous" : "badge-neutral"}`}>
              <UserCheck size={12} /> {rec.importance === "important" ? "Expert Review Important" : "Optional Specialist Input"}
            </span>
            <strong style={{ fontSize: "0.95rem" }}>{rec.expertise}</strong>
            {rec.decision_status !== "active" && (
              <span className="badge badge-neutral" style={{ textTransform: "capitalize" }}>
                {rec.decision_status}
              </span>
            )}
          </div>
          <p style={{ margin: "4px 0 0", fontSize: "0.85rem", color: "var(--text-secondary)" }}>
            {rec.reason}
          </p>
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? "Hide Details" : "View Specialist Recommendation"}
        </button>
      </div>

      {expanded && (
        <div style={{ marginTop: 10, display: "grid", gap: 8, fontSize: "0.84rem" }}>
          {rec.areas_for_review.length > 0 && (
            <div>
              <strong>Areas requiring expert review:</strong>
              <ul style={{ margin: "4px 0 0", paddingLeft: 18, color: "var(--text-secondary)" }}>
                {rec.areas_for_review.map((area, i) => (
                  <li key={i}>{area}</li>
                ))}
              </ul>
            </div>
          )}

          {technicalView && rec.related_requirement_codes.length > 0 && (
            <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
              <strong>Triggered by requirements:</strong>{" "}
              <span className="mono">{rec.related_requirement_codes.join(", ")}</span>
            </div>
          )}

          {rec.verified_contacts.length > 0 ? (
            <div style={{ display: "grid", gap: 6 }}>
              <strong>Verified Specialist Directory Matches:</strong>
              {rec.verified_contacts.map((exp) => (
                <div
                  key={exp.id}
                  style={{
                    padding: "8px 10px",
                    borderRadius: 8,
                    background: "var(--bg-card)",
                    border: "1px solid var(--border-subtle)",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 8,
                  }}
                >
                  <div>
                    <strong>{exp.full_name}</strong>{" "}
                    <span className="badge badge-confirmed" style={{ fontSize: "0.7rem" }}>
                      <ShieldCheck size={11} /> Verified & Consenting
                    </span>
                    <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)" }}>
                      {exp.specialization || exp.domain} · {exp.experience_years} yrs · {exp.availability}
                    </div>
                  </div>
                  {exp.phone_number && (
                    <a href={`tel:${exp.phone_number}`} className="btn btn-primary btn-sm">
                      <Phone size={13} />
                      <span>{exp.phone_number}</span>
                    </a>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)", fontStyle: "italic" }}>
              {rec.no_verified_contact_note}
            </div>
          )}

          <div style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>
            {rec.disclaimer}
          </div>

          {isOwner && onDecision && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", paddingTop: 4 }}>
              {rec.decision_status !== "acknowledged" && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={busy}
                  onClick={() => onDecision(rec.key, "acknowledged")}
                >
                  Acknowledge & Keep in Brief
                </button>
              )}
              {rec.decision_status !== "deferred" && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={busy}
                  onClick={() => onDecision(rec.key, "deferred")}
                >
                  Defer Until Later
                </button>
              )}
              {rec.decision_status !== "dismissed" ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={busy}
                  onClick={() => onDecision(rec.key, "dismissed")}
                >
                  Dismiss
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={busy}
                  onClick={() => onDecision(rec.key, "active")}
                >
                  Restore Recommendation
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
