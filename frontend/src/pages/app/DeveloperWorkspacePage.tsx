import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Code2,
  Cpu,
  FileDown,
  FileText,
  Flag,
  GitBranch,
  History,
  Layers,
  PauseCircle,
  Send,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../../api/client";
import { BudgetAssessmentCard } from "../../components/BudgetAssessmentCard";
import { IntelligenceScorePanel } from "../../components/CertaintyMeter";
import { EmptyState } from "../../components/EmptyState";
import { ExpertRecommendationCard, ReadinessAssessmentCard } from "../../components/ExpertRecommendationCard";
import { ApprovalStatusBadge, PriorityBadge, RequirementStatusBadge } from "../../components/StatusBadge";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { ActivityLog, DeliverySummary, ProjectDetail } from "../../types";

type DevTab = "architecture" | "requirements" | "dependencies" | "deliverables" | "completion" | "history";

const VALID_TABS: DevTab[] = [
  "architecture",
  "requirements",
  "dependencies",
  "deliverables",
  "completion",
  "history",
];

const DELIVERY_STATUS_META: Record<
  string,
  { label: string; badgeClass: string; desc: string }
> = {
  not_handed_over: {
    label: "Awaiting Handover",
    badgeClass: "badge-unresolved",
    desc: "Project is accessible in Developer Workspace; customer formal handover in Stage 5 records baseline handover.",
  },
  in_progress: {
    label: "In Progress",
    badgeClass: "badge-client_selected",
    desc: "Active development against approved project scope and verified acceptance criteria.",
  },
  ready_for_review: {
    label: "Ready for Review",
    badgeClass: "badge-ambiguous",
    desc: "Submitted by developer for final review and project closure verification.",
  },
  completed: {
    label: "Completed",
    badgeClass: "badge-confirmed",
    desc: "Final project delivery completed, validated, and closed with full history preserved.",
  },
  on_hold: {
    label: "On Hold",
    badgeClass: "badge-missing",
    desc: "Delivery paused pending clarification, dependency resolution, or scope change decision.",
  },
};

