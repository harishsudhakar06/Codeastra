import { CheckCircle2, Clock, Edit3, HelpCircle, MessageSquareMore } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { IntelligenceScorePanel } from "../../components/CertaintyMeter";
import { EmptyState } from "../../components/EmptyState";
import { GuidedWorkflow } from "../../components/GuidedWorkflow";
import { PriorityBadge } from "../../components/StatusBadge";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { ClarificationQuestion, ProjectDetail, QuestionStatus } from "../../types";

const QUESTION_STATUS_LABEL: Record<string, { label: string; badgeClass: string }> = {
  answered: { label: "Answered", badgeClass: "badge-client_selected" },
  approved: { label: "Approved", badgeClass: "badge-confirmed" },
  rejected: { label: "Rejected", badgeClass: "badge-conflicting" },
  deferred: { label: "Deferred (Unresolved)", badgeClass: "badge-unresolved" },
  unresolved: { label: "Unresolved", badgeClass: "badge-unresolved" },
  not_applicable: { label: "Not Applicable", badgeClass: "badge-neutral" },
  dismissed: { label: "Dismissed (Unresolved)", badgeClass: "badge-unresolved" },
};

export function ClarificationCentrePage() {
  const { projectId: routeId } = useParams();
  const { activeProjectId, projects, refreshWorkspace, syncProjectSummary } = useProjectWorkspace();
  const projectId = routeId || activeProjectId || projects[0]?.id || "";

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [customAnswers, setCustomAnswers] = useState<Record<string, string>>({});
  const [revisitingIds, setRevisitingIds] = useState<Record<string, boolean>>({});
  const [submittingIds, setSubmittingIds] = useState<Record<string, boolean>>({});
  const [deferringAll, setDeferringAll] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  const loadProject = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!projectId) {
        setLoading(false);
        return;
      }
      if (!options?.silent) {
        setLoading(true);
      }
      if (!options?.silent) {
        setError("");
      }
      try {
        const detail = await api.getProjectDetail(projectId);
        setProject(detail);
        syncProjectSummary(detail);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load clarification questions.");
      } finally {
        if (!options?.silent) {
          setLoading(false);
        }
      }
    },
    [projectId, syncProjectSummary]
  );

  useEffect(() => {
    void loadProject();
  }, [loadProject]);

  if (!projectId) {
    return (
      <EmptyState
        icon={MessageSquareMore}
        title="No project selected"
        description="Select or create a project to view adaptive clarification questions."
        action={
          <Link to="/app/projects/new" className="btn btn-primary">
            Create Project
          </Link>
        }
      />
    );
  }

  if (loading && !project) return <div className="card">Loading clarification resolution...</div>;
  if (error && !project) return <div className="alert alert-error">{error}</div>;
  if (!project) return null;

  const pending = project.clarifications.filter(
    (q) => q.status === "pending" && !revisitingIds[q.id]
  );
  const answered = project.clarifications.filter((q) =>
    ["answered", "approved"].includes(q.status)
  );
  const deferred = project.clarifications.filter((q) =>
    ["deferred", "unresolved", "rejected", "dismissed", "not_applicable"].includes(q.status)
  );
  const unresolvedPendingCount = project.clarifications.filter(
    (q) => q.status === "pending"
  ).length;

  const handleAnswer = async (
    q: ClarificationQuestion,
    mode: "answer" | "defer" | "approved" | "rejected" | "not_applicable" = "answer"
  ) => {
    if (submittingIds[q.id]) return;

    const chosenOpt = selectedOptions[q.id] ?? null;
    const answerNote = customAnswers[q.id] ?? "";
    const targetStatus: QuestionStatus =
      mode === "defer"
        ? "deferred"
        : mode === "approved"
        ? "approved"
        : mode === "rejected"
        ? "rejected"
        : mode === "not_applicable"
        ? "not_applicable"
        : "answered";

    setError("");
    setFeedback("");
    setSubmittingIds((prev) => ({ ...prev, [q.id]: true }));

    try {
      const updatedQuestion = await api.answerClarification(project.id, q.id, {
        selected_option: ["answer", "approved"].includes(mode) ? chosenOpt || null : null,
        answer_text: answerNote,
        status: targetStatus,
        defer: mode === "defer",
      });

      // Immediately update ONLY the relevant question in React state without unmounting or losing other inputs
      setProject((prev) =>
        prev
          ? {
              ...prev,
              clarifications: prev.clarifications.map((item) =>
                item.id === q.id ? updatedQuestion : item
              ),
            }
          : prev
      );

      // Clear draft inputs only for the successfully submitted question; preserve all other questions' inputs
      setSelectedOptions((prev) => {
        const next = { ...prev };
        delete next[q.id];
        return next;
      });
      setCustomAnswers((prev) => {
        const next = { ...prev };
        delete next[q.id];
        return next;
      });
      setRevisitingIds((prev) => {
        const next = { ...prev };
        delete next[q.id];
        return next;
      });

      // Silently reconcile server-calculated metrics & stage unlocks without tearing down DOM
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });

      setFeedback(
        mode === "defer"
          ? "Question explicitly marked as Deferred (Unresolved). It remains transparent as an open uncertainty."
          : mode === "rejected"
          ? "Clarification marked Rejected and preserved as unresolved scope."
          : mode === "not_applicable"
          ? "Question marked Not Applicable without changing active answers."
          : "Clarification saved to PostgreSQL! Scope & certainty indicators updated in place."
      );
    } catch (err) {
      // Preserve entered option/notes on failure so user input is never lost
      setError(
        err instanceof Error
          ? `${err.message} (Your entered answer was preserved.)`
          : "Failed to save clarification. Your entered answer was preserved."
      );
    } finally {
      setSubmittingIds((prev) => {
        const next = { ...prev };
        delete next[q.id];
        return next;
      });
    }
  };

  const handleDeferRemaining = async () => {
    if (deferringAll) return;
    setError("");
    setFeedback("");
    setDeferringAll(true);
    try {
      const updatedClarifications = await api.deferRemainingClarifications(project.id);
      setProject((prev) =>
        prev ? { ...prev, clarifications: updatedClarifications } : prev
      );
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
      setFeedback(
        "Remaining pending questions have been explicitly marked as Deferred (Unresolved). You can continue to Stage 5 while keeping those uncertainties visible."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to defer remaining questions.");
    } finally {
      setDeferringAll(false);
    }
  };

  const handleStartRevisit = (q: ClarificationQuestion) => {
    setSelectedOptions((prev) => ({
      ...prev,
      [q.id]: prev[q.id] ?? q.selected_option ?? "",
    }));
    setCustomAnswers((prev) => ({
      ...prev,
      [q.id]:
        prev[q.id] ??
        (q.answer_text && q.answer_text !== q.selected_option ? q.answer_text : ""),
    }));
    setRevisitingIds((prev) => ({ ...prev, [q.id]: true }));
  };

  const handleCancelRevisit = (qId: string) => {
    setRevisitingIds((prev) => {
      const next = { ...prev };
      delete next[qId];
      return next;
    });
  };

  const renderQuestionEditor = (q: ClarificationQuestion, isRevisiting = false) => {
    const chosen = selectedOptions[q.id] || "";
    const custom = customAnswers[q.id] || "";
    const isBusy = Boolean(submittingIds[q.id]);

    return (
      <div key={q.id} className="card">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            flexWrap: "wrap",
            marginBottom: 8,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <PriorityBadge priority={q.priority} />
            <span className="badge badge-neutral">{q.category.replace("_", " ")}</span>
            {isRevisiting && <span className="badge badge-client_selected">Updating Answer</span>}
          </div>
          {isRevisiting && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={isBusy}
              onClick={() => handleCancelRevisit(q.id)}
            >
              Cancel Edit
            </button>
          )}
        </div>

        <h3 style={{ margin: "0 0 6px", fontSize: "1.05rem", fontWeight: 600 }}>
          {q.question_text}
        </h3>
        {q.reason && (
          <p style={{ margin: "0 0 14px", fontSize: "0.875rem", color: "var(--text-secondary)" }}>
            <strong>Why this matters:</strong> {q.reason}
          </p>
        )}

        {q.options && q.options.length > 0 && (
          <div style={{ marginBottom: 14 }}>
            <div
              style={{
                fontSize: "0.78rem",
                fontWeight: 600,
                color: "var(--text-muted)",
                marginBottom: 8,
              }}
            >
              SELECT CLIENT CHOICE (OR WRITE CUSTOM ANSWER BELOW):
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {q.options.map((opt) => {
                const isSelected = chosen === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      setSelectedOptions((prev) => ({
                        ...prev,
                        [q.id]: isSelected ? "" : opt,
                      }))
                    }
                    style={{
                      textAlign: "left",
                      padding: "10px 12px",
                      borderRadius: 8,
                      border: isSelected
                        ? "2px solid var(--accent)"
                        : "1px solid var(--border-strong)",
                      background: isSelected ? "var(--accent-soft)" : "#FFFFFF",
                      color: "var(--text-primary)",
                      fontWeight: isSelected ? 600 : 400,
                      fontSize: "0.9rem",
                      cursor: isBusy ? "not-allowed" : "pointer",
                    }}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="field" style={{ marginBottom: 12 }}>
          <label htmlFor={`ans-${q.id}`}>Client Answer / Notes</label>
          <textarea
            id={`ans-${q.id}`}
            className="textarea"
            rows={2}
            disabled={isBusy}
            placeholder="Record the client's answer, constraints, or note why this is deferred..."
            value={custom}
            onChange={(e) =>
              setCustomAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
            }
          />
        </div>

        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={isBusy}
            onClick={() => void handleAnswer(q, "rejected")}
          >
            Reject
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={isBusy}
            onClick={() => void handleAnswer(q, "not_applicable")}
          >
            Not Applicable
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={isBusy}
            onClick={() => void handleAnswer(q, "defer")}
          >
            {isBusy ? "Saving..." : "Defer & Leave Unresolved"}
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={isBusy || (!chosen && !custom.trim())}
            onClick={() => void handleAnswer(q, "answer")}
          >
            {isBusy ? "Updating Scope..." : "Record Answer & Update Scope"}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Clarification Resolution</h1>
          <p className="page-subtitle">
            {project.title} — Answer client questions or explicitly record unresolved items as
            deferred without losing entered responses.
          </p>
        </div>

        {unresolvedPendingCount > 0 && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={deferringAll}
            onClick={() => void handleDeferRemaining()}
          >
            <Clock size={14} />
            <span>
              {deferringAll
                ? "Deferring..."
                : `Defer Remaining Questions (${unresolvedPendingCount})`}
            </span>
          </button>
        )}
      </div>

      <GuidedWorkflow
        currentStage={4}
        project={project}
        continueDisabled={unresolvedPendingCount > 0}
        continueDisabledReason={
          unresolvedPendingCount > 0
            ? `Answer or defer the ${unresolvedPendingCount} unanswered question(s) below to unlock Stage 5.`
            : undefined
        }
        continueLabel="Continue to Stage 5: Deliverables Review"
        customNeedsReview={
          unresolvedPendingCount > 0
            ? `${unresolvedPendingCount} unanswered question(s) remain. Record client answers or mark items as Deferred to proceed.`
            : `${answered.length} answered and ${deferred.length} explicitly deferred/unresolved. Ready for Deliverables Review.`
        }
      />

      {/* Clarification Status Counters */}
      <div className="three-col-grid" style={{ marginBottom: 16 }}>
        <div
          className="card card-compact"
          style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: "0.875rem", fontWeight: 600 }}>
            <CheckCircle2 size={16} color="#047857" />
            Answered / Approved
          </span>
          <span className="mono badge badge-confirmed">{answered.length}</span>
        </div>
        <div
          className="card card-compact"
          style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: "0.875rem", fontWeight: 600 }}>
            <HelpCircle size={16} color="#B45309" />
            Unanswered (Pending)
          </span>
          <span className="mono badge badge-missing">{unresolvedPendingCount}</span>
        </div>
        <div
          className="card card-compact"
          style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: "0.875rem", fontWeight: 600 }}>
            <Clock size={16} color="#475569" />
            Deferred / Unresolved
          </span>
          <span className="mono badge badge-unresolved">{deferred.length}</span>
        </div>
      </div>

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
          pendingQuestionsCount={unresolvedPendingCount}
          deferredQuestionsCount={deferred.length}
          answeredQuestionsCount={answered.length}
        />
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      {feedback && (
        <div className="alert alert-success" role="status">
          {feedback}
        </div>
      )}

      <h2 style={{ fontSize: "1.05rem", fontWeight: 700, marginBottom: 12 }}>
        Unanswered Questions ({pending.length})
      </h2>

      {pending.length === 0 ? (
        <div className="card" style={{ marginBottom: 24 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, color: "#047857" }}>
            <CheckCircle2 size={20} />
            <strong>
              No pending questions remain ({answered.length} answered, {deferred.length} explicitly
              deferred or unresolved).
            </strong>
          </div>
          {deferred.length > 0 && (
            <p style={{ margin: "8px 0 0", fontSize: "0.875rem", color: "var(--text-secondary)" }}>
              Deferred items remain flagged as unresolved uncertainties in your brief and final
              review until the client provides an answer.
            </p>
          )}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 16, marginBottom: 28 }}>
          {pending.map((q) => renderQuestionEditor(q, false))}
        </div>
      )}

      {(answered.length > 0 || deferred.length > 0) && (
        <div>
          <h2 style={{ fontSize: "1.05rem", fontWeight: 700, marginBottom: 12 }}>
            Recorded Decisions &amp; Deferred Items ({answered.length + deferred.length})
          </h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {[...answered, ...deferred].map((q) => {
              if (revisitingIds[q.id]) {
                return renderQuestionEditor(q, true);
              }
              const meta = QUESTION_STATUS_LABEL[q.status] || {
                label: q.status,
                badgeClass: "badge-unresolved",
              };
              return (
                <div key={q.id} className="card card-compact" style={{ background: "var(--bg-page)" }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: 10,
                      flexWrap: "wrap",
                      marginBottom: 4,
                    }}
                  >
                    <strong style={{ fontSize: "0.95rem", flex: 1, minWidth: 220 }}>
                      {q.question_text}
                    </strong>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span className={`badge ${meta.badgeClass}`}>{meta.label}</span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleStartRevisit(q)}
                        aria-label={`Revisit answer for ${q.question_text}`}
                      >
                        <Edit3 size={13} />
                        <span>Revisit</span>
                      </button>
                    </div>
                  </div>
                  {q.selected_option && (
                    <div style={{ fontSize: "0.85rem", color: "#1E40AF", fontWeight: 500 }}>
                      Client Selected: {q.selected_option}
                    </div>
                  )}
                  {q.answer_text && q.answer_text !== q.selected_option && (
                    <div style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginTop: 2 }}>
                      Note: {q.answer_text}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
