import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Edit3,
  FileText,
  HelpCircle,
  MessageSquareMore,
  Shield,
  Sparkles,
  Users,
  Workflow,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { IntelligenceScorePanel } from "../../components/CertaintyMeter";
import { EmptyState } from "../../components/EmptyState";
import { GuidedWorkflow } from "../../components/GuidedWorkflow";
import { PriorityBadge } from "../../components/StatusBadge";
import { useI18n } from "../../context/LanguageContext";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { ClarificationMode, ClarificationQuestion, ProjectDetail, QuestionStatus } from "../../types";

type DecisionTopic = "People" | "Daily work" | "Money" | "Safety and privacy" | "Timeline";

function classifyTopic(q: ClarificationQuestion): DecisionTopic {
  const cat = `${q.category || ""} ${q.slot_name || ""} ${q.question_text || ""}`.toLowerCase();
  if (/(user|role|auth|login|staff|admin|student|doctor|patient|owner|who )/.test(cat)) return "People";
  if (/(pay|budget|price|cost|billing|invoice|money|refund|stripe|upi|cash)/.test(cat)) return "Money";
  if (/(security|privacy|hipaa|gdpr|pci|safety|compliance|audit|consent|emergency)/.test(cat)) return "Safety and privacy";
  if (/(timeline|deadline|launch|schedule|week|month|deployment|date)/.test(cat)) return "Timeline";
  return "Daily work";
}

function getOptionMeta(opt: string, topic: DecisionTopic): { icon: React.ReactNode; example: string } {
  const low = opt.toLowerCase();
  if (/(card|stripe|upi|pay|gateway|billing|invoice|budget|net-30)/.test(low)) {
    return { icon: <CreditCard size={16} />, example: "e.g., Digital checkout & automated payment receipt" };
  }
  if (/(admin|staff|doctor|student|teacher|customer|buyer|role|user|permission)/.test(low)) {
    return { icon: <Users size={16} />, example: "e.g., Separate sign-in & permissions per user role" };
  }
  if (/(privacy|hipaa|gdpr|encrypt|backup|consent|audit|password|sso)/.test(low)) {
    return { icon: <Shield size={16} />, example: "e.g., Protects sensitive records & access logs" };
  }
  if (/(week|month|phase|launch|schedule|daily|shift)/.test(low)) {
    return { icon: <Clock size={16} />, example: "e.g., Sets milestone target dates for phase 1" };
  }
  if (topic === "People") return { icon: <Users size={16} />, example: "e.g., Defines who uses this workflow" };
  if (topic === "Money") return { icon: <CreditCard size={16} />, example: "e.g., Clarifies payment & billing rules" };
  if (topic === "Safety and privacy") return { icon: <Shield size={16} />, example: "e.g., Sets security & compliance guardrails" };
  if (topic === "Timeline") return { icon: <Clock size={16} />, example: "e.g., Guides delivery pacing & milestones" };
  return { icon: <Workflow size={16} />, example: "e.g., Shapes the everyday screen workflow" };
}

const QUESTION_STATUS_LABEL: Record<string, { label: string; badgeClass: string }> = {
  answered: { label: "Answered", badgeClass: "badge-client_selected" },
  approved: { label: "Approved", badgeClass: "badge-confirmed" },
  rejected: { label: "Rejected", badgeClass: "badge-conflicting" },
  deferred: { label: "Open (Not sure yet)", badgeClass: "badge-unresolved" },
  unresolved: { label: "Unresolved", badgeClass: "badge-unresolved" },
  not_applicable: { label: "Not Applicable", badgeClass: "badge-neutral" },
  cancelled: { label: "Cancelled", badgeClass: "badge-neutral" },
  dismissed: { label: "Open (Not sure yet)", badgeClass: "badge-unresolved" },
};

