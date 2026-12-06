import { Check, GitCompareArrows, ListChecks, Plus, Sparkles, Trash2 } from "lucide-react";
import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { IntelligenceScorePanel } from "../../components/CertaintyMeter";
import { EmptyState } from "../../components/EmptyState";
import { GuidedWorkflow } from "../../components/GuidedWorkflow";
import {
  ApprovalStatusBadge,
  PriorityBadge,
  ProjectStatusBadge,
  RequirementStatusBadge,
} from "../../components/StatusBadge";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type {
  ProjectDetail,
  Requirement,
  RequirementCategory,
  RequirementPriority,
  RequirementRelationship,
  RequirementStatus,
} from "../../types";

const STATUS_TABS: Array<{ key: "all" | RequirementStatus; label: string }> = [
  { key: "all", label: "All" },
  { key: "confirmed", label: "Confirmed" },
  { key: "client_selected", label: "Client-selected" },
  { key: "missing", label: "Missing" },
  { key: "ambiguous", label: "Ambiguous" },
  { key: "conflicting", label: "Conflicting" },
  { key: "unresolved", label: "Unresolved" },
  { key: "suggested", label: "Suggested (AI)" },
];

export function RequirementAnalysisPage() {
  const { projectId: routeId } = useParams();
  const { activeProjectId, projects, refreshWorkspace, syncProjectSummary } = useProjectWorkspace();
  const projectId = routeId || activeProjectId || projects[0]?.id || "";

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | RequirementStatus>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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
  const [correctingDomain, setCorrectingDomain] = useState(false);

  const loadProject = async (options?: { silent?: boolean }) => {
    if (!projectId) {
      setLoading(false);
      return;
    }
    if (!options?.silent) {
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

  const filteredRequirements = useMemo(() => {
    if (!project) return [];
    return project.requirements.filter((req) => {
      if (statusFilter !== "all" && req.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          req.code.toLowerCase().includes(q) ||
          req.title.toLowerCase().includes(q) ||
          req.description.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [project, statusFilter, search]);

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

  const handleStatusChange = async (req: Requirement, nextStatus: RequirementStatus) => {
    try {
      await api.updateRequirement(project.id, req.id, { status: nextStatus });
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update requirement.");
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
      await api.correctDomain(project.id, domainInput.trim(), true);
      setShowDomainEdit(false);
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update domain.");
    } finally {
      setCorrectingDomain(false);
    }
  };

  const relationships = ctx.relationships || [];
  const identifiedRisks = ctx.identified_risks || [];
  const changeMonitoring = ctx.change_monitoring;
  const answeredCount = project.clarifications.filter((q) => q.status === "answered").length;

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
            Domain: {project.domain} · {project.requirements.length} classified items ·{" "}
            {project.pending_questions_count} pending clarifications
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
            ? "Run request analysis in Stage 2 to generate requirements first."
            : undefined
        }
        continueLabel={`Continue to Stage 4: Resolve Clarifications (${project.pending_questions_count} pending)`}
        customNeedsReview={`${project.confirmed_count} confirmed/selected, ${project.open_issues_count} open gaps/conflicts, and ${project.unapproved_suggestions_count} system suggestions awaiting review.`}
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
                    <option value="Education Technology (EdTech) / College Event Management">
                      Education Technology (EdTech) / College Event Management
                    </option>
                    <option value="Event Management Systems">Event Management Systems</option>
                    <option value="Web Application Development">Web Application Development</option>
                    <option value="Healthcare & Clinical Systems">Healthcare & Clinical Systems</option>
                    <option value="FinTech & Payments">FinTech & Payments</option>
                    <option value="E-Commerce & Marketplace">E-Commerce & Marketplace</option>
                    <option value="B2B SaaS & Enterprise Workflow">B2B SaaS & Enterprise Workflow</option>
                    <option value="Robotics & Embedded Systems">Robotics & Embedded Systems</option>
                  </select>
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

      {/* Provenance Guardrail Banner */}
      <div className="alert alert-info" style={{ alignItems: "center" }}>
        <Sparkles size={17} style={{ flexShrink: 0 }} />
        <span>
          <strong>Provenance Guardrail:</strong> Items marked <strong>Suggested (AI)</strong> are
          system recommendations and are never treated as client-confirmed scope until you
          explicitly approve them.
        </span>
      </div>

      {/* Filters */}
      <div
        className="card card-compact"
        style={{
          marginBottom: 16,
          display: "flex",
          flexWrap: "wrap",
          gap: 10,
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {STATUS_TABS.map((tab) => {
            const count =
              tab.key === "all"
                ? project.requirements.length
                : project.requirements.filter((r) => r.status === tab.key).length;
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

        <input
          type="search"
          className="input"
          style={{ maxWidth: 250, padding: "7px 10px", fontSize: "0.875rem" }}
          placeholder="Search requirements..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {filteredRequirements.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          title="No matching requirements"
          description="Submit a project request or clear your active filter to view requirements."
          action={
            <Link to={`/app/projects/${project.id}/request`} className="btn btn-primary">
              Go to Request Input
            </Link>
          }
        />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {filteredRequirements.map((req) => (
            <div
              key={req.id}
              className="card card-compact"
              style={{
                borderLeft:
                  req.status === "conflicting"
                    ? "4px solid #BE123C"
                    : req.status === "suggested"
                    ? "4px dashed #7C3AED"
                    : req.status === "confirmed" || req.status === "client_selected"
                    ? "4px solid #047857"
                    : "4px solid #D97706",
              }}
            >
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
                    <span className="mono" style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--text-muted)" }}>
                      {req.code}
                    </span>
                    <RequirementStatusBadge status={req.status} />
                    {req.approval_status && req.approval_status !== req.status && (
                      <ApprovalStatusBadge status={req.approval_status} />
                    )}
                    {req.rationale?.includes("[Feasibility Concern]") && (
                      <span className="badge badge-ambiguous">Feasibility Concern</span>
                    )}
                    <PriorityBadge priority={req.priority} />
                    {req.requirement_type && (
                      <span className="badge badge-neutral">
                        {req.requirement_type.replace(/_/g, " ")}
                      </span>
                    )}
                    {req.stakeholder_role && (
                      <span className="badge badge-client_selected">Role: {req.stakeholder_role}</span>
                    )}
                    <span className="badge badge-neutral">
                      {req.category.replace("_", " ")}
                    </span>
                    <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                      Provenance: {(req.provenance || req.source).replace(/_/g, " ")}
                    </span>
                  </div>

                  <h3 style={{ margin: "0 0 4px", fontSize: "1rem", fontWeight: 600 }}>
                    {req.title}
                  </h3>
                  <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-secondary)", whiteSpace: "pre-line" }}>
                    {req.description}
                  </p>
                  {req.source_statement && req.source_statement !== req.description && (
                    <div style={{ marginTop: 6, fontSize: "0.78rem", color: "var(--text-muted)" }}>
                      <strong>Original Client Statement:</strong> &ldquo;{req.source_statement}&rdquo;{" "}
                      {req.source_location ? `(${req.source_location})` : ""}
                    </div>
                  )}
                  {req.rationale && (
                    <div
                      style={{
                        marginTop: 8,
                        padding: "6px 10px",
                        borderRadius: 6,
                        background: "var(--bg-page)",
                        fontSize: "0.8rem",
                        color: "var(--text-secondary)",
                      }}
                    >
                      <strong>Analysis Note:</strong> {req.rationale}
                    </div>
                  )}
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  {req.status === "suggested" && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => handleStatusChange(req, "client_selected")}
                    >
                      <Check size={14} />
                      <span>Accept Suggestion</span>
                    </button>
                  )}

                  <select
                    aria-label={`Change status for ${req.code}`}
                    className="select"
                    style={{ width: "auto", padding: "6px 10px", fontSize: "0.8125rem" }}
                    value={req.status}
                    onChange={(e) => handleStatusChange(req, e.target.value as RequirementStatus)}
                  >
                    <option value="confirmed">Confirmed</option>
                    <option value="client_selected">Client-selected</option>
                    <option value="missing">Missing</option>
                    <option value="ambiguous">Ambiguous</option>
                    <option value="conflicting">Conflicting</option>
                    <option value="unresolved">Unresolved</option>
                    <option value="suggested">Suggested</option>
                  </select>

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
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
