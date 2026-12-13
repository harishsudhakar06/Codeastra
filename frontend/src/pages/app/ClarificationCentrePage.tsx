import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  CreditCard,
  Edit3,
  FileText,
  HelpCircle,
  Link2,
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
import { ExpertRecommendationCard } from "../../components/ExpertRecommendationCard";
import { GuidedWorkflow } from "../../components/GuidedWorkflow";
import { useI18n } from "../../context/LanguageContext";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { ClarificationMode, ClarificationQuestion, ProjectDetail, QuestionStatus } from "../../types";

type DecisionCategory =
  | "Users and Roles"
  | "Security and Privacy"
  | "Functional Requirements"
  | "Payments and Billing"
  | "Integrations"
  | "Performance and Scalability"
  | "Operations and Maintenance"
  | "Budget and Timeline";

type PriorityTier = "essential" | "important" | "optional";

function classifyQuestionCategory(q: ClarificationQuestion): DecisionCategory {
  const txt = `${q.category || ""} ${q.slot_name || ""} ${q.question_text || ""}`.toLowerCase();
  if (/(security|privacy|hipaa|gdpr|pci|encryption|consent|compliance|audit)/.test(txt)) {
    return "Security and Privacy";
  }
  if (/(user|role|auth|login|rbac|permission|staff|admin|student|doctor|patient|owner)/.test(txt)) {
    return "Users and Roles";
  }
  if (/(pay|billing|invoice|stripe|razorpay|upi|cash|refund|checkout|fee)/.test(txt)) {
    return "Payments and Billing";
  }
  if (/(budget|cost|timeline|deadline|launch|schedule|week|month)/.test(txt)) {
    return "Budget and Timeline";
  }
  if (/(integrat|api|webhook|emr|ehr|erp|sms|whatsapp|sync)/.test(txt)) {
    return "Integrations";
  }
  if (/(performance|latency|speed|fast|scalab|uptime|concurrent|load)/.test(txt)) {
    return "Performance and Scalability";
  }
  if (/(backup|hosting|deployment|maintenance|monitor|on-prem|plant|support)/.test(txt)) {
    return "Operations and Maintenance";
  }
  return "Functional Requirements";
}

function getPriorityTier(q: ClarificationQuestion): PriorityTier {
  if (q.priority === "critical") return "essential";
  if (q.priority === "high") return "important";
  return "optional";
}

function getPriorityTierMeta(tier: PriorityTier): { label: string; badgeClass: string } {
  if (tier === "essential") return { label: "Essential", badgeClass: "badge-conflicting" };
  if (tier === "important") return { label: "Important", badgeClass: "badge-ambiguous" };
  return { label: "Optional", badgeClass: "badge-neutral" };
}

function getOptionMeta(opt: string, cat: DecisionCategory, qText = ""): { icon: React.ReactNode; example: string } {
  const low = opt.toLowerCase();
  const qLow = qText.toLowerCase();
  if (/(300ms|200ms|500ms|latency|uptime|sla|99\.|concurrent|backup|scaling)/.test(low)) {
    return { icon: <Zap size={16} />, example: "e.g., Sets clear response time, uptime & backup targets" };
  }
  if (/(card|stripe|upi|pay|gateway|billing|invoice|budget|net-30|cash)/.test(low)) {
    return { icon: <CreditCard size={16} />, example: "e.g., Defines checkout mode, receipts & billing rules" };
  }
  if (/(calendar|slot|appointment|book|recurring|confirm)/.test(low) || /book|appointment/.test(qLow)) {
    return { icon: <Clock size={16} />, example: "e.g., Controls how bookings and schedules work" };
  }
  if (/(sms|email|alert|escalat|digest|notify)/.test(low)) {
    return { icon: <MessageSquareMore size={16} />, example: "e.g., Selects notification channels & alert timing" };
  }
  if (/(stock|catalog|sku|barcode|csv|excel|pdf|chart|report)/.test(low)) {
    return { icon: <FileText size={16} />, example: "e.g., Shapes data views, filtering & exports" };
  }
  if (/(admin|staff|doctor|student|teacher|customer|buyer|role|user|permission|otp|sso|login)/.test(low)) {
    return { icon: <Users size={16} />, example: "e.g., Defines sign-in flow and role permissions" };
  }
  if (/(privacy|hipaa|gdpr|encrypt|consent|audit|password|2fa)/.test(low)) {
    return { icon: <Shield size={16} />, example: "e.g., Enforces privacy and data security controls" };
  }
  if (cat === "Users and Roles") return { icon: <Users size={16} />, example: "e.g., Clarifies user access boundaries" };
  if (cat === "Payments and Billing") return { icon: <CreditCard size={16} />, example: "e.g., Defines checkout and invoicing" };
  if (cat === "Security and Privacy") return { icon: <Shield size={16} />, example: "e.g., Sets data protection rules" };
  if (cat === "Budget and Timeline") return { icon: <Clock size={16} />, example: "e.g., Sets release pacing & budget boundaries" };
  return { icon: <Workflow size={16} />, example: "e.g., Configures this workflow option" };
}

