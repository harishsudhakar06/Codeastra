import { AlertTriangle, ArrowLeft, ArrowRight, Check, ChevronDown, ChevronRight, Download, Edit3, Eye, GitCompareArrows, HelpCircle, Layers, LayoutGrid, ListChecks, Plus, ShieldCheck, Sparkles, Trash2, Undo2, X } from "lucide-react";
import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ApiError, api } from "../../api/client";
import { BudgetAssessmentCard } from "../../components/BudgetAssessmentCard";
import { IntelligenceScorePanel } from "../../components/CertaintyMeter";
import { EmptyState } from "../../components/EmptyState";
import { ExpertRecommendationCard, ReadinessAssessmentCard } from "../../components/ExpertRecommendationCard";
import { GuidedWorkflow } from "../../components/GuidedWorkflow";
import { SystemVisualsPanel } from "../../components/SystemVisualsPanel";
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
  Finding,
  FindingsBulkAcceptResult,
  ImpactFlag,
  ImpactPreview,
  LinkType,
  NodeType,
  ProjectDetail,
  PrototypeConcept,
  Requirement,
  RequirementCategory,
  RequirementLink,
  RequirementPriority,
  RequirementRelationship,
  RequirementStatus,
} from "../../types";

type AnalysisFilterGroup =
  | "all"
  | "looks_right"
  | "needs_answer"
  | "suggestions"
  | "confirmed"
  | "inferred"
  | "needs_clarification"
  | "conflicting"
  | "suggested"
  | "unresolved";
type AnalysisGroupBy = "none" | "status" | "module" | "priority";
type FindingClassificationFilter =
  | "all"
  | "confirmed"
  | "ambiguous"
  | "missing"
  | "conflicting"
  | "duplicate"
  | "inferred"
  | "incomplete_spec";

const STATUS_TABS: Array<{ key: AnalysisFilterGroup; label: string }> = [
  { key: "all", label: "All" },
  { key: "looks_right", label: "Looks right" },
  { key: "needs_answer", label: "Needs your answer" },
  { key: "suggestions", label: "Suggestions" },
  { key: "confirmed", label: "Confirmed" },
  { key: "inferred", label: "Inferred" },
  { key: "needs_clarification", label: "Needs Clarification" },
  { key: "conflicting", label: "Conflicts" },
  { key: "suggested", label: "AI Suggestions" },
  { key: "unresolved", label: "Pending" },
];