export function ClarificationCentrePage() {
  const { projectId: routeId } = useParams();
  const { t } = useI18n();
  const { activeProjectId, projects, refreshWorkspace, syncProjectSummary, technicalView } = useProjectWorkspace();
  const projectId = routeId || activeProjectId || projects[0]?.id || "";

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [customAnswers, setCustomAnswers] = useState<Record<string, string>>({});
  const [revisitingIds, setRevisitingIds] = useState<Record<string, boolean>>({});
  const [submittingIds, setSubmittingIds] = useState<Record<string, boolean>>({});
  const [deferringAll, setDeferringAll] = useState(false);
  const [batchSubmitting, setBatchSubmitting] = useState(false);
  const [switchingMode, setSwitchingMode] = useState(false);
  const [guidedIndex, setGuidedIndex] = useState<number>(() => {
    if (!projectId) return 0;
    const saved = localStorage.getItem(`clarityflow_qpos_${projectId}`);
    return saved ? Math.max(0, parseInt(saved, 10) || 0) : 0;
  });
  const [setCompleteBanner, setSetCompleteBanner] = useState<{ setNumber: number; addedCount: number } | null>(null);
  const [showCustomField, setShowCustomField] = useState<Record<string, boolean>>({});
  const [showAllInAutonomous, setShowAllInAutonomous] = useState(false);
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
        setProject(null);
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

  useEffect(() => {
    if (!projectId) return;
    localStorage.setItem(`clarityflow_qpos_${projectId}`, String(guidedIndex));
  }, [projectId, guidedIndex]);

  // Autosave typed draft choices/notes locally so refresh never loses typed input
  useEffect(() => {
    if (!projectId) return;
    try {
      const savedDraft = localStorage.getItem(`clarityflow_qdraft_${projectId}`);
      if (savedDraft) {
        const parsed = JSON.parse(savedDraft) as { options?: Record<string, string>; notes?: Record<string, string> };
        if (parsed.options) setSelectedOptions(parsed.options);
        if (parsed.notes) setCustomAnswers(parsed.notes);
      }
    } catch {
      // Ignore invalid JSON
    }
  }, [projectId]);

  useEffect(() => {
    if (!projectId) return;
    try {
      localStorage.setItem(
        `clarityflow_qdraft_${projectId}`,
        JSON.stringify({ options: selectedOptions, notes: customAnswers })
      );
    } catch {
      // Ignore storage quota issues
    }
  }, [projectId, selectedOptions, customAnswers]);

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

  const rawPending = project.clarifications.filter(
    (q) => q.status === "pending" && !revisitingIds[q.id]
  );
  const TOPIC_ORDER: DecisionTopic[] = ["People", "Daily work", "Money", "Safety and privacy", "Timeline"];
  const pending = [...rawPending].sort(
    (a, b) => TOPIC_ORDER.indexOf(classifyTopic(a)) - TOPIC_ORDER.indexOf(classifyTopic(b))
  );
  const answered = project.clarifications.filter((q) =>
    ["answered", "approved"].includes(q.status)
  );
  const deferred = project.clarifications.filter((q) =>
    ["deferred", "unresolved", "rejected", "dismissed", "cancelled", "not_applicable"].includes(q.status)
  );
  const unresolvedPendingCount = project.clarifications.filter(
    (q) => q.status === "pending"
  ).length;
  const totalSets = Math.max(1, Math.ceil(pending.length / 3));
  const currentSetIndex = Math.floor(
    (pending.length > 0 ? Math.min(guidedIndex, pending.length - 1) : 0) / 3
  );
  const estimatedMinutesLeft = Math.max(1, Math.ceil(pending.length * 0.5));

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
      const nextAnsweredTotal = answered.length + (mode === "answer" ? 1 : 0);
      if (mode === "answer" && nextAnsweredTotal > 0 && nextAnsweredTotal % 3 === 0) {
        setSetCompleteBanner({
          setNumber: Math.floor(nextAnsweredTotal / 3),
          addedCount: nextAnsweredTotal,
        });
      }
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
      setGuidedIndex((prev) => Math.max(0, Math.min(prev, Math.max(0, pending.length - 2))));

      setFeedback(
        mode === "defer"
          ? "Saved as open ('Not sure yet'). It stays visible in your brief as an open question."
          : mode === "rejected"
          ? "Decision marked Rejected and kept open for follow-up."
          : mode === "not_applicable"
          ? "Marked Not Applicable."
          : "Saved! Added this decision to your growing Project Brief."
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

  const handleModeChange = async (
    nextMode: ClarificationMode,
    preferPlainLanguage?: boolean
  ) => {
    setSwitchingMode(true);
    setError("");
    setFeedback("");
    try {
      const updatedSummary = await api.updateClarificationMode(project.id, {
        clarification_mode: nextMode,
        prefer_plain_language: preferPlainLanguage,
      });
      setProject((prev) =>
        prev
          ? {
              ...prev,
              clarification_mode: updatedSummary.clarification_mode,
              interaction_preferences: updatedSummary.interaction_preferences,
            }
          : prev
      );
      setGuidedIndex(0);
      setFeedback(
        nextMode === "guided"
          ? "Switched to Guided Mode: focusing on one conversational question at a time."
          : nextMode === "quick"
          ? "Switched to Quick Clarification Mode: answer multiple questions and submit in one batch."
          : "Switched to Autonomous Draft-First Mode: showing draft brief & essential blockers upfront."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to switch clarification mode.");
    } finally {
      setSwitchingMode(false);
    }
  };

  const handleBatchSubmit = async () => {
    const items = pending
      .map((q) => {
        const chosenOpt = selectedOptions[q.id] || null;
        const customText = (customAnswers[q.id] || "").trim();
        if (!chosenOpt && !customText) return null;
        return {
          question_id: q.id,
          selected_option: chosenOpt,
          answer_text: customText,
          status: "answered" as QuestionStatus,
          defer: false,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (items.length === 0 || batchSubmitting) return;
    setBatchSubmitting(true);
    setError("");
    setFeedback("");
    try {
      const updatedList = await api.batchAnswerClarifications(project.id, items);
      setProject((prev) =>
        prev ? { ...prev, clarifications: updatedList } : prev
      );
      setSelectedOptions((prev) => {
        const next = { ...prev };
        for (const it of items) delete next[it.question_id];
        return next;
      });
      setCustomAnswers((prev) => {
        const next = { ...prev };
        for (const it of items) delete next[it.question_id];
        return next;
      });
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
      setFeedback(`Saved ${items.length} clarification answer(s) in batch and updated scope.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Batch submission failed.");
    } finally {
      setBatchSubmitting(false);
    }
  };

  const activeMode: ClarificationMode = project.clarification_mode || "guided";
  const safeGuidedIndex = pending.length > 0 ? Math.min(guidedIndex, pending.length - 1) : 0;
  const readyBatchCount = pending.filter(
    (q) => Boolean(selectedOptions[q.id] || (customAnswers[q.id] || "").trim())
  ).length;
  const autonomousEssential = pending.filter(
    (q) => q.priority === "critical" || q.priority === "high"
  );
  const autonomousHiddenCount = Math.max(0, pending.length - autonomousEssential.length);
  const visibleAutonomousQuestions = showAllInAutonomous
    ? pending
    : autonomousEssential.length > 0
    ? autonomousEssential
    : pending.slice(0, 2);

  const handleDeferOptional = async () => {
    if (deferringAll) return;
    setError("");
    setFeedback("");
    setDeferringAll(true);
    try {
      const res = await api.bulkClarificationAction(project.id, {
        action: "defer_optional",
      });
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
      setFeedback(
        `${res.message} Deferred items stay tracked as open decisions and are never counted as answered.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to defer optional questions.");
    } finally {
      setDeferringAll(false);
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
    const topic = classifyTopic(q);
    const customOpen = Boolean(showCustomField[q.id] || custom.trim() || !q.options?.length);

    const topicLabelMap: Record<DecisionTopic, string> = {
      People: t("clarTopicPeople"),
      "Daily work": t("clarTopicDaily"),
      Money: t("clarTopicMoney"),
      "Safety and privacy": t("clarTopicSafety"),
      Timeline: t("clarTopicTimeline"),
    };
    const topicLabel = topicLabelMap[topic] || topic;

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
            <span className="badge badge-neutral">{topicLabel}</span>
            {(technicalView || project.my_role === "developer") && (
              <>
                <PriorityBadge priority={q.priority} />
                {q.slot_name && <span className="badge badge-client_selected mono">slot: {q.slot_name}</span>}
              </>
            )}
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

        <h3 style={{ margin: "0 0 8px", fontSize: "1.08rem", fontWeight: 700 }}>
          {q.question_text}
        </h3>
        {q.reason && (
          <p
            style={{
              margin: "0 0 14px",
              fontSize: "0.9rem",
              padding: "8px 12px",
              borderRadius: 8,
              background: "var(--accent-soft)",
              color: "var(--text-secondary)",
            }}
          >
            <strong>{t("clarWhyWeAsk")}</strong> {q.reason}
          </p>
        )}

        {q.options && q.options.length > 0 && (
          <div style={{ marginBottom: 14 }}>
            <div
              style={{
                fontSize: "0.8rem",
                fontWeight: 600,
                color: "var(--text-muted)",
                marginBottom: 8,
              }}
            >
              Suggested options (none pre-selected — pick one or choose Something else):
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {q.options.map((opt) => {
                const isSelected = chosen === opt;
                const meta = getOptionMeta(opt, topic);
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
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 10,
                      textAlign: "left",
                      minHeight: 48,
                      padding: "10px 14px",
                      borderRadius: 10,
                      border: isSelected
                        ? "2px solid var(--accent)"
                        : "1px solid var(--border-strong)",
                      background: isSelected ? "var(--accent-soft)" : "var(--bg-surface)",
                      color: "var(--text-primary)",
                      fontWeight: isSelected ? 600 : 500,
                      fontSize: "0.95rem",
                      cursor: isBusy ? "not-allowed" : "pointer",
                    }}
                  >
                    <span style={{ color: "var(--accent)", marginTop: 2, flexShrink: 0 }}>{meta.icon}</span>
                    <span>
                      <span>{opt}</span>
                      <span
                        style={{
                          display: "block",
                          fontSize: "0.78rem",
                          fontWeight: 400,
                          color: "var(--text-muted)",
                          marginTop: 2,
                        }}
                      >
                        {meta.example}
                      </span>
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  setShowCustomField((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                }
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  textAlign: "left",
                  minHeight: 46,
                  padding: "10px 14px",
                  borderRadius: 10,
                  border: customOpen ? "2px solid var(--accent)" : "1px dashed var(--border-strong)",
                  background: "var(--bg-page)",
                  color: "var(--text-primary)",
                  fontWeight: 500,
                  fontSize: "0.92rem",
                  cursor: "pointer",
                }}
              >
                <Edit3 size={15} style={{ color: "var(--accent)" }} />
                <span>{t("clarSomethingElse")}</span>
              </button>
            </div>
          </div>
        )}

        {customOpen && (
          <div className="field" style={{ marginBottom: 14 }}>
            <label htmlFor={`ans-${q.id}`}>Your custom answer or details</label>
            <textarea
              id={`ans-${q.id}`}
              className="textarea"
              rows={2}
              disabled={isBusy}
              placeholder="Write your decision or notes in plain words (autosaved automatically)..."
              value={custom}
              onChange={(e) =>
                setCustomAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
              }
            />
          </div>
        )}

        <div style={{ display: "flex", gap: 8, justifyContent: "space-between", flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ display: "flex", gap: 8 }}>
            {activeMode === "guided" && !isRevisiting && safeGuidedIndex > 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={isBusy}
                onClick={() => setGuidedIndex((i) => Math.max(0, i - 1))}
              >
                <ChevronLeft size={14} />
                <span>{t("wfBack")}</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={isBusy}
              onClick={() => void handleAnswer(q, "defer")}
              title="Keep this listed as open in your Project Brief without blocking progress"
            >
              {isBusy ? "..." : t("clarNotSureYet")}
            </button>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={isBusy || (!chosen && !custom.trim())}
            onClick={() => void handleAnswer(q, "answer")}
          >
            <span>{isBusy ? "..." : isRevisiting ? t("clarSaveUpdated") : t("clarNextSave")}</span>
            <ChevronRight size={14} />
          </button>
        </div>
      </div>
    );
  };

  const essentialPending = pending.filter((q) => q.priority === "critical");
  const optionalPendingCount = pending.length - essentialPending.length;
  const firstEssentialText = essentialPending[0]?.question_text || "";

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t("clarifPageTitle")}</h1>
          <p className="page-subtitle">
            {project.title} — Essential decisions prevent premature brief sign-off; optional decisions
            can be deferred without blocking while remaining transparently unresolved.
          </p>
        </div>

        {unresolvedPendingCount > 0 && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {optionalPendingCount > 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={deferringAll}
                onClick={() => void handleDeferOptional()}
              >
                <Clock size={14} />
                <span>Defer Optional ({optionalPendingCount})</span>
              </button>
            )}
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
                  : `Defer All Pending (${unresolvedPendingCount})`}
              </span>
            </button>
          </div>
        )}
      </div>

      <GuidedWorkflow
        currentStage={4}
        project={project}
        continueDisabled={essentialPending.length > 0}
        continueDisabledReason={
          essentialPending.length > 0
            ? `${essentialPending.length} essential planning question(s) required (answer or Mark as Pending): "${firstEssentialText.slice(0, 75)}${firstEssentialText.length > 75 ? "..." : ""}"`
            : undefined
        }
        continueLabel="Generate Project Brief"
        customNeedsReview={
          essentialPending.length > 0
            ? `${essentialPending.length} essential question(s) need an answer or explicit Pending mark; ${optionalPendingCount} optional question(s) can be skipped.`
            : pending.length > 0
            ? `All essential questions addressed. ${pending.length} optional question(s) can remain Pending without blocking your brief.`
            : `${answered.length} answered and ${deferred.length} marked Pending in the brief.`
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
            {t("clarAnsweredLabel")}
          </span>
          <span className="mono badge badge-confirmed">{answered.length}</span>
        </div>
        <div
          className="card card-compact"
          style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: "0.875rem", fontWeight: 600 }}>
            <HelpCircle size={16} color="#B45309" />
            {t("clarUnansweredLabel")}
          </span>
          <span className="mono badge badge-missing">{unresolvedPendingCount}</span>
        </div>
        <div
          className="card card-compact"
          style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: "0.875rem", fontWeight: 600 }}>
            <Clock size={16} color="#475569" />
            {t("clarDeferredLabel")}
          </span>
          <span className="mono badge badge-unresolved">{deferred.length}</span>
        </div>
      </div>

      {(technicalView || project.my_role === "developer") && (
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
      )}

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
        {t("clarUnansweredHeading")} ({pending.length})
      </h2>

      {/* Simple View Switcher */}
      <div className="card card-compact" style={{ marginBottom: 16, background: "var(--bg-subtle)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div>
            <div style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--text-primary)" }}>
              {essentialPending.length > 0
                ? `${essentialPending.length} Essential question(s) for planning · ${optionalPendingCount} Optional`
                : `No essential blockers remain (${optionalPendingCount} optional open)`}
            </div>
            <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>
              Unanswered questions are never converted into confirmed scope—they remain tracked as open decisions.
            </div>
          </div>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              className={`btn btn-sm ${activeMode === "guided" ? "btn-primary" : "btn-secondary"}`}
              disabled={switchingMode}
              onClick={() => void handleModeChange("guided")}
            >
              <HelpCircle size={13} />
              <span>{t("clarModeOneByOne")}</span>
            </button>
            <button
              type="button"
              className={`btn btn-sm ${activeMode === "quick" ? "btn-primary" : "btn-secondary"}`}
              disabled={switchingMode}
              onClick={() => void handleModeChange("quick")}
            >
              <Zap size={13} />
              <span>{t("clarModeBatch")}</span>
            </button>
            <button
              type="button"
              className={`btn btn-sm ${activeMode === "autonomous" ? "btn-primary" : "btn-secondary"}`}
              disabled={switchingMode}
              onClick={() => void handleModeChange("autonomous")}
            >
              <Sparkles size={13} />
              <span>{t("clarModeEssential")}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Autonomous Draft-First Preview Banner */}
      {activeMode === "autonomous" && project.brief && (
        <div className="card card-compact" style={{ marginBottom: 16, borderLeft: "4px solid var(--accent)", background: "var(--accent-soft)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 6 }}>
            <strong style={{ fontSize: "0.92rem", color: "var(--text-primary)" }}>
              Draft-First Scope &amp; Alternatives Summary (Auto-Prepared)
            </strong>
            <span className="badge badge-suggested">
              Non-blocking decisions remain Unresolved until confirmed
            </span>
          </div>
          <p style={{ margin: "0 0 8px", fontSize: "0.84rem", color: "var(--text-secondary)" }}>
            {project.brief.executive_summary}
          </p>
          {project.alternatives && project.alternatives.length > 0 && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {project.alternatives.map((alt) => (
                <span key={alt.id} className={`badge ${alt.selected ? "badge-client_selected" : "badge-neutral"}`}>
                  {alt.title}
                </span>
              ))}
              <Link to={`/app/projects/${project.id}/analysis`} className="btn btn-secondary btn-sm">
                Compare Alternatives &amp; Wireframes
              </Link>
            </div>
          )}
        </div>
      )}

      {/* Topic Set Summary & Growing Brief Split Layout */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 18,
          alignItems: "flex-start",
          marginBottom: 28,
        }}
      >
        <div style={{ flex: "999 1 480px", minWidth: 0 }}>
          {setCompleteBanner && pending.length > 0 && (
            <div
              className="card card-compact"
              style={{
                marginBottom: 14,
                background: "var(--accent-soft)",
                borderLeft: "4px solid var(--accent)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 10,
              }}
            >
              <div>
                <strong>
                  Topic Set {setCompleteBanner.setNumber} completed — {setCompleteBanner.addedCount} decisions now in your brief!
                </strong>
                <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                  Continue with the next set or save and pick up right where you left off later.
                </div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setSetCompleteBanner(null)}
                >
                  Continue
                </button>
                <Link to={`/app/projects/${project.id}/brief`} className="btn btn-secondary btn-sm">
                  Save &amp; View Brief
                </Link>
              </div>
            </div>
          )}

      {pending.length === 0 ? (
        <div className="card" style={{ marginBottom: 24 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, color: "#047857" }}>
            <CheckCircle2 size={20} />
            <strong>
              No pending questions remain ({answered.length} answered, {deferred.length} open / Not sure yet).
            </strong>
          </div>
          {deferred.length > 0 && (
            <p style={{ margin: "8px 0 0", fontSize: "0.875rem", color: "var(--text-secondary)" }}>
              Open (&ldquo;Not sure yet&rdquo;) items remain transparently listed in your brief until answered.
            </p>
          )}
        </div>
      ) : activeMode === "guided" ? (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
            <span className="badge badge-client_selected">
              {t("clarSetWord")} {currentSetIndex + 1} {t("ofWord")} {totalSets} · {t("clarQuestionWord")} {safeGuidedIndex + 1} {t("ofWord")} {pending.length} · ~{estimatedMinutesLeft} {t("clarMinLeft")}
            </span>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={safeGuidedIndex === 0}
                onClick={() => setGuidedIndex((i) => Math.max(0, i - 1))}
              >
                <ChevronLeft size={14} />
                <span>{t("wfBack")}</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={safeGuidedIndex >= pending.length - 1}
                onClick={() => setGuidedIndex((i) => Math.min(pending.length - 1, i + 1))}
              >
                <span>{t("clarSkipForward")}</span>
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
          {renderQuestionEditor(pending[safeGuidedIndex], false)}
        </div>
      ) : activeMode === "quick" ? (
        <div>
          <div className="card card-compact" style={{ marginBottom: 12, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <span style={{ fontSize: "0.86rem", color: "var(--text-secondary)" }}>
              Set {currentSetIndex + 1} of {totalSets} · Select options or notes below and submit in one batch.
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={batchSubmitting || readyBatchCount === 0}
              onClick={() => void handleBatchSubmit()}
            >
              <Zap size={14} />
              <span>
                {batchSubmitting
                  ? "Saving Batch..."
                  : `Submit All Selected Answers (${readyBatchCount})`}
              </span>
            </button>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {pending.map((q) => renderQuestionEditor(q, false))}
          </div>
        </div>
      ) : (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
            <span style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>
              Showing <strong>{visibleAutonomousQuestions.length}</strong> essential decision(s).{" "}
              {autonomousHiddenCount > 0 && !showAllInAutonomous && (
                <span>{autonomousHiddenCount} lower-priority item(s) kept as optional.</span>
              )}
            </span>
            {autonomousHiddenCount > 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowAllInAutonomous((v) => !v)}
              >
                {showAllInAutonomous
                  ? "Show Essential Blockers Only"
                  : `Show All ${pending.length} Questions`}
              </button>
            )}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {visibleAutonomousQuestions.map((q) => renderQuestionEditor(q, false))}
          </div>
        </div>
      )}
        </div>

        {/* Live Growing Brief Side Panel */}
        <aside className="card card-compact" style={{ flex: "1 1 280px", width: "100%", background: "var(--accent-soft)", border: "1px solid var(--border-subtle)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <FileText size={16} style={{ color: "var(--accent)" }} />
            <h3 style={{ margin: 0, fontSize: "0.98rem", fontWeight: 700 }}>
              {t("clarGrowingTitle")}
            </h3>
          </div>
          <p style={{ margin: "0 0 10px", fontSize: "0.8rem", color: "var(--text-secondary)" }}>
            {t("clarGrowingDesc")} ({project.confirmed_count} {t("statusConfirmed")}, {answered.length} {t("clarAnsweredLabel")}, {deferred.length} {t("clarDeferredLabel")}).
          </p>
          {answered.length === 0 ? (
            <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", fontStyle: "italic" }}>
              Answer your first question to watch confirmed decisions appear here live.
            </div>
          ) : (
            <div style={{ display: "grid", gap: 8, maxHeight: 360, overflowY: "auto" }}>
              {answered.slice(0, 8).map((q) => (
                <div
                  key={q.id}
                  style={{
                    padding: "8px 10px",
                    borderRadius: 8,
                    background: "var(--bg-surface)",
                    border: "1px solid var(--border-subtle)",
                    fontSize: "0.8rem",
                  }}
                >
                  <div style={{ fontWeight: 600, color: "var(--text-primary)", marginBottom: 2 }}>
                    {classifyTopic(q)} · {q.question_text.slice(0, 68)}
                    {q.question_text.length > 68 ? "..." : ""}
                  </div>
                  <div style={{ color: "var(--accent)", fontWeight: 600 }}>
                    {q.selected_option || q.answer_text}
                  </div>
                </div>
              ))}
            </div>
          )}
          <Link
            to={`/app/projects/${project.id}/brief`}
            className="btn btn-secondary btn-sm"
            style={{ marginTop: 12, width: "100%", justifyContent: "center" }}
          >
            {t("clarPreviewBrief")}
          </Link>
        </aside>
      </div>

      {(answered.length > 0 || deferred.length > 0) && (
        <div>
          <h2 style={{ fontSize: "1.05rem", fontWeight: 700, marginBottom: 12 }}>
            {t("clarRecordedTitle")} ({answered.length + deferred.length})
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
                        <span>{t("clarRevisit")}</span>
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

      <div
        className="card card-compact"
        style={{
          marginTop: 22,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 10,
        }}
      >
        <Link to={`/app/projects/${project.id}/analysis`} className="btn btn-secondary">
          <ChevronLeft size={16} />
          <span>{t("wfBack")}: {t("step3Short")}</span>
        </Link>
        <Link to={`/app/projects/${project.id}/brief`} className="btn btn-primary">
          <span>{t("wfContinue")}: {t("step6Short")}</span>
          <ChevronRight size={16} />
        </Link>
      </div>
    </div>
  );
}
