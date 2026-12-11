import { Check, Edit3, Eye, GitCompareArrows, HelpCircle, Layers, LayoutGrid, ListChecks, Plus, Sparkles, Trash2 } from "lucide-react";
import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ApiError, api } from "../../api/client";
import { IntelligenceScorePanel } from "../../components/CertaintyMeter";
import { EmptyState } from "../../components/EmptyState";
import { GuidedWorkflow } from "../../components/GuidedWorkflow";
import {
  PriorityBadge,
  ProjectStatusBadge,
  RequirementStatusBadge,
  STATUS_EXPLANATIONS,
} from "../../components/StatusBadge";
import { useI18n } from "../../context/LanguageContext";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type {
  AlternativeOption,
  BulkActionResult,
  DomainCatalogItem,
  ProjectDetail,
  PrototypeConcept,
  Requirement,
  RequirementCategory,
  RequirementPriority,
  RequirementRelationship,
  RequirementStatus,
} from "../../types";

type AnalysisFilterGroup = "all" | "confirmed" | "inferred" | "needs_clarification" | "conflicting" | "suggested" | "unresolved";
type AnalysisGroupBy = "none" | "status" | "module" | "priority";

const STATUS_TABS: Array<{ key: AnalysisFilterGroup; label: string }> = [
  { key: "all", label: "All Findings" },
  { key: "confirmed", label: "Confirmed" },
  { key: "inferred", label: "Inferred" },
  { key: "needs_clarification", label: "Needs Clarification" },
  { key: "conflicting", label: "Conflicts" },
  { key: "suggested", label: "AI Suggestions" },
  { key: "unresolved", label: "Pending" },
];

const FALLBACK_DOMAIN_NAMES = [
  "Logistics and Supply Chain",
  "Healthcare and Hospitals",
  "Education, Schools and Colleges",
  "Libraries and Information Management",
  "Retail and E-commerce",
  "Manufacturing and Industrial Operations",
  "Banking and Financial Services",
  "Agriculture and Farm Management",
  "Construction and Infrastructure",
  "Hospitality and Tourism",
  "Human Resources and Workforce Management",
  "Government and Public Services",
  "Transportation and Fleet Management",
  "Real Estate and Property Management",
  "General Business Management",
  "Custom Domain",
];

function getImpactNote(req: Requirement): string | null {
  if (req.status === "inferred") {
    return "Derived from stakeholder notes or indirect cues — not confirmed scope unless you explicitly authorize it.";
  }
  if (req.status === "missing") {
    return "If left unspecified, engineering assumptions may mismatch budget or cause rework after kickoff.";
  }
  if (req.status === "ambiguous") {
    return "Subjective wording prevents reliable estimation and creates sign-off disputes during testing.";
  }
  if (req.status === "conflicting") {
    return "Conflicting goals cannot both be satisfied cleanly until one constraint is prioritized.";
  }
  if (req.status === "suggested") {
    return "AI assumption or domain suggestion — excluded from committed scope unless you confirm it.";
  }
  if (req.status === "unresolved") {
    return "Currently marked pending; remains visible in the Project Brief as an open decision.";
  }
  return null;
}