const QUESTION_STATUS_LABEL: Record<string, { label: string; badgeClass: string }> = {
  answered: { label: "Answered", badgeClass: "badge-client_selected" },
  approved: { label: "Approved", badgeClass: "badge-confirmed" },
  rejected: { label: "Rejected", badgeClass: "badge-conflicting" },
  deferred: { label: "Deferred (Open)", badgeClass: "badge-unresolved" },
  unresolved: { label: "Unresolved", badgeClass: "badge-unresolved" },
  not_applicable: { label: "Not Applicable", badgeClass: "badge-neutral" },
  cancelled: { label: "Cancelled", badgeClass: "badge-neutral" },
  dismissed: { label: "Deferred (Open)", badgeClass: "badge-unresolved" },
};

export function ClarificationCentrePage() {
  const { projectId: routeId } = useParams();
  const { t } = useI18n();
  const {
    activeProjectId,
    projects,
    refreshWorkspace,
    syncProjectSummary,
    technicalView,
    isDeveloperAuthorized,
  } = useProjectWorkspace();
  const projectId = routeId || activeProjectId || projects[0]?.id || "";

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [customAnswers, setCustomAnswers] = useState<Record<string, string>>({});
  const [revisitingIds, setRevisitingIds] = useState<Record<string, boolean>>({});
  const [submittingIds, setSubmittingIds] = useState<Record<string, boolean>>({});
  const [deferringAll, setDeferringAll] = useState(false);
  const [batchSubmitting, setBatchSubmitting] = useState(false);
  const [switchingMode, setSwitchingMode] = useState(false);
  const [showAnalysisDetails, setShowAnalysisDetails] = useState(false);
  const [priorityFilter, setPriorityFilter] = useState<"all" | PriorityTier>("all");
  const [categoryFilter, setCategoryFilter] = useState<"all" | DecisionCategory>("all");
  const [guidedIndex, setGuidedIndex] = useState<number>(() => {
    if (!projectId) return 0;
    const saved = localStorage.getItem(`clarityflow_qpos_${projectId}`);
    return saved ? Math.max(0, parseInt(saved, 10) || 0) : 0;
  });
  const [showCustomField, setShowCustomField] = useState<Record<string, boolean>>({});
  const [expertBusy, setExpertBusy] = useState(false);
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
      // Ignore quota errors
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

  if (loading && !project) return <div className="card">Loading clarification questions...</div>;
  if (error && !project) return <div className="alert alert-error">{error}</div>;
  if (!project) return null;

  const showTechMeta = isDeveloperAuthorized && (technicalView || project.my_role === "developer");
  const isOwner = (project.my_role || "owner") === "owner";
  const reqLookup = new Map((project.requirements || []).map((r) => [r.id, r]));

  const handleExpertDecision = async (
    recKey: string,
    decision: "active" | "acknowledged" | "deferred" | "dismissed"
  ) => {
    if (expertBusy) return;
    setExpertBusy(true);
    setError("");
    try {
      const updated = await api.decideExpertRecommendation(project.id, recKey, decision);
      setProject((prev) => (prev ? { ...prev, expert_recommendations: updated } : prev));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save expert decision.");
    } finally {
      setExpertBusy(false);
    }
  };

  const TIER_ORDER: Record<PriorityTier, number> = { essential: 0, important: 1, optional: 2 };
  const allPending = project.clarifications
    .filter((q) => q.status === "pending" && !revisitingIds[q.id])
    .sort((a, b) => TIER_ORDER[getPriorityTier(a)] - TIER_ORDER[getPriorityTier(b)]);

  const presentCategories = Array.from(
    new Set(allPending.map((q) => classifyQuestionCategory(q)))
  ) as DecisionCategory[];

  const filteredPending = allPending.filter((q) => {
    if (priorityFilter !== "all" && getPriorityTier(q) !== priorityFilter) return false;
    if (categoryFilter !== "all" && classifyQuestionCategory(q) !== categoryFilter) return false;
    return true;
  });

  const essentialCount = allPending.filter((q) => getPriorityTier(q) === "essential").length;
  const importantCount = allPending.filter((q) => getPriorityTier(q) === "important").length;
  const optionalCount = allPending.filter((q) => getPriorityTier(q) === "optional").length;

  const answered = project.clarifications.filter((q) => ["answered", "approved"].includes(q.status));
  const deferred = project.clarifications.filter((q) =>
    ["deferred", "unresolved", "rejected", "dismissed", "cancelled", "not_applicable"].includes(q.status)
  );
  const unresolvedPendingCount = project.clarifications.filter((q) => q.status === "pending").length;

  const handleAnswer = async (
    q: ClarificationQuestion,
    mode: "answer" | "defer" = "answer"
  ) => {
    if (submittingIds[q.id]) return;

    const chosenOpt = selectedOptions[q.id] ?? null;
    const answerNote = customAnswers[q.id] ?? "";
    const targetStatus: QuestionStatus = mode === "defer" ? "deferred" : "answered";

    setError("");
    setFeedback("");
    setSubmittingIds((prev) => ({ ...prev, [q.id]: true }));

    try {
      const updatedQuestion = await api.answerClarification(project.id, q.id, {
        selected_option: mode === "answer" ? chosenOpt || null : null,
        answer_text: answerNote,
        status: targetStatus,
        defer: mode === "defer",
      });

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

      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
      setGuidedIndex((prev) => Math.max(0, Math.min(prev, Math.max(0, filteredPending.length - 2))));

      setFeedback(
        mode === "defer"
          ? "Question deferred. It stays tracked as an open item in your Project Brief."
          : "Answer saved and scope intelligence updated."
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message} (Your typed answer was preserved.)`
          : "Failed to save clarification. Your typed answer was preserved."
      );
    } finally {
      setSubmittingIds((prev) => {
        const next = { ...prev };
        delete next[q.id];
        return next;
      });
    }
  };

  const handleModeChange = async (nextMode: ClarificationMode) => {
    setSwitchingMode(true);
    setError("");
    setFeedback("");
    try {
      const updatedSummary = await api.updateClarificationMode(project.id, {
        clarification_mode: nextMode,
      });
      setProject((prev) =>
        prev ? { ...prev, clarification_mode: updatedSummary.clarification_mode } : prev
      );
      setGuidedIndex(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to switch view mode.");
    } finally {
      setSwitchingMode(false);
    }
  };

  const handleBatchSubmit = async () => {
    const items = filteredPending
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
      setProject((prev) => (prev ? { ...prev, clarifications: updatedList } : prev));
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
      setFeedback(`Saved ${items.length} answer(s) and updated project analysis.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Batch save failed.");
    } finally {
      setBatchSubmitting(false);
    }
  };

  const handleDeferOptional = async () => {
    if (deferringAll) return;
    setDeferringAll(true);
    setError("");
    setFeedback("");
    try {
      const res = await api.bulkClarificationAction(project.id, { action: "defer_optional" });
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
      setFeedback(`${res.message} Deferred questions remain visible as open items.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to defer optional questions.");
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

  const activeMode: ClarificationMode = project.clarification_mode === "quick" ? "quick" : "guided";
  const safeGuidedIndex = filteredPending.length > 0 ? Math.min(guidedIndex, filteredPending.length - 1) : 0;
  const readyBatchCount = filteredPending.filter(
    (q) => Boolean(selectedOptions[q.id] || (customAnswers[q.id] || "").trim())
  ).length;

  const renderQuestionCard = (
    q: ClarificationQuestion,
    idxLabel: string,
    isRevisiting = false
  ) => {
    const chosen = selectedOptions[q.id] || "";
    const custom = customAnswers[q.id] || "";
    const isBusy = Boolean(submittingIds[q.id]);
    const cat = classifyQuestionCategory(q);
    const tier = getPriorityTier(q);
    const tierMeta = getPriorityTierMeta(tier);
    const customOpen = Boolean(showCustomField[q.id] || custom.trim() || !q.options?.length);
    const linkedReq = q.requirement_id ? reqLookup.get(q.requirement_id) : undefined;

    return (
      <div key={q.id} className="card">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            flexWrap: "wrap",
            marginBottom: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span className="badge badge-neutral mono">{idxLabel}</span>
            <span className={`badge ${tierMeta.badgeClass}`}>{tierMeta.label}</span>
            <span className="badge badge-client_selected">{cat}</span>
            {showTechMeta && q.slot_name && (
              <span className="badge badge-neutral mono">slot: {q.slot_name}</span>
            )}
            {isRevisiting && <span className="badge badge-client_selected">Editing Saved Answer</span>}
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

        <h3 style={{ margin: "0 0 8px", fontSize: "1.1rem", fontWeight: 700 }}>
          {q.question_text}
        </h3>

        {q.reason && (
          <div
            style={{
              margin: "0 0 12px",
              fontSize: "0.9rem",
              padding: "8px 12px",
              borderRadius: 8,
              background: "var(--accent-soft)",
              color: "var(--text-secondary)",
            }}
          >
            <strong>Why the system is asking:</strong> {q.reason}
          </div>
        )}

        {linkedReq && (
          <div
            style={{
              marginBottom: 12,
              fontSize: "0.82rem",
              color: "var(--text-muted)",
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <Link2 size={13} />
            <span>
              <strong>Related requirement:</strong>{" "}
              {showTechMeta ? `${linkedReq.code} — ${linkedReq.title}` : linkedReq.title}
            </span>
          </div>
        )}

        {(project.expert_recommendations || [])
          .filter(
            (rec) =>
              rec.decision_status !== "dismissed" &&
              (rec.related_question_ids.includes(q.id) ||
                (linkedReq && rec.related_requirement_codes.includes(linkedReq.code)))
          )
          .slice(0, 1)
          .map((matchedRec) => (
            <ExpertRecommendationCard
              key={matchedRec.key}
              rec={matchedRec}
              compact
              isOwner={isOwner}
              technicalView={showTechMeta}
              busy={expertBusy}
              onDecision={(key, d) => void handleExpertDecision(key, d)}
            />
          ))}

        {q.options && q.options.length > 0 && (
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--text-muted)", marginBottom: 8 }}>
              Suggested answers (optional — select one or write your own):
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {q.options.map((opt) => {
                const isSelected = chosen === opt;
                const meta = getOptionMeta(opt, cat, q.question_text);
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
                      minHeight: 46,
                      padding: "10px 14px",
                      borderRadius: 10,
                      border: isSelected ? "2px solid var(--accent)" : "1px solid var(--border-strong)",
                      background: isSelected ? "var(--accent-soft)" : "var(--bg-surface)",
                      color: "var(--text-primary)",
                      fontWeight: isSelected ? 600 : 500,
                      fontSize: "0.94rem",
                      cursor: isBusy ? "not-allowed" : "pointer",
                    }}
                  >
                    <span style={{ color: "var(--accent)", marginTop: 2, flexShrink: 0 }}>{meta.icon}</span>
                    <span>
                      <span>{opt}</span>
                      <span style={{ display: "block", fontSize: "0.78rem", color: "var(--text-muted)", marginTop: 2 }}>
                        {meta.example}
                      </span>
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                disabled={isBusy}
                onClick={() => setShowCustomField((prev) => ({ ...prev, [q.id]: !prev[q.id] }))}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  textAlign: "left",
                  minHeight: 44,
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
                <span>Custom answer</span>
              </button>
            </div>
          </div>
        )}

        {customOpen && (
          <div className="field" style={{ marginBottom: 14 }}>
            <label htmlFor={`ans-${q.id}`}>Your custom answer</label>
            <textarea
              id={`ans-${q.id}`}
              className="textarea"
              rows={2}
              disabled={isBusy}
              placeholder="Write your decision in plain words (autosaved automatically)..."
              value={custom}
              onChange={(e) => setCustomAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
            />
          </div>
        )}

        <div style={{ display: "flex", gap: 8, justifyContent: "space-between", flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {activeMode === "guided" && !isRevisiting && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={isBusy || safeGuidedIndex === 0}
                  onClick={() => setGuidedIndex((i) => Math.max(0, i - 1))}
                >
                  <ChevronLeft size={14} />
                  <span>Previous Question</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={isBusy || safeGuidedIndex >= filteredPending.length - 1}
                  onClick={() => setGuidedIndex((i) => Math.min(filteredPending.length - 1, i + 1))}
                >
                  <span>Next Question</span>
                  <ChevronRight size={14} />
                </button>
              </>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={isBusy}
              onClick={() => void handleAnswer(q, "defer")}
              title="Defer this question as Not sure yet (remains listed open)"
            >
              {isBusy ? "..." : "Defer Question (Not sure yet)"}
            </button>
          </div>

          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={isBusy || (!chosen && !custom.trim())}
            onClick={() => void handleAnswer(q, "answer")}
          >
            <span>{isBusy ? "..." : isRevisiting ? "Save Updated Answer" : "Save and Continue"}</span>
            <ChevronRight size={14} />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div>
      {/* 1. Compact Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">{project.title}</h1>
          <p className="page-subtitle">
            Step 4 of 5 · Clarify Questions ({project.domain})
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link to={`/app/projects/${project.id}/analysis`} className="btn btn-secondary btn-sm">
            <ChevronLeft size={14} />
            <span>Return to Review Analysis</span>
          </Link>
          {optionalCount > 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={deferringAll}
              onClick={() => void handleDeferOptional()}
            >
              <Clock size={14} />
              <span>Defer Optional ({optionalCount})</span>
            </button>
          )}
        </div>
      </div>

      <GuidedWorkflow currentStage={4} project={project} hideStatusBar />

      {/* 2. Compact Clarification Summary + Expandable Analysis Details */}
      <div className="card card-compact" style={{ marginBottom: 16 }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
            gap: 10,
            marginBottom: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 12px", borderRadius: 8, background: "var(--bg-page)", border: "1px solid var(--border-subtle)" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.86rem", fontWeight: 600 }}>
              <CheckCircle2 size={15} color="#047857" /> Answered
            </span>
            <span className="mono badge badge-confirmed">{answered.length}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 12px", borderRadius: 8, background: "var(--bg-page)", border: "1px solid var(--border-subtle)" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.86rem", fontWeight: 600 }}>
              <HelpCircle size={15} color="#B45309" /> Pending
            </span>
            <span className="mono badge badge-missing">{unresolvedPendingCount}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 12px", borderRadius: 8, background: "var(--bg-page)", border: "1px solid var(--border-subtle)" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.86rem", fontWeight: 600 }}>
              <Clock size={15} color="#475569" /> Deferred
            </span>
            <span className="mono badge badge-unresolved">{deferred.length}</span>
          </div>
        </div>

        {/* Overall Scope Certainty Bar */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 200 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>
              <span>Overall Scope Certainty</span>
              <span className="mono">{project.certainty_score}%</span>
            </div>
            <div style={{ height: 8, borderRadius: 9999, background: "var(--border-subtle)", overflow: "hidden" }}>
              <div
                style={{
                  height: "100%",
                  width: `${Math.min(100, Math.max(4, project.certainty_score))}%`,
                  background: "var(--accent)",
                  transition: "width 0.25s ease",
                }}
              />
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowAnalysisDetails((v) => !v)}
          >
            {showAnalysisDetails ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            <span>Analysis Details</span>
          </button>
        </div>

        {showAnalysisDetails && (
          <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--border-subtle)" }}>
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
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {feedback && <div className="alert alert-success" role="status">{feedback}</div>}

      {/* 3 & 4. Priority Tiers, Dynamic Categories & Mode Toggle */}
      <div className="card card-compact" style={{ marginBottom: 16, display: "grid", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--text-muted)", marginRight: 4 }}>
              PRIORITY:
            </span>
            <button
              type="button"
              className={`btn btn-sm ${priorityFilter === "all" ? "btn-primary" : "btn-secondary"}`}
              onClick={() => {
                setPriorityFilter("all");
                setGuidedIndex(0);
              }}
            >
              All ({allPending.length})
            </button>
            {essentialCount > 0 && (
              <button
                type="button"
                className={`btn btn-sm ${priorityFilter === "essential" ? "btn-primary" : "btn-secondary"}`}
                onClick={() => {
                  setPriorityFilter("essential");
                  setGuidedIndex(0);
                }}
              >
                Essential ({essentialCount})
              </button>
            )}
            {importantCount > 0 && (
              <button
                type="button"
                className={`btn btn-sm ${priorityFilter === "important" ? "btn-primary" : "btn-secondary"}`}
                onClick={() => {
                  setPriorityFilter("important");
                  setGuidedIndex(0);
                }}
              >
                Important ({importantCount})
              </button>
            )}
            {optionalCount > 0 && (
              <button
                type="button"
                className={`btn btn-sm ${priorityFilter === "optional" ? "btn-primary" : "btn-secondary"}`}
                onClick={() => {
                  setPriorityFilter("optional");
                  setGuidedIndex(0);
                }}
              >
                Optional ({optionalCount})
              </button>
            )}
          </div>

          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              className={`btn btn-sm ${activeMode === "guided" ? "btn-primary" : "btn-secondary"}`}
              disabled={switchingMode}
              onClick={() => void handleModeChange("guided")}
            >
              <HelpCircle size={13} />
              <span>One Question at a Time</span>
            </button>
            <button
              type="button"
              className={`btn btn-sm ${activeMode === "quick" ? "btn-primary" : "btn-secondary"}`}
              disabled={switchingMode}
              onClick={() => void handleModeChange("quick")}
            >
              <Zap size={13} />
              <span>All Questions (Batch)</span>
            </button>
          </div>
        </div>

        {presentCategories.length > 1 && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--text-muted)", marginRight: 4 }}>
              TOPIC:
            </span>
            <button
              type="button"
              className={`btn btn-sm ${categoryFilter === "all" ? "btn-primary" : "btn-secondary"}`}
              style={{ minHeight: 30, padding: "2px 10px", fontSize: "0.78rem" }}
              onClick={() => {
                setCategoryFilter("all");
                setGuidedIndex(0);
              }}
            >
              All Topics
            </button>
            {presentCategories.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`btn btn-sm ${categoryFilter === cat ? "btn-primary" : "btn-secondary"}`}
                style={{ minHeight: 30, padding: "2px 10px", fontSize: "0.78rem" }}
                onClick={() => {
                  setCategoryFilter(cat);
                  setGuidedIndex(0);
                }}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 5 & 6. Individual Question vs Separate Batch View */}
      <div style={{ marginBottom: 24 }}>
        {filteredPending.length === 0 ? (
          <div className="card">
            <div style={{ display: "flex", alignItems: "center", gap: 10, color: "#047857" }}>
              <CheckCircle2 size={20} />
              <strong>
                {allPending.length === 0
                  ? `All questions reviewed (${answered.length} answered, ${deferred.length} deferred / open).`
                  : "No pending questions match the selected filter."}
              </strong>
            </div>
            {allPending.length > 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ marginTop: 10 }}
                onClick={() => {
                  setPriorityFilter("all");
                  setCategoryFilter("all");
                }}
              >
                Show All Pending Questions ({allPending.length})
              </button>
            )}
          </div>
        ) : activeMode === "guided" ? (
          renderQuestionCard(
            filteredPending[safeGuidedIndex],
            `Question ${safeGuidedIndex + 1} of ${filteredPending.length}`,
            false
          )
        ) : (
          <div>
            <div
              className="card card-compact"
              style={{
                marginBottom: 14,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 10,
              }}
            >
              <span style={{ fontSize: "0.88rem", color: "var(--text-secondary)" }}>
                Batch Mode: answer multiple grouped questions and save together.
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
                    : `Save Selected Answers (${readyBatchCount})`}
                </span>
              </button>
            </div>
            {presentCategories
              .filter((c) => categoryFilter === "all" || c === categoryFilter)
              .map((cat) => {
                const groupQs = filteredPending.filter((q) => classifyQuestionCategory(q) === cat);
                if (groupQs.length === 0) return null;
                return (
                  <div key={cat} style={{ marginBottom: 18 }}>
                    <h3 style={{ margin: "0 0 8px", fontSize: "0.98rem", fontWeight: 700, color: "var(--accent)" }}>
                      {cat} ({groupQs.length})
                    </h3>
                    <div style={{ display: "grid", gap: 12 }}>
                      {groupQs.map((q, idx) =>
                        renderQuestionCard(q, `${cat} #${idx + 1}`, false)
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        )}
      </div>

      {/* Answered & Deferred Questions History */}
      {(answered.length > 0 || deferred.length > 0) && (
        <div>
          <h2 style={{ fontSize: "1.02rem", fontWeight: 700, marginBottom: 10 }}>
            {t("clarRecordedTitle")} ({answered.length + deferred.length})
          </h2>
          <div style={{ display: "grid", gap: 10 }}>
            {[...answered, ...deferred].map((q, idx) => {
              if (revisitingIds[q.id]) {
                return renderQuestionCard(q, `Edit #${idx + 1}`, true);
              }
              const meta = QUESTION_STATUS_LABEL[q.status] || {
                label: q.status,
                badgeClass: "badge-unresolved",
              };
              return (
                <div key={q.id} className="card card-compact" style={{ background: "var(--bg-page)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
                    <strong style={{ fontSize: "0.94rem", flex: 1, minWidth: 220 }}>
                      {q.question_text}
                    </strong>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span className={`badge ${meta.badgeClass}`}>{meta.label}</span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleStartRevisit(q)}
                      >
                        <Edit3 size={13} />
                        <span>{t("clarRevisit")}</span>
                      </button>
                    </div>
                  </div>
                  {q.selected_option && (
                    <div style={{ fontSize: "0.84rem", color: "#1E40AF", fontWeight: 500, marginTop: 4 }}>
                      Selected: {q.selected_option}
                    </div>
                  )}
                  {q.answer_text && q.answer_text !== q.selected_option && (
                    <div style={{ fontSize: "0.84rem", color: "var(--text-secondary)", marginTop: 2 }}>
                      Note: {q.answer_text}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 7. Bottom Navigation */}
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
          <span>Return to Review Analysis</span>
        </Link>
        <Link to={`/app/projects/${project.id}/brief`} className="btn btn-primary">
          <span>Continue to Project Brief</span>
          <ChevronRight size={16} />
        </Link>
      </div>
    </div>
  );
}