export function DeveloperWorkspacePage() {
  const { projectId: routeId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { activeProjectId, projects, setTechnicalView, refreshWorkspace } = useProjectWorkspace();
  const projectId = routeId || activeProjectId || projects[0]?.id || "";

  const urlTab = (searchParams.get("tab") || "architecture") as DevTab;
  const activeTab: DevTab = VALID_TABS.includes(urlTab) ? urlTab : "architecture";
  const handoverConfirmedParam = searchParams.get("handover") === "confirmed";

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [techStats, setTechStats] = useState<Record<string, unknown> | null>(null);
  const [historyItems, setHistoryItems] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionFeedback, setActionFeedback] = useState("");
  const [reqFilter, setReqFilter] = useState<"all" | "functional" | "non_functional">("all");
  const [reqSearch, setReqSearch] = useState("");
  const [exportingPdf, setExportingPdf] = useState(false);
  const [downloadingPkg, setDownloadingPkg] = useState(false);
  const [mutatingDelivId, setMutatingDelivId] = useState<string | null>(null);
  const [flagBusyId, setFlagBusyId] = useState<string | null>(null);
  const [closureNotes, setClosureNotes] = useState("");
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const selectTab = (tab: DevTab) => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", tab);
    setSearchParams(next, { replace: true });
  };

  const loadWorkspace = useCallback(async (opts?: { silent?: boolean }) => {
    if (!projectId) {
      setLoading(false);
      return;
    }
    if (!opts?.silent) {
      setLoading(true);
    }
    setError("");
    try {
      const [detail, tech, history] = await Promise.all([
        api.getProjectDetail(projectId),
        api.getTechnicalWorkspace(projectId),
        api.getProjectHistory(projectId, "developer").catch(() => [] as ActivityLog[]),
      ]);
      setProject(detail);
      setTechStats(tech);
      setHistoryItems(history);
      setClosureNotes(detail.closure_notes || "");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Developer Workspace access requires an authorized developer role or completed Stage 5 brief approval."
      );
    } finally {
      if (!opts?.silent) {
        setLoading(false);
      }
    }
  }, [projectId]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const handleReturnCustomer = () => {
    setTechnicalView(false);
    if (projectId) {
      navigate(`/app/projects/${projectId}/brief`);
    } else {
      navigate("/app/client-dashboard");
    }
  };

  const handleExportPdf = async () => {
    if (!project || exportingPdf) return;
    setActionError("");
    setActionFeedback("");
    setExportingPdf(true);
    try {
      const safeName = project.title.replace(/[^a-zA-Z0-9_-]+/g, "_") || "ClarityFlow";
      await api.downloadBriefPdf(project.id, `${safeName}_Brief.pdf`);
      setActionFeedback("Project Brief PDF exported.");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to export Project Brief PDF.");
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDownloadHandover = async () => {
    if (!project || downloadingPkg) return;
    setActionError("");
    setActionFeedback("");
    setDownloadingPkg(true);
    try {
      const pkg = await api.getHandoverPackage(project.id);
      const blob = new Blob([JSON.stringify(pkg, null, 2)], {
        type: "application/json;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const safeName = project.title.replace(/[^a-zA-Z0-9_-]+/g, "_") || "ClarityFlow";
      a.download = `${safeName}_Developer_Handover.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setActionFeedback("Handover package (.json) downloaded.");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to download handover package.");
    } finally {
      setDownloadingPkg(false);
    }
  };

  const handleDownloadTechSpecMarkdown = () => {
    if (!project) return;
    const reqList = project.requirements || [];
    const depLinks = project.links || [];
    const delivList = project.deliverables || [];
    const plan = project.developer_recommendations;
    const dSummary = project.delivery_summary;
    const lines = [
      `# ${project.title} — Technical Specification & Delivery Summary`,
      `Domain: ${project.domain} | Project v${project.version ?? 1} | Delivery Status: ${dSummary?.delivery_status || project.delivery_status || "in_progress"} | Scope Frozen: ${project.is_scope_frozen ? "Yes" : "No"}`,
      "",
      ...(plan
        ? [
            `## Architecture & Roles (Complexity: ${plan.complexity_level})`,
            ...(plan.architecture_options || []).map((opt) => `- ${opt}`),
            ...(plan.recommended_roles || []).map((r) => `- ${r.count}x ${r.role}: ${r.why}`),
            ...(plan.key_integrations?.length ? [`- Key Integrations: ${plan.key_integrations.join(", ")}`] : []),
            ...(plan.security_considerations || []).map((s) => `- Security: ${s}`),
            "",
          ]
        : []),
      `## Requirements (${reqList.length})`,
      ...reqList.map(
        (r) => `- **${r.code}** [${r.status} | ${r.category} | ${r.priority}]: ${r.title} — ${r.description}`
      ),
      "",
      `## Dependency Links (${depLinks.length})`,
      ...depLinks.map((l) => `- ${l.source_label} --(${l.link_type})--> ${l.target_label}${l.reason ? ` (${l.reason})` : ""}`),
      "",
      `## Deliverables & Acceptance Criteria (${delivList.length})`,
      ...delivList.map(
        (d) =>
          `- **${d.code || "DEL"}** ${d.title} [${d.approval_status || "proposed"}${d.is_completed ? ", Completed" : ""}] (${d.phase}) — ${d.acceptance_criteria || "Acceptance criteria pending"}`
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const safeName = project.title.replace(/[^a-zA-Z0-9_-]+/g, "_") || "ClarityFlow";
    a.download = `${safeName}_Technical_Spec.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setActionFeedback("Technical specification (.md) exported.");
  };

  const handleDownloadRequirementsCsv = () => {
    if (!project) return;
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [
      ["Code", "Title", "Category", "Priority", "Status", "Confidence", "Description", "Source Quote"].map(esc).join(","),
      ...(project.requirements || []).map((r) =>
        [
          r.code,
          r.title,
          r.category,
          r.priority,
          r.status,
          `${Math.round((r.confidence || 0) * 100)}%`,
          r.description,
          r.source_statement || "",
        ]
          .map(esc)
          .join(",")
      ),
    ];
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const safeName = project.title.replace(/[^a-zA-Z0-9_-]+/g, "_") || "ClarityFlow";
    a.download = `${safeName}_Requirements.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setActionFeedback("Requirements CSV exported.");
  };

  const handleToggleDeliverableCompleted = async (delivId: string, currentCompleted: boolean) => {
    if (!project || mutatingDelivId) return;
    setMutatingDelivId(delivId);
    setActionError("");
    setActionFeedback("");
    try {
      await api.updateDeliverable(project.id, delivId, { is_completed: !currentCompleted });
      await loadWorkspace({ silent: true });
      void refreshWorkspace({ silent: true });
      setActionFeedback(!currentCompleted ? "Deliverable marked completed." : "Deliverable reopened.");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to update deliverable progress.");
    } finally {
      setMutatingDelivId(null);
    }
  };

  const handleSetDeliverableState = async (
    delivId: string,
    approval_status: "approved" | "implemented" | "verified"
  ) => {
    if (!project || mutatingDelivId) return;
    setMutatingDelivId(delivId);
    setActionError("");
    setActionFeedback("");
    try {
      await api.approveDeliverableStatus(project.id, delivId, approval_status);
      await loadWorkspace({ silent: true });
      void refreshWorkspace({ silent: true });
      setActionFeedback(`Deliverable updated to ${approval_status}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to update deliverable state.");
    } finally {
      setMutatingDelivId(null);
    }
  };

  const handleResolveFlag = async (flagId: string, status: "resolved" | "dismissed") => {
    if (!project || flagBusyId) return;
    setFlagBusyId(flagId);
    setActionError("");
    setActionFeedback("");
    try {
      await api.resolveImpactFlag(project.id, flagId, status);
      await loadWorkspace({ silent: true });
      setActionFeedback(`Dependency impact flag marked ${status}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to update impact flag.");
    } finally {
      setFlagBusyId(null);
    }
  };

  const handleUpdateDeliveryStatus = async (
    nextStatus: "in_progress" | "ready_for_review" | "completed" | "on_hold"
  ) => {
    if (!project || updatingStatus) return;
    setUpdatingStatus(true);
    setActionError("");
    setActionFeedback("");
    try {
      await api.updateDeliveryStatus(project.id, {
        status: nextStatus,
        notes: closureNotes,
        expected_version: project.version,
      });
      await loadWorkspace({ silent: true });
      await refreshWorkspace({ silent: true });
      setActionFeedback(
        nextStatus === "completed"
          ? "Project delivery marked Completed and permanently recorded."
          : nextStatus === "ready_for_review"
          ? "Project submitted for Final Delivery Review."
          : `Delivery status updated to ${DELIVERY_STATUS_META[nextStatus]?.label || nextStatus}.`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to update delivery status.");
    } finally {
      setUpdatingStatus(false);
    }
  };

  if (!projectId) {
    return (
      <EmptyState
        icon={Code2}
        title="No project selected"
        description="Approve Stage 5 on a project and click Hand Over to Development, or pick an assigned project from Developer Portfolio."
        action={
          <Link to="/app/team-dashboard" className="btn btn-primary">
            Open Developer Portfolio
          </Link>
        }
      />
    );
  }

  if (loading) {
    return <div className="card">Loading separate Developer Workspace &amp; delivery context...</div>;
  }

  if (error || !project) {
    return (
      <div className="card" style={{ display: "grid", gap: 12 }}>
        <div className="alert alert-error">{error || "Developer Workspace unavailable."}</div>
        <div className="action-bar-wrap">
          <button type="button" className="btn btn-secondary" onClick={handleReturnCustomer}>
            <ArrowLeft size={15} />
            <span>Return to Customer Mode</span>
          </button>
        </div>
      </div>
    );
  }

  const reqs = project.requirements || [];
  const links = project.links || [];
  const impactFlags = project.impact_flags || [];
  const deliverables = project.deliverables || [];
  const devPlan = project.developer_recommendations;
  const deliverySummary: DeliverySummary = project.delivery_summary || {
    delivery_status: project.delivery_status || "not_handed_over",
    is_scope_approved: Boolean(project.brief?.approved_at),
    approved_scope_version: project.approved_scope_version,
    brief_approved_at: project.brief?.approved_at || null,
    handed_over_at: project.handed_over_at || null,
    closure_submitted_at: project.closure_submitted_at || null,
    closure_completed_at: project.closure_completed_at || null,
    closure_completed_by_name: project.closure_completed_by_name || "",
    closure_notes: project.closure_notes || "",
    total_requirements_count: reqs.length,
    confirmed_requirements_count: reqs.filter((r) => ["confirmed", "client_selected"].includes(r.status)).length,
    outstanding_requirements_count: reqs.filter((r) => ["conflicting", "missing", "ambiguous", "unresolved"].includes(r.status)).length,
    critical_conflicts_count: reqs.filter((r) => r.status === "conflicting").length,
    active_deliverables_count: deliverables.filter((d) => !["rejected", "deferred"].includes(d.approval_status || "proposed")).length,
    completed_deliverables_count: deliverables.filter((d) => !["rejected", "deferred"].includes(d.approval_status || "proposed") && (d.is_completed || ["implemented", "verified"].includes(d.approval_status || ""))).length,
    verified_deliverables_count: deliverables.filter((d) => d.approval_status === "verified").length,
    outstanding_deliverables_count: deliverables.filter((d) => !["rejected", "deferred"].includes(d.approval_status || "proposed") && !(d.is_completed || ["implemented", "verified"].includes(d.approval_status || ""))).length,
    dependency_links_count: links.length,
    open_impact_flags_count: impactFlags.filter((f) => f.status === "open").length,
    pending_questions_count: project.clarifications.filter((q) => ["pending", "unresolved"].includes(q.status)).length,
    pending_change_requests_count: (project.change_requests || []).filter((c) => c.status === "pending").length,
    can_mark_completed: false,
    blocking_reasons: ["Calculating completion criteria..."],
  };

  const currentDeliveryStatus = deliverySummary.delivery_status || "not_handed_over";
  const statusMeta = DELIVERY_STATUS_META[currentDeliveryStatus] || DELIVERY_STATUS_META.in_progress;
  const activeDeliverables = deliverables.filter(
    (d) => !["rejected", "deferred"].includes(d.approval_status || "proposed")
  );
  const completedDeliverables = activeDeliverables.filter(
    (d) => d.is_completed || ["implemented", "verified"].includes(d.approval_status || "")
  );
  const outstandingDeliverables = activeDeliverables.filter((d) => !completedDeliverables.includes(d));
  const openImpactFlags = impactFlags.filter((f) => f.status === "open");
  const isNfr = (c: string) => ["non_functional", "security_compliance", "constraint"].includes(c);

  const filteredReqs = reqs.filter((r) => {
    if (reqFilter === "functional" && isNfr(r.category)) return false;
    if (reqFilter === "non_functional" && !isNfr(r.category)) return false;
    if (reqSearch.trim()) {
      const q = reqSearch.trim().toLowerCase();
      return (
        r.code.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const unresolvedTech = reqs.filter((r) =>
    ["conflicting", "missing", "ambiguous", "unresolved"].includes(r.status)
  );

  return (
    <div>
      {/* Dedicated Separate Developer Workspace Purple Gradient Header */}
      <div className="purple-banner" style={{ marginBottom: 18 }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 16,
          }}
        >
          <div style={{ flex: "1 1 360px", minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
              <span
                className="badge"
                style={{ background: "rgba(255,255,255,0.18)", color: "#ffffff", borderColor: "rgba(255,255,255,0.3)" }}
              >
                <Code2 size={13} /> Separate Developer Workspace
              </span>
              <span className={`badge ${statusMeta.badgeClass}`}>
                Delivery: {statusMeta.label}
              </span>
              {project.is_scope_frozen ? (
                <span className="badge badge-confirmed">
                  <ShieldCheck size={13} /> Approved Scope v{project.approved_scope_version ?? 1}
                </span>
              ) : (
                <span className="badge badge-ambiguous">Draft Technical Baseline</span>
              )}
            </div>
            <h1 className="page-title" style={{ margin: 0 }}>
              {project.title} — Technical Delivery Workspace
            </h1>
            <p className="page-subtitle" style={{ marginTop: 6 }}>
              {project.domain} · {reqs.length} requirements · {completedDeliverables.length}/{activeDeliverables.length} deliverables complete · {links.length} dependency links · Open impact flags: {openImpactFlags.length}
            </p>
          </div>

          <div className="action-bar-wrap">
            <button
              type="button"
              className="btn btn-primary"
              disabled={exportingPdf}
              onClick={() => void handleExportPdf()}
            >
              <FileDown size={15} />
              <span>{exportingPdf ? "Generating PDF..." : "Export Project Brief (PDF)"}</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={downloadingPkg}
              onClick={() => void handleDownloadHandover()}
            >
              <FileDown size={15} />
              <span>{downloadingPkg ? "Exporting..." : "Handover Package (.json)"}</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleDownloadTechSpecMarkdown}
            >
              <FileText size={15} />
              <span>Technical Spec (.md)</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleReturnCustomer}
            >
              <ArrowLeft size={15} />
              <span>Return to Customer Mode</span>
            </button>
          </div>
        </div>
      </div>

      {handoverConfirmedParam && (
        <div className="alert alert-success" role="status" style={{ marginBottom: 14 }}>
          <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
          <div>
            <strong>Handover Confirmed:</strong> Approved project scope v{project.approved_scope_version ?? project.version ?? 1} has been transferred into this dedicated Developer Workspace with all requirements, dependencies, deliverables, and risk records preserved.
          </div>
        </div>
      )}

      {currentDeliveryStatus === "completed" && (
        <div
          className="card"
          style={{
            marginBottom: 16,
            background: "var(--action-soft)",
            border: "2px solid var(--action)",
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, color: "var(--action)" }}>
              <ShieldCheck size={19} />
              <span>Project Delivery Completed &amp; Closed</span>
            </div>
            <p style={{ margin: "4px 0 0", fontSize: "0.88rem", color: "var(--text-primary)" }}>
              Completed {deliverySummary.closure_completed_at ? new Date(deliverySummary.closure_completed_at).toLocaleString() : ""}
              {deliverySummary.closure_completed_by_name ? ` by ${deliverySummary.closure_completed_by_name}` : ""} · Scope v{deliverySummary.approved_scope_version ?? project.version ?? 1} preserved. Revisit deliverables, history, or exports anytime without restarting the workflow.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => selectTab("completion")}
          >
            <ClipboardCheck size={14} />
            <span>View Delivery Closure Summary</span>
          </button>
        </div>
      )}

      {actionError && <div className="alert alert-error">{actionError}</div>}
      {actionFeedback && <div className="alert alert-success">{actionFeedback}</div>}

      {/* Organised Developer Workspace Tab Bar */}
      <div className="card card-compact" style={{ marginBottom: 16 }}>
        <div className="action-bar-wrap">
          <button
            type="button"
            className={`btn btn-sm ${activeTab === "architecture" ? "btn-primary" : "btn-secondary"}`}
            onClick={() => selectTab("architecture")}
          >
            <Cpu size={14} />
            <span>Architecture &amp; Stack</span>
          </button>
          <button
            type="button"
            className={`btn btn-sm ${activeTab === "requirements" ? "btn-primary" : "btn-secondary"}`}
            onClick={() => selectTab("requirements")}
          >
            <Layers size={14} />
            <span>Requirements ({reqs.length})</span>
          </button>
          <button
            type="button"
            className={`btn btn-sm ${activeTab === "dependencies" ? "btn-primary" : "btn-secondary"}`}
            onClick={() => selectTab("dependencies")}
          >
            <GitBranch size={14} />
            <span>Dependencies &amp; Impact ({links.length})</span>
          </button>
          <button
            type="button"
            className={`btn btn-sm ${activeTab === "deliverables" ? "btn-primary" : "btn-secondary"}`}
            onClick={() => selectTab("deliverables")}
          >
            <CheckCircle2 size={14} />
            <span>Deliverables &amp; Criteria ({completedDeliverables.length}/{activeDeliverables.length})</span>
          </button>
          <button
            type="button"
            className={`btn btn-sm ${activeTab === "completion" ? "btn-primary" : "btn-secondary"}`}
            onClick={() => selectTab("completion")}
          >
            <ClipboardCheck size={14} />
            <span>Completion &amp; Closure</span>
          </button>
          <button
            type="button"
            className={`btn btn-sm ${activeTab === "history" ? "btn-primary" : "btn-secondary"}`}
            onClick={() => selectTab("history")}
          >
            <History size={14} />
            <span>Version &amp; Handover History</span>
          </button>
        </div>
      </div>

      {/* TAB 1: ARCHITECTURE, FEASIBILITY & STACK */}
      {activeTab === "architecture" && (
        <div style={{ display: "grid", gap: 16 }}>
          <ReadinessAssessmentCard readiness={project.readiness_assessment} />

          <BudgetAssessmentCard
            assessment={project.budget_assessment}
            technicalView
          />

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
              answeredQuestionsCount={project.clarifications.filter((q) => q.status === "answered").length}
            />
          </div>

          {devPlan && (
            <div className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700 }}>
                    Architecture, Tech Stack &amp; Team Composition
                  </h2>
                  <span className="badge badge-client_selected">
                    Complexity: {devPlan.complexity_level}
                  </span>
                </div>
                <div className="action-bar-wrap">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleDownloadTechSpecMarkdown}
                  >
                    <FileText size={14} />
                    <span>Download Technical Spec (.md)</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => selectTab("completion")}
                  >
                    <ClipboardCheck size={14} />
                    <span>Open Completion &amp; Closure</span>
                  </button>
                </div>
              </div>
              <p style={{ margin: "0 0 12px", fontSize: "0.84rem", color: "var(--text-secondary)" }}>
                {devPlan.indicative_note}
              </p>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 10, marginBottom: 14 }}>
                {devPlan.recommended_roles.map((r) => (
                  <div key={r.role} style={{ padding: 10, borderRadius: 8, border: "1px solid var(--border-subtle)", background: "var(--bg-surface)" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: "0.88rem" }}>
                      <Users size={14} style={{ color: "var(--accent)" }} />
                      <span>{r.count}x {r.role}</span>
                    </div>
                    <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)", marginTop: 4 }}>{r.why}</div>
                    {r.skills.length > 0 && (
                      <div style={{ marginTop: 6, display: "flex", flexWrap: "wrap", gap: 4 }}>
                        {r.skills.map((sk) => (
                          <span key={sk} className="badge badge-neutral" style={{ fontSize: "0.7rem" }}>
                            {sk}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div style={{ display: "grid", gap: 10, fontSize: "0.86rem" }}>
                {devPlan.architecture_options.length > 0 && (
                  <div>
                    <strong>Recommended Architecture Options:</strong>
                    <ul style={{ margin: "4px 0 0", paddingLeft: 18, color: "var(--text-secondary)" }}>
                      {devPlan.architecture_options.map((opt, idx) => (
                        <li key={idx}>{opt}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {devPlan.key_integrations.length > 0 && (
                  <div>
                    <strong>Integration Endpoints:</strong>{" "}
                    <span style={{ color: "var(--text-secondary)" }}>{devPlan.key_integrations.join(" · ")}</span>
                  </div>
                )}
                {devPlan.security_considerations.length > 0 && (
                  <div>
                    <strong>Security &amp; Non-Functional Baseline:</strong>
                    <ul style={{ margin: "4px 0 0", paddingLeft: 18, color: "var(--text-secondary)" }}>
                      {devPlan.security_considerations.map((s, idx) => (
                        <li key={idx}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
              {techStats && (
                <div style={{ marginTop: 10, fontSize: "0.78rem", color: "var(--text-muted)" }} className="mono">
                  Server Snapshot Stats: {String(techStats.requirements_count ?? reqs.length)} reqs · {String(techStats.dependency_links_count ?? links.length)} links · {String(techStats.impact_flags_open ?? 0)} open impact flags
                </div>
              )}
            </div>
          )}

          {(project.expert_recommendations || []).filter((r) => r.decision_status !== "dismissed").map((rec) => (
            <ExpertRecommendationCard key={rec.key} rec={rec} technicalView isOwner={false} />
          ))}
        </div>
      )}

      {/* TAB 2: TECHNICAL REQUIREMENTS */}
      {activeTab === "requirements" && (
        <div className="card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
            <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700 }}>
              Structured Requirements &amp; Source Traceability
            </h2>
            <div className="action-bar-wrap">
              <button type="button" className={`btn btn-sm ${reqFilter === "all" ? "btn-primary" : "btn-secondary"}`} onClick={() => setReqFilter("all")}>
                All ({reqs.length})
              </button>
              <button type="button" className={`btn btn-sm ${reqFilter === "functional" ? "btn-primary" : "btn-secondary"}`} onClick={() => setReqFilter("functional")}>
                Functional ({reqs.filter((r) => !isNfr(r.category)).length})
              </button>
              <button type="button" className={`btn btn-sm ${reqFilter === "non_functional" ? "btn-primary" : "btn-secondary"}`} onClick={() => setReqFilter("non_functional")}>
                Non-Functional ({reqs.filter((r) => isNfr(r.category)).length})
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleDownloadRequirementsCsv}
              >
                <FileDown size={14} />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          <div className="field" style={{ marginBottom: 14 }}>
            <input
              type="search"
              className="input"
              placeholder="Filter requirements by code (e.g. REQ-001), keyword, or description..."
              value={reqSearch}
              onChange={(e) => setReqSearch(e.target.value)}
            />
          </div>

          <div style={{ display: "grid", gap: 10 }}>
            {filteredReqs.length === 0 ? (
              <p style={{ margin: 0, color: "var(--text-muted)" }}>No requirements match your current filter.</p>
            ) : (
              filteredReqs.map((r) => (
                <div key={r.id} className="card card-compact" style={{ background: "var(--bg-surface)" }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 4 }}>
                    <span className="mono" style={{ fontWeight: 700, color: "var(--accent)", fontSize: "0.8rem" }}>{r.code}</span>
                    <RequirementStatusBadge status={r.status} />
                    <PriorityBadge priority={r.priority} />
                    <span className="badge badge-neutral">{r.category} · {Math.round((r.confidence || 0) * 100)}%</span>
                  </div>
                  <strong style={{ display: "block", fontSize: "0.95rem" }}>{r.title}</strong>
                  <p style={{ margin: "2px 0 0", fontSize: "0.85rem", color: "var(--text-secondary)" }}>{r.description}</p>
                  {r.source_statement && (
                    <div style={{ marginTop: 6, fontSize: "0.78rem", color: "var(--text-muted)" }}>
                      <strong>Client Source Quote:</strong> &ldquo;{r.source_statement}&rdquo;
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: DEPENDENCIES & IMPACT */}
      {activeTab === "dependencies" && (
        <div style={{ display: "grid", gap: 16 }}>
          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
              <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700 }}>
                Dependency Graph &amp; Change-Impact Flags ({links.length} links)
              </h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => selectTab("history")}
              >
                <History size={14} />
                <span>Inspect Version &amp; Snapshot Diffs</span>
              </button>
            </div>
            {links.length === 0 ? (
              <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.88rem" }}>No dependency edges recorded yet.</p>
            ) : (
              <div style={{ display: "grid", gap: 8 }}>
                {links.map((l) => (
                  <div key={l.id} style={{ padding: 10, borderRadius: 8, border: "1px solid var(--border-subtle)", background: "var(--bg-surface)", fontSize: "0.85rem" }}>
                    <strong>{l.source_label}</strong> → <span className="badge badge-client_selected">{l.link_type}</span> → <strong>{l.target_label}</strong>
                    {l.reason && <div style={{ color: "var(--text-secondary)", marginTop: 3 }}>{l.reason}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            <h2 style={{ margin: "0 0 10px", fontSize: "1.1rem", fontWeight: 700 }}>
              Open Impact Flags ({openImpactFlags.length}) &amp; Unresolved Technical Decisions ({unresolvedTech.length})
            </h2>
            {openImpactFlags.length === 0 && unresolvedTech.length === 0 ? (
              <div className="alert alert-success">No open dependency change impacts or unresolved technical blockers.</div>
            ) : (
              <div style={{ display: "grid", gap: 8 }}>
                {openImpactFlags.map((f) => (
                  <div
                    key={f.id}
                    className="alert alert-warning"
                    style={{ margin: 0, justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}
                  >
                    <div style={{ flex: "1 1 260px" }}>
                      <strong><AlertTriangle size={14} /> Impact Flag: {f.trigger_code} → {f.target_label}</strong>
                      <div style={{ fontSize: "0.82rem", marginTop: 3 }}>{f.path_explanation}</div>
                    </div>
                    <div className="action-bar-wrap">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={flagBusyId === f.id}
                        onClick={() => void handleResolveFlag(f.id, "resolved")}
                      >
                        Resolve
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={flagBusyId === f.id}
                        onClick={() => void handleResolveFlag(f.id, "dismissed")}
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                ))}
                {unresolvedTech.map((r) => (
                  <div key={r.id} style={{ padding: 10, borderRadius: 8, border: "1px solid var(--border-subtle)", fontSize: "0.84rem" }}>
                    <span className="mono" style={{ marginRight: 6 }}>{r.code}</span>
                    <strong>{r.title}</strong>{" "}
                    <span className="badge badge-conflicting"><ShieldAlert size={11} /> {r.status}</span>
                    {r.rationale && <div style={{ color: "var(--text-secondary)", marginTop: 3 }}>{r.rationale}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: DELIVERABLES, ACCEPTANCE CRITERIA & DECISION REGISTER */}
      {activeTab === "deliverables" && (
        <div style={{ display: "grid", gap: 16 }}>
          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700 }}>
                  Deliverables Execution &amp; Acceptance Criteria ({completedDeliverables.length}/{activeDeliverables.length} Complete)
                </h2>
                <p style={{ margin: "3px 0 0", fontSize: "0.84rem", color: "var(--text-secondary)" }}>
                  Mark deliverables implemented, verified, or completed only as engineering work actually finishes.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => selectTab("completion")}
              >
                <ClipboardCheck size={14} />
                <span>Review Completion Summary</span>
              </button>
            </div>

            {deliverables.length === 0 ? (
              <p style={{ margin: 0, color: "var(--text-muted)" }}>No deliverables recorded for this project yet.</p>
            ) : (
              <div style={{ display: "grid", gap: 10 }}>
                {deliverables.map((d) => {
                  const busy = mutatingDelivId === d.id;
                  const statusStr = d.approval_status || (d.is_confirmed ? "approved" : "proposed");
                  return (
                    <div
                      key={d.id}
                      className="card card-compact"
                      style={{
                        borderLeft: d.is_completed ? "4px solid var(--action)" : "4px solid var(--accent)",
                        background: "var(--bg-surface)",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
                        <div style={{ flex: "1 1 280px" }}>
                          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 4 }}>
                            {d.code && <span className="mono" style={{ fontWeight: 700, color: "var(--accent)", fontSize: "0.8rem" }}>{d.code}</span>}
                            <strong style={{ fontSize: "0.95rem" }}>{d.title}</strong>
                            <ApprovalStatusBadge status={statusStr} />
                            {d.is_completed && <span className="badge badge-confirmed">Completed</span>}
                            <PriorityBadge priority={d.priority} />
                            <span className="badge badge-neutral">{d.phase}</span>
                          </div>
                          {d.acceptance_criteria && (
                            <div style={{ fontSize: "0.83rem", color: "var(--text-secondary)", marginTop: 4 }}>
                              <strong>Acceptance Criteria:</strong> {d.acceptance_criteria}
                            </div>
                          )}
                          {d.related_requirement_codes && d.related_requirement_codes.length > 0 && (
                            <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginTop: 3 }}>
                              <strong>Linked Requirements:</strong> {d.related_requirement_codes.join(", ")}
                            </div>
                          )}
                        </div>
                        <div className="action-bar-wrap">
                          <button
                            type="button"
                            className={`btn btn-sm ${d.is_completed ? "btn-secondary" : "btn-primary"}`}
                            disabled={busy}
                            onClick={() => void handleToggleDeliverableCompleted(d.id, d.is_completed)}
                          >
                            <CheckCircle2 size={14} />
                            <span>{d.is_completed ? "Reopen" : "Mark Completed"}</span>
                          </button>
                          {statusStr !== "implemented" && statusStr !== "verified" && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={busy}
                              onClick={() => void handleSetDeliverableState(d.id, "implemented")}
                            >
                              Mark Implemented
                            </button>
                          )}
                          {statusStr !== "verified" && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={busy}
                              onClick={() => void handleSetDeliverableState(d.id, "verified")}
                            >
                              Verify Criteria
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="card">
            <h2 style={{ margin: "0 0 10px", fontSize: "1.1rem", fontWeight: 700 }}>
              Requirement-to-Deliverable Traceability Matrix
            </h2>
            <div style={{ display: "grid", gap: 8 }}>
              {(project.traceability_matrix || []).map((row) => (
                <div key={row.requirement_id} style={{ padding: 10, borderRadius: 8, border: "1px solid var(--border-subtle)", background: "var(--bg-surface)", fontSize: "0.84rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                    <strong><span className="mono">{row.requirement_code}</span>: {row.requirement_title}</strong>
                    <span className={`badge ${row.criteria_status === "confirmed" ? "badge-confirmed" : "badge-ambiguous"}`}>
                      {row.criteria_status === "confirmed" ? "Confirmed Criteria" : "Proposed Criteria"}
                    </span>
                  </div>
                  <div style={{ color: "var(--text-secondary)", marginTop: 4 }}>
                    <strong>Deliverables:</strong> {row.deliverable_titles.join(", ") || "Unmapped"}
                  </div>
                  <div style={{ color: "var(--text-secondary)", marginTop: 2 }}>
                    <strong>Acceptance Criteria:</strong> {row.acceptance_criteria}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {project.decision_register && (
            <div className="card">
              <h2 style={{ margin: "0 0 10px", fontSize: "1.1rem", fontWeight: 700 }}>
                Permanent Decision &amp; Assumption Register
              </h2>
              <div style={{ display: "grid", gap: 6 }}>
                {project.decision_register.entries.slice(0, 30).map((e, i) => (
                  <div key={i} style={{ padding: 8, borderRadius: 6, border: "1px solid var(--border-subtle)", fontSize: "0.82rem" }}>
                    <strong>{e.item}</strong> <span className="badge badge-neutral">{e.status} · {e.actor}</span>
                    {e.rationale && <div style={{ color: "var(--text-secondary)", marginTop: 2 }}>{e.rationale}</div>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: PROJECT COMPLETION / DELIVERY SUMMARY & FINAL CLOSURE */}
      {activeTab === "completion" && (
        <div style={{ display: "grid", gap: 16 }}>
          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: 14 }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
                  <span className={`badge ${statusMeta.badgeClass}`}>
                    Delivery Status: {statusMeta.label}
                  </span>
                  {deliverySummary.is_scope_approved && (
                    <span className="badge badge-confirmed">
                      Approved Scope v{deliverySummary.approved_scope_version ?? 1}
                    </span>
                  )}
                </div>
                <h2 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 700 }}>
                  Project Completion &amp; Final Delivery Summary
                </h2>
                <p style={{ margin: "4px 0 0", fontSize: "0.88rem", color: "var(--text-secondary)" }}>
                  {statusMeta.desc}
                </p>
              </div>
              <div className="action-bar-wrap">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={exportingPdf}
                  onClick={() => void handleExportPdf()}
                >
                  <FileDown size={14} />
                  <span>{exportingPdf ? "Generating..." : "Final Project Brief (PDF)"}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={downloadingPkg}
                  onClick={() => void handleDownloadHandover()}
                >
                  <FileDown size={14} />
                  <span>Handover Package (.json)</span>
                </button>
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                gap: 10,
                marginBottom: 16,
              }}
            >
              <div style={{ padding: 12, borderRadius: 8, border: "1px solid var(--border-subtle)", background: "var(--bg-subtle)" }}>
                <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", fontWeight: 600 }}>Approved Scope Baseline</div>
                <div style={{ fontSize: "1.05rem", fontWeight: 700, marginTop: 2 }}>
                  {deliverySummary.is_scope_approved ? `Locked · v${deliverySummary.approved_scope_version ?? 1}` : "Pending Customer Approval"}
                </div>
                {deliverySummary.handed_over_at && (
                  <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: 2 }}>
                    Handed over {new Date(deliverySummary.handed_over_at).toLocaleDateString()}
                  </div>
                )}
              </div>

              <div style={{ padding: 12, borderRadius: 8, border: "1px solid var(--border-subtle)" }}>
                <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", fontWeight: 600 }}>Deliverables Completed</div>
                <div style={{ fontSize: "1.05rem", fontWeight: 700, marginTop: 2, color: "var(--action)" }}>
                  {deliverySummary.completed_deliverables_count} / {deliverySummary.active_deliverables_count} Active
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: 2 }}>
                  {deliverySummary.verified_deliverables_count} criteria verified
                </div>
              </div>

              <div style={{ padding: 12, borderRadius: 8, border: "1px solid var(--border-subtle)" }}>
                <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", fontWeight: 600 }}>Requirements &amp; Dependencies</div>
                <div style={{ fontSize: "1.05rem", fontWeight: 700, marginTop: 2 }}>
                  {deliverySummary.confirmed_requirements_count} / {deliverySummary.total_requirements_count} Confirmed
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: 2 }}>
                  {deliverySummary.dependency_links_count} links · {deliverySummary.open_impact_flags_count} open flags
                </div>
              </div>

              <div style={{ padding: 12, borderRadius: 8, border: "1px solid var(--border-subtle)" }}>
                <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", fontWeight: 600 }}>Pending Decisions / CRs</div>
                <div style={{ fontSize: "1.05rem", fontWeight: 700, marginTop: 2 }}>
                  {deliverySummary.pending_questions_count} Qs · {deliverySummary.pending_change_requests_count} CRs
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: 2 }}>
                  {deliverySummary.outstanding_requirements_count} open requirement gaps
                </div>
              </div>
            </div>

            {/* Completed vs Outstanding Work Side-by-Side */}
            <div className="two-col-grid" style={{ gap: 16 }}>
              <div style={{ padding: 14, borderRadius: 8, border: "1px solid var(--border-subtle)", background: "var(--action-soft)" }}>
                <h3 style={{ margin: "0 0 8px", fontSize: "0.96rem", fontWeight: 700, color: "var(--action)" }}>
                  Completed Deliverables ({completedDeliverables.length})
                </h3>
                {completedDeliverables.length === 0 ? (
                  <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--text-secondary)" }}>
                    No deliverables have been completed yet. Update progress in the Deliverables &amp; Criteria tab.
                  </p>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6, fontSize: "0.85rem" }}>
                    {completedDeliverables.map((d) => (
                      <li key={d.id}>
                        <strong>{d.code ? `${d.code}: ` : ""}{d.title}</strong>{" "}
                        <span className="badge badge-neutral">{d.approval_status || "completed"}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div style={{ padding: 14, borderRadius: 8, border: "1px solid var(--border-subtle)", background: "var(--bg-subtle)" }}>
                <h3 style={{ margin: "0 0 8px", fontSize: "0.96rem", fontWeight: 700, color: "var(--accent)" }}>
                  Outstanding Work &amp; Open Blockers ({outstandingDeliverables.length + unresolvedTech.length + openImpactFlags.length})
                </h3>
                {outstandingDeliverables.length === 0 && unresolvedTech.length === 0 && openImpactFlags.length === 0 ? (
                  <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--action)", fontWeight: 600 }}>
                    All active deliverables are completed and zero critical conflicts or open impact flags remain.
                  </p>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6, fontSize: "0.85rem", color: "var(--text-secondary)" }}>
                    {outstandingDeliverables.map((d) => (
                      <li key={d.id}>
                        Deliverable pending: <strong>{d.code ? `${d.code}: ` : ""}{d.title}</strong>
                      </li>
                    ))}
                    {openImpactFlags.map((f) => (
                      <li key={f.id}>
                        Open impact flag: {f.trigger_code} → {f.target_label}
                      </li>
                    ))}
                    {unresolvedTech.slice(0, 8).map((r) => (
                      <li key={r.id}>
                        Unresolved requirement ({r.status}): <strong>{r.code}</strong> {r.title}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>

          {/* Final Review Submission & Project Closure Card */}
          <div className="card">
            <h3 style={{ margin: "0 0 8px", fontSize: "1.05rem", fontWeight: 700 }}>
              Final Project Review &amp; Closure Controls
            </h3>
            <p style={{ margin: "0 0 12px", fontSize: "0.86rem", color: "var(--text-secondary)" }}>
              Submit completed delivery work for final review, place delivery on hold if blocked, or formally complete &amp; close the project once every required condition passes.
            </p>

            {!deliverySummary.can_mark_completed && (
              <div className="alert alert-warning" style={{ flexDirection: "column", alignItems: "flex-start", gap: 6, marginBottom: 14 }}>
                <strong>Required before marking Project Completed:</strong>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: "0.84rem" }}>
                  {deliverySummary.blocking_reasons.map((reason, idx) => (
                    <li key={idx}>{reason}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="field">
              <label htmlFor="closure-notes">Final Delivery / Handover Closure Notes</label>
              <textarea
                id="closure-notes"
                className="textarea"
                rows={3}
                placeholder="Summarize verification results, release notes, or review blockers..."
                value={closureNotes}
                onChange={(e) => setClosureNotes(e.target.value)}
              />
            </div>

            <div className="action-bar-wrap">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={updatingStatus}
                onClick={() => void handleUpdateDeliveryStatus("in_progress")}
              >
                <Flag size={15} />
                <span>Set In Progress</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={updatingStatus || deliverySummary.completed_deliverables_count === 0}
                title={deliverySummary.completed_deliverables_count === 0 ? "Complete at least one deliverable before submitting for review." : ""}
                onClick={() => void handleUpdateDeliveryStatus("ready_for_review")}
              >
                <Send size={15} />
                <span>Submit for Final Review</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={updatingStatus}
                onClick={() => void handleUpdateDeliveryStatus("on_hold")}
              >
                <PauseCircle size={15} />
                <span>Place On Hold</span>
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={updatingStatus || !deliverySummary.can_mark_completed}
                title={
                  deliverySummary.can_mark_completed
                    ? "Confirm all delivery conditions are met and close the project"
                    : deliverySummary.blocking_reasons.join(" ")
                }
                onClick={() => void handleUpdateDeliveryStatus("completed")}
              >
                <ShieldCheck size={16} />
                <span>{currentDeliveryStatus === "completed" ? "Update Closure Record" : "Complete & Close Project"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: VERSION, SNAPSHOT & HANDOVER HISTORY */}
      {activeTab === "history" && (
        <div style={{ display: "grid", gap: 16 }}>
          <div className="card">
            <h2 style={{ margin: "0 0 12px", fontSize: "1.1rem", fontWeight: 700 }}>
              Project Handover, Scope &amp; Delivery Audit History ({historyItems.length})
            </h2>
            {historyItems.length === 0 ? (
              <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.88rem" }}>No activity events logged yet.</p>
            ) : (
              <div style={{ display: "grid", gap: 8 }}>
                {historyItems.map((h) => (
                  <div
                    key={h.id}
                    style={{
                      padding: 10,
                      borderRadius: 8,
                      border: "1px solid var(--border-subtle)",
                      background: "var(--bg-surface)",
                      display: "flex",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 8,
                    }}
                  >
                    <div>
                      <span className="badge badge-neutral" style={{ marginRight: 8 }}>{h.action_type}</span>
                      <strong style={{ fontSize: "0.9rem" }}>{h.summary}</strong>
                      <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginTop: 3 }}>
                        By {h.actor_name || "System"}
                      </div>
                    </div>
                    <span className="mono" style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>
                      {new Date(h.created_at).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            <h2 style={{ margin: "0 0 10px", fontSize: "1.05rem", fontWeight: 700 }}>
              Requirement Version Snapshots ({(project.requirement_versions || []).length})
            </h2>
            {(project.requirement_versions || []).length === 0 ? (
              <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.86rem" }}>No requirement snapshots recorded yet.</p>
            ) : (
              <div style={{ display: "grid", gap: 8 }}>
                {(project.requirement_versions || []).slice(0, 25).map((v) => (
                  <div key={v.id} style={{ padding: 10, borderRadius: 8, border: "1px solid var(--border-subtle)", fontSize: "0.84rem" }}>
                    <span className="mono" style={{ fontWeight: 700, color: "var(--accent)", marginRight: 8 }}>
                      {v.requirement_code} v{v.version_number}
                    </span>
                    <strong>{v.title}</strong>{" "}
                    <span className="badge badge-neutral">{v.action}</span>
                    {v.change_summary && <div style={{ color: "var(--text-secondary)", marginTop: 3 }}>{v.change_summary}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
