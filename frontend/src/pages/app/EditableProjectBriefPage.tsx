import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  FileDown,
  FileEdit,
  GitBranch,
  Lock,
  RefreshCw,
  Save,
  ShieldCheck,
} from "lucide-react";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ApiError, api } from "../../api/client";
import { BudgetAssessmentCard } from "../../components/BudgetAssessmentCard";
import { IntelligenceScorePanel } from "../../components/CertaintyMeter";
import { EmptyState } from "../../components/EmptyState";
import { ExpertRecommendationCard, ReadinessAssessmentCard } from "../../components/ExpertRecommendationCard";
import { GuidedWorkflow } from "../../components/GuidedWorkflow";
import { useAuth } from "../../context/AuthContext";
import { useI18n } from "../../context/LanguageContext";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { ProjectBrief, ProjectDetail, Requirement } from "../../types";

interface BriefSectionMeta {
  key: keyof Pick<
    ProjectBrief,
    | "executive_summary"
    | "project_context"
    | "confirmed_scope"
    | "open_questions_summary"
    | "risks_and_conflicts"
    | "deliverables_summary"
    | "timeline_and_budget"
    | "next_steps"
  >;
  number: number;
  label: string;
  helper: string;
  rows: number;
}

const BRIEF_SECTIONS: BriefSectionMeta[] = [
  {
    key: "executive_summary",
    number: 1,
    label: "Project Overview & Objectives",
    helper: "High-level project summary, business objectives, and scope posture.",
    rows: 6,
  },
  {
    key: "project_context",
    number: 2,
    label: "Stakeholders & Domain Context",
    helper: "Identified domain, stakeholder roles, platforms, and compliance notes.",
    rows: 6,
  },
  {
    key: "confirmed_scope",
    number: 3,
    label: "Scope, Requirements & Dependencies",
    helper: "Confirmed functional & non-functional requirements, constraints, dependencies, and excluded AI suggestions.",
    rows: 10,
  },
  {
    key: "open_questions_summary",
    number: 4,
    label: "Unresolved Questions & Decisions",
    helper: "Answered clarifications plus pending or unresolved decisions carried transparently.",
    rows: 7,
  },
  {
    key: "risks_and_conflicts",
    number: 5,
    label: "Assumptions, Risks & Conflicts",
    helper: "Assumptions, constraints, identified risks, and contradictions requiring resolution.",
    rows: 8,
  },
  {
    key: "deliverables_summary",
    number: 6,
    label: "Deliverables & Acceptance Criteria",
    helper: "Phased delivery milestones and testable acceptance criteria.",
    rows: 7,
  },
  {
    key: "timeline_and_budget",
    number: 7,
    label: "Timeline & Budget Information",
    helper: "Schedule expectations and budget guardrails when provided by the client.",
    rows: 5,
  },
  {
    key: "next_steps",
    number: 8,
    label: "Recommended Next Steps",
    helper: "Clear next actions and outstanding decisions before kickoff.",
    rows: 6,
  },
];

