import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Copy,
  FileDown,
  FileEdit,
  History,
  Lock,
  RefreshCw,
  Save,
} from "lucide-react";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ApiError, api } from "../../api/client";
import { IntelligenceScorePanel } from "../../components/CertaintyMeter";
import { EmptyState } from "../../components/EmptyState";
import { GuidedWorkflow } from "../../components/GuidedWorkflow";
import { useI18n } from "../../context/LanguageContext";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { ProjectBrief, ProjectBriefRevision, ProjectDetail } from "../../types";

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
  const { t } = useI18n();
  const { activeProjectId, projects, refreshWorkspace, technicalView } = useProjectWorkspace();
  const projectId = routeId || activeProjectId || projects[0]?.id || "";

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [baselineForm, setBaselineForm] = useState<Record<string, string>>({});
  const [reviewedSections, setReviewedSections] = useState<string[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [autosaving, setAutosaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [autosavedAt, setAutosavedAt] = useState<string | null>(null);
  const [revisions, setRevisions] = useState<ProjectBriefRevision[]>([]);
  const [showRevisions, setShowRevisions] = useState(false);
  const [resolvingSync, setResolvingSync] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const autosaveTimerRef = useRef<number | null>(null);

  const extractForm = (brief: ProjectBrief | null): Record<string, string> => {
    if (!brief) return {};
    return {
      executive_summary: brief.executive_summary,
      project_context: brief.project_context,
      confirmed_scope: brief.confirmed_scope,
      open_questions_summary: brief.open_questions_summary,
      risks_and_conflicts: brief.risks_and_conflicts,
      deliverables_summary: brief.deliverables_summary,
      timeline_and_budget: brief.timeline_and_budget,
      next_steps: brief.next_steps,
    };
  };

  useEffect(() => {
    if (!projectId) {
      setLoading(false);
      return;
    }
    let active = true;
    setProject(null);
    setLoading(true);
    setError("");
    setMessage("");
    api
      .getProjectDetail(projectId)
      .then((res) => {
        if (!active) return;
        setProject(res);
        const initial = extractForm(res.brief);
        setForm(initial);
        setBaselineForm(initial);
        setReviewedSections(res.brief?.reviewed_sections || []);
        setLastSavedAt(res.last_brief_saved_at || res.brief?.updated_at || null);
        setAutosavedAt(res.brief?.autosaved_at || null);
        setRevisions(res.brief?.revisions || []);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load project brief.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [projectId]);

  const isDirty = BRIEF_SECTIONS.some(
    (sec) => (form[sec.key] ?? "") !== (baselineForm[sec.key] ?? "")
  );

  const persistBrief = useCallback(
    async (opts: {
      isAutosave?: boolean;
      markReviewed?: boolean;
      nextReviewedSections?: string[];
    } = {}): Promise<boolean> => {
      if (!project) return false;
      const sectionsToSave = opts.nextReviewedSections ?? reviewedSections;

      if (opts.isAutosave) {
        setAutosaving(true);
      } else {
        setSaving(true);
      }
      setError("");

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
          setRevisions(updatedBrief.revisions || []);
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
          setMessage(`Published Project Brief Revision v${updatedBrief.version}.`);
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

  // Debounced autosave ONLY when user has actually modified section text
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

  // Warn before closing tab if unsaved edits are still pending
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
        description="Create a project and run scoping analysis to generate an editable brief."
        action={
          <Link to="/app/projects/new" className="btn btn-primary">
            Create Project
          </Link>
        }
      />
    );
  }

  if (loading) return <div className="card">Loading editable project brief...</div>;
  if (error && !project) return <div className="alert alert-error">{error}</div>;
  if (!project) return null;

  const activeSection = BRIEF_SECTIONS[activeIndex];
  const isSectionEdited = (key: string) => (form[key] ?? "") !== (baselineForm[key] ?? "");
  const isSectionReviewed = (key: string) => reviewedSections.includes(key);

  const handleMarkSectionReviewed = async () => {
    const next = reviewedSections.includes(activeSection.key)
      ? reviewedSections
      : [...reviewedSections, activeSection.key];
    setReviewedSections(next);
    await persistBrief({ nextReviewedSections: next });
  };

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
      `Status: ${project.brief_reviewed ? "Approved" : "Draft"} | Domain: ${project.domain} | Revision: v${project.brief?.version ?? 1}`,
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

  const handleContinueToFinalReview = async (): Promise<boolean> => {
    const allReviewed = Array.from(
      new Set([...reviewedSections, activeSection.key])
    );
    const ok = await persistBrief({
      markReviewed: true,
      nextReviewedSections: allReviewed,
    });
    if (ok) {
      await refreshWorkspace();
    }
    return ok;
  };

  const handleResolveSync = async (sectionKey: string, resolution: "accept_system" | "keep_manual") => {
    if (!project) return;
    setResolvingSync(true);
    setError("");
    try {
      const updated = await api.resolveBriefSync(project.id, sectionKey, resolution);
      const snapshot = extractForm(updated);
      setProject((prev) => (prev ? { ...prev, brief: updated } : prev));
      setForm(snapshot);
      setBaselineForm(snapshot);
      setRevisions(updated.revisions || []);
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

  const handleBackSave = async () => {
    if (isDirty) {
      await persistBrief();
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <h1 className="page-title">{t("briefPageTitle")}</h1>
            <span className={`badge ${project.brief_reviewed ? "badge-confirmed" : "badge-unresolved"}`}>
              {project.brief_reviewed ? t("briefApprovedBadge") : t("briefDraftBadge")}
            </span>
          </div>
          <p className="page-subtitle">
            {project.title} · Revision v{project.brief?.version ?? 1} ·{" "}
            {project.confirmed_count} {t("statusConfirmed")} · {project.inferred_count ?? 0} {t("statusInferred")} ·{" "}
            {autosaving
              ? "Saving draft..."
              : isDirty
              ? "Unsaved edits"
              : autosavedAt
              ? `Saved ${new Date(autosavedAt).toLocaleTimeString()}`
              : "12-section PDF ready"}
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link to={`/app/projects/${project.id}/deliverables`} className="btn btn-secondary btn-sm">
            {t("sideDeliverablesCriteria")}
          </Link>
          <Link to={`/app/projects/${project.id}/review`} className="btn btn-secondary btn-sm">
            {t("reviewPageTitle")}
          </Link>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowRevisions((prev) => !prev)}
          >
            <History size={14} />
            <span>{t("briefBtnVersions")} ({revisions.length || project.brief?.revisions?.length || 1})</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void handleSync()}
            disabled={syncing}
          >
            <RefreshCw size={14} />
            <span>{syncing ? "..." : t("briefBtnSync")}</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleDownloadMarkdown}
          >
            <FileDown size={14} />
            <span>{t("briefDownloadMd")}</span>
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void handlePdfExport()}
            disabled={exporting}
          >
            <FileDown size={14} />
            <span>{exporting ? t("briefBtnGeneratingPdf") : t("briefBtnDownloadPdf")}</span>
          </button>
        </div>
      </div>

      <GuidedWorkflow
        currentStage={6}
        project={project}
        continueLabel="Open Sign-Off & Full Export View"
        onContinue={handleContinueToFinalReview}
        onBack={handleBackSave}
        customNeedsReview="Review or edit brief groups below, download the full 12-section PDF anytime, or inspect the Sign-Off summary."
      />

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
            pendingQuestionsCount={project.pending_questions_count}
            deferredQuestionsCount={project.deferred_questions_count}
            answeredQuestionsCount={
              project.clarifications.filter((q) => q.status === "answered").length
            }
          />
        </div>
      )}

      {showRevisions && (
        <div className="card card-compact" style={{ marginBottom: 20 }}>
          <h2 className="card-title" style={{ marginBottom: 10 }}>
            Published Brief Revisions (Autosaves do not inflate revision numbers)
          </h2>
          {(revisions.length > 0 ? revisions : project.brief?.revisions || []).length === 0 ? (
            <div style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>
              Revision v{project.brief?.version ?? 1} is active.
            </div>
          ) : (
            <div style={{ display: "grid", gap: 8 }}>
              {(revisions.length > 0 ? revisions : project.brief?.revisions || []).map((rev) => (
                <div
                  key={rev.id}
                  style={{
                    padding: "8px 12px",
                    borderRadius: 8,
                    background: "var(--bg-page)",
                    border: "1px solid var(--border-subtle)",
                    fontSize: "0.82rem",
                  }}
                >
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <span className="badge badge-neutral mono">v{rev.version}</span>
                    <span className="badge badge-client_selected">{rev.change_type.replace(/_/g, " ")}</span>
                    <strong>{rev.changed_by_name}</strong>
                    <span style={{ color: "var(--text-muted)" }}>
                      {new Date(rev.created_at).toLocaleString()}
                    </span>
                  </div>
                  <div style={{ marginTop: 4, color: "var(--text-secondary)" }}>{rev.change_summary}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {error && <div className="alert alert-error">{error}</div>}
      {message && <div className="alert alert-success">{message}</div>}

      <div className="brief-workspace">
        {/* Left Section Navigation */}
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

        {/* Focused Section Editor */}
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

            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              {project.brief?.manual_edited_sections?.includes(activeSection.key) && (
                <span className="badge badge-client_selected" title="Protected against background overwrite">
                  <Lock size={12} /> Manual Edit Saved
                </span>
              )}
            </div>
          </div>

          {(() => {
            const notices = (project.brief?.pending_sync_updates as Record<string, unknown> | undefined)?._impact_notices as
              | Record<string, { severity?: string; reason?: string; trigger?: string }>
              | undefined;
            const secNotice = notices?.[activeSection.key];
            if (!secNotice) return null;
            return (
              <div className="alert alert-warning" style={{ flexDirection: "column", alignItems: "flex-start", gap: 4, marginBottom: 14 }}>
                <strong>
                  Review needed ({secNotice.trigger || "Linked requirement changed"})
                </strong>
                <span style={{ fontSize: "0.84rem" }}>{secNotice.reason}</span>
              </div>
            );
          })()}

          {project.brief?.pending_sync_updates?.[activeSection.key] && (
            <div className="alert alert-warning" style={{ flexDirection: "column", alignItems: "flex-start", gap: 8, marginBottom: 14 }}>
              <strong>System Update Available (Your Manual Edit Was Preserved)</strong>
              <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)", whiteSpace: "pre-line", maxHeight: 140, overflowY: "auto", width: "100%", padding: 8, background: "#fff", borderRadius: 6, border: "1px solid var(--border-subtle)" }}>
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
    </div>
  );
}