const FINDING_FILTER_TABS: Array<{ key: FindingClassificationFilter; label: string }> = [
  { key: "all", label: "All Validation Findings" },
  { key: "confirmed", label: "Confirmed" },
  { key: "ambiguous", label: "Ambiguous" },
  { key: "missing", label: "Missing Info" },
  { key: "conflicting", label: "Conflicts" },
  { key: "duplicate", label: "Duplicates" },
  { key: "incomplete_spec", label: "Incomplete Specs" },
  { key: "inferred", label: "Inferred" },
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
  const [searchParams] = useSearchParams();
  const { t, translateDomain, translateSystemText, translateCategory } = useI18n();
  const { activeProjectId, projects, refreshWorkspace, syncProjectSummary, technicalView, isDeveloperAuthorized } = useProjectWorkspace();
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
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<"requirements" | "findings" | "dependencies" | "options">("requirements");
  const [analysisStep, setAnalysisStep] = useState<1 | 2 | 3 | 4>(1);
  const [showAllStepItems, setShowAllStepItems] = useState(false);
  const [confirmAllBusy, setConfirmAllBusy] = useState(false);
  const [classificationFilter, setClassificationFilter] = useState<FindingClassificationFilter>("all");
  const [editingFindingId, setEditingFindingId] = useState<string | null>(null);
  const [editFindingTitle, setEditFindingTitle] = useState("");
  const [editFindingDesc, setEditFindingDesc] = useState("");
  const [findingBusyId, setFindingBusyId] = useState<string | null>(null);
  const [findingsFeedback, setFindingsFeedback] = useState("");
  const [findingsBulkResult, setFindingsBulkResult] = useState<FindingsBulkAcceptResult | null>(null);
  // Stage 3 Dependency & Impact Graph state
  const [impactPreview, setImpactPreview] = useState<ImpactPreview | null>(null);
  const [linkSrcType, setLinkSrcType] = useState<NodeType>("requirement");
  const [linkSrcId, setLinkSrcId] = useState("");
  const [linkTgtType, setLinkTgtType] = useState<NodeType>("requirement");
  const [linkTgtId, setLinkTgtId] = useState("");
  const [linkType, setLinkType] = useState<LinkType>("depends_on");
  const [linkReason, setLinkReason] = useState("");
  const [depBusy, setDepBusy] = useState(false);
  const [depError, setDepError] = useState("");
  const [depSuccess, setDepSuccess] = useState("");
  const [lastUndo, setLastUndo] = useState<{ label: string; run: () => Promise<void> } | null>(null);
  const [undoBusy, setUndoBusy] = useState(false);
  const [reqTypeFilter, setReqTypeFilter] = useState<"all" | "functional" | "non_functional" | "gaps">("all");
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});
  const [reviewLevel, setReviewLevel] = useState<"all" | "level1" | "level2" | "level3">("all");
  const [moduleFilter, setModuleFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"priority" | "dependencies" | "module" | "code">("priority");
  const [confirmPreviewIds, setConfirmPreviewIds] = useState<string[] | null>(null);
  const [expertBusy, setExpertBusy] = useState(false);

  useEffect(() => {
    if (searchParams.get("impact")) {
      setAnalysisStep(4);
      setActiveWorkspaceTab("dependencies");
    }
  }, [searchParams]);

  useEffect(() => {
    if (!isDeveloperAuthorized) {
      setAnalysisStep((prev) => (prev === 4 ? 1 : prev));
    }
  }, [isDeveloperAuthorized]);

  const formatCustomerTitle = (rawTitle: string) =>
    translateSystemText(
      rawTitle
        .replace(/^Missing Specification:\s*/i, "")
        .replace(/^Conflict with Confirmed Decision\s*/i, "Conflict: ")
        .trim()
    );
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

  const isNeedsAnswerReq = (req: Requirement) =>
    ["missing", "ambiguous", "conflicting", "unresolved"].includes(req.status) ||
    (req.rationale || "").includes("[Possible duplicate");

  const isSuggestionReq = (req: Requirement) =>
    !isNeedsAnswerReq(req) &&
    (req.approval_status || "") !== "rejected" &&
    (req.status === "inferred" || req.status === "suggested");

  const isLooksRightReq = (req: Requirement) =>
    !isNeedsAnswerReq(req) &&
    !isSuggestionReq(req) &&
    (req.approval_status || "") !== "rejected" &&
    req.source !== "system_suggested";

  const matchesFilterGroup = (req: Requirement, group: AnalysisFilterGroup) => {
    if (group === "all") return true;
    if (group === "looks_right") return isLooksRightReq(req);
    if (group === "needs_answer") return isNeedsAnswerReq(req);
    if (group === "suggestions") return isSuggestionReq(req);
    if (group === "confirmed") return req.status === "confirmed" || req.status === "client_selected";
    if (group === "needs_clarification") return req.status === "missing" || req.status === "ambiguous";
    return req.status === group;
  };

  const baseStatusTabReqs = useMemo(() => {
    if (!project) return [];
    const q = search.trim().toLowerCase();
    return project.requirements.filter((req) => {
      if (priorityFilter !== "all" && req.priority !== priorityFilter) return false;
      if (q) {
        return (
          req.code.toLowerCase().includes(q) ||
          req.title.toLowerCase().includes(q) ||
          req.description.toLowerCase().includes(q) ||
          (req.source_location || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [project, priorityFilter, search]);

  const filteredRequirements = useMemo(
    () => baseStatusTabReqs.filter((req) => matchesFilterGroup(req, statusFilter)),
    [baseStatusTabReqs, statusFilter]
  );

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

  const baseFindingsForTabs = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = project?.findings || [];
    if (!q) return list;
    return list.filter((f) => {
      const hay = `${f.title} ${f.description} ${f.reason} ${f.source_quote} ${f.classification}`.toLowerCase();
      return hay.includes(q);
    });
  }, [project?.findings, search]);

  const filteredFindings = useMemo(
    () =>
      baseFindingsForTabs.filter(
        (f) => classificationFilter === "all" || f.classification === classificationFilter
      ),
    [baseFindingsForTabs, classificationFilter]
  );

  const reqToModule = useMemo(() => {
    const map = new Map<string, string>();
    for (const grp of project?.requirement_groups?.groups || []) {
      for (const rid of grp.requirement_ids) {
        map.set(rid, grp.module_name);
      }
    }
    return map;
  }, [project?.requirement_groups]);

  const linkCountByReq = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of project?.links || []) {
      if (l.source_type === "requirement") map.set(l.source_id, (map.get(l.source_id) || 0) + 1);
      if (l.target_type === "requirement") map.set(l.target_id, (map.get(l.target_id) || 0) + 1);
    }
    return map;
  }, [project?.links]);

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
  if (error || !project) {
    return (
      <div className="card" style={{ maxWidth: 680, display: "grid", gap: 12 }}>
        <div className="alert alert-error" role="alert">{error || "Project unavailable."}</div>
        <div>
          <Link to="/app/client-dashboard" className="btn btn-secondary">
            <ArrowLeft size={15} />
            <span>Back to My Projects</span>
          </Link>
        </div>
      </div>
    );
  }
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

  const handleUndoLast = async () => {
    if (!lastUndo || undoBusy) return;
    setUndoBusy(true);
    setError("");
    try {
      await lastUndo.run();
      setStudioFeedback(`Undid: ${lastUndo.label}.`);
      setLastUndo(null);
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to undo last action.");
    } finally {
      setUndoBusy(false);
    }
  };

  const handleExportCsv = () => {
    const csvCell = (val: unknown) => `"${String(val ?? "").replace(/"/g, '""')}"`;
    const rows = [
      ["Code", "Title", "Status", "Category", "Priority", "Confidence", "Actor", "Source Quote", "Description"].map(csvCell).join(","),
      ...project.requirements.map((r) =>
        [
          r.code,
          r.title,
          r.status,
          r.category,
          r.priority,
          `${Math.round((r.confidence || 0) * 100)}%`,
          r.stakeholder_role || "",
          r.source_statement || "",
          r.description,
        ]
          .map(csvCell)
          .join(",")
      ),
    ];
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${project.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "requirements"}-analysis.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleStatusChange = async (req: Requirement, nextStatus: RequirementStatus) => {
    const prevStatus = req.status;
    try {
      await api.updateRequirement(project.id, req.id, { status: nextStatus });
      setLastUndo({
        label: `${req.code} -> ${nextStatus}`,
        run: async () => {
          await api.updateRequirement(project.id, req.id, { status: prevStatus });
        },
      });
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
    setImpactPreview(null);
    if (project) {
      api
        .previewRequirementImpact(project.id, req.id)
        .then((res) => setImpactPreview(res))
        .catch(() => setImpactPreview(null));
    }
  };

  const handleSaveReqEdit = async (req: Requirement) => {
    if (!editTitle.trim() || !editDesc.trim() || savingEdit) return;
    setSavingEdit(true);
    setError("");
    setStudioFeedback("");
    setConflictReloadNeeded(false);
    try {
      const updated = await api.updateRequirement(project.id, req.id, {
        title: editTitle.trim(),
        description: editDesc.trim(),
        status: editStatus,
        expected_version: req.version,
      });
      const prevTitle = req.title;
      const prevDesc = req.description;
      const prevStatus = req.status;
      setEditingReqId(null);
      setLastUndo({
        label: `edit to ${req.code}`,
        run: async () => {
          await api.updateRequirement(project.id, req.id, {
            title: prevTitle,
            description: prevDesc,
            status: prevStatus,
          });
        },
      });
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
      if (
        ["ambiguous", "conflicting", "unresolved"].includes(updated.status) &&
        ((updated.rationale || "").includes("Auto-flagged on edit") ||
          (updated.rationale || "").includes("[Possible duplicate"))
      ) {
        setError(
          `Mistake detected in ${req.code}: ${updated.rationale} Moved to Gaps for clarification.`
        );
      } else {
        setStudioFeedback(`Updated ${req.code} ("${editTitle.trim()}").`);
      }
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
    const snapshot = {
      title: req.title,
      description: req.description,
      category: req.category,
      priority: req.priority,
      status: req.status,
    };
    try {
      await api.deleteRequirement(project.id, req.id);
      setLastUndo({
        label: `dismiss ${req.code}`,
        run: async () => {
          await api.createRequirement(project.id, snapshot);
        },
      });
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

  const links: RequirementLink[] = project.links || [];
  const impactFlags: ImpactFlag[] = project.impact_flags || [];
  const openImpactFlags = impactFlags.filter((f) => f.status === "open");

  const getNodeOptions = (nType: NodeType): Array<{ id: string; label: string }> => {
    if (nType === "requirement") {
      return project.requirements.map((r) => ({ id: r.id, label: `${r.code}: ${r.title}` }));
    }
    if (nType === "deliverable") {
      return project.deliverables.map((d) => ({ id: d.id, label: `${d.code}: ${d.title}` }));
    }
    if (nType === "decision") {
      return project.clarifications.map((q) => ({
        id: q.id,
        label: `${q.slot_name ? `[${q.slot_name}] ` : ""}${q.question_text.slice(0, 70)}`,
      }));
    }
    return [
      { id: "confirmed_scope", label: "Brief: Confirmed Scope" },
      { id: "deliverables_summary", label: "Brief: Deliverables & Acceptance Criteria" },
      { id: "open_questions_summary", label: "Brief: Open Clarification Questions" },
      { id: "risks_and_conflicts", label: "Brief: Risks & Conflicts" },
    ];
  };

  const handleAddDependencyLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkSrcId || !linkTgtId || depBusy) return;
    setDepBusy(true);
    setDepError("");
    setDepSuccess("");
    try {
      await api.createDependency(project.id, {
        source_type: linkSrcType,
        source_id: linkSrcId,
        target_type: linkTgtType,
        target_id: linkTgtId,
        link_type: linkType,
        reason: linkReason.trim() || undefined,
      });
      setLinkReason("");
      setDepSuccess("Dependency link saved and added to change-impact traversal.");
      await loadProject({ silent: true });
    } catch (err) {
      setDepError(err instanceof Error ? err.message : "Failed to create dependency link.");
    } finally {
      setDepBusy(false);
    }
  };

  const handleUpdateLinkStatus = async (link: RequirementLink, nextStatus: "confirmed" | "rejected") => {
    if (depBusy) return;
    setDepBusy(true);
    setDepError("");
    try {
      await api.updateDependency(project.id, link.id, { status: nextStatus });
      await loadProject({ silent: true });
    } catch (err) {
      setDepError(err instanceof Error ? err.message : "Failed to update link status.");
    } finally {
      setDepBusy(false);
    }
  };

  const handleDeleteLink = async (linkId: string) => {
    if (depBusy) return;
    setDepBusy(true);
    setDepError("");
    try {
      await api.deleteDependency(project.id, linkId);
      await loadProject({ silent: true });
    } catch (err) {
      setDepError(err instanceof Error ? err.message : "Failed to remove link.");
    } finally {
      setDepBusy(false);
    }
  };

  const handleResolveImpact = async (flagId: string, nextStatus: "resolved" | "dismissed") => {
    if (depBusy) return;
    setDepBusy(true);
    setDepError("");
    try {
      await api.resolveImpactFlag(project.id, flagId, nextStatus);
      await loadProject({ silent: true });
    } catch (err) {
      setDepError(err instanceof Error ? err.message : "Failed to update impact flag.");
    } finally {
      setDepBusy(false);
    }
  };

  const findings: Finding[] = project.findings || [];
  const isOwner = (project.my_role || "owner") === "owner";
  const isNonFunctionalCategory = (r: Requirement) =>
    ["non_functional", "security_compliance", "constraint"].includes(r.category);
  const matchesTypeFilter = (r: Requirement) => {
    if (reqTypeFilter === "functional") {
      return !isNonFunctionalCategory(r);
    }
    if (reqTypeFilter === "non_functional") {
      return isNonFunctionalCategory(r);
    }
    if (reqTypeFilter === "gaps") {
      return isNeedsAnswerReq(r) || isSuggestionReq(r);
    }
    return true;
  };
  const allGapReqsCount = project.requirements.filter((r) => isNeedsAnswerReq(r) || isSuggestionReq(r)).length;
  const looksRightReqs = project.requirements.filter((r) => isLooksRightReq(r) && matchesTypeFilter(r));
  const needsAnswerReqs = project.requirements.filter((r) => isNeedsAnswerReq(r) && matchesTypeFilter(r));
  const suggestionReqs = project.requirements.filter((r) => isSuggestionReq(r) && matchesTypeFilter(r));
  const looksRightUnconfirmedIds = looksRightReqs
    .filter((r) => r.status !== "confirmed" && r.status !== "client_selected")
    .map((r) => r.id);
  const confirmedPendingFindings = findings.filter(
    (f) => f.classification === "confirmed" && f.review_status === "pending"
  );

  const reqGroups = project.requirement_groups;

  const handleExpertDecision = async (
    recKey: string,
    decision: "active" | "acknowledged" | "deferred" | "dismissed"
  ) => {
    if (!project || expertBusy) return;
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

  const handleConfirmSelectedPreview = async (ids: string[]) => {
    if (!isOwner || bulkBusy || ids.length === 0) return;
    setBulkBusy(true);
    setError("");
    setBulkResult(null);
    try {
      const res = await api.bulkRequirementAction(project.id, {
        action: "confirm_explicit",
        requirement_ids: ids,
      });
      setBulkResult(res);
      setConfirmPreviewIds(null);
      setSelectedBulkIds([]);
      setFindingsFeedback(res.message);
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to confirm selected items.");
    } finally {
      setBulkBusy(false);
    }
  };

  const handleConfirmAllLooksRight = async () => {
    if (!isOwner || confirmAllBusy) return;
    setConfirmAllBusy(true);
    setError("");
    setFindingsFeedback("");
    setFindingsBulkResult(null);
    setBulkResult(null);
    try {
      const fRes = await api.bulkAcceptFindings(project.id);
      setFindingsBulkResult(fRes);
      if (looksRightUnconfirmedIds.length > 0) {
        const bRes = await api.bulkRequirementAction(project.id, {
          action: "confirm_explicit",
          requirement_ids: looksRightUnconfirmedIds,
        });
        setBulkResult(bRes);
      }
      setFindingsFeedback(
        fRes.message || "Confirmed eligible explicit items. Conflicts, duplicates, inferred items, and AI suggestions were kept separate."
      );
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to confirm explicit items.");
    } finally {
      setConfirmAllBusy(false);
    }
  };

  const handleFindingAction = async (
    finding: Finding,
    review_status: "accepted" | "rejected"
  ) => {
    if (!isOwner || findingBusyId) return;
    setFindingBusyId(finding.id);
    setError("");
    setFindingsFeedback("");
    setConflictReloadNeeded(false);
    try {
      await api.updateFinding(project.id, finding.id, {
        review_status,
        expected_version: finding.version,
      });
      const prevReview = finding.review_status;
      if (prevReview === "pending" || prevReview === "accepted" || prevReview === "rejected") {
        setLastUndo({
          label: `finding "${finding.title.slice(0, 32)}"`,
          run: async () => {
            await api.updateFinding(project.id, finding.id, {
              review_status: prevReview,
            });
          },
        });
      }
      setFindingsFeedback(
        review_status === "accepted"
          ? `Accepted finding "${finding.title}".`
          : `Rejected finding "${finding.title}" — it will remain rejected on future re-analyses.`
      );
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setConflictReloadNeeded(true);
        setError(`${err.message} Click "Reload Latest" before updating this finding.`);
      } else {
        setError(err instanceof Error ? err.message : "Failed to update finding.");
      }
    } finally {
      setFindingBusyId(null);
    }
  };

  const startEditingFinding = (finding: Finding) => {
    setEditingFindingId(finding.id);
    setEditFindingTitle(finding.title);
    setEditFindingDesc(finding.description);
  };

  const handleSaveFindingEdit = async (finding: Finding) => {
    if (!isOwner || !editFindingTitle.trim() || !editFindingDesc.trim() || findingBusyId) return;
    setFindingBusyId(finding.id);
    setError("");
    setFindingsFeedback("");
    setConflictReloadNeeded(false);
    try {
      await api.updateFinding(project.id, finding.id, {
        title: editFindingTitle.trim(),
        description: editFindingDesc.trim(),
        expected_version: finding.version,
      });
      setEditingFindingId(null);
      setFindingsFeedback(`Updated finding "${editFindingTitle.trim()}".`);
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setConflictReloadNeeded(true);
        setError(`${err.message} Click "Reload Latest" before saving your finding edit.`);
      } else {
        setError(err instanceof Error ? err.message : "Failed to save finding edit.");
      }
    } finally {
      setFindingBusyId(null);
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
          <h1 className="page-title">{project.title}</h1>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link to={`/app/projects/${project.id}/request`} className="btn btn-secondary btn-sm">
            <ArrowLeft size={14} />
            <span>{t("wfBack")}</span>
          </Link>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowAdd((prev) => !prev)}
          >
            <Plus size={14} />
            <span>Add Requirement</span>
          </button>
          {lastUndo && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={undoBusy}
              onClick={() => void handleUndoLast()}
              title={`Undo ${lastUndo.label}`}
            >
              <Undo2 size={14} />
              <span>{undoBusy ? "Undoing..." : "Undo"}</span>
            </button>
          )}
          {(isDeveloperAuthorized && (technicalView || !isOwner)) && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleExportCsv}
              title="Export requirements and source quotes as CSV"
            >
              <Download size={14} />
              <span>Export CSV</span>
            </button>
          )}
        </div>
      </div>

      <GuidedWorkflow
        currentStage={3}
        project={project}
        hideStatusBar
      />

      {/* Step-by-Step Stepper Inside Step 3 (Short, Sweet, Next / Previous Guided Review) */}
      <div className="card card-compact" style={{ marginBottom: 18 }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <button
              type="button"
              className={`btn btn-sm ${analysisStep === 1 ? "btn-primary" : "btn-secondary"}`}
              onClick={() => {
                setShowAllStepItems(false);
                if (reqTypeFilter === "gaps") {
                  setReqTypeFilter("all");
                }
                setAnalysisStep(1);
              }}
            >
              {t("anaTab1")} ({looksRightReqs.length})
            </button>
            <button
              type="button"
              className={`btn btn-sm ${analysisStep === 2 ? "btn-primary" : "btn-secondary"}`}
              onClick={() => {
                setShowAllStepItems(true);
                if (reqTypeFilter === "gaps") {
                  setReqTypeFilter("all");
                }
                setAnalysisStep(2);
              }}
            >
              {t("anaTab2")} ({needsAnswerReqs.length + suggestionReqs.length})
            </button>
            <button
              type="button"
              className={`btn btn-sm ${analysisStep === 3 ? "btn-primary" : "btn-secondary"}`}
              onClick={() => setAnalysisStep(3)}
            >
              {t("anaTab3")}
            </button>
            {(isDeveloperAuthorized && (technicalView || project.my_role === "developer")) && (
              <button
                type="button"
                className={`btn btn-sm ${analysisStep === 4 ? "btn-primary" : "btn-secondary"}`}
                onClick={() => setAnalysisStep(4)}
              >
                <GitCompareArrows size={14} />
                <span>{t("anaTab4")}</span>
              </button>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
              {t("anaReviewStep")} {analysisStep} {t("ofWord")} {(isDeveloperAuthorized && (technicalView || project.my_role === "developer")) ? 4 : 3}
            </span>
            <Link
              to={`/app/projects/${project.id}/clarifications`}
              className="btn btn-primary btn-sm"
              style={{ minHeight: 38 }}
            >
              <span>Step 4: Clarify Questions ({project.pending_questions_count})</span>
              <ArrowRight size={14} />
            </Link>
          </div>
        </div>
        {(isDeveloperAuthorized && (technicalView || project.my_role === "developer")) && (
          <div style={{ marginTop: 8, fontSize: "0.78rem", color: "var(--accent)", fontWeight: 600 }}>
            {t("anaTechBanner")}
          </div>
        )}
      </div>

      {/* Functional vs Non-Functional Breakdown (Performance, Reliability, Scalability, Security) */}
      {(() => {
        const nfrReqs = project.requirements.filter((r) => isNonFunctionalCategory(r));
        const funcCount = project.requirements.length - nfrReqs.length;
        const hasPerf = project.requirements.some((r) => /(performance|fast|latency|speed|response)/i.test(`${r.title} ${r.description}`));
        const hasRel = project.requirements.some((r) => /(reliab|uptime|backup|recovery|availab)/i.test(`${r.title} ${r.description}`));
        const hasScale = project.requirements.some((r) => /(scal|concurrent|load|traffic|growth)/i.test(`${r.title} ${r.description}`));
        const hasSec = project.requirements.some((r) => r.category === "security_compliance" || /(secur|auth|encrypt|privacy|hipaa|access control)/i.test(`${r.title} ${r.description}`));
        return (
          <div
            className="card card-compact"
            style={{
              marginBottom: 16,
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
              background: "var(--bg-page)",
            }}
          >
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <button
                type="button"
                className={`btn btn-sm ${reqTypeFilter === "all" && analysisStep === 1 ? "btn-primary" : "btn-secondary"}`}
                onClick={() => {
                  setReqTypeFilter("all");
                  setStatusFilter("all");
                  setReviewLevel("all");
                  setModuleFilter("all");
                  setSearch("");
                  setAnalysisStep(1);
                }}
              >
                All ({project.requirements.length})
              </button>
              <button
                type="button"
                className={`btn btn-sm ${reqTypeFilter === "functional" ? "btn-primary" : "btn-secondary"}`}
                onClick={() => {
                  const next = reqTypeFilter === "functional" ? "all" : "functional";
                  setReqTypeFilter(next);
                  setReviewLevel("all");
                  setModuleFilter("all");
                  if (analysisStep > 2) setAnalysisStep(1);
                }}
              >
                Functional Requirements ({funcCount})
              </button>
              <button
                type="button"
                className={`btn btn-sm ${reqTypeFilter === "non_functional" ? "btn-primary" : "btn-secondary"}`}
                onClick={() => {
                  const next = reqTypeFilter === "non_functional" ? "all" : "non_functional";
                  setReqTypeFilter(next);
                  setReviewLevel("all");
                  setModuleFilter("all");
                  if (analysisStep > 2) setAnalysisStep(1);
                }}
              >
                Non-Functional Requirements ({nfrReqs.length})
              </button>
              <button
                type="button"
                className={`btn btn-sm ${reqTypeFilter === "gaps" || analysisStep === 2 ? "btn-primary" : "btn-secondary"}`}
                onClick={() => {
                  setReqTypeFilter("gaps");
                  setReviewLevel("all");
                  setModuleFilter("all");
                  setShowAllStepItems(true);
                  setAnalysisStep(2);
                }}
              >
                Gaps Only ({allGapReqsCount})
              </button>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: "0.78rem" }}>
              <span className={`badge ${hasPerf ? "badge-confirmed" : "badge-neutral"}`}>Performance</span>
              <span className={`badge ${hasRel ? "badge-confirmed" : "badge-neutral"}`}>Reliability</span>
              <span className={`badge ${hasScale ? "badge-confirmed" : "badge-neutral"}`}>Scalability</span>
              <span className={`badge ${hasSec ? "badge-confirmed" : "badge-neutral"}`}>Security &amp; Privacy</span>
            </div>
          </div>
        );
      })()}

      {analysisStep === 1 &&
        reqTypeFilter === "all" &&
        statusFilter === "all" &&
        reviewLevel === "all" &&
        moduleFilter === "all" &&
        !search.trim() && (
        <>
          <BudgetAssessmentCard
            assessment={project.budget_assessment}
            technicalView={technicalView || !isOwner}
          />

          <ReadinessAssessmentCard readiness={project.readiness_assessment} compact />

          {(project.expert_recommendations || []).filter((r) => r.decision_status !== "dismissed").length > 0 && (
            <div style={{ marginBottom: 16 }}>
              {(project.expert_recommendations || [])
                .filter((r) => r.decision_status !== "dismissed")
                .map((rec) => (
                  <ExpertRecommendationCard
                    key={rec.key}
                    rec={rec}
                    compact
                    isOwner={isOwner}
                    technicalView={Boolean(isDeveloperAuthorized && (technicalView || !isOwner))}
                    busy={expertBusy}
                    onDecision={(key, d) => void handleExpertDecision(key, d)}
                  />
                ))}
            </div>
          )}

          {/* Intelligent Review Overview & Smart Plain-Language Summary */}
          {reqGroups && reqGroups.total_requirements > 0 && (
            <div className="card card-compact" style={{ marginBottom: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: 10 }}>
                <div style={{ flex: 1, minWidth: 240 }}>
                  <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--accent)", textTransform: "uppercase" }}>
                    Intelligent Requirement Review
                  </div>
                  <p style={{ margin: "4px 0 0", fontSize: "0.92rem", color: "var(--text-primary)", fontWeight: 500, lineHeight: 1.5 }}>
                    {reqGroups.review_summary_text}
                  </p>
                </div>
                <div className="action-bar-wrap">
                  {isOwner && (confirmedPendingFindings.length > 0 || looksRightUnconfirmedIds.length > 0) && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={confirmAllBusy}
                      onClick={() => void handleConfirmAllLooksRight()}
                      title="Confirms only clear, source-backed items. Conflicts, missing gaps, and suggestions are kept separate."
                    >
                      <Check size={14} />
                      <span>
                        {confirmAllBusy
                          ? "Confirming..."
                          : `Approve Clear Requirements (${looksRightReqs.length})`}
                      </span>
                    </button>
                  )}
                  {reqGroups.attention_items_count > 0 && (
                    <button
                      type="button"
                      className={`btn btn-sm ${
                        isOwner && (confirmedPendingFindings.length > 0 || looksRightUnconfirmedIds.length > 0)
                          ? "btn-secondary"
                          : "btn-primary"
                      }`}
                      onClick={() => {
                        setAnalysisStep(1);
                        setReviewLevel(reqGroups.critical_attention_count > 0 ? "level1" : "level2");
                      }}
                    >
                      <AlertTriangle size={14} />
                      <span>Review Important Items ({reqGroups.attention_items_count})</span>
                    </button>
                  )}
                </div>
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", fontSize: "0.78rem" }}>
                <span className="badge badge-neutral">Total: {reqGroups.total_requirements}</span>
                <span className="badge badge-confirmed">Confirmed: {reqGroups.confirmed_count}</span>
                <span className="badge badge-ambiguous">Ambiguous: {reqGroups.ambiguous_count}</span>
                <span className="badge badge-missing">Missing: {reqGroups.missing_count}</span>
                <span className="badge badge-conflicting">Conflicting: {reqGroups.conflicting_count}</span>
                <span className="badge badge-unresolved">Inferred: {reqGroups.inferred_count}</span>
                <span className="badge badge-client_selected">Modules: {reqGroups.functional_group_count}</span>
              </div>
            </div>
          )}
        </>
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

      {findingsFeedback && (
        <div className="alert alert-success" role="status" style={{ marginBottom: 12 }}>
          <span>{findingsFeedback}</span>
        </div>
      )}

      {/* Sub-step 1: Grouped & Three-Level Requirement Review Workspace */}
      {analysisStep === 1 && (
        <section className="card" style={{ marginBottom: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: 14 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: "1.2rem" }}>Grouped Requirement Review</h2>
              <p style={{ margin: "4px 0 0", fontSize: "0.88rem", color: "var(--text-secondary)" }}>
                Grouped dynamically into functional modules. Expand any group to inspect details or review flagged items first.
              </p>
            </div>
            {isOwner && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={confirmAllBusy || (confirmedPendingFindings.length === 0 && looksRightUnconfirmedIds.length === 0)}
                onClick={() => void handleConfirmAllLooksRight()}
              >
                <Check size={14} />
                <span>{confirmAllBusy ? "..." : `${t("anaConfirmAll")} (${looksRightReqs.length})`}</span>
              </button>
            )}
          </div>

          {/* Three Review Level Selector + Search / Filter / Sort */}
          <div style={{ display: "grid", gap: 10, marginBottom: 14, padding: 12, borderRadius: 10, background: "var(--bg-page)", border: "1px solid var(--border-subtle)" }}>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                className={`btn btn-sm ${reviewLevel === "all" ? "btn-primary" : "btn-secondary"}`}
                onClick={() => setReviewLevel("all")}
              >
                All Modules ({reqGroups?.functional_group_count ?? 0})
              </button>
              <button
                type="button"
                className={`btn btn-sm ${reviewLevel === "level1" ? "btn-primary" : "btn-secondary"}`}
                onClick={() => setReviewLevel("level1")}
              >
                Level 1: Critical Attention ({reqGroups?.critical_attention_count ?? 0})
              </button>
              <button
                type="button"
                className={`btn btn-sm ${reviewLevel === "level2" ? "btn-primary" : "btn-secondary"}`}
                onClick={() => setReviewLevel("level2")}
              >
                Level 2: Needs Confirmation ({reqGroups?.needs_confirmation_count ?? 0})
              </button>
              <button
                type="button"
                className={`btn btn-sm ${reviewLevel === "level3" ? "btn-primary" : "btn-secondary"}`}
                onClick={() => setReviewLevel("level3")}
              >
                Level 3: Clearly Understood ({reqGroups?.clearly_understood_count ?? 0})
              </button>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input
                type="search"
                className="input"
                style={{ flex: "1 1 220px", minHeight: 38, padding: "6px 10px" }}
                placeholder="Search requirements by keyword, ID, or client quote..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search requirements"
              />
              <select
                className="select"
                style={{ width: "auto", minHeight: 38 }}
                value={moduleFilter}
                onChange={(e) => setModuleFilter(e.target.value)}
                aria-label="Filter by functional module"
              >
                <option value="all">All Modules</option>
                {(reqGroups?.groups || []).map((g) => (
                  <option key={g.module_name} value={g.module_name}>
                    {g.module_name} ({g.requirement_count})
                  </option>
                ))}
              </select>
              <select
                className="select"
                style={{ width: "auto", minHeight: 38 }}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as AnalysisFilterGroup)}
                aria-label="Filter by classification"
              >
                <option value="all">All Classifications</option>
                <option value="confirmed">Confirmed</option>
                <option value="ambiguous">Ambiguous</option>
                <option value="missing">Missing</option>
                <option value="conflicting">Conflicting</option>
                <option value="inferred">Inferred</option>
                <option value="suggested">Suggestions</option>
                <option value="unresolved">Pending / Unresolved</option>
              </select>
              <select
                className="select"
                style={{ width: "auto", minHeight: 38 }}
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
                style={{ width: "auto", minHeight: 38 }}
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as "priority" | "dependencies" | "module" | "code")}
                aria-label="Sort requirements"
              >
                <option value="priority">Sort: Priority</option>
                <option value="dependencies">Sort: Dependencies</option>
                <option value="module">Sort: Module</option>
                <option value="code">Sort: Code / Order</option>
              </select>
            </div>
          </div>

          {/* Bulk Confirm Explicit Preview Dialog */}
          {confirmPreviewIds && confirmPreviewIds.length > 0 && (
            <div className="alert alert-info" style={{ flexDirection: "column", alignItems: "flex-start", gap: 8, marginBottom: 14 }}>
              <strong>Confirming {confirmPreviewIds.length} eligible requirement(s):</strong>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: "0.84rem" }}>
                {project.requirements
                  .filter((r) => confirmPreviewIds.includes(r.id))
                  .slice(0, 8)
                  .map((r) => (
                    <li key={r.id}>
                      {(technicalView || !isOwner) ? `${r.code}: ` : ""}
                      {r.title}
                    </li>
                  ))}
                {confirmPreviewIds.length > 8 && <li>...and {confirmPreviewIds.length - 8} more</li>}
              </ul>
              <span style={{ fontSize: "0.78rem", color: "var(--text-secondary)" }}>
                Conflicts, missing specs, duplicate flags, and inferred assumptions are automatically excluded from bulk confirmation.
              </span>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={bulkBusy}
                  onClick={() => void handleConfirmSelectedPreview(confirmPreviewIds)}
                >
                  {bulkBusy ? "Confirming..." : `Yes, Confirm ${confirmPreviewIds.length} Item(s)`}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setConfirmPreviewIds(null)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {selectedBulkIds.length > 0 && isOwner && !confirmPreviewIds && (
            <div className="card card-compact" style={{ marginBottom: 12, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, background: "var(--accent-soft)" }}>
              <span style={{ fontSize: "0.86rem", fontWeight: 600 }}>
                {selectedBulkIds.length} item(s) selected
              </span>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    const eligible = project.requirements
                      .filter(
                        (r) =>
                          selectedBulkIds.includes(r.id) &&
                          !["conflicting", "missing", "inferred", "ambiguous", "suggested"].includes(r.status)
                      )
                      .map((r) => r.id);
                    if (eligible.length === 0) {
                      setError("Selected items are inferred, ambiguous, missing, conflicting, or suggested and must be reviewed individually.");
                      return;
                    }
                    setConfirmPreviewIds(eligible);
                  }}
                >
                  Preview & Confirm Selected
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedBulkIds([])}>
                  Clear Selection
                </button>
              </div>
            </div>
          )}

          {(() => {
            const PRIO_RANK: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
            const l1Set = new Set(reqGroups?.level_1_critical_ids || []);
            const l2Set = new Set(reqGroups?.level_2_needs_confirmation_ids || []);
            const l3Set = new Set(reqGroups?.level_3_clear_ids || []);
            const qLow = search.trim().toLowerCase();

            const filteredReqs = project.requirements
              .filter((r) => {
                if (!matchesTypeFilter(r)) return false;
                if (reviewLevel === "level1" && !l1Set.has(r.id)) return false;
                if (reviewLevel === "level2" && !l2Set.has(r.id)) return false;
                if (reviewLevel === "level3" && !l3Set.has(r.id)) return false;
                const mod = reqToModule.get(r.id) || "Core Business Workflows";
                if (moduleFilter !== "all" && mod !== moduleFilter) return false;
                if (!matchesFilterGroup(r, statusFilter)) return false;
                if (priorityFilter !== "all" && r.priority !== priorityFilter) return false;
                if (qLow) {
                  const hay = `${r.code} ${r.title} ${r.description} ${r.source_statement || ""} ${mod}`.toLowerCase();
                  if (!hay.includes(qLow)) return false;
                }
                return true;
              })
              .sort((a, b) => {
                if (sortBy === "dependencies") {
                  return (linkCountByReq.get(b.id) || 0) - (linkCountByReq.get(a.id) || 0);
                }
                if (sortBy === "module") {
                  return (reqToModule.get(a.id) || "").localeCompare(reqToModule.get(b.id) || "");
                }
                if (sortBy === "code") {
                  return a.code.localeCompare(b.code);
                }
                return (PRIO_RANK[a.priority] ?? 9) - (PRIO_RANK[b.priority] ?? 9);
              });

            const baseGroups = (reqGroups?.groups || []).filter((g) =>
              filteredReqs.some((r) => g.requirement_ids.includes(r.id))
            );
            const coveredReqIds = new Set(baseGroups.flatMap((g) => g.requirement_ids));
            const uncoveredReqs = filteredReqs.filter((r) => !coveredReqIds.has(r.id));
            const activeGroups =
              uncoveredReqs.length > 0
                ? [
                    ...baseGroups,
                    {
                      module_name: "Additional Filtered Requirements",
                      requirement_ids: uncoveredReqs.map((r) => r.id),
                      requirement_count: uncoveredReqs.length,
                      needs_attention_count: uncoveredReqs.filter((r) => isNeedsAnswerReq(r)).length,
                      dependency_count: 0,
                      review_summary: `${uncoveredReqs.length} matching item(s)`,
                    },
                  ]
                : baseGroups;
            const autoExpandAll = Boolean(
              qLow ||
              reqTypeFilter !== "all" ||
              reviewLevel !== "all" ||
              moduleFilter !== "all" ||
              statusFilter !== "all" ||
              priorityFilter !== "all"
            );

            if (filteredReqs.length === 0) {
              return (
                <div className="alert alert-info" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <span>
                    {reqTypeFilter === "non_functional"
                      ? "No explicit non-functional (performance, reliability, scalability, security) requirements were extracted from the client wording yet."
                      : `No requirements match the active filters out of ${project.requirements.length} requirement(s).`}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setReqTypeFilter("all");
                      setReviewLevel("all");
                      setModuleFilter("all");
                      setStatusFilter("all");
                      setPriorityFilter("all");
                      setSearch("");
                    }}
                  >
                    Show All ({project.requirements.length})
                  </button>
                </div>
              );
            }

            return (
              <div style={{ display: "grid", gap: 10 }}>
                {reqTypeFilter !== "all" && (
                  <div className="alert alert-info" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, margin: 0 }}>
                    <span>
                      Showing <strong>{filteredReqs.length}</strong>{" "}
                      {reqTypeFilter === "functional"
                        ? "Functional Requirement(s) only"
                        : reqTypeFilter === "non_functional"
                        ? "Non-Functional / Security / Constraint Requirement(s) only"
                        : "Gap & Clarification Item(s) only"} across {activeGroups.length} module(s).
                    </span>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setReqTypeFilter("all")}>
                      Show All ({project.requirements.length})
                    </button>
                  </div>
                )}
                {activeGroups.map((grp, gIdx) => {
                  const groupReqs = filteredReqs.filter((r) => grp.requirement_ids.includes(r.id));
                  const isOpen = autoExpandAll || Boolean(expandedModules[grp.module_name]) || (gIdx === 0 && Object.keys(expandedModules).length === 0 && activeGroups.length <= 2);
                  const eligibleGroupIds = groupReqs
                    .filter((r) => !["confirmed", "client_selected", "conflicting", "missing", "inferred", "ambiguous", "suggested"].includes(r.status))
                    .map((r) => r.id);

                  return (
                    <div
                      key={grp.module_name}
                      style={{
                        border: "1px solid var(--border-subtle)",
                        borderRadius: 10,
                        background: "var(--bg-card)",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          padding: "12px 14px",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: 10,
                          background: grp.needs_attention_count > 0 ? "var(--bg-page)" : "var(--bg-card)",
                          cursor: "pointer",
                        }}
                        onClick={() =>
                          setExpandedModules((prev) => ({
                            ...prev,
                            [grp.module_name]: !isOpen,
                          }))
                        }
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                          <strong style={{ fontSize: "0.98rem" }}>{grp.module_name}</strong>
                          <span className="badge badge-neutral">
                            {groupReqs.length} requirement{groupReqs.length === 1 ? "" : "s"}
                          </span>
                          <span className={`badge ${grp.needs_attention_count > 0 ? "badge-ambiguous" : "badge-confirmed"}`}>
                            {grp.review_summary}
                          </span>
                          {grp.dependency_count > 0 && (
                            <span className="badge badge-client_selected">
                              {grp.dependency_count} link(s)
                            </span>
                          )}
                        </div>
                        <div style={{ display: "flex", gap: 6, alignItems: "center" }} onClick={(e) => e.stopPropagation()}>
                          {isOwner && eligibleGroupIds.length > 0 && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => setConfirmPreviewIds(eligibleGroupIds)}
                            >
                              Confirm Clear ({eligibleGroupIds.length})
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() =>
                              setExpandedModules((prev) => ({
                                ...prev,
                                [grp.module_name]: !isOpen,
                              }))
                            }
                          >
                            {isOpen ? "Collapse" : "Inspect"}
                          </button>
                        </div>
                      </div>

                      {isOpen && (
                        <div style={{ padding: "10px 14px", borderTop: "1px solid var(--border-subtle)", display: "grid", gap: 8 }}>
                          {groupReqs.map((req) => (
                            <div
                              key={req.id}
                              className="card card-compact"
                              style={{
                                borderLeft: `4px solid ${
                                  req.status === "conflicting"
                                    ? "var(--danger)"
                                    : ["missing", "ambiguous", "unresolved", "inferred"].includes(req.status)
                                    ? "var(--warning)"
                                    : "var(--success)"
                                }`,
                                background: "var(--bg-page)",
                              }}
                            >
                              {editingReqId === req.id ? (
                                <div style={{ display: "grid", gap: 8 }}>
                                  <input className="input" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
                                  <textarea className="textarea" rows={2} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} />
                                  <div style={{ display: "flex", gap: 8 }}>
                                    <button type="button" className="btn btn-primary btn-sm" disabled={savingEdit} onClick={() => void handleSaveReqEdit(req)}>
                                      {savingEdit ? "Saving..." : "Save"}
                                    </button>
                                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditingReqId(null)}>
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
                                  <div style={{ display: "flex", gap: 10, alignItems: "flex-start", flex: 1, minWidth: 220 }}>
                                    {isOwner && (
                                      <input
                                        type="checkbox"
                                        aria-label={`Select ${req.title}`}
                                        checked={selectedBulkIds.includes(req.id)}
                                        onChange={() => toggleBulkId(req.id)}
                                        style={{ marginTop: 4 }}
                                      />
                                    )}
                                    <div style={{ flex: 1 }}>
                                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
                                        {(technicalView || !isOwner) && (
                                          <span className="mono" style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--accent)" }}>
                                            {req.code}
                                          </span>
                                        )}
                                        <RequirementStatusBadge status={req.status} />
                                        {(technicalView || !isOwner) && (
                                          <>
                                            <PriorityBadge priority={req.priority} />
                                            <span className="badge badge-neutral">
                                              {translateCategory(req.category)} · {Math.round((req.confidence || 0) * 100)}%
                                            </span>
                                            {(linkCountByReq.get(req.id) || 0) > 0 && (
                                              <span className="badge badge-client_selected">
                                                {linkCountByReq.get(req.id)} dep(s)
                                              </span>
                                            )}
                                          </>
                                        )}
                                      </div>
                                      <strong style={{ display: "block", fontSize: "0.96rem", marginBottom: 2 }}>
                                        {(technicalView || !isOwner) ? translateSystemText(req.title) : formatCustomerTitle(req.title)}
                                      </strong>
                                      <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--text-secondary)" }}>
                                        {translateSystemText(req.description)}
                                      </p>
                                      {req.source_statement && req.source_statement !== req.description && (
                                        <div style={{ marginTop: 6, fontSize: "0.78rem", color: "var(--text-muted)" }}>
                                          <strong>Client Source:</strong> &ldquo;{req.source_statement}&rdquo;
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                    {isOwner && ["missing", "ambiguous", "unresolved", "inferred", "suggested"].includes(req.status) && (
                                      <button
                                        type="button"
                                        className="btn btn-primary btn-sm"
                                        onClick={() => void handleStatusChange(req, "confirmed")}
                                      >
                                        <Check size={13} />
                                        <span>Confirm</span>
                                      </button>
                                    )}
                                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => startEditingReq(req)}>
                                      <Edit3 size={13} />
                                      <span>Edit</span>
                                    </button>
                                    {req.status === "confirmed" && (
                                      <button
                                        type="button"
                                        className="btn btn-secondary btn-sm"
                                        onClick={() => void handleStatusChange(req, "unresolved")}
                                        title="Move to Gaps for clarification"
                                      >
                                        <AlertTriangle size={13} />
                                        <span>{t("anaAddToGapsBtn")}</span>
                                      </button>
                                    )}
                                    <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDelete(req)} title="Remove">
                                      <Trash2 size={13} />
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })()}

          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--border-subtle)" }}>
            <Link to={`/app/projects/${project.id}/request`} className="btn btn-secondary">
              <ArrowLeft size={15} />
              <span>{t("reqPrevEditBtn")}</span>
            </Link>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setShowAllStepItems(true);
                setAnalysisStep(2);
              }}
            >
              <span>{t("anaTab2")}</span>
              <ArrowRight size={15} />
            </button>
          </div>
        </section>
      )}

      {/* Sub-step 2: Needs Your Answer + Optional Suggestions */}
      {analysisStep === 2 && (
        <section className="card" style={{ marginBottom: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 14, paddingBottom: 10, borderBottom: "1px solid var(--border-subtle)" }}>
            <div>
              <h2 style={{ margin: 0, fontSize: "1.15rem", color: "var(--warning)" }}>
                Gaps &amp; Clarifications Only ({needsAnswerReqs.length + suggestionReqs.length})
              </h2>
              <p style={{ margin: "2px 0 0", fontSize: "0.84rem", color: "var(--text-secondary)" }}>
                Showing only items needing answers, conflicts, missing specifications, and optional suggestions
                {reqTypeFilter === "functional"
                  ? " (Filtered: Functional only)"
                  : reqTypeFilter === "non_functional"
                  ? " (Filtered: Non-Functional only)"
                  : ""}
                .
              </p>
            </div>
            {(reqTypeFilter === "functional" || reqTypeFilter === "non_functional") && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setReqTypeFilter("gaps")}
              >
                Show All Gaps ({allGapReqsCount})
              </button>
            )}
          </div>
          <div style={{ display: "grid", gap: 16 }}>
            <div>
              <h3 style={{ margin: "0 0 8px", fontSize: "1rem", color: "var(--warning)" }}>
                {t("anaNeedsAnswerHeading")} ({needsAnswerReqs.length})
              </h3>
              {needsAnswerReqs.length === 0 ? (
                <div className="alert alert-success">No missing or conflicting items found here!</div>
              ) : (
                <div style={{ display: "grid", gap: 8 }}>
                  {(showAllStepItems ? needsAnswerReqs : needsAnswerReqs.slice(0, 5)).map((req) => (
                    <div
                      key={req.id}
                      className="card card-compact"
                      style={{ borderLeft: req.status === "conflicting" ? "4px solid var(--danger)" : "4px solid var(--warning)", background: "var(--bg-page)" }}
                    >
                      {editingReqId === req.id ? (
                        <div style={{ display: "grid", gap: 8 }}>
                          <input className="input" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
                          <textarea className="textarea" rows={2} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} />
                          <div style={{ display: "flex", gap: 8 }}>
                            <button type="button" className="btn btn-primary btn-sm" disabled={savingEdit} onClick={() => void handleSaveReqEdit(req)}>
                              {savingEdit ? "Saving..." : "Save"}
                            </button>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditingReqId(null)}>
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
                        <div style={{ flex: 1 }}>
                          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 4 }}>
                            <RequirementStatusBadge status={req.status} />
                            {(technicalView || !isOwner) && (
                              <>
                                <span className="mono" style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--accent)" }}>
                                  {req.code}
                                </span>
                                <PriorityBadge priority={req.priority} />
                                <span className="badge badge-neutral">
                                  {translateCategory(req.category)} · {Math.round((req.confidence || 0) * 100)}%
                                </span>
                              </>
                            )}
                          </div>
                          <strong style={{ display: "block", fontSize: "0.95rem" }}>
                            {(technicalView || !isOwner) ? translateSystemText(req.title) : formatCustomerTitle(req.title)}
                          </strong>
                          <p style={{ margin: "2px 0 0", fontSize: "0.86rem", color: "var(--text-secondary)" }}>
                            {translateSystemText(req.description)}
                          </p>
                          {(technicalView || !isOwner) && req.rationale && (
                            <div style={{ marginTop: 6, fontSize: "0.78rem", color: "var(--text-muted)" }}>
                              <strong>Technical Reason:</strong> {req.rationale}
                            </div>
                          )}
                        </div>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          {isOwner && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => void handleStatusChange(req, "confirmed")}
                            >
                              <Check size={14} />
                              <span>{t("anaAddBtn")}</span>
                            </button>
                          )}
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => startEditingReq(req)}>
                            <Edit3 size={13} />
                            <span>Edit</span>
                          </button>
                          <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDelete(req)} title="Dismiss">
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                      )}
                    </div>
                  ))}
                  {needsAnswerReqs.length > 5 && (
                    <button type="button" className="btn btn-secondary btn-sm" style={{ justifySelf: "start" }} onClick={() => setShowAllStepItems((v) => !v)}>
                      {showAllStepItems ? "Show fewer" : `Show all ${needsAnswerReqs.length} items`}
                    </button>
                  )}
                </div>
              )}
            </div>

            {suggestionReqs.length > 0 && (
              <div>
                <h3 style={{ margin: "0 0 8px", fontSize: "1rem" }}>
                  {t("anaOptionalSugHeading")} ({suggestionReqs.length})
                </h3>
                <div style={{ display: "grid", gap: 8 }}>
                  {suggestionReqs.map((req) => (
                    <div
                      key={req.id}
                      className="card card-compact"
                      style={{ borderLeft: "4px dashed #6B7280", background: "var(--bg-page)" }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                        <div style={{ flex: 1 }}>
                          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 4 }}>
                            <RequirementStatusBadge status={req.status} />
                            {(technicalView || !isOwner) && (
                              <>
                                <span className="mono" style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--accent)" }}>
                                  {req.code}
                                </span>
                                <PriorityBadge priority={req.priority} />
                                <span className="badge badge-neutral">
                                  {translateCategory(req.category)} · {Math.round((req.confidence || 0) * 100)}%
                                </span>
                              </>
                            )}
                          </div>
                          <strong style={{ display: "block", fontSize: "0.94rem", marginTop: 4 }}>
                            {(technicalView || !isOwner) ? translateSystemText(req.title) : formatCustomerTitle(req.title)}
                          </strong>
                          <p style={{ margin: "2px 0 0", fontSize: "0.85rem", color: "var(--text-secondary)" }}>
                            {translateSystemText(req.description)}
                          </p>
                          {(technicalView || !isOwner) && req.rationale && (
                            <div style={{ marginTop: 6, fontSize: "0.78rem", color: "var(--text-muted)" }}>
                              <strong>Rule Trigger:</strong> {req.rationale}
                            </div>
                          )}
                        </div>
                        <div style={{ display: "flex", gap: 6 }}>
                          {req.status !== "confirmed" && req.status !== "client_selected" && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => handleStatusChange(req, req.status === "inferred" ? "confirmed" : "client_selected")}
                            >
                              <Check size={14} />
                              <span>{t("anaAddBtn")}</span>
                            </button>
                          )}
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleDelete(req)}>
                            {t("anaNoThanksBtn")}
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--border-subtle)" }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setShowAllStepItems(false);
                setAnalysisStep(1);
              }}
            >
              <ArrowLeft size={15} />
              <span>{t("anaTab1")}</span>
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setAnalysisStep(3)}
            >
              <span>{t("anaNextVisual")}</span>
              <ArrowRight size={15} />
            </button>
          </div>
        </section>
      )}

      {/* Sub-step 3: How Your System Could Look + Continue to Questions */}
      {analysisStep === 3 && (
        <div style={{ display: "grid", gap: 16, marginBottom: 20 }}>
          <SystemVisualsPanel key={project.id} project={project} />

          <div className="card card-compact" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
            <div>
              <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", fontWeight: 700 }}>DETECTED BUSINESS TYPE</div>
              <strong style={{ fontSize: "1rem" }}>{translateDomain(ctx.primary_domain || project.domain)}</strong>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setDomainInput(ctx.primary_domain || project.domain);
                setShowDomainEdit((prev) => !prev);
              }}
            >
              {showDomainEdit ? "Cancel" : "Change Business Type"}
            </button>
            {showDomainEdit && (
              <form onSubmit={handleDomainCorrection} style={{ display: "flex", gap: 6, flexWrap: "wrap", width: "100%" }}>
                <select
                  className="select"
                  style={{ fontSize: "0.85rem", padding: "6px 10px" }}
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
                    style={{ width: 200 }}
                    placeholder="Custom business type..."
                    value={customDomainInput}
                    onChange={(e) => setCustomDomainInput(e.target.value)}
                  />
                )}
                <button type="submit" className="btn btn-primary btn-sm" disabled={correctingDomain}>
                  {correctingDomain ? "Updating..." : "Apply"}
                </button>
              </form>
            )}
          </div>

          <div className="card card-compact" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setAnalysisStep(2)}
            >
              <ArrowLeft size={15} />
              <span>{t("anaTab2")}</span>
            </button>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {(technicalView || !isOwner) && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setAnalysisStep(4)}
                >
                  <span>{t("anaTab4")}</span>
                </button>
              )}
              <Link to={`/app/projects/${project.id}/clarifications`} className="btn btn-primary">
                <span>{t("anaNextQuestions")} ({project.pending_questions_count})</span>
                <ArrowRight size={15} />
              </Link>
            </div>
          </div>
        </div>
      )}

      {analysisStep === 4 && (
      <>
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

      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button
          type="button"
          className={`btn btn-sm ${activeWorkspaceTab === "requirements" ? "btn-primary" : "btn-secondary"}`}
          onClick={() => setActiveWorkspaceTab("requirements")}
        >
          Requirements &amp; Gaps ({project.requirements.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${activeWorkspaceTab === "findings" ? "btn-primary" : "btn-secondary"}`}
          onClick={() => setActiveWorkspaceTab("findings")}
        >
          Validation Findings ({findings.length})
        </button>
        {(technicalView || !isOwner) && (
          <button
            type="button"
            className={`btn btn-sm ${activeWorkspaceTab === "dependencies" ? "btn-primary" : "btn-secondary"}`}
            onClick={() => setActiveWorkspaceTab("dependencies")}
          >
            <GitCompareArrows size={14} />
            <span>
              Dependencies &amp; Impact ({links.length}
              {openImpactFlags.length > 0 ? ` · ${openImpactFlags.length} flagged` : ""})
            </span>
          </button>
        )}
        {(alternatives.length > 0 || prototypeConcepts.length > 0) && (
          <button
            type="button"
            className={`btn btn-sm ${activeWorkspaceTab === "options" ? "btn-primary" : "btn-secondary"}`}
            onClick={() => setActiveWorkspaceTab("options")}
          >
            Approach Alternatives &amp; Wireframes ({alternatives.length + prototypeConcepts.length})
          </button>
        )}
        </div>
        <span className="badge badge-neutral">
          {technicalView || !isOwner
            ? "Technical View ON (showing IDs, confidence & dependencies)"
            : "Customer View (plain language)"}
        </span>
      </div>

      {/* Three Review Groups: Looks right / Needs your answer / Suggestions */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
          gap: 12,
          marginBottom: 16,
        }}
      >
        <div
          className="card card-compact"
          style={{
            background: "var(--accent-soft)",
            border: "1px solid var(--border-subtle)",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: "0.92rem", color: "var(--accent)" }}>
                <ShieldCheck size={16} />
                Looks right ({looksRightReqs.length})
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setActiveWorkspaceTab("requirements");
                  setStatusFilter("looks_right");
                }}
              >
                View
              </button>
            </div>
            <p style={{ margin: "4px 0 0", fontSize: "0.78rem", color: "var(--text-secondary)" }}>
              Explicit client statements backed by source text ({confirmedPendingFindings.length} finding(s) pending review).
            </p>
          </div>
          {isOwner && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={confirmAllBusy || (confirmedPendingFindings.length === 0 && looksRightUnconfirmedIds.length === 0)}
              onClick={() => void handleConfirmAllLooksRight()}
              title="Confirms only explicit confirmed items. Conflicts, duplicates, inferred items, missing gaps, and AI suggestions are never bulk-confirmed."
            >
              <Check size={14} />
              <span>{confirmAllBusy ? "Confirming..." : "Confirm all"}</span>
            </button>
          )}
        </div>

        <div
          className="card card-compact"
          style={{
            border: "1px solid var(--border-subtle)",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: "0.92rem", color: "var(--warning)" }}>
                <AlertTriangle size={16} />
                Needs your answer ({needsAnswerReqs.length})
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setActiveWorkspaceTab("requirements");
                  setStatusFilter("needs_answer");
                }}
              >
                Review
              </button>
            </div>
            <p style={{ margin: "4px 0 0", fontSize: "0.78rem", color: "var(--text-secondary)" }}>
              Missing details, ambiguous wording, conflicts, and potential duplicates. Protected from bulk confirmation.
            </p>
          </div>
          <Link to={`/app/projects/${project.id}/clarifications`} className="btn btn-secondary btn-sm">
            Answer Questions ({project.pending_questions_count})
          </Link>
        </div>

        <div
          className="card card-compact"
          style={{
            border: "1px solid var(--border-subtle)",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: "0.92rem", color: "var(--text-primary)" }}>
                <Sparkles size={16} />
                Suggestions ({suggestionReqs.length})
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setActiveWorkspaceTab("requirements");
                  setStatusFilter("suggestions");
                }}
              >
                Inspect
              </button>
            </div>
            <p style={{ margin: "4px 0 0", fontSize: "0.78rem", color: "var(--text-secondary)" }}>
              Inferred assumptions and AI proposals. Never added to confirmed scope without explicit owner review.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setActiveWorkspaceTab("findings")}
          >
            Inspect Validation Findings ({findings.length})
          </button>
        </div>
      </div>

      {findingsFeedback && (
        <div className="alert alert-success" role="status" style={{ marginBottom: 12 }}>
          <span>{findingsFeedback}</span>
          {findingsBulkResult && findingsBulkResult.skipped_count > 0 && (
            <div style={{ fontSize: "0.78rem", marginTop: 4 }}>
              Protected/skipped findings ({findingsBulkResult.skipped_count}):{" "}
              {findingsBulkResult.skipped_reasons
                .slice(0, 3)
                .map((s) => s.reason)
                .join(" | ")}
            </div>
          )}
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
            const count = baseStatusTabReqs.filter((r) => matchesFilterGroup(r, tab.key)).length;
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
                  {impactPreview && impactPreview.affected_count > 0 && (
                    <div
                      className="alert alert-info"
                      style={{ margin: 0, flexDirection: "column", gap: 4, fontSize: "0.82rem" }}
                    >
                      <strong>
                        Before saving: {impactPreview.affected_count} linked item(s) will be flagged for review
                      </strong>
                      <ul style={{ margin: 0, paddingLeft: 18 }}>
                        {impactPreview.impacts.slice(0, 4).map((imp, idx) => (
                          <li key={`${imp.target_id}-${idx}`}>
                            <strong>
                              {imp.severity_flag === "review_needed" ? "Review needed" : "Possibly affected"}:
                            </strong>{" "}
                            {imp.target_label} — {imp.path_explanation}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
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

                  {isOwner && isNeedsAnswerReq(req) && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => void handleStatusChange(req, "confirmed")}
                    >
                      <Check size={14} />
                      <span>{t("anaAddBtn")}</span>
                    </button>
                  )}

                  {isLooksRightReq(req) && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => void handleStatusChange(req, "unresolved")}
                    >
                      <AlertTriangle size={13} />
                      <span>{t("anaAddToGapsBtn")}</span>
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

      {/* Validation Findings Tab: Separate Findings Store */}
      {activeWorkspaceTab === "findings" && (
        <section className="card" style={{ marginTop: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
            <div>
              <h2 className="card-title" style={{ margin: 0 }}>
                Validation Findings ({findings.length})
              </h2>
              <p style={{ margin: "4px 0 0", fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                Findings are stored separately from confirmed requirements. Rejected findings stay rejected on future re-analyses.
              </p>
            </div>
            {isOwner && confirmedPendingFindings.length > 0 && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={confirmAllBusy}
                onClick={() => void handleConfirmAllLooksRight()}
              >
                <Check size={14} />
                <span>Confirm all confirmed ({confirmedPendingFindings.length})</span>
              </button>
            )}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 14 }}>
            {FINDING_FILTER_TABS.map((tab) => {
              const count =
                tab.key === "all"
                  ? baseFindingsForTabs.length
                  : baseFindingsForTabs.filter((f) => f.classification === tab.key).length;
              return (
                <button
                  key={tab.key}
                  type="button"
                  className={`btn btn-sm ${classificationFilter === tab.key ? "btn-primary" : "btn-secondary"}`}
                  onClick={() => setClassificationFilter(tab.key)}
                >
                  {tab.label} ({count})
                </button>
              );
            })}
          </div>

          {filteredFindings.length === 0 ? (
            <EmptyState
              icon={ListChecks}
              title="No matching validation findings"
              description="Submit or re-analyze a client request to populate structured findings, or select a different filter."
            />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {filteredFindings.map((finding) => {
                const isEditingF = editingFindingId === finding.id;
                const isBusyF = findingBusyId === finding.id;
                return (
                  <div
                    key={finding.id}
                    className="card card-compact"
                    style={{
                      borderLeft:
                        finding.classification === "conflicting"
                          ? "4px solid var(--danger)"
                          : finding.classification === "confirmed"
                          ? "4px solid var(--success)"
                          : finding.classification === "inferred"
                          ? "4px dashed #CA8A04"
                          : "4px solid var(--warning)",
                    }}
                  >
                    {isEditingF ? (
                      <div style={{ display: "grid", gap: 10 }}>
                        <div className="field" style={{ marginBottom: 0 }}>
                          <label>Finding Title</label>
                          <input
                            className="input"
                            value={editFindingTitle}
                            onChange={(e) => setEditFindingTitle(e.target.value)}
                          />
                        </div>
                        <div className="field" style={{ marginBottom: 0 }}>
                          <label>Description</label>
                          <textarea
                            className="textarea"
                            rows={3}
                            value={editFindingDesc}
                            onChange={(e) => setEditFindingDesc(e.target.value)}
                          />
                        </div>
                        <div style={{ display: "flex", gap: 8 }}>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={isBusyF}
                            onClick={() => void handleSaveFindingEdit(finding)}
                          >
                            {isBusyF ? "Saving..." : "Save Finding"}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setEditingFindingId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: "grid", gap: 8 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                            <span className="badge badge-neutral" style={{ textTransform: "capitalize" }}>
                              {finding.classification.replace("_", " ")}
                            </span>
                            <PriorityBadge priority={finding.severity} />
                            <span className="badge badge-neutral">
                              {finding.confidence_band} Confidence
                            </span>
                            <span
                              className={`badge ${
                                finding.review_status === "accepted"
                                  ? "badge-confirmed"
                                  : finding.review_status === "rejected"
                                  ? "badge-conflicting"
                                  : "badge-neutral"
                              }`}
                            >
                              {finding.review_status === "accepted"
                                ? "Accepted"
                                : finding.review_status === "rejected"
                                ? "Rejected"
                                : finding.review_status === "edited"
                                ? "Edited"
                                : "Pending Review"}
                            </span>
                            {finding.slot_name && (
                              <span className="badge badge-neutral">Slot: {finding.slot_name}</span>
                            )}
                          </div>

                          {isOwner && (
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                              <button
                                type="button"
                                className={`btn btn-sm ${finding.review_status === "accepted" ? "btn-primary" : "btn-secondary"}`}
                                disabled={isBusyF}
                                onClick={() => void handleFindingAction(finding, "accepted")}
                              >
                                <Check size={14} />
                                <span>Accept</span>
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={isBusyF}
                                onClick={() => void handleFindingAction(finding, "rejected")}
                              >
                                <X size={14} />
                                <span>Reject</span>
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={isBusyF}
                                onClick={() => startEditingFinding(finding)}
                              >
                                <Edit3 size={14} />
                                <span>Edit</span>
                              </button>
                            </div>
                          )}
                        </div>

                        <div style={{ fontWeight: 700, fontSize: "0.95rem" }}>{finding.title}</div>
                        <div style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>{finding.description}</div>

                        {finding.source_quote && (
                          <div
                            style={{
                              fontSize: "0.8rem",
                              padding: "6px 10px",
                              borderRadius: 6,
                              background: "var(--accent-soft)",
                              border: "1px solid var(--border-subtle)",
                            }}
                          >
                            <strong>Source wording:</strong> &ldquo;{finding.source_quote}&rdquo;
                          </div>
                        )}

                        <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
                          <strong>Why flagged:</strong> {finding.reason}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Dependencies & Impact Tab (Stage 3 Graph Engine) */}
      {activeWorkspaceTab === "dependencies" && (
        <section style={{ display: "grid", gap: 16, marginTop: 12 }}>
          {depError && <div className="alert alert-error">{depError}</div>}
          {depSuccess && <div className="alert alert-success">{depSuccess}</div>}

          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
              <div>
                <h2 className="card-title" style={{ margin: 0 }}>
                  Open Change-Impact Alerts ({openImpactFlags.length})
                </h2>
                <p style={{ margin: "4px 0 0", fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                  Only items connected by explicit dependency links are flagged when a requirement changes. Confirmed paths require review; proposed paths are marked possibly affected.
                </p>
              </div>
            </div>
            {openImpactFlags.length === 0 ? (
              <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--text-muted)" }}>
                No unreviewed dependency impacts currently flagged. Editing or removing a linked requirement will trace affected items and show why here.
              </p>
            ) : (
              <div style={{ display: "grid", gap: 10 }}>
                {openImpactFlags.map((flag) => (
                  <div
                    key={flag.id}
                    className="card card-compact"
                    style={{
                      borderLeft:
                        flag.severity_flag === "review_needed"
                          ? "4px solid var(--danger)"
                          : "4px solid var(--warning)",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                        <span
                          className={`badge ${
                            flag.severity_flag === "review_needed" ? "badge-conflicting" : "badge-missing"
                          }`}
                        >
                          {flag.severity_flag === "review_needed" ? "Review needed" : "Possibly affected"}
                        </span>
                        <strong>{flag.target_label}</strong>
                      </div>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={depBusy}
                          onClick={() => void handleResolveImpact(flag.id, "resolved")}
                        >
                          <Check size={14} />
                          <span>Mark Reviewed</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={depBusy}
                          onClick={() => void handleResolveImpact(flag.id, "dismissed")}
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                    <div style={{ marginTop: 6, fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                      <strong>Trigger:</strong> {flag.trigger_code} · <strong>Path:</strong> {flag.path_explanation}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            <h2 className="card-title" style={{ marginBottom: 8 }}>
              Add Explicit Dependency Link (Cycle-Protected)
            </h2>
            <p style={{ margin: "0 0 12px", fontSize: "0.82rem", color: "var(--text-secondary)" }}>
              Connect requirements, decisions, deliverables, or brief sections. Circular loops are checked with depth-first search and rejected.
            </p>
            <form onSubmit={handleAddDependencyLink} style={{ display: "grid", gap: 10 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8 }}>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Source Type</label>
                  <select
                    className="select"
                    value={linkSrcType}
                    onChange={(e) => {
                      const next = e.target.value as NodeType;
                      setLinkSrcType(next);
                      setLinkSrcId(getNodeOptions(next)[0]?.id || "");
                    }}
                  >
                    <option value="requirement">Requirement</option>
                    <option value="decision">Clarification Decision</option>
                    <option value="deliverable">Deliverable</option>
                    <option value="brief_section">Brief Section</option>
                  </select>
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Source Item</label>
                  <select className="select" value={linkSrcId} onChange={(e) => setLinkSrcId(e.target.value)}>
                    <option value="">Select source...</option>
                    {getNodeOptions(linkSrcType).map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Relationship</label>
                  <select className="select" value={linkType} onChange={(e) => setLinkType(e.target.value as LinkType)}>
                    <option value="depends_on">depends on (target changes impact source)</option>
                    <option value="requires">requires (target changes impact source)</option>
                    <option value="implements">implements (source changes impact target)</option>
                    <option value="informs">informs (source changes impact target)</option>
                    <option value="blocks">blocks (source changes impact target)</option>
                  </select>
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Target Type</label>
                  <select
                    className="select"
                    value={linkTgtType}
                    onChange={(e) => {
                      const next = e.target.value as NodeType;
                      setLinkTgtType(next);
                      setLinkTgtId(getNodeOptions(next)[0]?.id || "");
                    }}
                  >
                    <option value="requirement">Requirement</option>
                    <option value="decision">Clarification Decision</option>
                    <option value="deliverable">Deliverable</option>
                    <option value="brief_section">Brief Section</option>
                  </select>
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Target Item</label>
                  <select className="select" value={linkTgtId} onChange={(e) => setLinkTgtId(e.target.value)}>
                    <option value="">Select target...</option>
                    {getNodeOptions(linkTgtType).map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <input
                  className="input"
                  style={{ flex: "1 1 260px" }}
                  placeholder="Why does this dependency exist? (shown in impact explanations)"
                  value={linkReason}
                  onChange={(e) => setLinkReason(e.target.value)}
                />
                <button type="submit" className="btn btn-primary btn-sm" disabled={depBusy || !linkSrcId || !linkTgtId}>
                  <Plus size={14} />
                  <span>{depBusy ? "Saving..." : "Add Link"}</span>
                </button>
              </div>
            </form>
          </div>

          <div className="card">
            <h2 className="card-title" style={{ marginBottom: 10 }}>
              Stored Dependency Links ({links.length})
            </h2>
            {links.length === 0 ? (
              <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--text-muted)" }}>
                No dependency links recorded yet.
              </p>
            ) : (
              <div style={{ display: "grid", gap: 8 }}>
                {links.map((lk) => (
                  <div
                    key={lk.id}
                    className="card card-compact"
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 10,
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 240 }}>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 4 }}>
                        <span
                          className={`badge ${
                            lk.status === "confirmed"
                              ? "badge-confirmed"
                              : lk.status === "rejected"
                              ? "badge-conflicting"
                              : "badge-neutral"
                          }`}
                        >
                          {lk.status}
                        </span>
                        <span className="badge badge-neutral">{lk.link_type.replace("_", " ")}</span>
                        {technicalView && <span className="badge badge-neutral">Origin: {lk.origin}</span>}
                      </div>
                      <div style={{ fontSize: "0.86rem", fontWeight: 600 }}>
                        {lk.source_label} &rarr; {lk.target_label}
                      </div>
                      <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)" }}>{lk.reason}</div>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      {lk.status !== "confirmed" && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={depBusy}
                          onClick={() => void handleUpdateLinkStatus(lk, "confirmed")}
                        >
                          Confirm Link
                        </button>
                      )}
                      {lk.status !== "rejected" && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={depBusy}
                          onClick={() => void handleUpdateLinkStatus(lk, "rejected")}
                        >
                          Reject
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={depBusy}
                        onClick={() => void handleDeleteLink(lk.id)}
                        aria-label="Delete link"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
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

      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 16 }}>
        <button type="button" className="btn btn-secondary" onClick={() => setAnalysisStep(3)}>
          <ArrowLeft size={15} />
          <span>Previous: Visual Sketch</span>
        </button>
        <Link to={`/app/projects/${project.id}/clarifications`} className="btn btn-primary">
          <span>Next: Answer Questions ({project.pending_questions_count})</span>
          <ArrowRight size={15} />
        </Link>
      </div>
      </>
      )}
    </div>
  );
}
