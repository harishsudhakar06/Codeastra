import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  FileCheck2,
  FileDown,
  HelpCircle,
  Sparkles,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { IntelligenceScorePanel } from "../../components/CertaintyMeter";
import { EmptyState } from "../../components/EmptyState";
import { GuidedWorkflow } from "../../components/GuidedWorkflow";
import { PriorityBadge, RequirementStatusBadge } from "../../components/StatusBadge";
import { useI18n } from "../../context/LanguageContext";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { ProjectDetail } from "../../types";

export function FinalReviewExportPage() {
  const { projectId: routeId } = useParams();
  const { t, translateDomain } = useI18n();
  const { activeProjectId, projects } = useProjectWorkspace();
  const projectId = routeId || activeProjectId || projects[0]?.id || "";

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!projectId) {
      setLoading(false);
      return;
    }
    let active = true;
    setProject(null);
    setLoading(true);
    setError("");
    api
      .getProjectDetail(projectId)
      .then((res) => {
        if (active) setProject(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load final review.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [projectId]);

  if (!projectId) {
    return (
      <EmptyState
        icon={FileCheck2}
        title="No project selected"
        description="Complete scoping stages for a project to view its final review and export."
        action={
          <Link to="/app/projects/new" className="btn btn-primary">
            Create Project
          </Link>
        }
      />
    );
  }

  if (loading) return <div className="card">Loading final review &amp; export...</div>;
  if (error && !project) return <div className="alert alert-error">{error}</div>;
  if (!project) return null;

  const confirmedReqs = project.requirements.filter(
    (r) => r.status === "confirmed" || r.status === "client_selected"
  );
  const inferredReqs = project.requirements.filter((r) => r.status === "inferred");
  const uncertainReqs = project.requirements.filter((r) =>
    ["missing", "ambiguous", "conflicting", "unresolved"].includes(r.status)
  );
  const suggestedReqs = project.requirements.filter((r) => r.status === "suggested");
  const unresolvedQuestions = project.clarifications.filter(
    (q) => !["answered", "approved", "not_applicable"].includes(q.status)
  );

  const activeDeliverables = project.deliverables.filter(
    (d) => (d.approval_status || "proposed") !== "rejected"
  );
  const approvedDeliverables = activeDeliverables.filter(
    (d) =>
      ["approved", "implemented", "verified"].includes(d.approval_status || "") ||
      (!d.approval_status && d.is_confirmed)
  );
  const unapprovedDeliverablesCount = activeDeliverables.length - approvedDeliverables.length;

  const hasUnresolvedItems =
    inferredReqs.length > 0 ||
    uncertainReqs.length > 0 ||
    unresolvedQuestions.length > 0 ||
    suggestedReqs.length > 0 ||
    unapprovedDeliverablesCount > 0;
  const isFullyApproved =
    confirmedReqs.length > 0 &&
    !hasUnresolvedItems &&
    approvedDeliverables.length > 0 &&
    project.deliverables_confirmed &&
    project.brief_reviewed;

  const brief = project.brief;
  const briefSections = brief
    ? [
        { title: "1. Project Overview & Objectives", content: brief.executive_summary },
        { title: "2. Stakeholders & Domain Context", content: brief.project_context },
        { title: "3. Scope, Functional & Non-Functional Requirements & Dependencies", content: brief.confirmed_scope },
        { title: "4. Unresolved Questions & Outstanding Decisions", content: brief.open_questions_summary },
        { title: "5. Assumptions, Risks, Conflicts & Unapproved Suggestions", content: brief.risks_and_conflicts },
        { title: "6. Deliverables & Acceptance Criteria", content: brief.deliverables_summary },
        { title: "7. Timeline & Budget Information", content: brief.timeline_and_budget },
        { title: "8. Recommended Next Steps", content: brief.next_steps },
      ]
    : [];

  const briefRevisions = brief?.revisions || [];
  const latestDiffSections: Array<{ title: string; prev: string; next: string }> = [];
  if (briefRevisions.length >= 2) {
    const latestSnap = briefRevisions[0]?.sections_snapshot || {};
    const prevSnap = briefRevisions[1]?.sections_snapshot || {};
    const labels: Array<[string, string]> = [
      ["executive_summary", "Project Overview & Objectives"],
      ["project_context", "Stakeholders & Domain Context"],
      ["confirmed_scope", "Confirmed Scope & Dependencies"],
      ["open_questions_summary", "Unresolved Questions"],
      ["risks_and_conflicts", "Assumptions, Risks & Conflicts"],
      ["deliverables_summary", "Deliverables & Acceptance Criteria"],
      ["timeline_and_budget", "Timeline & Budget"],
      ["next_steps", "Recommended Next Steps"],
    ];
    for (const [k, label] of labels) {
      const a = String(prevSnap[k] || "").trim();
      const b = String(latestSnap[k] || "").trim();
      if (a !== b) {
        latestDiffSections.push({ title: label, prev: a || "(empty)", next: b || "(empty)" });
      }
    }
  }

  const handleCopy = async () => {
    const markdown = [
      `# ${project.title} — ClarityFlow Final Project Brief`,
      `Domain: ${project.domain} | Posture: ${
        isFullyApproved ? "Scoped & Approved" : "Conditional (Unresolved Items Remain)"
      }`,
      `Scope Certainty: ${project.certainty_score}% | Completeness: ${project.requirement_completeness}% | Clarification Status: ${project.clarification_progress}%`,
      "",
      ...briefSections.map((s) => `## ${s.title}\n${s.content}\n`),
    ].join("\n");

    try {
      await navigator.clipboard.writeText(markdown);
      setMessage("Complete Project Brief copied to clipboard.");
    } catch {
      setError("Clipboard access denied by browser.");
    }
  };

  const handlePdfExport = async () => {
    setError("");
    setExporting(true);
    try {
      const safeName = project.title.replace(/[^a-zA-Z0-9_-]+/g, "_") || "ClarityFlow";
      await api.downloadBriefPdf(project.id, `${safeName}_Brief.pdf`);
      setMessage("PDF Project Brief exported and downloaded.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to export PDF.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t("reviewPageTitle")}</h1>
          <p className="page-subtitle">
            {project.title} · Brief v{brief?.version ?? 1} · {translateDomain(project.domain)}
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="btn btn-secondary" onClick={() => void handleCopy()}>
            <Copy size={15} />
            <span>Copy Brief</span>
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={exporting}
            onClick={() => void handlePdfExport()}
          >
            <FileDown size={15} />
            <span>{exporting ? t("briefBtnGeneratingPdf") : t("briefBtnDownloadPdf")}</span>
          </button>
        </div>
      </div>

      <GuidedWorkflow
        currentStage={7}
        project={project}
        customNeedsReview={
          isFullyApproved
            ? "All requirements are confirmed and open questions resolved. Download your formatted PDF brief above."
            : "Unresolved questions or unapproved suggestions remain flagged below and preserved in your PDF export."
        }
      />

      {error && <div className="alert alert-error">{error}</div>}
      {message && <div className="alert alert-success">{message}</div>}

      {/* Honest Readiness / Approval Posture Banner */}
      {isFullyApproved ? (
        <div className="alert alert-success" style={{ alignItems: "center" }}>
          <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
          <div>
            <strong>Scoped &amp; Client-Approved:</strong> All requirements are confirmed, all
            clarification questions are answered, and deliverables have been reviewed.
          </div>
        </div>
      ) : (
        <div className="alert alert-warning" style={{ alignItems: "flex-start" }}>
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>DRAFT // NOT APPROVED — Conditional Scope:</strong>{" "}
            {inferredReqs.length} inferred assumption(s),{" "}
            {uncertainReqs.length} gap/conflict item(s), {unresolvedQuestions.length}{" "}
            unanswered/deferred question(s), {suggestedReqs.length} unapproved AI suggestion(s), and{" "}
            {unapprovedDeliverablesCount} unapproved deliverable(s) remain open. Exported PDFs include a
            DRAFT / NOT APPROVED posture banner until finalized.
          </div>
        </div>
      )}

      <div className="card card-compact" style={{ marginBottom: 20 }}>
        <IntelligenceScorePanel
          extractionConfidence={project.extraction_confidence}
          requirementCompleteness={project.requirement_completeness}
          conflictSeverity={project.conflict_severity}
          conflictCount={project.conflict_count}
          riskCount={project.risk_count}
          riskSeverity={project.risk_severity}
          clarificationProgress={project.clarification_progress}
          deliverableApprovalProgress={project.deliverable_approval_progress}
          certaintyScore={project.certainty_score}
          certaintyExplanation={project.certainty_explanation}
          metricsBreakdown={project.metrics_breakdown}
          pendingQuestionsCount={project.pending_questions_count}
          deferredQuestionsCount={project.deferred_questions_count}
          answeredQuestionsCount={
            project.clarifications.filter((q) => q.status === "answered").length
          }
        />
      </div>

      {/* Confirmed vs Uncertainties vs Unapproved Suggestions */}
      <div className="two-col-grid" style={{ marginBottom: 20 }}>
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">
              Confirmed &amp; Client-Selected Requirements ({confirmedReqs.length})
            </h2>
          </div>
          {confirmedReqs.length === 0 ? (
            <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--text-muted)" }}>
              No requirements have been confirmed by the client yet.
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {confirmedReqs.map((r) => (
                <div
                  key={r.id}
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    background: "var(--bg-page)",
                    border: "1px solid var(--border-subtle)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
                    <span className="mono" style={{ fontSize: "0.75rem", fontWeight: 700 }}>
                      {r.code}
                    </span>
                    <RequirementStatusBadge status={r.status} />
                    <PriorityBadge priority={r.priority} />
                  </div>
                  <div style={{ fontWeight: 600, fontSize: "0.9rem" }}>{r.title}</div>
                  <div style={{ fontSize: "0.83rem", color: "var(--text-secondary)", marginTop: 2 }}>
                    {r.description}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">
                Outstanding Uncertainties ({uncertainReqs.length})
              </h2>
            </div>
            {uncertainReqs.length === 0 ? (
              <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--text-muted)" }}>
                No missing, ambiguous, conflicting, or unresolved requirements remain.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {uncertainReqs.map((r) => (
                  <div
                    key={r.id}
                    style={{
                      padding: 10,
                      borderRadius: 8,
                      background: "var(--warning-soft)",
                      border: "1px solid var(--warning)",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                      <span className="mono" style={{ fontSize: "0.75rem", fontWeight: 700 }}>
                        {r.code}
                      </span>
                      <RequirementStatusBadge status={r.status} />
                    </div>
                    <div style={{ fontWeight: 600, fontSize: "0.88rem" }}>{r.title}</div>
                    <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)", marginTop: 2 }}>
                      {r.rationale || r.description}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <HelpCircle size={16} />
                <span>Unresolved / Deferred Questions ({unresolvedQuestions.length})</span>
              </h2>
            </div>
            {unresolvedQuestions.length === 0 ? (
              <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--text-muted)" }}>
                All clarification questions have been answered.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {unresolvedQuestions.map((q) => (
                  <div
                    key={q.id}
                    style={{
                      padding: 10,
                      borderRadius: 8,
                      background: "var(--bg-page)",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 3 }}>
                      <PriorityBadge priority={q.priority} />
                      <span className="badge badge-unresolved">
                        {q.status === "pending" ? "Pending" : "Deferred (Unresolved)"}
                      </span>
                    </div>
                    <div style={{ fontSize: "0.86rem", fontWeight: 600 }}>{q.question_text}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Sparkles size={16} color="#5B21B6" />
                <span>Unapproved System Suggestions ({suggestedReqs.length})</span>
              </h2>
            </div>
            {suggestedReqs.length === 0 ? (
              <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--text-muted)" }}>
                No unapproved system suggestions pending.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {suggestedReqs.map((r) => (
                  <div
                    key={r.id}
                    style={{
                      padding: 10,
                      borderRadius: 8,
                      background: "#F5F3FF",
                      border: "1px dashed #DDD6FE",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                      <span className="mono" style={{ fontSize: "0.75rem", fontWeight: 700 }}>
                        {r.code}
                      </span>
                      <RequirementStatusBadge status="suggested" />
                    </div>
                    <div style={{ fontWeight: 600, fontSize: "0.88rem" }}>{r.title}</div>
                    <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)", marginTop: 2 }}>
                      Not client-confirmed: {r.description}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Complete 8-Section Project Brief Preview */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Complete Project Brief Preview (v{brief?.version ?? 1})</h2>
          <Link to={`/app/projects/${project.id}/brief`} className="btn btn-secondary btn-sm">
            Edit Brief Sections
          </Link>
        </div>

        <div style={{ display: "grid", gap: 16 }}>
          {briefSections.map((sec) => (
            <div
              key={sec.title}
              style={{
                paddingBottom: 14,
                borderBottom: "1px solid var(--border-subtle)",
              }}
            >
              <h3 style={{ margin: "0 0 6px", fontSize: "0.95rem", fontWeight: 700, color: "var(--accent)" }}>
                {sec.title}
              </h3>
              <p
                style={{
                  margin: 0,
                  fontSize: "0.9rem",
                  color: "var(--text-primary)",
                  whiteSpace: "pre-line",
                  lineHeight: 1.6,
                }}
              >
                {sec.content || "Not specified."}
              </p>
            </div>
          ))}
        </div>
      </div>
      {/* Version History & Traceable Changes */}
      <div className="card" style={{ marginTop: 20 }}>
        <div className="card-header">
          <h2 className="card-title">
            Version History &amp; What Changed ({briefRevisions.length} brief revision{briefRevisions.length === 1 ? "" : "s"}, {project.requests.length} request version{project.requests.length === 1 ? "" : "s"})
          </h2>
          <Link to={`/app/projects/${project.id}/history`} className="btn btn-secondary btn-sm">
            Full Audit Log
          </Link>
        </div>

        {latestDiffSections.length > 0 && (
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: "0.84rem", fontWeight: 700, marginBottom: 8 }}>
              Changes between v{briefRevisions[1].version} and v{briefRevisions[0].version}:
            </div>
            <div style={{ display: "grid", gap: 8 }}>
              {latestDiffSections.map((diff) => (
                <div
                  key={diff.title}
                  style={{
                    padding: "10px 12px",
                    borderRadius: 6,
                    background: "var(--bg-page)",
                    border: "1px solid var(--border-subtle)",
                    fontSize: "0.82rem",
                  }}
                >
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>{diff.title}</div>
                  <div style={{ color: "var(--text-muted)" }}>
                    Updated cleanly in v{briefRevisions[0].version} ({briefRevisions[0].change_summary}).
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {briefRevisions.length > 0 && (
          <div style={{ display: "grid", gap: 8 }}>
            {briefRevisions.map((rev) => (
              <div
                key={rev.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 8,
                  padding: "8px 10px",
                  borderRadius: 6,
                  background: "var(--bg-page)",
                  border: "1px solid var(--border-subtle)",
                  fontSize: "0.82rem",
                }}
              >
                <div>
                  <span className="badge badge-neutral mono" style={{ marginRight: 8 }}>
                    v{rev.version}
                  </span>
                  <strong>{rev.changed_by_name}</strong> — {rev.change_summary}
                </div>
                <span className="mono" style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                  {new Date(rev.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
