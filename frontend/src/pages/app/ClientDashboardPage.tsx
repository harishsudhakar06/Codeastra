import {
  AlertCircle,
  CheckCircle2,
  FilePlus2,
  FolderKanban,
  Gauge,
  HelpCircle,
  PlayCircle,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api/client";
import { CertaintyMeter } from "../../components/CertaintyMeter";
import { EmptyState } from "../../components/EmptyState";
import { StatCard } from "../../components/StatCard";
import { ProjectStatusBadge } from "../../components/StatusBadge";
import { useAuth } from "../../context/AuthContext";
import { useI18n } from "../../context/LanguageContext";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { DashboardData, ProjectSummary } from "../../types";
import { getResumeStagePath } from "../../utils/workflow";

export function ClientDashboardPage() {
  const { user } = useAuth();
  const { t, translateDomain } = useI18n();
  const { setActiveProjectId, activeProjectId, refreshWorkspace } = useProjectWorkspace();
  const [data, setData] = useState<DashboardData | null>(null);
  const [deletedProjects, setDeletedProjects] = useState<ProjectSummary[]>([]);
  const [page, setPage] = useState(1);
  const pageSize = 6;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDashboard = async () => {
    setLoading(true);
    setError("");
    try {
      const [res, allWithDeleted] = await Promise.all([
        api.getClientDashboard(),
        api.listProjects({ include_deleted: true, limit: 100 }).catch(() => [] as ProjectSummary[]),
      ]);
      setData(res);
      setDeletedProjects(allWithDeleted.filter((p) => Boolean(p.deleted_at)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, []);

  const handleDeleteProject = async (proj: ProjectSummary) => {
    if (
      !window.confirm(
        `Move "${proj.title}" to Trash? You can restore it from the bottom of this page within 3 days before permanent removal.`
      )
    ) {
      return;
    }
    try {
      await api.deleteProject(proj.id, false);
      await refreshWorkspace();
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete project.");
    }
  };

  const handleRestoreProject = async (projId: string) => {
    try {
      await api.restoreProject(projId);
      await refreshWorkspace();
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to restore project.");
    }
  };

  const getDaysLeftToRestore = (deletedAt?: string | null) => {
    if (!deletedAt) return 3;
    const elapsedMs = Date.now() - new Date(deletedAt).getTime();
    const remainingDays = Math.ceil((3 * 24 * 60 * 60 * 1000 - elapsedMs) / (24 * 60 * 60 * 1000));
    return Math.max(1, Math.min(3, remainingDays));
  };

  if (loading) {
    return (
      <div className="card" style={{ padding: 28 }}>
        <div style={{ height: 22, width: "40%", background: "var(--border-subtle)", borderRadius: 6, marginBottom: 12 }} />
        <div style={{ height: 14, width: "65%", background: "var(--border-subtle)", borderRadius: 6 }} />
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="alert alert-error" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <span>{error || "Unable to load dashboard."}</span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void loadDashboard()}>
          Retry
        </button>
      </div>
    );
  }

  const ownedProjects = data.projects.filter((p) => p.my_role !== "developer");
  const sharedProjects = data.projects.filter((p) => p.my_role === "developer");
  const resumeProject =
    data.projects.find((p) => p.id === activeProjectId) || data.projects[0] || null;
  const totalPages = Math.max(1, Math.ceil(ownedProjects.length / pageSize));
  const pagedOwned = ownedProjects.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">
            Welcome back{user?.full_name ? `, ${user.full_name}` : ""}
          </h1>
          <p className="page-subtitle">{t("dashClientSubtitle")}</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link to="/app/projects/new" className="btn btn-primary">
            <FilePlus2 size={16} />
            <span>{t("sideCreateProject")}</span>
          </Link>
        </div>
      </div>

      {resumeProject && (
        <div
          className="card"
          style={{
            marginBottom: 20,
            background: "var(--accent-soft)",
            border: "1px solid var(--border-subtle)",
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 14,
          }}
        >
          <div>
            <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--accent)", textTransform: "uppercase" }}>
              Continue where you left off
            </div>
            <h2 style={{ margin: "2px 0 4px", fontSize: "1.18rem", fontWeight: 700 }}>
              {resumeProject.title}
            </h2>
            <div style={{ fontSize: "0.9rem", color: "var(--text-secondary)" }}>
              Step {resumeProject.workflow_stage >= 6 ? 5 : resumeProject.workflow_stage} of 5 ·{" "}
              <strong>{resumeProject.pending_questions_count} questions left</strong> · Last updated{" "}
              {new Date(resumeProject.updated_at).toLocaleDateString()}
            </div>
          </div>
          <Link
            to={getResumeStagePath(resumeProject)}
            onClick={() => setActiveProjectId(resumeProject.id)}
            className="btn btn-primary"
          >
            <PlayCircle size={17} />
            <span>Continue</span>
          </Link>
        </div>
      )}

      <div className="stats-grid">
        <StatCard
          label={t("dashTotalProjects")}
          value={data.total_projects}
          icon={FolderKanban}
          tone="accent"
        />
        <StatCard
          label={t("dashNeedClarification")}
          value={data.projects_requiring_clarification}
          icon={AlertCircle}
          tone="warning"
        />
        <StatCard
          label={t("dashConfirmedReqs")}
          value={data.confirmed_requirements}
          icon={CheckCircle2}
          tone="success"
        />
        <StatCard
          label={t("dashPendingQs")}
          value={data.pending_questions}
          icon={HelpCircle}
          tone="danger"
        />
        <StatCard
          label={t("dashAvgCertainty")}
          value={`${data.average_certainty_score}%`}
          icon={Gauge}
          tone={data.average_certainty_score >= 75 ? "success" : "warning"}
        />
      </div>

      <div style={{ display: "grid", gap: 20 }}>
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">My projects ({ownedProjects.length})</h2>
          </div>

          {ownedProjects.length === 0 ? (
            <EmptyState
              icon={FolderKanban}
              title={t("emptyNoProjects")}
              description="Start your first project in two short steps: name it and describe what you want to build."
              action={
                <Link to="/app/projects/new" className="btn btn-primary">
                  Create your first project
                </Link>
              }
            />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {pagedOwned.map((proj) => (
                <div
                  key={proj.id}
                  className="card card-compact"
                  style={{ background: "var(--bg-page)" }}
                >
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: 10,
                      marginBottom: 10,
                    }}
                  >
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <Link
                          to={getResumeStagePath(proj)}
                          onClick={() => setActiveProjectId(proj.id)}
                          style={{ fontWeight: 700, fontSize: "1rem", color: "var(--text-primary)" }}
                        >
                          {proj.title}
                        </Link>
                        <ProjectStatusBadge status={proj.status} />
                        <span className="badge badge-neutral mono">
                          Step {proj.workflow_stage >= 6 ? 5 : proj.workflow_stage}/5
                        </span>
                      </div>
                      <div style={{ fontSize: "0.8125rem", color: "var(--text-muted)", marginTop: 2 }}>
                        {translateDomain(proj.domain)} · {proj.pending_questions_count} open questions · Updated {new Date(proj.updated_at).toLocaleDateString()}
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <Link
                        to={getResumeStagePath(proj)}
                        onClick={() => setActiveProjectId(proj.id)}
                        className="btn btn-primary btn-sm"
                      >
                        Continue
                      </Link>
                      {proj.pending_questions_count > 0 && (
                        <Link
                          to={`/app/projects/${proj.id}/clarifications`}
                          onClick={() => setActiveProjectId(proj.id)}
                          className="btn btn-secondary btn-sm"
                        >
                          Questions ({proj.pending_questions_count})
                        </Link>
                      )}
                      {proj.max_unlocked_stage >= 6 && (
                        <Link
                          to={`/app/projects/${proj.id}/brief`}
                          onClick={() => setActiveProjectId(proj.id)}
                          className="btn btn-secondary btn-sm"
                        >
                          Project Brief
                        </Link>
                      )}
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        aria-label={`Delete ${proj.title}`}
                        onClick={() => void handleDeleteProject(proj)}
                      >
                        <Trash2 size={14} />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                  <CertaintyMeter score={proj.certainty_score} compact />
                </div>
              ))}

              {totalPages > 1 && (
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={page === 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  <span style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>
                    Page {page} of {totalPages}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
          )}

          {sharedProjects.length > 0 && (
            <div style={{ marginTop: 22, paddingTop: 16, borderTop: "1px solid var(--border-subtle)" }}>
              <h3 style={{ margin: "0 0 10px", fontSize: "1rem", fontWeight: 700 }}>
                Shared with me ({sharedProjects.length})
              </h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {sharedProjects.map((proj) => (
                  <div key={proj.id} className="card card-compact" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                    <div>
                      <strong>{proj.title}</strong>
                      <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
                        {translateDomain(proj.domain)} · Invited Developer · Updated {new Date(proj.updated_at).toLocaleDateString()}
                      </div>
                    </div>
                    <Link
                      to={getResumeStagePath(proj)}
                      onClick={() => setActiveProjectId(proj.id)}
                      className="btn btn-secondary btn-sm"
                    >
                      Open Project
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">How Roles &amp; Workflows Work</h2>
            <Link to="/app/team-dashboard" className="btn btn-secondary btn-sm">
              Open Developer / Stakeholder Workspace
            </Link>
          </div>
          <div className="two-col-grid" style={{ gap: 12, fontSize: "0.86rem", color: "var(--text-secondary)" }}>
            <div style={{ padding: 12, borderRadius: 8, background: "var(--accent-soft)", border: "1px solid var(--border-subtle)" }}>
              <strong style={{ color: "var(--accent)", display: "block", marginBottom: 4 }}>
                Customer / Project Owner Workflow
              </strong>
              Describe goals, review plain-English findings, confirm scope (&ldquo;Looks right&rdquo;), answer topic sets of 3, approve deliverables, and export the final PDF brief.
            </div>
            <div style={{ padding: 12, borderRadius: 8, background: "var(--bg-page)", border: "1px solid var(--border-subtle)" }}>
              <strong style={{ color: "var(--text-primary)", display: "block", marginBottom: 4 }}>
                Developer / Stakeholder Workflow (Invited via Link)
              </strong>
              Access technical REQ IDs, source span quotes, cycle-checked dependency links, change-impact paths, Given/When/Then criteria, and full snapshot history—without owner scope sign-off authority.
            </div>
          </div>
        </div>

        {deletedProjects.length > 0 && (
          <div
            className="card"
            style={{
              background: "var(--warning-soft)",
              borderColor: "#fcd34d",
            }}
          >
            <div className="card-header">
              <div>
                <h2 className="card-title" style={{ margin: 0 }}>
                  Recently Deleted Projects ({deletedProjects.length})
                </h2>
                <p style={{ margin: "4px 0 0", fontSize: "0.84rem", color: "var(--text-secondary)" }}>
                  Restore any deleted project below, or it will be permanently removed automatically after 3 days.
                </p>
              </div>
            </div>
            <div style={{ display: "grid", gap: 10 }}>
              {deletedProjects.map((dp) => {
                const daysLeft = getDaysLeftToRestore(dp.deleted_at);
                return (
                  <div
                    key={dp.id}
                    className="card card-compact"
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: 10,
                      background: "var(--bg-surface)",
                    }}
                  >
                    <div>
                      <strong style={{ fontSize: "0.95rem" }}>{dp.title}</strong>
                      <div style={{ fontSize: "0.8rem", color: "var(--warning)" }}>
                        Will be permanently removed in {daysLeft} {daysLeft === 1 ? "day" : "days"}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => void handleRestoreProject(dp.id)}
                    >
                      <RotateCcw size={14} />
                      <span>Restore Deleted Project</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