export function RequirementAnalysisPage() {
  const { projectId: routeId } = useParams();
  const { t, translateDomain, translateSystemText, translateCategory } = useI18n();
  const { activeProjectId, projects, refreshWorkspace, syncProjectSummary } = useProjectWorkspace();
  const projectId = routeId || activeProjectId || projects[0]?.id || "";

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [statusFilter, setStatusFilter] = useState<AnalysisFilterGroup>("all");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [groupBy, setGroupBy] = useState<AnalysisGroupBy>("none");
  const [search, setSearch] = useState("");
  const [selectedBulkIds, setSelectedBulkIds] = useState<string[]>([]);
  const [bulkPriority, setBulkPriority] = useState<RequirementPriority>("high");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkResult, setBulkResult] = useState<BulkActionResult | null>(null);
  const [showStatusGuide, setShowStatusGuide] = useState(false);
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<"requirements" | "options">("requirements");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [conflictReloadNeeded, setConflictReloadNeeded] = useState(false);
  const [domainCatalog, setDomainCatalog] = useState<DomainCatalogItem[]>([]);

  // Inline edit requirement state
  const [editingReqId, setEditingReqId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editStatus, setEditStatus] = useState<RequirementStatus>("confirmed");
  const [savingEdit, setSavingEdit] = useState(false);

  // Add requirement form
  const [showAdd, setShowAdd] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newCat, setNewCat] = useState<RequirementCategory>("functional");
  const [newPrio, setNewPrio] = useState<RequirementPriority>("high");
  const [newStatus, setNewStatus] = useState<RequirementStatus>("confirmed");
  const [saving, setSaving] = useState(false);

  // Domain correction state
  const [showDomainEdit, setShowDomainEdit] = useState(false);
  const [domainInput, setDomainInput] = useState("");
  const [customDomainInput, setCustomDomainInput] = useState("");
  const [correctingDomain, setCorrectingDomain] = useState(false);

  // Round 2: Evidence highlighting, Alternatives & Prototype Studio state
  const [selectedReqId, setSelectedReqId] = useState<string | null>(null);
  const [actingAltId, setActingAltId] = useState<string | null>(null);
  const [actingProtoId, setActingProtoId] = useState<string | null>(null);
  const [protoNotes, setProtoNotes] = useState<Record<string, string>>({});
  const [studioFeedback, setStudioFeedback] = useState("");

  const loadProject = async (options?: { silent?: boolean }) => {
    if (!projectId) {
      setProject(null);
      setLoading(false);
      return;
    }
    if (!options?.silent) {
      setProject(null);
      setLoading(true);
    }
    setError("");
    try {
      const detail = await api.getProjectDetail(projectId);
      setProject(detail);
      syncProjectSummary(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load requirement analysis.");
    } finally {
      if (!options?.silent) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    void loadProject();
  }, [projectId]);

  useEffect(() => {
    api.getSupportedDomains().then((items) => setDomainCatalog(items)).catch(() => {});
  }, []);

  const matchesFilterGroup = (req: Requirement, group: AnalysisFilterGroup) => {
    if (group === "all") return true;
    if (group === "confirmed") return req.status === "confirmed" || req.status === "client_selected";
    if (group === "needs_clarification") return req.status === "missing" || req.status === "ambiguous";
    return req.status === group;
  };

  const filteredRequirements = useMemo(() => {
    if (!project) return [];
    return project.requirements.filter((req) => {
      if (!matchesFilterGroup(req, statusFilter)) return false;
      if (priorityFilter !== "all" && req.priority !== priorityFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          req.code.toLowerCase().includes(q) ||
          req.title.toLowerCase().includes(q) ||
          req.description.toLowerCase().includes(q) ||
          (req.source_location || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [project, statusFilter, priorityFilter, search]);

  const groupedRequirements = useMemo(() => {
    if (groupBy === "none") {
      return [{ groupTitle: "", items: filteredRequirements }];
    }
    const buckets = new Map<string, Requirement[]>();
    for (const req of filteredRequirements) {
      const key =
        groupBy === "module"
          ? req.source_location || "General Scope"
          : groupBy === "priority"
          ? `Priority: ${req.priority.toUpperCase()}`
          : `Classification: ${req.status.replace(/_/g, " ").toUpperCase()}`;
      const list = buckets.get(key) || [];
      list.push(req);
      buckets.set(key, list);
    }
    return Array.from(buckets.entries()).map(([groupTitle, items]) => ({ groupTitle, items }));
  }, [filteredRequirements, groupBy]);

  if (!projectId) {
    return (
      <EmptyState
        icon={ListChecks}
        title="No project selected"
        description="Create a project and submit a request to inspect extracted and classified requirements."
        action={
          <Link to="/app/projects/new" className="btn btn-primary">
            Create Project
          </Link>
        }
      />
    );
  }

  if (loading) return <div className="card">Loading requirement analysis...</div>;
  if (error || !project) return <div className="alert alert-error">{error || "Project unavailable."}</div>;
  if (project.requests.length === 0 || project.requirements.length === 0) {
    return (
      <EmptyState
        icon={ListChecks}
        title="Complete Step 2 (Add Client Request) first"
        description="Step 3 analyzes the output from Step 2. Submit and analyze a client request before inspecting requirements."
        action={
          <Link to={`/app/projects/${project.id}/request`} className="btn btn-primary">
            Go to Step 2: Add Client Request
          </Link>
        }
      />
    );
  }

  const handleStatusChange = async (req: Requirement, nextStatus: RequirementStatus) => {
    try {
      await api.updateRequirement(project.id, req.id, { status: nextStatus });
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update requirement.");
    }
  };

  const startEditingReq = (req: Requirement) => {
    setEditingReqId(req.id);
    setEditTitle(req.title);
    setEditDesc(req.description);
    setEditStatus(req.status);
  };

  const handleSaveReqEdit = async (req: Requirement) => {
    if (!editTitle.trim() || !editDesc.trim() || savingEdit) return;
    setSavingEdit(true);
    setError("");
    setConflictReloadNeeded(false);
    try {
      await api.updateRequirement(project.id, req.id, {
        title: editTitle.trim(),
        description: editDesc.trim(),
        status: editStatus,
        expected_version: req.version,
      });
      setEditingReqId(null);
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
      setStudioFeedback(`Updated ${req.code} ("${editTitle.trim()}").`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setConflictReloadNeeded(true);
        setError(
          `${err.message} Click "Reload Latest" before saving your edit so concurrent changes are not lost.`
        );
      } else {
        setError(err instanceof Error ? err.message : "Failed to save requirement edit.");
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (req: Requirement) => {
    try {
      await api.deleteRequirement(project.id, req.id);
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete requirement.");
    }
  };

  const handleAddRequirement = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.createRequirement(project.id, {
        title: newTitle,
        description: newDesc,
        category: newCat,
        priority: newPrio,
        status: newStatus,
      });
      setNewTitle("");
      setNewDesc("");
      setShowAdd(false);
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add requirement.");
    } finally {
      setSaving(false);
    }
  };

  const ctx = project.detected_context as {
    primary_domain?: string;
    domain_confidence?: number;
    domain_evidence?: string[];
    classification_evidence?: string[];
    secondary_domains?: string[];
    detected_personas?: string[];
    explicit_personas?: string[];
    inferred_stakeholders?: string[];
    suggested_stakeholders?: string[];
    target_platforms?: string[];
    compliance_signals?: string[];
    inferred_compliance_considerations?: string[];
    recommended_frameworks?: string[];
    relationships?: RequirementRelationship[];
    identified_risks?: Array<{
      id?: string;
      title: string;
      severity: string;
      risk_level?: string;
      status?: string;
      evidence: string;
      category?: string;
    }>;
    change_monitoring?: {
      new_requirements?: Array<Record<string, string> | string>;
      modified_requirements?: Array<Record<string, unknown>>;
      contradictions?: Array<Record<string, unknown>>;
      affected_deliverables?: Array<Record<string, unknown>>;
      requires_approval?: boolean;
      summary?: string;
    };
  };

  const handleDomainCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!domainInput.trim()) return;
    setCorrectingDomain(true);
    setError("");
    try {
      await api.correctDomain(project.id, domainInput.trim(), true, {
        custom_domain: domainInput === "Custom Domain" ? customDomainInput.trim() : undefined,
      });
      setShowDomainEdit(false);
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update domain.");
    } finally {
      setCorrectingDomain(false);
    }
  };

  const toggleBulkId = (id: string) => {
    setSelectedBulkIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const runBulkAction = async (
    action: "confirm_explicit" | "authorize_inferred" | "set_priority"
  ) => {
    if (selectedBulkIds.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    setError("");
    setBulkResult(null);
    try {
      const res = await api.bulkRequirementAction(project.id, {
        action,
        requirement_ids: selectedBulkIds,
        priority: action === "set_priority" ? bulkPriority : undefined,
      });
      setBulkResult(res);
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bulk operation failed.");
    } finally {
      setBulkBusy(false);
    }
  };

  const relationships = ctx.relationships || [];
  const identifiedRisks = ctx.identified_risks || [];
  const changeMonitoring = ctx.change_monitoring;
  const answeredCount = project.clarifications.filter((q) => q.status === "answered").length;
  const alternatives: AlternativeOption[] = project.alternatives || [];
  const prototypeConcepts: PrototypeConcept[] = project.prototype_concepts || [];
  const originalRawText = project.requests[0]?.raw_text || "";
  const selectedEvidenceReq =
    project.requirements.find((r) => r.id === selectedReqId) || null;

  const handleAlternativeAction = async (
    alternativeId: string,
    action: "select" | "reject" | "reset"
  ) => {
    setActingAltId(alternativeId);
    setError("");
    setStudioFeedback("");
    try {
      await api.actOnAlternative(project.id, alternativeId, action);
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
      setStudioFeedback(
        action === "select"
          ? "Alternative interpretation selected as client preference and scope updated."
          : action === "reject"
          ? "Alternative interpretation rejected."
          : "Alternative reset to pending review."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to apply alternative action.");
    } finally {
      setActingAltId(null);
    }
  };

  const handlePrototypeAction = async (
    conceptId: string,
    action: "select" | "reject" | "request_changes"
  ) => {
    setActingProtoId(conceptId);
    setError("");
    setStudioFeedback("");
    try {
      await api.actOnPrototypeConcept(
        project.id,
        conceptId,
        action,
        protoNotes[conceptId] || ""
      );
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
      setStudioFeedback(
        action === "select"
          ? "Prototype direction selected — explicit client-approved notes preserved."
          : action === "request_changes"
          ? "Revision notes saved on prototype concept."
          : "Prototype concept marked rejected."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update prototype concept.");
    } finally {
      setActingProtoId(null);
    }
  };

  const renderEvidenceDocument = (text: string, req: Requirement | null) => {
    if (!text) return <span>No original client text recorded yet.</span>;
    if (
      !req ||
      typeof req.source_start !== "number" ||
      typeof req.source_end !== "number" ||
      req.source_start < 0 ||
      req.source_end <= req.source_start ||
      req.source_end > text.length
    ) {
      return <span style={{ whiteSpace: "pre-wrap" }}>{text}</span>;
    }
    return (
      <span style={{ whiteSpace: "pre-wrap" }}>
        <span>{text.slice(0, req.source_start)}</span>
        <mark
          style={{
            background: "#FEF08A",
            color: "#0F172A",
            padding: "1px 3px",
            borderRadius: 4,
            fontWeight: 600,
          }}
        >
          {text.slice(req.source_start, req.source_end)}
        </mark>
        <span>{text.slice(req.source_end)}</span>
      </span>
    );
  };

  const RELATIONSHIP_LABELS: Record<string, { label: string; className: string }> = {
    direct_contradiction: { label: "Direct Contradiction", className: "badge-conflicting" },
    operational_conflict: { label: "Operational Conflict", className: "badge-conflicting" },
    conditional_conflict: { label: "Operating-Mode Conflict", className: "badge-conflicting" },
    feasibility_concern: { label: "Feasibility Concern", className: "badge-ambiguous" },
    missing_prerequisite: { label: "Missing Prerequisite", className: "badge-missing" },
    dependency: { label: "Dependency", className: "badge-client_selected" },
    duplicate: { label: "Semantic Duplicate", className: "badge-unresolved" },
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h1 className="page-title">{project.title}</h1>
            <ProjectStatusBadge status={project.status} />
          </div>
          <p className="page-subtitle">
            {translateDomain(project.domain)} · {project.requirements.length} {t("analysisPageSubtitle")} ·{" "}
            {project.pending_questions_count} {t("analysisPendingClarif")}
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowAdd((prev) => !prev)}
          >
            <Plus size={14} />
            <span>Add Requirement</span>
          </button>
        </div>
      </div>

      <GuidedWorkflow
        currentStage={3}
        project={project}
        continueDisabled={project.requirements.length === 0}
        continueDisabledReason={
          project.requirements.length === 0
            ? "Run request analysis in Step 2 to generate findings first."
            : undefined
        }
        continueLabel={`Continue: Clarify Requirements (${project.pending_questions_count} question${project.pending_questions_count === 1 ? "" : "s"})`}
        customNeedsReview={`${project.confirmed_count} confirmed, ${project.open_issues_count} needing clarification or conflict resolution, and ${project.unapproved_suggestions_count} AI suggestion(s) kept separate from scope.`}
      />

      {/* Context + Separated Intelligence Indicators */}
      <div style={{ display: "grid", gap: 16, marginBottom: 20 }}>
        <div className="card card-compact">
          <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text-muted)", marginBottom: 10 }}>
            DETECTED PROJECT CONTEXT &amp; PROVENANCE
          </div>
          <div style={{ display: "flex", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12, fontSize: "0.85rem", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div style={{ flex: "1 1 240px" }}>
              <strong>Primary Domain:</strong>{" "}
              <span style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                {ctx.primary_domain || project.domain}
              </span>
              {typeof ctx.domain_confidence === "number" && (
                <span className="badge badge-neutral" style={{ marginLeft: 6 }}>
                  {ctx.domain_confidence <= 1
                    ? `${Math.round(ctx.domain_confidence * 100)}%`
                    : `${Math.round(ctx.domain_confidence)}%`}{" "}
                  confidence
                </span>
              )}
              {(ctx.classification_evidence || ctx.domain_evidence) &&
                (ctx.classification_evidence || ctx.domain_evidence)!.length > 0 && (
                  <div style={{ fontSize: "0.76rem", color: "var(--text-muted)", marginTop: 2 }}>
                    Evidence: {(ctx.classification_evidence || ctx.domain_evidence)!.slice(0, 5).join(", ")}
                  </div>
                )}
              {ctx.secondary_domains && ctx.secondary_domains.length > 0 && (
                <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginTop: 2 }}>
                  Supporting: {ctx.secondary_domains.join(", ")}
                </div>
              )}
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ marginTop: 6, fontSize: "0.75rem", padding: "3px 8px" }}
                onClick={() => {
                  setDomainInput(ctx.primary_domain || project.domain);
                  setShowDomainEdit((prev) => !prev);
                }}
              >
                {showDomainEdit ? "Cancel Domain Edit" : "Correct Domain & Re-analyze"}
              </button>
              {showDomainEdit && (
                <form onSubmit={handleDomainCorrection} style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
                  <select
                    className="select"
                    style={{ fontSize: "0.8rem", padding: "4px 8px" }}
                    value={domainInput}
                    onChange={(e) => setDomainInput(e.target.value)}
                  >
                    {(domainCatalog.length > 0
                      ? domainCatalog.map((d) => d.name).filter((n) => n !== "Auto-detect")
                      : FALLBACK_DOMAIN_NAMES
                    ).map((dName) => (
                      <option key={dName} value={dName}>
                        {dName}
                      </option>
                    ))}
                  </select>
                  {domainInput === "Custom Domain" && (
                    <input
                      className="input"
                      style={{ fontSize: "0.8rem", padding: "4px 8px", width: 190 }}
                      placeholder="Custom domain name..."
                      value={customDomainInput}
                      onChange={(e) => setCustomDomainInput(e.target.value)}
                    />
                  )}
                  <button type="submit" className="btn btn-primary btn-sm" disabled={correctingDomain}>
                    {correctingDomain ? "Re-analyzing..." : "Apply"}
                  </button>
                </form>
              )}
            </div>
            <div style={{ flex: "1 1 200px" }}>
              <strong>Client-Stated Roles:</strong>{" "}
              <span style={{ color: "var(--text-secondary)" }}>
                {ctx.explicit_personas && ctx.explicit_personas.length > 0
                  ? ctx.explicit_personas.join(", ")
                  : ctx.detected_personas?.join(", ") || "Pending"}
              </span>
              {(ctx.suggested_stakeholders || ctx.inferred_stakeholders) &&
                (ctx.suggested_stakeholders || ctx.inferred_stakeholders)!.length > 0 && (
                  <div style={{ fontSize: "0.78rem", color: "#5B21B6", marginTop: 2 }}>
                    Suggested Roles (Confirm): {(ctx.suggested_stakeholders || ctx.inferred_stakeholders)!.join(", ")}
                  </div>
                )}
            </div>
            <div style={{ flex: "1 1 180px" }}>
              <strong>Target Platforms:</strong>{" "}
              <span style={{ color: "var(--text-secondary)" }}>
                {ctx.target_platforms?.join(", ") || "Web"}
              </span>
            </div>
            <div style={{ flex: "1 1 200px" }}>
              <strong>Client Compliance Signals:</strong>{" "}
              <span style={{ color: "var(--text-secondary)" }}>
                {ctx.compliance_signals && ctx.compliance_signals.length > 0
                  ? ctx.compliance_signals.join(", ")
                  : "None explicitly stated"}
              </span>
              {ctx.inferred_compliance_considerations &&
                ctx.inferred_compliance_considerations.length > 0 && (
                  <div style={{ fontSize: "0.78rem", color: "#5B21B6", marginTop: 2 }}>
                    System-Suggested (Not Mandatory Unless Confirmed):{" "}
                    {ctx.inferred_compliance_considerations.join(", ")}
                  </div>
                )}
            </div>
          </div>
        </div>

        <div className="card card-compact">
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
            answeredQuestionsCount={answeredCount}
          />
        </div>

        {changeMonitoring && changeMonitoring.requires_approval && (
          <div className="alert alert-warning" style={{ flexDirection: "column", alignItems: "flex-start", gap: 6 }}>
            <strong>Real-Time Scope Change Impact Alert</strong>
            <div style={{ fontSize: "0.875rem" }}>{changeMonitoring.summary}</div>
            {changeMonitoring.affected_deliverables && changeMonitoring.affected_deliverables.length > 0 && (
              <div style={{ fontSize: "0.82rem" }}>
                Impacted deliverables requiring re-approval:{" "}
                {changeMonitoring.affected_deliverables
                  .map((d) => String(d.code || d.title || ""))
                  .join(", ")}
              </div>
            )}
          </div>
        )}

        {identifiedRisks.length > 0 && (
          <div className="card card-compact">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <h2 className="card-title" style={{ margin: 0 }}>
                Identified Risks ({identifiedRisks.length}) — Separated from Conflicts &amp; Missing Specs
              </h2>
              <span className="badge badge-ambiguous">Risk Severity: {project.risk_severity || "Low"}</span>
            </div>
            <div style={{ display: "grid", gap: 8 }}>
              {identifiedRisks.map((rk, i) => (
                <div
                  key={`${rk.id || rk.title}-${i}`}
                  style={{
                    padding: "8px 12px",
                    borderRadius: 8,
                    background: "var(--bg-page)",
                    border: "1px solid var(--border-subtle)",
                  }}
                >
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 3 }}>
                    <span className="badge badge-ambiguous">
                      {(rk.risk_level || rk.status || "potential").toUpperCase()} RISK
                    </span>
                    <PriorityBadge priority={rk.severity || "medium"} />
                    <strong style={{ fontSize: "0.88rem" }}>{rk.title}</strong>
                  </div>
                  <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>{rk.evidence}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {relationships.length > 0 && (
          <div className="card card-compact">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 8,
                marginBottom: 10,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <GitCompareArrows size={17} color="#BE123C" />
                <h2 className="card-title" style={{ margin: 0 }}>
                  Requirement Relationships &amp; Conflict Intelligence ({relationships.length})
                </h2>
              </div>
              <span style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                Contradictions, feasibility risks, prerequisites &amp; dependencies linked by ID
              </span>
            </div>

            <div style={{ display: "grid", gap: 8 }}>
              {relationships.map((rel, idx) => {
                const meta = RELATIONSHIP_LABELS[rel.relationship_type] || {
                  label: rel.relationship_type,
                  className: "badge-neutral",
                };
                return (
                  <div
                    key={`${rel.source_code}-${rel.target_code}-${idx}`}
                    style={{
                      padding: "10px 12px",
                      borderRadius: 8,
                      background: "var(--bg-page)",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: 8,
                        marginBottom: 4,
                      }}
                    >
                      <span className={`badge ${meta.className}`}>{meta.label}</span>
                      {rel.source_code && (
                        <span className="badge badge-neutral mono">{rel.source_code}</span>
                      )}
                      {rel.target_code && rel.target_code !== rel.source_code && (
                        <>
                          <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>↔</span>
                          <span className="badge badge-neutral mono">{rel.target_code}</span>
                        </>
                      )}
                    </div>
                    <div style={{ fontSize: "0.84rem", color: "var(--text-secondary)" }}>
                      {rel.explanation}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {showAdd && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h2 className="card-title" style={{ marginBottom: 14 }}>
            Add Manual Requirement
          </h2>
          <form onSubmit={handleAddRequirement}>
            <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr", gap: 12 }}>
              <div className="field">
                <label htmlFor="add-req-title">Title</label>
                <input
                  id="add-req-title"
                  className="input"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="add-req-cat">Category</label>
                <select
                  id="add-req-cat"
                  className="select"
                  value={newCat}
                  onChange={(e) => setNewCat(e.target.value as RequirementCategory)}
                >
                  <option value="functional">Functional</option>
                  <option value="non_functional">Non-Functional</option>
                  <option value="security_compliance">Security / Compliance</option>
                  <option value="integration">Integration</option>
                  <option value="constraint">Constraint</option>
                  <option value="user_role">User Role</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="add-req-prio">Priority</label>
                <select
                  id="add-req-prio"
                  className="select"
                  value={newPrio}
                  onChange={(e) => setNewPrio(e.target.value as RequirementPriority)}
                >
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="add-req-status">Status</label>
                <select
                  id="add-req-status"
                  className="select"
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as RequirementStatus)}
                >
                  <option value="confirmed">Confirmed</option>
                  <option value="client_selected">Client-selected</option>
                  <option value="unresolved">Unresolved</option>
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="add-req-desc">Description</label>
              <textarea
                id="add-req-desc"
                className="textarea"
                rows={2}
                required
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
              />
            </div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowAdd(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                {saving ? "Saving..." : "Save Requirement"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Provenance Guardrail Banner + Status Guide */}
      <div className="alert alert-info" style={{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <Sparkles size={16} style={{ flexShrink: 0 }} />
          <span>
            <strong>Provenance Rule:</strong> Items marked <strong>Suggested</strong> are AI
            assumptions or domain recommendations—never committed scope unless you confirm them.
          </span>
        </span>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setShowStatusGuide((v) => !v)}
        >
          <HelpCircle size={13} />
          <span>{showStatusGuide ? "Hide Status Guide" : "What do statuses mean?"}</span>
        </button>
      </div>

      {showStatusGuide && (
        <div className="card card-compact" style={{ marginBottom: 16 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
            {STATUS_EXPLANATIONS.map((item) => (
              <div key={item.status} style={{ fontSize: "0.8rem" }}>
                <div style={{ marginBottom: 3 }}>
                  <RequirementStatusBadge status={item.status as RequirementStatus} />
                </div>
                <div style={{ color: "var(--text-secondary)" }}>{item.meaning}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {(alternatives.length > 0 || prototypeConcepts.length > 0) && (
        <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
          <button
            type="button"
            className={`btn btn-sm ${activeWorkspaceTab === "requirements" ? "btn-primary" : "btn-secondary"}`}
            onClick={() => setActiveWorkspaceTab("requirements")}
          >
            Requirements &amp; Gaps ({project.requirements.length})
          </button>
          <button
            type="button"
            className={`btn btn-sm ${activeWorkspaceTab === "options" ? "btn-primary" : "btn-secondary"}`}
            onClick={() => setActiveWorkspaceTab("options")}
          >
            Approach Alternatives &amp; Wireframes ({alternatives.length + prototypeConcepts.length})
          </button>
        </div>
      )}

      {error && (
        <div
          className="alert alert-error"
          role="alert"
          style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}
        >
          <span>{error}</span>
          {conflictReloadNeeded && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setError("");
                setConflictReloadNeeded(false);
                setEditingReqId(null);
                void loadProject({ silent: true });
              }}
            >
              Reload Latest
            </button>
          )}
        </div>
      )}

      {studioFeedback && (
        <div className="alert alert-success" role="status">
          {studioFeedback}
        </div>
      )}

      {/* Original Client Request Evidence Trace Panel */}
      {originalRawText && (
        <div className="card card-compact" style={{ marginBottom: 16, background: "var(--bg-subtle)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Eye size={16} color="var(--accent)" />
              <strong style={{ fontSize: "0.88rem" }}>
                Original Client Request &amp; Evidence Highlighter
              </strong>
              {selectedEvidenceReq && (
                <span className="badge badge-client_selected mono">
                  Highlighting: {selectedEvidenceReq.code}
                </span>
              )}
            </div>
            {selectedEvidenceReq && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSelectedReqId(null)}
              >
                Clear Highlight
              </button>
            )}
          </div>
          <div
            style={{
              padding: "10px 12px",
              borderRadius: 8,
              background: "var(--bg-surface)",
              border: "1px solid var(--border-subtle)",
              fontSize: "0.86rem",
              lineHeight: 1.6,
              maxHeight: 170,
              overflowY: "auto",
            }}
          >
            {renderEvidenceDocument(originalRawText, selectedEvidenceReq)}
          </div>
          {selectedEvidenceReq && (selectedEvidenceReq.source_start ?? -1) < 0 && (
            <div style={{ fontSize: "0.76rem", color: "var(--text-muted)", marginTop: 6 }}>
              {selectedEvidenceReq.code} is a detected missing specification or system suggestion not explicitly stated verbatim in the raw message.
            </div>
          )}
        </div>
      )}

      {activeWorkspaceTab === "requirements" && (
      <>
      {/* Filters, Grouping & Search for large RFPs */}
      <div
        className="card card-compact"
        style={{
          marginBottom: 12,
          display: "grid",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {STATUS_TABS.map((tab) => {
            const count = project.requirements.filter((r) => matchesFilterGroup(r, tab.key)).length;
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                className={`btn btn-sm ${active ? "btn-primary" : "btn-secondary"}`}
                onClick={() => setStatusFilter(tab.key)}
              >
                {tab.label} ({count})
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <input
              type="search"
              className="input"
              style={{ width: 220, padding: "6px 10px", fontSize: "0.85rem" }}
              placeholder="Search code, title, module..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className="select"
              style={{ width: 145, padding: "6px 8px", fontSize: "0.84rem" }}
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              aria-label="Filter by priority"
            >
              <option value="all">All Priorities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
            <select
              className="select"
              style={{ width: 175, padding: "6px 8px", fontSize: "0.84rem" }}
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as AnalysisGroupBy)}
              aria-label="Group findings"
            >
              <option value="none">Group: Flat List</option>
              <option value="module">Group by Functional Module</option>
              <option value="status">Group by Classification</option>
              <option value="priority">Group by Priority</option>
            </select>
          </div>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setSelectedBulkIds(filteredRequirements.map((r) => r.id))}
            >
              Select Visible ({filteredRequirements.length})
            </button>
            {selectedBulkIds.length > 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSelectedBulkIds([])}
              >
                Clear ({selectedBulkIds.length})
              </button>
            )}
          </div>
        </div>

        {selectedBulkIds.length > 0 && (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 8,
              alignItems: "center",
              justifyContent: "space-between",
              padding: "8px 12px",
              borderRadius: 8,
              background: "var(--accent-soft)",
              border: "1px solid #cbd5e1",
            }}
          >
            <span style={{ fontSize: "0.84rem", fontWeight: 600 }}>
              {selectedBulkIds.length} requirement(s) selected:
            </span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={bulkBusy}
                onClick={() => void runBulkAction("confirm_explicit")}
                title="Safely confirms only explicit requirements; inferred, conflicting, and AI-suggested items are protected and skipped."
              >
                Confirm Eligible Explicit
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={bulkBusy}
                onClick={() => void runBulkAction("authorize_inferred")}
                title="Explicitly confirm selected inferred assumptions."
              >
                Authorize Selected Inferred
              </button>
              <select
                className="select"
                style={{ width: 110, padding: "4px 6px", fontSize: "0.8rem" }}
                value={bulkPriority}
                onChange={(e) => setBulkPriority(e.target.value as RequirementPriority)}
              >
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={bulkBusy}
                onClick={() => void runBulkAction("set_priority")}
              >
                Apply Priority
              </button>
            </div>
          </div>
        )}

        {bulkResult && (
          <div className="alert alert-info" style={{ margin: 0, flexDirection: "column", gap: 4 }}>
            <strong>{bulkResult.message}</strong>
            {bulkResult.skipped_reasons.length > 0 && (
              <div style={{ fontSize: "0.78rem" }}>
                Protected/Skipped: {bulkResult.skipped_reasons.slice(0, 3).map((s) => s.reason).join(" | ")}
              </div>
            )}
          </div>
        )}
      </div>

      {filteredRequirements.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          title="No matching findings"
          description="Submit a project request or clear your active filter to view findings."
          action={
            <Link to={`/app/projects/${project.id}/request`} className="btn btn-primary">
              Go to Request Input
            </Link>
          }
        />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          {groupedRequirements.map((group) => (
            <div key={group.groupTitle || "flat"} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {group.groupTitle && (
                <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--accent)", textTransform: "uppercase", letterSpacing: "0.03em" }}>
                  {group.groupTitle} ({group.items.length})
                </div>
              )}
              {group.items.map((req) => {
            const isEditing = editingReqId === req.id;
            const impactNote = getImpactNote(req);
            const checked = selectedBulkIds.includes(req.id);
            return (
            <div
              key={req.id}
              className="card card-compact"
              style={{
                borderLeft:
                  req.status === "conflicting"
                    ? "4px solid var(--danger)"
                    : req.status === "suggested"
                    ? "4px dashed #6B7280"
                    : req.status === "inferred"
                    ? "4px dashed #CA8A04"
                    : req.status === "confirmed" || req.status === "client_selected"
                    ? "4px solid var(--success)"
                    : "4px solid var(--warning)",
              }}
            >
              {isEditing ? (
                <div style={{ display: "grid", gap: 10 }}>
                  <div className="form-two-col">
                    <div className="field" style={{ marginBottom: 0 }}>
                      <label>Requirement Title</label>
                      <input
                        className="input"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                      />
                    </div>
                    <div className="field" style={{ marginBottom: 0 }}>
                      <label>Status</label>
                      <select
                        className="select"
                        value={editStatus}
                        onChange={(e) => setEditStatus(e.target.value as RequirementStatus)}
                      >
                        <option value="confirmed">Confirmed</option>
                        <option value="missing">Needs Clarification (Missing Spec)</option>
                        <option value="ambiguous">Needs Clarification (Ambiguous)</option>
                        <option value="conflicting">Conflict</option>
                        <option value="unresolved">Pending</option>
                        <option value="suggested">Suggested (AI Assumption)</option>
                      </select>
                    </div>
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>Description</label>
                    <textarea
                      className="textarea"
                      rows={2}
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                    />
                  </div>
                  <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={savingEdit}
                      onClick={() => setEditingReqId(null)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={savingEdit || !editTitle.trim() || !editDesc.trim()}
                      onClick={() => void handleSaveReqEdit(req)}
                    >
                      {savingEdit ? "Saving..." : "Save Changes"}
                    </button>
                  </div>
                </div>
              ) : (
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 12,
                }}
              >
                <div style={{ flex: 1, minWidth: 260 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleBulkId(req.id)}
                      aria-label={`Select ${req.code}`}
                    />
                    <span className="mono" style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--text-muted)" }}>
                      {req.code}
                    </span>
                    <RequirementStatusBadge status={req.status} />
                    <PriorityBadge priority={req.priority} />
                    {req.source_location && (
                      <span className="badge badge-neutral">Module: {req.source_location}</span>
                    )}
                    {req.stakeholder_role && (
                      <span className="badge badge-neutral">Role: {req.stakeholder_role}</span>
                    )}
                    <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                      {translateCategory(req.category)} · {Math.round((req.confidence || 0) * 100)}%
                    </span>
                  </div>

                  <h3 style={{ margin: "0 0 4px", fontSize: "1rem", fontWeight: 600 }}>
                    {translateSystemText(req.title)}
                  </h3>
                  <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-secondary)", whiteSpace: "pre-line" }}>
                    {translateSystemText(req.description)}
                  </p>
                  {req.source !== "system_suggested" && req.source_statement && req.source_statement !== req.description && (
                    <div style={{ marginTop: 6, fontSize: "0.78rem", color: "var(--text-muted)" }}>
                      <strong>Client Wording:</strong> &ldquo;{req.source_statement}&rdquo;
                    </div>
                  )}
                  {(req.rationale || impactNote) && (
                    <div
                      style={{
                        marginTop: 8,
                        padding: "8px 10px",
                        borderRadius: 6,
                        background: "var(--bg-page)",
                        fontSize: "0.8rem",
                        color: "var(--text-secondary)",
                        display: "grid",
                        gap: 3,
                      }}
                    >
                      {req.rationale && (
                        <div>
                          <strong>Why flagged:</strong> {req.rationale}
                        </div>
                      )}
                      {impactNote && (
                        <div>
                          <strong>Potential impact:</strong> {impactNote}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  {(req.source_start ?? -1) >= 0 && (
                    <button
                      type="button"
                      className={`btn btn-sm ${selectedReqId === req.id ? "btn-primary" : "btn-secondary"}`}
                      onClick={() =>
                        setSelectedReqId((prev) => (prev === req.id ? null : req.id))
                      }
                      title="Highlight exact source phrase in the Original Client Request above"
                    >
                      <Eye size={13} />
                      <span>{selectedReqId === req.id ? "Highlighted" : "Source"}</span>
                    </button>
                  )}

                  {(req.status === "suggested" || req.status === "inferred") && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => handleStatusChange(req, req.status === "inferred" ? "confirmed" : "client_selected")}
                    >
                      <Check size={14} />
                      <span>{req.status === "inferred" ? "Confirm Inferred" : "Confirm Suggestion"}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => startEditingReq(req)}
                  >
                    <Edit3 size={13} />
                    <span>Edit Requirement</span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => handleDelete(req)}
                    title="Remove requirement"
                    aria-label={`Delete ${req.code}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              )}
            </div>
            );
          })}
          </div>
          ))}
        </div>
      )}
      </>
      )}

      {/* Alternative Interpretations Comparison Studio */}
      {activeWorkspaceTab === "options" && alternatives.length > 0 && (
        <section className="card" style={{ marginTop: 22 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Layers size={18} color="var(--accent)" />
              <h2 className="card-title" style={{ margin: 0 }}>
                Alternative Interpretations ({alternatives.length}) — Choose Approach Explicitly
              </h2>
            </div>
            <span className="badge badge-suggested">AI-Proposed Until Client Selects</span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(270px, 1fr))", gap: 14 }}>
            {alternatives.map((alt) => (
              <div
                key={alt.id}
                className="card card-compact"
                style={{
                  background: alt.selected ? "#EFF6FF" : "var(--bg-page)",
                  border: alt.selected ? "2px solid var(--accent)" : "1px solid var(--border-subtle)",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: 10,
                }}
              >
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
                    <span className="badge badge-neutral">{alt.topic}</span>
                    <span
                      className={`badge ${
                        alt.selected
                          ? "badge-client_selected"
                          : alt.status === "rejected"
                          ? "badge-conflicting"
                          : "badge-suggested"
                      }`}
                    >
                      {alt.selected ? "Selected" : alt.status === "rejected" ? "Rejected" : "Suggested"}
                    </span>
                  </div>
                  <h3 style={{ margin: "0 0 6px", fontSize: "0.96rem", fontWeight: 700 }}>{alt.title}</h3>
                  <p style={{ margin: "0 0 8px", fontSize: "0.84rem", color: "var(--text-secondary)" }}>
                    {alt.meaning}
                  </p>
                  {alt.main_functionality.length > 0 && (
                    <div style={{ fontSize: "0.8rem", marginBottom: 6 }}>
                      <strong>Included Flow:</strong>
                      <ul style={{ margin: "3px 0 0", paddingLeft: 18 }}>
                        {alt.main_functionality.map((fn) => (
                          <li key={fn}>{fn}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {alt.benefits.length > 0 && (
                    <div style={{ fontSize: "0.78rem", color: "#047857" }}>
                      <strong>Pros:</strong> {alt.benefits.join(" · ")}
                    </div>
                  )}
                  {alt.limitations.length > 0 && (
                    <div style={{ fontSize: "0.78rem", color: "#B45309", marginTop: 2 }}>
                      <strong>Trade-offs:</strong> {alt.limitations.join(" · ")}
                    </div>
                  )}
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", paddingTop: 8, borderTop: "1px solid var(--border-subtle)" }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${alt.selected ? "btn-primary" : "btn-secondary"}`}
                    disabled={actingAltId === alt.id}
                    onClick={() => void handleAlternativeAction(alt.id, alt.selected ? "reset" : "select")}
                  >
                    {actingAltId === alt.id
                      ? "Saving..."
                      : alt.selected
                      ? "Selected (Click to Reset)"
                      : "Select This Option"}
                  </button>
                  {!alt.selected && alt.status !== "rejected" && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={actingAltId === alt.id}
                      onClick={() => void handleAlternativeAction(alt.id, "reject")}
                    >
                      Reject
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Low-Fidelity Prototype Preview Studio */}
      {activeWorkspaceTab === "options" && prototypeConcepts.length > 0 && (
        <section className="card" style={{ marginTop: 22 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <LayoutGrid size={18} color="#047857" />
              <h2 className="card-title" style={{ margin: 0 }}>
                Prototype Preview Studio ({prototypeConcepts.length}) — Interactive Concept Wireframes
              </h2>
            </div>
            <span className="badge badge-ambiguous">
              Visual Concepts — Confirmed vs Suggested Elements Badged
            </span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(310px, 1fr))", gap: 16 }}>
            {prototypeConcepts.map((concept) => (
              <div
                key={concept.id}
                className="card card-compact"
                style={{
                  background: concept.status === "selected" ? "var(--accent-soft)" : "var(--bg-subtle)",
                  border:
                    concept.status === "selected"
                      ? "2px solid var(--accent)"
                      : "1px solid var(--border-strong)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                  <div>
                    <div style={{ fontSize: "0.73rem", fontWeight: 700, color: "var(--text-muted)" }}>
                      {concept.concept_type.toUpperCase()}
                    </div>
                    <h3 style={{ margin: "2px 0 4px", fontSize: "0.98rem", fontWeight: 700 }}>
                      {concept.title}
                    </h3>
                  </div>
                  <span
                    className={`badge ${
                      concept.status === "selected"
                        ? "badge-confirmed"
                        : concept.status === "rejected"
                        ? "badge-conflicting"
                        : concept.status === "needs_changes"
                        ? "badge-ambiguous"
                        : "badge-suggested"
                    }`}
                  >
                    {concept.status.replace(/_/g, " ")}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: "0.83rem", color: "var(--text-secondary)" }}>
                  {concept.summary}
                </p>

                {/* Low-fidelity wireframe blocks */}
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {concept.blocks.map((blk, bIdx) => (
                    <div
                      key={`${concept.id}-${bIdx}`}
                      style={{
                        padding: "9px 11px",
                        borderRadius: 8,
                        background: "var(--bg-surface)",
                        border:
                          blk.badge_type === "confirmed_requirement"
                            ? "1px solid var(--success)"
                            : blk.badge_type === "requires_confirmation"
                            ? "1px dashed var(--warning)"
                            : "1px dashed var(--accent)",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 4 }}>
                        <strong style={{ fontSize: "0.8rem" }}>
                          [{blk.zone}] {blk.title}
                        </strong>
                        <span
                          className={`badge ${
                            blk.badge_type === "confirmed_requirement"
                              ? "badge-confirmed"
                              : blk.badge_type === "requires_confirmation"
                              ? "badge-missing"
                              : "badge-suggested"
                          }`}
                          style={{ fontSize: "0.7rem" }}
                        >
                          {blk.badge_type === "confirmed_requirement"
                            ? "Confirmed Requirement"
                            : blk.badge_type === "requires_confirmation"
                            ? "Requires Confirmation"
                            : "Suggested Element"}
                        </span>
                      </div>
                      <ul style={{ margin: 0, paddingLeft: 16, fontSize: "0.78rem", color: "var(--text-secondary)" }}>
                        {blk.items.map((it) => (
                          <li key={it}>{it}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>

                {concept.notes && (
                  <div style={{ fontSize: "0.78rem", padding: "6px 8px", background: "var(--warning-soft)", borderRadius: 6 }}>
                    <strong>Revision Notes:</strong> {concept.notes}
                  </div>
                )}

                <input
                  type="text"
                  className="input"
                  style={{ fontSize: "0.8rem", padding: "6px 9px" }}
                  placeholder="Optional feedback or change request note..."
                  value={protoNotes[concept.id] ?? concept.notes ?? ""}
                  onChange={(e) =>
                    setProtoNotes((prev) => ({ ...prev, [concept.id]: e.target.value }))
                  }
                />

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${concept.status === "selected" ? "btn-primary" : "btn-secondary"}`}
                    disabled={actingProtoId === concept.id}
                    onClick={() => void handlePrototypeAction(concept.id, "select")}
                  >
                    Select Concept
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={actingProtoId === concept.id}
                    onClick={() => void handlePrototypeAction(concept.id, "request_changes")}
                  >
                    Request Changes
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={actingProtoId === concept.id}
                    onClick={() => void handlePrototypeAction(concept.id, "reject")}
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