export function EditableProjectBriefPage() {
  const { projectId: routeId } = useParams();
  const navigate = useNavigate();
  const { t } = useI18n();
  const { user } = useAuth();
  const {
    activeProjectId,
    projects,
    refreshWorkspace,
    technicalView,
    setTechnicalView,
    isDeveloperAuthorized,
  } = useProjectWorkspace();
  const isDemoAccount = (user?.email || "").toLowerCase() === "client@clarityflow.demo";
  const projectId = routeId || activeProjectId || projects[0]?.id || "";

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [baselineForm, setBaselineForm] = useState<Record<string, string>>({});
  const [reviewedSections, setReviewedSections] = useState<string[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [workspaceMode, setWorkspaceMode] = useState<"full" | "edit" | "changes" | "register">("full");
  const [crType, setCrType] = useState<"add" | "modify" | "remove">("add");
  const [crTargetCode, setCrTargetCode] = useState("");
  const [crTitle, setCrTitle] = useState("");
  const [crDesc, setCrDesc] = useState("");
  const [crJustif, setCrJustif] = useState("");
  const [crBusy, setCrBusy] = useState(false);
  const [downloadingPkg, setDownloadingPkg] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [autosaving, setAutosaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [approving, setApproving] = useState(false);
  const [showApprovalConfirm, setShowApprovalConfirm] = useState(false);
  const [showHandoverConfirm, setShowHandoverConfirm] = useState(false);
  const [handingOver, setHandingOver] = useState(false);
  const [handoverAfterApprove, setHandoverAfterApprove] = useState(false);
  const [ackUnresolved, setAckUnresolved] = useState(false);
  const [approvalNotes, setApprovalNotes] = useState("");
  const [expertBusy, setExpertBusy] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [autosavedAt, setAutosavedAt] = useState<string | null>(null);
  const [resolvingSync, setResolvingSync] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const autosaveTimerRef = useRef<number | null>(null);
  const briefTopRef = useRef<HTMLDivElement | null>(null);
  const approveLockRef = useRef(false);

  const dedupLines = (text: string): string => {
    if (!text) return "";
    const seen = new Set<string>();
    const out: string[] = [];
    for (const line of text.split("\n")) {
      const norm = line
        .replace(/^- \[(?:REQ-\d+\s*\|\s*)?[A-Z_]+(?:\s*\|\s*[^\]]+)?\]\s*/i, "")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
      if (line.trim().startsWith("- ") && norm) {
        if (seen.has(norm)) continue;
        seen.add(norm);
      }
      out.push(line);
    }
    return out.join("\n");
  };

  const extractForm = (brief: ProjectBrief | null): Record<string, string> => {
    if (!brief) return {};
    return {
      executive_summary: dedupLines(brief.executive_summary || ""),
      project_context: dedupLines(brief.project_context || ""),
      confirmed_scope: dedupLines(brief.confirmed_scope || ""),
      open_questions_summary: dedupLines(brief.open_questions_summary || ""),
      risks_and_conflicts: dedupLines(brief.risks_and_conflicts || ""),
      deliverables_summary: dedupLines(brief.deliverables_summary || ""),
      timeline_and_budget: dedupLines(brief.timeline_and_budget || ""),
      next_steps: dedupLines(brief.next_steps || ""),
    };
  };

  const load = useCallback(async () => {
    if (!projectId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const detail = await api.getProjectDetail(projectId);
      setProject(detail);
      const snapshot = extractForm(detail.brief);
      setForm(snapshot);
      setBaselineForm(snapshot);
      setReviewedSections(detail.brief?.reviewed_sections || []);
      setLastSavedAt(detail.brief?.updated_at || null);
      setAutosavedAt(detail.brief?.autosaved_at || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load project brief.");
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  const isDirty = BRIEF_SECTIONS.some(
    (sec) => (form[sec.key] ?? "") !== (baselineForm[sec.key] ?? "")
  );

  const persistBrief = useCallback(
    async (opts: { isAutosave?: boolean; markReviewed?: boolean; nextReviewedSections?: string[] } = {}) => {
      if (!project) return false;
      const sectionsToSave = opts.nextReviewedSections || reviewedSections;
      if (opts.isAutosave) {
        setAutosaving(true);
      } else {
        setSaving(true);
        setError("");
        setMessage("");
      }

      try {
        const updatedBrief = await api.updateBrief(project.id, {
          ...form,
          reviewed_sections: sectionsToSave,
          mark_reviewed: opts.markReviewed,
          is_autosave: Boolean(opts.isAutosave),
          expected_version: !opts.isAutosave ? project.brief?.version : undefined,
        });
        const savedSnapshot = extractForm(updatedBrief);
        setBaselineForm(savedSnapshot);
        setReviewedSections(updatedBrief.reviewed_sections || sectionsToSave);
        setAutosavedAt(updatedBrief.autosaved_at || null);
        if (!opts.isAutosave) {
          setLastSavedAt(updatedBrief.updated_at);
        }
        setProject((prev) =>
          prev
            ? {
                ...prev,
                brief: updatedBrief,
                brief_reviewed: opts.markReviewed ? true : prev.brief_reviewed,
                last_brief_saved_at: opts.isAutosave ? prev.last_brief_saved_at : updatedBrief.updated_at,
              }
            : prev
        );
        if (!opts.isAutosave) {
          setMessage(`Saved Project Brief Revision v${updatedBrief.version}.`);
        }
        return true;
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          setError(
            `${err.message} Click "Sync Latest Analysis" or reload the page before saving again.`
          );
        } else {
          setError(err instanceof Error ? err.message : "Failed to save brief.");
        }
        return false;
      } finally {
        setAutosaving(false);
        setSaving(false);
      }
    },
    [project, form, reviewedSections]
  );

  useEffect(() => {
    if (!project || !isDirty) return;
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
    }
    autosaveTimerRef.current = window.setTimeout(() => {
      void persistBrief({ isAutosave: true });
    }, 1500);

    return () => {
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
      }
    };
  }, [form, isDirty, project, persistBrief]);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  if (!projectId) {
    return (
      <EmptyState
        icon={FileEdit}
        title="No project selected"
        description="Create a project and run scoping analysis to generate a structured project brief."
        action={
          <Link to="/app/projects/new" className="btn btn-primary">
            Create Project
          </Link>
        }
      />
    );
  }

  if (loading) return <div className="card">Loading final project brief...</div>;
  if (error && !project) {
    return (
      <div className="card" style={{ maxWidth: 680, display: "grid", gap: 12 }}>
        <div className="alert alert-error" role="alert">{error}</div>
        <div>
          <Link to="/app/client-dashboard" className="btn btn-secondary">
            <ArrowLeft size={15} />
            <span>Back to My Projects</span>
          </Link>
        </div>
      </div>
    );
  }
  if (!project) return null;
  if (!project.brief && project.requests.length === 0) {
    return (
      <EmptyState
        icon={FileEdit}
        title="Complete Step 2 (Add Client Request) first"
        description="Submit and analyze a client request before reviewing or exporting the Project Brief."
        action={
          <Link to={`/app/projects/${project.id}/request`} className="btn btn-primary">
            Go to Step 2: Add Client Request
          </Link>
        }
      />
    );
  }

  // Keep Stage 5 strictly Customer-focused; Developer Mode opens in its own separate Developer Workspace route
  const isTechMode = false;
  const isOwner = (project.my_role || "owner") === "owner";
  const activeSection = BRIEF_SECTIONS[activeIndex];
  const isSectionEdited = (key: string) => (form[key] ?? "") !== (baselineForm[key] ?? "");

  const handleSaveExplicit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next = reviewedSections.includes(activeSection.key)
      ? reviewedSections
      : [...reviewedSections, activeSection.key];
    setReviewedSections(next);
    await persistBrief({ nextReviewedSections: next });
    await refreshWorkspace();
  };

  const handleSync = async () => {
    setError("");
    setMessage("");
    setSyncing(true);
    try {
      const synced = await api.syncBrief(project.id);
      const snapshot = extractForm(synced);
      setProject((prev) => (prev ? { ...prev, brief: synced } : prev));
      setForm(snapshot);
      setBaselineForm(snapshot);
      setLastSavedAt(synced.updated_at);
      setMessage(`Synchronized brief from latest requirements & clarifications (v${synced.version}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to sync brief.");
    } finally {
      setSyncing(false);
    }
  };

  const handleDownloadMarkdown = () => {
    const markdown = [
      `# ${project.title} — ClarityFlow Project Brief`,
      `Status: ${project.brief?.approved_at ? "Scope Approved" : "Awaiting Review"} | Domain: ${project.domain} | Revision: v${project.brief?.version ?? 1}`,
      "",
      ...BRIEF_SECTIONS.map((s) => `## ${s.number}. ${s.label}\n${form[s.key] || ""}\n`),
    ].join("\n");
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const safeName = project.title.replace(/[^a-zA-Z0-9_-]+/g, "_") || "ClarityFlow";
    a.download = `${safeName}_Brief.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setMessage("Downloaded Project Brief as Markdown (.md).");
  };

  const handleCopy = async () => {
    const markdown = [
      `# ${project.title} — ClarityFlow Project Brief`,
      `Domain: ${project.domain} | Scope Certainty: ${project.certainty_score}%`,
      "",
      ...BRIEF_SECTIONS.map((s) => `## ${s.number}. ${s.label}\n${form[s.key] || ""}\n`),
    ].join("\n");

    try {
      await navigator.clipboard.writeText(markdown);
      setMessage("Structured Project Brief copied to clipboard.");
    } catch {
      setError("Clipboard access denied by browser.");
    }
  };

  const handlePdfExport = async () => {
    setError("");
    if (isDirty) {
      await persistBrief();
    }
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

  const handleResolveSync = async (
    sectionKey: string,
    resolution: "accept_system" | "keep_manual"
  ) => {
    setError("");
    setResolvingSync(true);
    try {
      const updated = await api.resolveBriefSync(project.id, sectionKey, resolution);
      const snapshot = extractForm(updated);
      setProject((prev) => (prev ? { ...prev, brief: updated } : prev));
      setForm(snapshot);
      setBaselineForm(snapshot);
      setMessage(
        resolution === "accept_system"
          ? `Applied system update to ${sectionKey} (v${updated.version}).`
          : `Kept your manual edits for ${sectionKey}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to resolve brief sync update.");
    } finally {
      setResolvingSync(false);
    }
  };

  const handleApproveScope = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || approveLockRef.current || approving) return;
    approveLockRef.current = true;
    setError("");
    setMessage("");
    setApproving(true);
    try {
      if (isDirty) {
        await persistBrief();
      }
      const approved = await api.approveProjectScope(project.id, {
        acknowledged_unresolved: ackUnresolved || (openQuestions.length === 0 && openConflictsOrMissing.length === 0),
        approval_notes: approvalNotes,
      });
      await refreshWorkspace();
      const updatedDetail = await api.getProjectDetail(project.id);
      setProject(updatedDetail);
      const snapshot = extractForm(approved);
      setForm(snapshot);
      setBaselineForm(snapshot);
      setShowApprovalConfirm(false);
      setMessage(
        `Project Scope approved (Project v${approved.approved_project_version ?? updatedDetail.version ?? 1}, Brief v${approved.version}).`
      );
      if (handoverAfterApprove) {
        setHandoverAfterApprove(false);
        if (updatedDetail.can_access_technical_view || isDeveloperAuthorized) {
          setTechnicalView(true, Boolean(updatedDetail.can_access_technical_view));
          navigate(`/app/projects/${project.id}/developer-workspace`);
          return;
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to approve project scope.");
    } finally {
      approveLockRef.current = false;
      setApproving(false);
    }
  };

  const handleExpertDecision = async (
    recKey: string,
    decision: "active" | "acknowledged" | "deferred" | "dismissed"
  ) => {
    if (!project || expertBusy) return;
    setExpertBusy(true);
    setError("");
    try {
      const updatedRecs = await api.decideExpertRecommendation(project.id, recKey, decision);
      setProject((prev) => (prev ? { ...prev, expert_recommendations: updatedRecs } : prev));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save expert decision.");
    } finally {
      setExpertBusy(false);
    }
  };

  const handleCreateChangeRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!project || crBusy || crTitle.trim().length < 3) return;
    setCrBusy(true);
    setError("");
    setMessage("");
    try {
      const cr = await api.createChangeRequest(project.id, {
        change_type: crType,
        target_requirement_code: crTargetCode.trim() || undefined,
        title: crTitle.trim(),
        description: crDesc.trim(),
        justification: crJustif.trim(),
      });
      setCrTitle("");
      setCrDesc("");
      setCrJustif("");
      setCrTargetCode("");
      const updatedDetail = await api.getProjectDetail(project.id);
      setProject(updatedDetail);
      setMessage(
        `Scope Change Request "${cr.title}" logged against Approved v${cr.baseline_version}. Owner review is required before modifying the baseline.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create change request.");
    } finally {
      setCrBusy(false);
    }
  };

  const handleDecideChangeRequest = async (crId: string, decision: "approve" | "reject") => {
    if (!project || !isOwner || crBusy) return;
    setCrBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await api.decideChangeRequest(project.id, crId, decision);
      await refreshWorkspace();
      const updatedDetail = await api.getProjectDetail(project.id);
      setProject(updatedDetail);
      setForm(extractForm(updatedDetail.brief));
      setBaselineForm(extractForm(updatedDetail.brief));
      setMessage(
        decision === "approve"
          ? `Approved Change Request "${res.title}" — created Project Scope v${updatedDetail.approved_scope_version ?? updatedDetail.version ?? 1}.`
          : `Rejected Change Request "${res.title}" — approved scope baseline preserved untouched.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to process change request decision.");
    } finally {
      setCrBusy(false);
    }
  };

  const handleDownloadHandoverPackage = async () => {
    if (!project || downloadingPkg) return;
    setDownloadingPkg(true);
    setError("");
    try {
      const pkg = await api.getHandoverPackage(project.id);
      const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const safeName = project.title.replace(/[^a-zA-Z0-9_-]+/g, "_") || "ClarityFlow";
      a.download = `${safeName}_Handover_Package.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setMessage("Downloaded complete Project Handover Package (.json).");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to download handover package.");
    } finally {
      setDownloadingPkg(false);
    }
  };

  const handleBackSave = async () => {
    if (isDirty) {
      await persistBrief();
    }
  };

  // Real saved metrics (never invent completed statuses)
  const reqs: Requirement[] = project.requirements || [];
  const confirmedReqs = reqs.filter((r) => r.status === "confirmed" || r.status === "client_selected");
  const missingOrAmbiguousReqs = reqs.filter((r) =>
    ["missing", "ambiguous", "unresolved"].includes(r.status)
  );
  const conflictReqs = reqs.filter((r) => r.status === "conflicting");
  const inferredReqs = reqs.filter((r) => r.status === "inferred");
  const suggestedOutOfScope = reqs.filter((r) => r.status === "suggested");

  const functionalReqs = reqs.filter((r) =>
    ["functional", "user_role", "integration"].includes(r.category)
  );
  const nonFunctionalReqs = reqs.filter((r) =>
    ["non_functional", "security_compliance"].includes(r.category)
  );
  const constraintReqs = reqs.filter((r) => r.category === "constraint");

  const answeredQs = (project.clarifications || []).filter(
    (q) => q.status === "answered" || q.status === "approved"
  );
  const deferredQs = (project.clarifications || []).filter(
    (q) => q.status === "deferred" || q.status === "dismissed"
  );
  const pendingQs = (project.clarifications || []).filter(
    (q) => q.status === "pending" || q.status === "unresolved"
  );
  const openQuestions = [...pendingQs, ...deferredQs];
  const openConflictsOrMissing = [...conflictReqs, ...missingOrAmbiguousReqs];

  const isScopeApproved = Boolean(project.brief?.approved_at);
  const analysisDone = reqs.length > 0;
  const briefGenerated = Boolean(project.brief);
  const allClarificationsResolved = openQuestions.length === 0 && (project.clarifications || []).length > 0;
  const linksCount = (project.links || []).length;
  const openImpacts = (project.impact_flags || []).filter((f) => f.status === "open");
  const deliverables = project.deliverables || [];
  const approvedDeliverables = deliverables.filter(
    (d) => d.is_confirmed || d.approval_status === "approved"
  );
  const latestReq = project.requests?.[0];
  const detectedCtx = (project.detected_context || {}) as Record<string, unknown>;
  const statedRoles = Array.isArray(detectedCtx.explicit_personas)
    ? (detectedCtx.explicit_personas as string[])
    : Array.isArray(detectedCtx.detected_personas)
    ? (detectedCtx.detected_personas as string[])
    : [];
  const suggestedRoles = Array.isArray(detectedCtx.suggested_stakeholders)
    ? (detectedCtx.suggested_stakeholders as string[])
    : [];

  const renderStatusPill = (req: Requirement) => {
    if (req.status === "confirmed" || req.status === "client_selected") {
      return <span className="badge badge-confirmed">Confirmed</span>;
    }
    if (req.status === "suggested") {
      return <span className="badge badge-suggested">Optional Suggestion (Unapproved)</span>;
    }
    if (req.status === "inferred") {
      return <span className="badge badge-ambiguous">Assumption (Unconfirmed)</span>;
    }
    if (req.status === "conflicting") {
      return <span className="badge badge-conflicting">Conflict</span>;
    }
    return <span className="badge badge-unresolved">Needs Clarification</span>;
  };

  return (
    <div ref={briefTopRef}>
      {/* Compact Header */}
      <div className="page-header">
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span className="badge badge-client_selected">Stage 5 · Final Stage</span>
            {isScopeApproved ? (
              <span className="badge badge-confirmed">
                <ShieldCheck size={13} /> Scope Frozen · Approved v{project.approved_scope_version ?? project.brief?.approved_project_version ?? 1}
              </span>
            ) : (
              <span className="badge badge-ambiguous">
                <Clock size={13} /> Project Brief Ready – Awaiting Your Review
              </span>
            )}
          </div>
          <h1 className="page-title" style={{ marginTop: 6 }}>
            {isScopeApproved ? "Project Scope Approved" : "Your Project Brief Is Ready!"}
          </h1>
          <p className="page-subtitle">
            {project.title} · Revision v{project.brief?.version ?? 1} · Domain: {project.domain} ·{" "}
            {autosaving
              ? "Saving draft..."
              : isDirty
              ? "Unsaved edits"
              : autosavedAt
              ? `Saved ${new Date(autosavedAt).toLocaleTimeString()}`
              : lastSavedAt
              ? `Last saved ${new Date(lastSavedAt).toLocaleDateString()}`
              : "Structured brief saved"}
          </p>
        </div>

        <div className="action-bar-wrap">
          <button
            type="button"
            className={`btn ${isScopeApproved ? "btn-primary" : "btn-secondary"} btn-sm`}
            onClick={() => void handlePdfExport()}
            disabled={exporting}
          >
            <FileDown size={14} />
            <span>{exporting ? t("briefBtnGeneratingPdf") : "Download Project Brief (PDF)"}</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void handleSync()}
            disabled={syncing}
          >
            <RefreshCw size={14} />
            <span>{syncing ? "Syncing..." : t("briefBtnSync")}</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleDownloadMarkdown}
          >
            <FileDown size={14} />
            <span>{t("briefDownloadMd")}</span>
          </button>
          <Link to={`/app/projects/${project.id}/analysis`} className="btn btn-secondary btn-sm">
            <FileEdit size={14} />
            <span>Edit Requirements</span>
          </Link>
        </div>
      </div>

      <GuidedWorkflow
        currentStage={6}
        project={project}
        onBack={handleBackSave}
        hideStatusBar
      />

      {error && <div className="alert alert-error">{error}</div>}
      {message && <div className="alert alert-success">{message}</div>}

      {/* Top Scope Approval & Hand Over to Development Bar (Prominent Primary Next-Step Actions) */}
      <div
        className="card"
        style={{
          marginBottom: 18,
          background: isScopeApproved ? "var(--accent-soft)" : "var(--bg-surface)",
          border: isScopeApproved ? "2px solid var(--accent)" : "1px solid var(--border-strong)",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 14,
        }}
      >
        <div style={{ flex: "1 1 300px", minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
            <span className={`badge ${isScopeApproved ? "badge-confirmed" : "badge-ambiguous"}`}>
              {isScopeApproved ? "Ready for Handover" : "Action Needed Before Handover"}
            </span>
            <span style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
              {confirmedReqs.length} confirmed requirement(s) · {openQuestions.length} open question(s)
            </span>
          </div>
          <h2 style={{ margin: 0, fontSize: "1.06rem", fontWeight: 700 }}>
            {isScopeApproved
              ? "Approved Scope Ready for Developer Handover"
              : "Approve Project Scope & Hand Over to Development"}
          </h2>
          <p style={{ margin: "4px 0 0", fontSize: "0.86rem", color: "var(--text-secondary)", lineHeight: 1.45 }}>
            {isScopeApproved
              ? isDeveloperAuthorized || project.can_access_technical_view || isDemoAccount
                ? "The approved project scope will be transferred to the Developer Workspace with technical IDs, dependency links, acceptance criteria, and snapshot history."
                : "Scope approved. Invite a developer or technical stakeholder to transfer this baseline to the Developer Workspace."
              : "Review the summary below and approve the project scope first. Hand Over to Development stays locked until owner approval is completed."}
          </p>
        </div>

        <div className="action-bar-wrap">
          {isOwner && !isScopeApproved && project.brief && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setHandoverAfterApprove(false);
                setShowApprovalConfirm((prev) => !prev);
              }}
            >
              <ShieldCheck size={16} />
              <span>Approve Project Scope</span>
            </button>
          )}

          {isDeveloperAuthorized || project.can_access_technical_view || isDemoAccount ? (
            <button
              type="button"
              className={`btn ${isScopeApproved ? "btn-primary" : "btn-secondary"}`}
              disabled={!isScopeApproved || !project.brief || handingOver}
              title={
                !isScopeApproved
                  ? "Approve Project Scope first to enable Hand Over to Development."
                  : "Validate and transfer approved project scope to the separate Developer Workspace"
              }
              onClick={() => {
                setShowHandoverConfirm((prev) => !prev);
              }}
            >
              <GitBranch size={16} />
              <span>{handingOver ? "Handing Over..." : "Hand Over to Development"}</span>
              <ArrowRight size={15} />
            </button>
          ) : (
            <button
              type="button"
              className={`btn ${isScopeApproved ? "btn-primary" : "btn-secondary"}`}
              disabled={!isScopeApproved || !project.brief}
              title={
                !isScopeApproved
                  ? "Approve Project Scope first before inviting a developer to hand over."
                  : "Invite a developer to open the Developer Workspace"
              }
              onClick={() => navigate(`/app/projects/${project.id}/members`)}
            >
              <GitBranch size={16} />
              <span>{isScopeApproved ? "Invite Developer to Hand Over" : "Hand Over to Development"}</span>
              <ArrowRight size={15} />
            </button>
          )}
        </div>
      </div>

      {/* Customer-Facing Delivery Closure Status Strip (when handed over / completed) */}
      {isScopeApproved && project.delivery_status && project.delivery_status !== "not_handed_over" && (
        <div
          className="card card-compact"
          style={{
            marginBottom: 16,
            borderLeft: project.delivery_status === "completed" ? "4px solid var(--action)" : "4px solid var(--accent)",
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
          }}
        >
          <div>
            <span className={`badge ${project.delivery_status === "completed" ? "badge-confirmed" : "badge-client_selected"}`} style={{ marginRight: 8 }}>
              Delivery: {project.delivery_status.replace(/_/g, " ")}
            </span>
            <span style={{ fontSize: "0.86rem", color: "var(--text-secondary)" }}>
              {project.delivery_status === "completed"
                ? `Completed${project.closure_completed_at ? ` on ${new Date(project.closure_completed_at).toLocaleDateString()}` : ""} (${project.deliverables_completed}/${project.deliverables_total} deliverables finished).`
                : `Handed over to Development (${project.deliverables_completed}/${project.deliverables_total} deliverables complete).`}
            </span>
          </div>
          {(isDeveloperAuthorized || project.can_access_technical_view || isDemoAccount) && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setTechnicalView(true, Boolean(project.can_access_technical_view));
                navigate(`/app/projects/${project.id}/developer-workspace?tab=completion`);
              }}
            >
              Open Delivery Summary
            </button>
          )}
        </div>
      )}

      {/* Handover Confirmation Card -> Validates Approved Scope & Navigates to Separate Developer Workspace */}
      {showHandoverConfirm && isScopeApproved && project.brief && (
        <div
          className="card"
          style={{
            marginBottom: 18,
            border: "2px solid var(--action)",
            background: "var(--action-soft)",
          }}
        >
          <h2 style={{ margin: "0 0 8px", fontSize: "1.1rem", fontWeight: 700, color: "var(--action)" }}>
            Confirm Handover to Developer Workspace
          </h2>
          <p style={{ margin: "0 0 12px", fontSize: "0.9rem", color: "var(--text-primary)" }}>
            This validates that <strong>{project.title}</strong> has an approved baseline (<strong>Scope v{project.approved_scope_version ?? project.brief.approved_project_version ?? 1}</strong>) and opens the dedicated Developer Workspace with{" "}
            <strong>{confirmedReqs.length}</strong> confirmed requirements, <strong>{deliverables.length}</strong> deliverables, and <strong>{linksCount}</strong> dependency links.
          </p>
          <div className="action-bar-wrap">
            <button
              type="button"
              className="btn btn-primary"
              disabled={handingOver}
              onClick={async () => {
                setHandingOver(true);
                setError("");
                try {
                  await api.handoverProject(project.id);
                  await refreshWorkspace({ silent: true });
                  setTechnicalView(true, true);
                  setShowHandoverConfirm(false);
                  navigate(`/app/projects/${project.id}/developer-workspace?handover=confirmed`);
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Failed to complete developer handover.");
                } finally {
                  setHandingOver(false);
                }
              }}
            >
              <GitBranch size={16} />
              <span>{handingOver ? "Opening Developer Workspace..." : "Confirm & Open Developer Workspace"}</span>
              <ArrowRight size={15} />
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={handingOver}
              onClick={() => setShowHandoverConfirm(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Top Inline Approval Confirmation Panel (opens immediately beneath header bar — zero scrolling) */}
      {showApprovalConfirm && isOwner && !isScopeApproved && (
        <form
          onSubmit={handleApproveScope}
          className="card"
          style={{
            marginBottom: 18,
            border: "2px solid var(--accent)",
            background: "var(--accent-soft)",
          }}
        >
          <h2 style={{ margin: "0 0 8px", fontSize: "1.1rem", fontWeight: 700 }}>
            Confirm &amp; Approve Project Scope
          </h2>
          <p style={{ margin: "0 0 12px", fontSize: "0.9rem", color: "var(--text-secondary)" }}>
            You are approving <strong>{confirmedReqs.length}</strong> confirmed requirement(s) in{" "}
            <strong>{project.title}</strong> (Project v{project.version ?? 1}, Brief v{project.brief?.version ?? 1}).
            If you edit any requirement later, approval automatically resets so nothing goes out of sync.
          </p>

          {(openQuestions.length > 0 || openConflictsOrMissing.length > 0) && (
            <div className="alert alert-warning" style={{ flexDirection: "column", alignItems: "flex-start", gap: 8, marginBottom: 12 }}>
              <strong>
                Open items remain ({openQuestions.length} unanswered/deferred question(s), {openConflictsOrMissing.length} conflict/missing requirement(s))
              </strong>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.86rem", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={ackUnresolved}
                  onChange={(e) => setAckUnresolved(e.target.checked)}
                />
                <span>
                  I acknowledge these remaining open questions/items and approve the confirmed scope baseline anyway.
                </span>
              </label>
            </div>
          )}

          <div className="field">
            <label htmlFor="approval-notes">Optional Sign-off Note</label>
            <input
              id="approval-notes"
              className="input"
              placeholder="e.g. Ready for Phase 1 kickoff"
              value={approvalNotes}
              onChange={(e) => setApprovalNotes(e.target.value)}
            />
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={approving || ((openQuestions.length > 0 || openConflictsOrMissing.length > 0) && !ackUnresolved)}
            >
              <ShieldCheck size={16} />
              <span>{approving ? "Approving..." : "Confirm Scope Approval"}</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setShowApprovalConfirm(false);
                setHandoverAfterApprove(false);
              }}
              disabled={approving}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Clear 3-State Lifecycle Progression Banner */}
      <div
        className="card"
        style={{
          marginBottom: 18,
          background: isScopeApproved ? "var(--accent-soft)" : "var(--bg-card)",
          border: isScopeApproved ? "1px solid var(--accent)" : "1px solid var(--border-subtle)",
        }}
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            gap: 12,
            marginBottom: 14,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <CheckCircle2 size={20} style={{ color: analysisDone ? "var(--accent)" : "var(--text-muted)", flexShrink: 0 }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>1. Analysis Completed</div>
              <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>
                {reqs.length} requirements processed
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <CheckCircle2 size={20} style={{ color: briefGenerated ? "var(--accent)" : "var(--text-muted)", flexShrink: 0 }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>2. Project Brief Generated</div>
              <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>
                {isScopeApproved ? "Reviewed & locked for v" + (project.brief?.approved_project_version ?? 1) : "Awaiting your final review"}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {isScopeApproved ? (
              <ShieldCheck size={20} style={{ color: "var(--accent)", flexShrink: 0 }} />
            ) : (
              <Clock size={20} style={{ color: "#B45309", flexShrink: 0 }} />
            )}
            <div>
              <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>3. Scope Approved</div>
              <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>
                {isScopeApproved
                  ? `Approved ${new Date(project.brief!.approved_at!).toLocaleString()}`
                  : "Explicit owner approval pending"}
              </div>
            </div>
          </div>
        </div>

        <p style={{ margin: 0, fontSize: "0.92rem", color: "var(--text-secondary)", lineHeight: 1.55 }}>
          ClarityFlow has organised your submitted requirements, scope validation findings, clarification decisions, deliverables, dependency links, and budget assessment into one structured handover brief.{" "}
          {(openQuestions.length > 0 || openConflictsOrMissing.length > 0) ? (
            <strong style={{ color: "#B45309" }}>
              Note: {openQuestions.length} clarification question(s) and {openConflictsOrMissing.length} conflict/missing item(s) remain open and are transparently flagged in the brief.
            </strong>
          ) : (
            <span>All identified clarifications and scope checks have been processed.</span>
          )}
        </p>

        {isScopeApproved && project.brief && (
          <div
            style={{
              marginTop: 14,
              padding: "12px 14px",
              borderRadius: 10,
              background: "var(--bg-card)",
              border: "1px solid var(--accent)",
              display: "grid",
              gap: 6,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, color: "var(--accent)" }}>
              <ShieldCheck size={18} />
              <span>Scope Approval Record (Verified & Saved)</span>
            </div>
            <div style={{ fontSize: "0.86rem", color: "var(--text-primary)", display: "flex", flexWrap: "wrap", gap: 16 }}>
              <span><strong>Approved by:</strong> {project.brief.approved_by_name || project.client_name}</span>
              <span><strong>Date & Time:</strong> {new Date(project.brief.approved_at!).toLocaleString()}</span>
              <span><strong>Approved Project Version:</strong> v{project.brief.approved_project_version ?? project.version ?? 1}</span>
              <span><strong>Approved Brief Version:</strong> v{project.brief.version}</span>
            </div>
            {(project.brief.approved_scope_snapshot?.unresolved_questions_at_approval?.length ||
              project.brief.approved_scope_snapshot?.open_issues_at_approval?.length) ? (
              <div style={{ fontSize: "0.82rem", color: "#B45309" }}>
                Approved with explicit acknowledgement of{" "}
                {project.brief.approved_scope_snapshot?.unresolved_questions_at_approval?.length || 0} open question(s) and{" "}
                {project.brief.approved_scope_snapshot?.open_issues_at_approval?.length || 0} unresolved/conflicting item(s).
              </div>
            ) : null}
            {project.brief.approved_scope_snapshot?.approval_notes && (
              <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                <strong>Notes:</strong> {project.brief.approved_scope_snapshot.approval_notes}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Real-Data Project Completion Overview */}
      <ReadinessAssessmentCard readiness={project.readiness_assessment} compact />

      <div className="card" style={{ marginBottom: 18 }}>
        <h2 style={{ margin: "0 0 12px", fontSize: "1.05rem", fontWeight: 700 }}>
          Project Completion Overview (Live Saved Status)
        </h2>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 10,
          }}
        >
          <div style={{ padding: 10, borderRadius: 8, border: "1px solid var(--border-subtle)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: "0.88rem" }}>
              {confirmedReqs.length > 0 ? <CheckCircle2 size={16} style={{ color: "var(--accent)" }} /> : <AlertTriangle size={16} style={{ color: "#B45309" }} />}
              <span>Requirements Reviewed</span>
            </div>
            <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)", marginTop: 4 }}>
              {confirmedReqs.length} confirmed of {reqs.length} total · {missingOrAmbiguousReqs.length} missing/unresolved
            </div>
          </div>

          <div style={{ padding: 10, borderRadius: 8, border: "1px solid var(--border-subtle)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: "0.88rem" }}>
              {allClarificationsResolved ? <CheckCircle2 size={16} style={{ color: "var(--accent)" }} /> : <AlertTriangle size={16} style={{ color: "#B45309" }} />}
              <span>Clarifications Processed</span>
            </div>
            <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)", marginTop: 4 }}>
              {answeredQs.length} answered · {pendingQs.length} pending · {deferredQs.length} deferred
            </div>
          </div>

          <div style={{ padding: 10, borderRadius: 8, border: "1px solid var(--border-subtle)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: "0.88rem" }}>
              {conflictReqs.length === 0 && openImpacts.length === 0 ? <CheckCircle2 size={16} style={{ color: "var(--accent)" }} /> : <AlertTriangle size={16} style={{ color: "#B45309" }} />}
              <span>Conflicts & Dependencies</span>
            </div>
            <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)", marginTop: 4 }}>
              {conflictReqs.length} active conflict(s) · {linksCount} dependency link(s) · {openImpacts.length} change flag(s)
            </div>
          </div>

          <div style={{ padding: 10, borderRadius: 8, border: "1px solid var(--border-subtle)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: "0.88rem" }}>
              {deliverables.length > 0 && approvedDeliverables.length === deliverables.length ? <CheckCircle2 size={16} style={{ color: "var(--accent)" }} /> : <Clock size={16} style={{ color: "#B45309" }} />}
              <span>Deliverables & Budget</span>
            </div>
            <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)", marginTop: 4 }}>
              {approvedDeliverables.length}/{deliverables.length} deliverables confirmed · Budget: {project.budget_assessment?.feasibility_status || "Pending"}
            </div>
          </div>
        </div>
      </div>

      {/* Mode Switcher: Full Brief | Edit Sections | Scope Freeze Change Requests | Traceability & Register */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
        <button
          type="button"
          className={`btn btn-sm ${workspaceMode === "full" ? "btn-primary" : "btn-secondary"}`}
          onClick={() => setWorkspaceMode("full")}
        >
          <Eye size={14} />
          <span>Review Full Project Brief</span>
        </button>
        <button
          type="button"
          className={`btn btn-sm ${workspaceMode === "edit" ? "btn-primary" : "btn-secondary"}`}
          onClick={() => setWorkspaceMode("edit")}
        >
          <FileEdit size={14} />
          <span>Edit Brief Sections (Autosaved)</span>
        </button>
        <button
          type="button"
          className={`btn btn-sm ${workspaceMode === "changes" ? "btn-primary" : "btn-secondary"}`}
          onClick={() => setWorkspaceMode("changes")}
        >
          <GitBranch size={14} />
          <span>
            Change Requests ({(project.change_requests || []).filter((c) => c.status === "pending").length} pending)
          </span>
        </button>
        <button
          type="button"
          className={`btn btn-sm ${workspaceMode === "register" ? "btn-primary" : "btn-secondary"}`}
          onClick={() => setWorkspaceMode("register")}
        >
          <ShieldCheck size={14} />
          <span>Traceability &amp; Decision Register</span>
        </button>
        {isOwner && !isScopeApproved && (
          <Link to={`/app/projects/${project.id}/analysis`} className="btn btn-secondary btn-sm">
            <ArrowLeft size={14} />
            <span>Edit Requirements</span>
          </Link>
        )}
      </div>

      {isTechMode && (
        <div className="card card-compact" style={{ marginBottom: 18 }}>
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
            answeredQuestionsCount={answeredQs.length}
          />
        </div>
      )}

      {/* VIEW 1: Complete 18-Section Project Handover Brief */}
      {workspaceMode === "full" && (
        <div style={{ display: "grid", gap: 16 }}>
          <div className="card">
            <h2 style={{ margin: "0 0 12px", fontSize: "1.15rem", fontWeight: 700 }}>
              1–3. Project Title, Domain & Objectives
            </h2>
            <div style={{ display: "grid", gap: 8, fontSize: "0.92rem", lineHeight: 1.55 }}>
              <div><strong>Project Title:</strong> {project.title}</div>
              <div><strong>Business Domain:</strong> {project.domain}</div>
              <div>
                <strong>Executive Overview & Objectives:</strong>
                <div style={{ whiteSpace: "pre-line", color: "var(--text-secondary)", marginTop: 4 }}>
                  {form.executive_summary || project.summary || "No overview drafted yet."}
                </div>
              </div>
            </div>
          </div>

          <div className="card">
            <h2 style={{ margin: "0 0 12px", fontSize: "1.15rem", fontWeight: 700 }}>
              4–5. Functional & Non-Functional Requirements
            </h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))", gap: 14 }}>
              <div>
                <h3 style={{ margin: "0 0 8px", fontSize: "0.95rem", fontWeight: 700 }}>
                  Functional Requirements ({functionalReqs.length})
                </h3>
                {functionalReqs.length === 0 ? (
                  <p style={{ color: "var(--text-muted)", fontSize: "0.86rem" }}>No functional requirements captured yet.</p>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6, fontSize: "0.87rem" }}>
                    {functionalReqs.map((r) => (
                      <li key={r.id}>
                        {isTechMode && <span className="mono" style={{ marginRight: 6 }}>{r.code}</span>}
                        <strong>{r.title}</strong> {renderStatusPill(r)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h3 style={{ margin: "0 0 8px", fontSize: "0.95rem", fontWeight: 700 }}>
                  Non-Functional & Security Requirements ({nonFunctionalReqs.length})
                </h3>
                {nonFunctionalReqs.length === 0 ? (
                  <p style={{ color: "var(--text-muted)", fontSize: "0.86rem" }}>
                    No non-functional requirements confirmed yet (consider reliability, performance, privacy).
                  </p>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6, fontSize: "0.87rem" }}>
                    {nonFunctionalReqs.map((r) => (
                      <li key={r.id}>
                        {isTechMode && <span className="mono" style={{ marginRight: 6 }}>{r.code}</span>}
                        <strong>{r.title}</strong> {renderStatusPill(r)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>

          <div className="card">
            <h2 style={{ margin: "0 0 12px", fontSize: "1.15rem", fontWeight: 700 }}>
              6–7. Confirmed Scope & Out-of-Scope / Optional Suggestions
            </h2>
            <div style={{ display: "grid", gap: 12, fontSize: "0.9rem" }}>
              <div>
                <strong>Confirmed In-Scope Items ({confirmedReqs.length}):</strong>
                {confirmedReqs.length === 0 ? (
                  <p style={{ color: "var(--text-muted)", margin: "4px 0" }}>No items confirmed yet.</p>
                ) : (
                  <div style={{ whiteSpace: "pre-line", color: "var(--text-secondary)", marginTop: 4 }}>
                    {confirmedReqs.map((r) => `• ${isTechMode ? `[${r.code}] ` : ""}${r.title}`).join("\n")}
                  </div>
                )}
              </div>
              <div>
                <strong>Excluded / Unapproved Suggestions ({suggestedOutOfScope.length}):</strong>
                <p style={{ margin: "4px 0", fontSize: "0.84rem", color: "var(--text-muted)" }}>
                  Suggestions are never included in build scope unless explicitly approved by the customer.
                </p>
                {suggestedOutOfScope.length > 0 && (
                  <div style={{ whiteSpace: "pre-line", color: "var(--text-secondary)" }}>
                    {suggestedOutOfScope.map((r) => `• [Suggested – Not Approved] ${r.title}`).join("\n")}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="card">
            <h2 style={{ margin: "0 0 12px", fontSize: "1.15rem", fontWeight: 700 }}>
              8–9. Deliverables, Acceptance Criteria & User Roles
            </h2>
            <div style={{ display: "grid", gap: 12, fontSize: "0.9rem" }}>
              <div>
                <strong>Deliverables ({deliverables.length}):</strong>
                {deliverables.length === 0 ? (
                  <p style={{ color: "var(--text-muted)", margin: "4px 0" }}>No deliverables mapped yet.</p>
                ) : (
                  <ul style={{ margin: "6px 0 0", paddingLeft: 18, display: "grid", gap: 6 }}>
                    {deliverables.map((d) => (
                      <li key={d.id}>
                        <strong>{d.title}</strong> ({d.phase || "Phase 1"}){" "}
                        <span className={`badge ${d.is_confirmed || d.approval_status === "approved" ? "badge-confirmed" : "badge-unresolved"}`}>
                          {d.is_confirmed || d.approval_status === "approved" ? "Confirmed" : "Pending Sign-off"}
                        </span>
                        {d.acceptance_criteria && (
                          <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)", marginTop: 2 }}>
                            Criteria: {d.acceptance_criteria}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <strong>User Roles & Permissions:</strong>
                <div style={{ fontSize: "0.88rem", color: "var(--text-secondary)", marginTop: 4 }}>
                  Stated roles: {statedRoles.length > 0 ? statedRoles.join(", ") : "Standard Customer & Admin"}
                  {suggestedRoles.length > 0 && (
                    <span> · Suggested roles (confirm before build): {suggestedRoles.join(", ")}</span>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="card">
            <h2 style={{ margin: "0 0 12px", fontSize: "1.15rem", fontWeight: 700 }}>
              10–13. Dependencies, Conflicts, Missing Items & Clarifications
            </h2>
            <div style={{ display: "grid", gap: 12, fontSize: "0.89rem" }}>
              <div>
                <strong>Dependencies & Relationships ({linksCount}):</strong>
                {linksCount === 0 ? (
                  <span style={{ color: "var(--text-muted)", marginLeft: 6 }}>No cross-requirement dependency links recorded.</span>
                ) : (
                  <ul style={{ margin: "6px 0 0", paddingLeft: 18, display: "grid", gap: 4 }}>
                    {(project.links || []).slice(0, 10).map((lnk) => (
                      <li key={lnk.id}>
                        <strong>{lnk.source_label}</strong> → {lnk.link_type.replace(/_/g, " ")} → <strong>{lnk.target_label}</strong>
                        {lnk.reason && <span style={{ color: "var(--text-secondary)" }}> ({lnk.reason})</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <strong>Identified Risks & Conflicts ({conflictReqs.length}):</strong>
                <div style={{ whiteSpace: "pre-line", color: "var(--text-secondary)", marginTop: 4 }}>
                  {form.risks_and_conflicts || "No contradictions currently flagged."}
                </div>
              </div>

              <div>
                <strong>Missing / Unresolved Requirements ({missingOrAmbiguousReqs.length}):</strong>
                {missingOrAmbiguousReqs.length === 0 ? (
                  <span style={{ color: "var(--accent)", marginLeft: 6 }}>None pending.</span>
                ) : (
                  <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                    {missingOrAmbiguousReqs.map((r) => (
                      <li key={r.id}>{r.title} <span className="badge badge-unresolved">Unresolved</span></li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <strong>Clarification Decisions ({answeredQs.length} answered, {openQuestions.length} open/deferred):</strong>
                <div style={{ whiteSpace: "pre-line", color: "var(--text-secondary)", marginTop: 4 }}>
                  {form.open_questions_summary || "No clarification questions generated."}
                </div>
              </div>
            </div>
          </div>

          {/* 14-15. Budget & Timeline Feasibility */}
          <BudgetAssessmentCard
            assessment={project.budget_assessment}
            technicalView={isTechMode}
          />

          {/* Recommended Expert Review Section (never lost when chatbot closes) */}
          <div className="card">
            <h2 style={{ margin: "0 0 10px", fontSize: "1.15rem", fontWeight: 700 }}>
              Recommended Expert Review
            </h2>
            {(project.expert_recommendations || []).filter((e) => e.decision_status !== "dismissed").length === 0 ? (
              <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-secondary)" }}>
                No active specialist review escalations are open for this project.
              </p>
            ) : (
              <div>
                {(project.expert_recommendations || [])
                  .filter((e) => e.decision_status !== "dismissed")
                  .map((rec) => (
                    <ExpertRecommendationCard
                      key={rec.key}
                      rec={rec}
                      isOwner={isOwner}
                      technicalView={isTechMode}
                      busy={expertBusy}
                      onDecision={(key, d) => void handleExpertDecision(key, d)}
                    />
                  ))}
              </div>
            )}
          </div>

          {project.developer_recommendations && (
            <div className="card">
              <h2 style={{ margin: "0 0 10px", fontSize: "1.15rem", fontWeight: 700 }}>
                Indicative Team & Implementation Guidance
              </h2>
              <p style={{ margin: "0 0 10px", fontSize: "0.84rem", color: "var(--text-secondary)" }}>
                {project.developer_recommendations.indicative_note}
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>
                {project.developer_recommendations.recommended_roles.map((role) => (
                  <div key={role.role} style={{ padding: 10, borderRadius: 8, border: "1px solid var(--border-subtle)" }}>
                    <strong style={{ fontSize: "0.88rem" }}>
                      {role.count}x {role.role}
                    </strong>
                    <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)", marginTop: 3 }}>
                      {role.why}
                    </div>
                  </div>
                ))}
              </div>
              {isTechMode && project.developer_recommendations.architecture_options.length > 0 && (
                <div style={{ marginTop: 12, fontSize: "0.84rem", color: "var(--text-secondary)" }}>
                  <strong>Architecture Options ({project.developer_recommendations.complexity_level} complexity):</strong>
                  <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                    {project.developer_recommendations.architecture_options.map((opt, idx) => (
                      <li key={idx}>{opt}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <div className="card">
            <h2 style={{ margin: "0 0 10px", fontSize: "1.15rem", fontWeight: 700 }}>
              15–17. Timeline, Assumptions & Technical Guidance
            </h2>
            <div style={{ display: "grid", gap: 10, fontSize: "0.9rem" }}>
              <div>
                <strong>Target Timeline:</strong>{" "}
                <span style={{ color: "var(--text-secondary)" }}>
                  {latestReq?.target_timeline || "Not explicitly stated"} —{" "}
                  {project.budget_assessment?.timeline_budget_joint_assessment || "Review timeline with builder"}
                </span>
              </div>
              <div>
                <strong>Unconfirmed Assumptions & Constraints ({inferredReqs.length + constraintReqs.length}):</strong>
                <div style={{ color: "var(--text-secondary)", marginTop: 4 }}>
                  {inferredReqs.length === 0 && constraintReqs.length === 0
                    ? "No unconfirmed assumptions recorded."
                    : [...inferredReqs, ...constraintReqs]
                        .map((r) => `• [${r.status === "inferred" ? "Assumption" : "Constraint"}] ${r.title}`)
                        .join("\n")}
                </div>
              </div>

              {isTechMode && (
                <div
                  style={{
                    marginTop: 8,
                    padding: 14,
                    borderRadius: 10,
                    background: "var(--bg-page)",
                    border: "1px solid var(--accent)",
                    display: "grid",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, color: "var(--accent)" }}>
                    <GitBranch size={16} />
                    <span>16. Developer Technical Specification (Authorised Developer View)</span>
                  </div>
                  <div style={{ fontSize: "0.84rem", color: "var(--text-secondary)", lineHeight: 1.5 }}>
                    <div><strong>Architecture & API Scope:</strong> {project.domain} service boundaries across {functionalReqs.length} functional endpoints/modules and {nonFunctionalReqs.length} NFR/compliance controls.</div>
                    <div><strong>Active Change-Impact Flags:</strong> {openImpacts.length} open flag(s) requiring verification across linked artifacts.</div>
                    <div><strong>Estimated Development Effort Inputs:</strong> {JSON.stringify(project.budget_assessment?.parameters_used || {})}</div>
                    <div><strong>Traceability Coverage:</strong> {reqs.filter((r) => Boolean(r.source_statement)).length}/{reqs.length} requirements backed by client source quotes.</div>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="card">
            <h2 style={{ margin: "0 0 10px", fontSize: "1.15rem", fontWeight: 700 }}>
              18. Recommended Next Steps & What Happens After Stage 5
            </h2>
            <p style={{ margin: "0 0 10px", fontSize: "0.9rem", color: "var(--text-secondary)", lineHeight: 1.55 }}>
              ClarityFlow completes your five-stage requirements scoping workflow here. Implementation and software coding are external to ClarityFlow — use this signed-off brief as your shared build blueprint.
            </p>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: "0.88rem", color: "var(--text-secondary)", display: "grid", gap: 4 }}>
              <li>Review any open questions or unconfirmed assumptions listed above.</li>
              <li>Approve the project scope once you are comfortable with what is included.</li>
              <li>Download the final PDF brief to share with your engineering team or stakeholders.</li>
              <li>Reopen & edit requirements anytime — ClarityFlow preserves previous versions and flags impacted sections.</li>
            </ul>
          </div>
        </div>
      )}

      {/* VIEW 2: Editable Brief Section-by-Section Mode (Autosaved + Optimistic Lock) */}
      {workspaceMode === "edit" && (
        <div className="brief-workspace">
          <aside className="card card-compact" aria-label="Brief sections navigation">
            <div
              style={{
                fontSize: "0.75rem",
                fontWeight: 700,
                color: "var(--text-muted)",
                textTransform: "uppercase",
                marginBottom: 10,
                padding: "0 4px",
              }}
            >
              {t("briefSidebarHeading")}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {BRIEF_SECTIONS.map((sec, idx) => {
                const active = idx === activeIndex;
                const edited = isSectionEdited(sec.key);
                const secTitle = t(`briefSec${sec.number}` as any) || sec.label;

                return (
                  <button
                    key={sec.key}
                    type="button"
                    className={`brief-section-btn ${active ? "active" : ""}`}
                    onClick={() => setActiveIndex(idx)}
                  >
                    <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>
                      <span className="mono" style={{ marginRight: 6, fontSize: "0.75rem" }}>
                        {sec.number}.
                      </span>
                      {secTitle}
                    </span>
                    {edited && (
                      <span className="badge badge-ambiguous" style={{ fontSize: "0.68rem" }}>
                        Edited
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </aside>

          <form onSubmit={handleSaveExplicit} className="card">
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "flex-start",
                justifyContent: "space-between",
                gap: 10,
                marginBottom: 14,
                paddingBottom: 12,
                borderBottom: "1px solid var(--border-subtle)",
              }}
            >
              <div>
                <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--accent)" }}>
                  SECTION {activeSection.number} OF 8
                </div>
                <h2 style={{ margin: "2px 0 4px", fontSize: "1.15rem", fontWeight: 700 }}>
                  {t(`briefSec${activeSection.number}` as any) || activeSection.label}
                </h2>
                <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--text-secondary)" }}>
                  {activeSection.helper}
                </p>
              </div>

              {project.brief?.manual_edited_sections?.includes(activeSection.key) && (
                <span className="badge badge-client_selected" title="Protected against background overwrite">
                  <Lock size={12} /> Manual Edit Saved
                </span>
              )}
            </div>

            {project.brief?.pending_sync_updates?.[activeSection.key] && (
              <div className="alert alert-warning" style={{ flexDirection: "column", alignItems: "flex-start", gap: 8, marginBottom: 14 }}>
                <strong>System Update Available (Your Manual Edit Was Preserved)</strong>
                <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)", whiteSpace: "pre-line", maxHeight: 140, overflowY: "auto", width: "100%", padding: 8, background: "var(--bg-card)", borderRadius: 6, border: "1px solid var(--border-subtle)" }}>
                  {project.brief.pending_sync_updates[activeSection.key]}
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={resolvingSync}
                    onClick={() => void handleResolveSync(activeSection.key, "accept_system")}
                  >
                    Accept System Update
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={resolvingSync}
                    onClick={() => void handleResolveSync(activeSection.key, "keep_manual")}
                  >
                    Keep Manual Edit
                  </button>
                </div>
              </div>
            )}

            <div className="field">
              <label htmlFor={`brief-${activeSection.key}`}>Section Content</label>
              <textarea
                id={`brief-${activeSection.key}`}
                className="textarea"
                rows={activeSection.rows}
                value={form[activeSection.key] || ""}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, [activeSection.key]: e.target.value }))
                }
              />
            </div>

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                paddingTop: 10,
                borderTop: "1px solid var(--border-subtle)",
              }}
            >
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={activeIndex === 0}
                  onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                >
                  <ArrowLeft size={14} />
                  <span>{t("briefPrevSec")}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={activeIndex === BRIEF_SECTIONS.length - 1}
                  onClick={() =>
                    setActiveIndex((i) => Math.min(BRIEF_SECTIONS.length - 1, i + 1))
                  }
                >
                  <span>{t("briefNextSec")}</span>
                  <ArrowRight size={14} />
                </button>
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleCopy()}>
                  <Copy size={14} />
                  <span>{t("briefCopyBtn")}</span>
                </button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                  <Save size={14} />
                  <span>{saving ? "..." : t("briefSaveRevBtn")}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* VIEW 3: Scope Freeze & Controlled Change Requests */}
      {workspaceMode === "changes" && (
        <div style={{ display: "grid", gap: 16 }}>
          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
              <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700 }}>
                {isScopeApproved
                  ? `Controlled Scope Change Request (Baseline v${project.approved_scope_version ?? 1} Frozen)`
                  : "Propose & Track Scope Changes"}
              </h2>
              {isScopeApproved && (
                <span className="badge badge-confirmed">
                  <Lock size={12} /> Protected Baseline
                </span>
              )}
            </div>
            <p style={{ margin: "0 0 12px", fontSize: "0.86rem", color: "var(--text-secondary)" }}>
              Any new feature or requirement edit after scope freeze is logged here first with automated requirement, deliverable, effort, cost, and timeline impact analysis before changing the approved baseline.
            </p>
            <form onSubmit={handleCreateChangeRequest} style={{ display: "grid", gap: 10 }}>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <select
                  className="select"
                  style={{ width: 175 }}
                  value={crType}
                  onChange={(e) => setCrType(e.target.value as "add" | "modify" | "remove")}
                >
                  <option value="add">Add New Feature</option>
                  <option value="modify">Modify Requirement</option>
                  <option value="remove">De-scope Requirement</option>
                </select>
                {crType !== "add" && (
                  <select
                    className="select"
                    style={{ width: 220 }}
                    value={crTargetCode}
                    onChange={(e) => setCrTargetCode(e.target.value)}
                  >
                    <option value="">Select target requirement...</option>
                    {reqs.map((r) => (
                      <option key={r.id} value={r.code}>
                        {r.code}: {r.title}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  className="input"
                  style={{ flex: 1, minWidth: 220 }}
                  required
                  minLength={3}
                  placeholder="Change request title (e.g. Add emergency SMS patient triage escalation)"
                  value={crTitle}
                  onChange={(e) => setCrTitle(e.target.value)}
                />
              </div>
              <textarea
                className="textarea"
                rows={2}
                placeholder="Describe what should change and any affected workflows..."
                value={crDesc}
                onChange={(e) => setCrDesc(e.target.value)}
              />
              <input
                className="input"
                placeholder="Business reason / justification (optional)"
                value={crJustif}
                onChange={(e) => setCrJustif(e.target.value)}
              />
              <div>
                <button type="submit" className="btn btn-primary btn-sm" disabled={crBusy || crTitle.trim().length < 3}>
                  {crBusy ? "Analyzing Impact..." : "Submit Change Request & Compute Impact"}
                </button>
              </div>
            </form>
          </div>

          {(project.change_requests || []).length === 0 ? (
            <div className="card card-compact" style={{ color: "var(--text-muted)", fontSize: "0.88rem" }}>
              No post-approval change requests submitted yet.
            </div>
          ) : (
            (project.change_requests || []).map((cr) => (
              <div
                key={cr.id}
                className="card"
                style={{
                  borderLeft: `4px solid ${
                    cr.status === "approved"
                      ? "var(--accent)"
                      : cr.status === "rejected"
                      ? "var(--danger)"
                      : "var(--warning)"
                  }`,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 8 }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span className={`badge ${cr.status === "approved" ? "badge-confirmed" : cr.status === "rejected" ? "badge-conflicting" : "badge-ambiguous"}`}>
                        {cr.status.toUpperCase()}
                      </span>
                      <span className="badge badge-neutral">
                        {cr.change_type} · Baseline v{cr.baseline_version}
                      </span>
                    </div>
                    <h3 style={{ margin: "6px 0 4px", fontSize: "1rem", fontWeight: 700 }}>{cr.title}</h3>
                    {cr.description && (
                      <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--text-secondary)" }}>{cr.description}</p>
                    )}
                  </div>
                  {isOwner && cr.status === "pending" && (
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={crBusy}
                        onClick={() => void handleDecideChangeRequest(cr.id, "approve")}
                      >
                        Approve Change (New Version)
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={crBusy}
                        onClick={() => void handleDecideChangeRequest(cr.id, "reject")}
                      >
                        Reject (Keep Baseline)
                      </button>
                    </div>
                  )}
                </div>

                <div style={{ marginTop: 10, padding: "10px 12px", borderRadius: 8, background: "var(--bg-page)", fontSize: "0.82rem", display: "grid", gap: 4 }}>
                  <div><strong>Effort Impact:</strong> {cr.effort_impact_summary}</div>
                  <div><strong>Budget Impact:</strong> {cr.budget_impact_summary}</div>
                  <div><strong>Timeline Impact:</strong> {cr.timeline_impact_summary}</div>
                  {cr.affected_requirement_codes.length > 0 && (
                    <div><strong>Affected Requirements:</strong> {cr.affected_requirement_codes.join(", ")}</div>
                  )}
                  {cr.affected_deliverable_codes.length > 0 && (
                    <div><strong>Affected Deliverables:</strong> {cr.affected_deliverable_codes.join(", ")}</div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* VIEW 4: Requirement Traceability & Permanent Decision/Assumption Register */}
      {workspaceMode === "register" && (
        <div style={{ display: "grid", gap: 16 }}>
          <div className="card">
            <h2 style={{ margin: "0 0 10px", fontSize: "1.1rem", fontWeight: 700 }}>
              Requirement-to-Deliverable Traceability Matrix
            </h2>
            {(project.traceability_matrix || []).length === 0 ? (
              <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.88rem" }}>No traced requirements available yet.</p>
            ) : (
              <div style={{ display: "grid", gap: 8 }}>
                {(project.traceability_matrix || []).map((row) => (
                  <div key={row.requirement_id} style={{ padding: 10, borderRadius: 8, border: "1px solid var(--border-subtle)", background: "var(--bg-page)", fontSize: "0.84rem" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                      <strong>
                        {isTechMode ? `${row.requirement_code}: ` : ""}{row.requirement_title}
                      </strong>
                      <span className={`badge ${row.criteria_status === "confirmed" ? "badge-confirmed" : "badge-ambiguous"}`}>
                        {row.criteria_status === "confirmed" ? "Confirmed" : "Proposed Criteria"}
                      </span>
                    </div>
                    <div style={{ color: "var(--text-secondary)", marginTop: 4 }}>
                      <strong>Deliverable:</strong> {row.deliverable_titles.join(", ") || "Pending mapping"}
                    </div>
                    <div style={{ color: "var(--text-secondary)", marginTop: 2 }}>
                      <strong>Acceptance Criteria:</strong> {row.acceptance_criteria}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {project.decision_register && (
            <div className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700 }}>
                  Decision &amp; Assumption Register
                </h2>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <span className="badge badge-confirmed">Confirmed: {project.decision_register.confirmed_count}</span>
                  <span className="badge badge-conflicting">Rejected: {project.decision_register.rejected_count}</span>
                  <span className="badge badge-unresolved">Undecided: {project.decision_register.undecided_count}</span>
                  <span className="badge badge-ambiguous">Assumptions: {project.decision_register.assumptions_count}</span>
                </div>
              </div>
              <div style={{ display: "grid", gap: 8, maxHeight: 420, overflowY: "auto" }}>
                {project.decision_register.entries.slice(0, 40).map((entry, idx) => (
                  <div key={idx} style={{ padding: "8px 12px", borderRadius: 8, border: "1px solid var(--border-subtle)", fontSize: "0.83rem" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                      <strong>{entry.item}</strong>
                      <span className="badge badge-neutral">{entry.status} · {entry.actor}</span>
                    </div>
                    {entry.rationale && (
                      <div style={{ color: "var(--text-secondary)", marginTop: 3 }}>{entry.rationale}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Quick Bottom Footer Actions */}
      <div
        className="card"
        style={{
          marginTop: 20,
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 700 }}>
              What Would You Like To Do Next?
            </h2>
            <p style={{ margin: "4px 0 0", fontSize: "0.84rem", color: "var(--text-secondary)" }}>
              Review the brief sections above, export the final PDF, or edit requirements.
            </p>
          </div>
          <Link to={`/app/projects/${project.id}/clarifications`} className="btn btn-secondary btn-sm">
            <ArrowLeft size={14} />
            <span>Back to Step 4: Questions</span>
          </Link>
        </div>

        <div className="action-bar-wrap">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setWorkspaceMode("full");
              briefTopRef.current?.scrollIntoView({ behavior: "smooth" });
            }}
          >
            <Eye size={16} />
            <span>Back to Top Overview</span>
          </button>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void handlePdfExport()}
            disabled={exporting}
          >
            <FileDown size={16} />
            <span>{exporting ? "Generating PDF..." : "Download Project Brief (PDF)"}</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void handleDownloadHandoverPackage()}
            disabled={downloadingPkg}
          >
            <FileDown size={16} />
            <span>{downloadingPkg ? "Preparing Package..." : "Download Handover Package (.json)"}</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate(`/app/projects/${project.id}/analysis`)}
          >
            <FileEdit size={16} />
            <span>Edit Requirements</span>
          </button>
        </div>
      </div>

      {isScopeApproved && inferredReqs.length > 0 && (
        <div className="alert alert-warning" style={{ marginTop: 14 }}>
          <span>
            Note: {inferredReqs.length} inferred assumption(s) remain clearly marked inside the brief and are not treated as confirmed requirements.
          </span>
        </div>
      )}
    </div>
  );
}
