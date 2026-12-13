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
  X,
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
  const { setActiveProjectId, activeProjectId, refreshWorkspace, technicalView } = useProjectWorkspace();
  const [data, setData] = useState<DashboardData | null>(null);
  const [deletedProjects, setDeletedProjects] = useState<ProjectSummary[]>([]);
  const [showDeletedModal, setShowDeletedModal] = useState(false);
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
      if (deletedProjects.length <= 1) {
        setShowDeletedModal(false);
      }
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
            {t("welcomeBack")}{user?.full_name ? `, ${user.full_name}` : ""}
          </h1>
          <p className="page-subtitle">
            {technicalView ? t("anaTechBanner") : t("dashClientSubtitle")}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link to="/app/projects/new" className="btn btn-primary">
            <FilePlus2 size={16} />
            <span>{t("sideCreateProject")}</span>
          </Link>
        </div>
      </div>

      {/* Ask user right after login what type of requirement / deliverable they want to scope */}
      <div
        className="card card-compact"
        style={{
          marginBottom: 18,
          background: "var(--bg-page)",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <div style={{ fontSize: "0.9rem", fontWeight: 600, color: "var(--text-primary)" }}>
          What type of requirement are you starting today?
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {[
            { label: "Website / Web App", type: "Website / Web App" },
            { label: "Mobile App", type: "Mobile App" },
            { label: "Logo & Brand Design", type: "Logo & Brand Identity" },
            { label: "Software / ERP", type: "Software & Automation" },
            { label: "Custom Idea", type: "Custom Solution" },
          ].map((item) => (
            <Link
              key={item.type}
              to={`/app/projects/new?type=${encodeURIComponent(item.type)}`}
              className="btn btn-secondary btn-sm"
            >
              {item.label}
            </Link>
          ))}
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
              {t("continueWhereLeft")}
            </div>
            <h2 style={{ margin: "2px 0 4px", fontSize: "1.18rem", fontWeight: 700 }}>
              {resumeProject.title}
            </h2>
            <div style={{ fontSize: "0.9rem", color: "var(--text-secondary)" }}>
              {t("stepWord")} {resumeProject.workflow_stage >= 6 ? 5 : resumeProject.workflow_stage} {t("ofWord")} 5 ·{" "}
              <strong>{resumeProject.pending_questions_count} {t("questionsLeft")}</strong> · {t("lastUpdated")}{" "}
              {new Date(resumeProject.updated_at).toLocaleDateString()}
            </div>
          </div>
          <Link
            to={getResumeStagePath(resumeProject)}
            onClick={() => setActiveProjectId(resumeProject.id)}
            className="btn btn-primary"
          >
            <PlayCircle size={17} />
            <span>{t("continueBtn")}</span>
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
            <h2 className="card-title">{t("myProjectsHeading")} ({ownedProjects.length})</h2>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              {deletedProjects.length > 0 && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowDeletedModal(true)}
                >
                  <RotateCcw size={13} />
                  <span>{t("deletedSmallBtn")} ({deletedProjects.length})</span>
                </button>
              )}
              <span className="badge badge-neutral">
                {technicalView ? t("technicalViewLabel") : t("customerViewLabel")}
              </span>
            </div>
          </div>

          {ownedProjects.length === 0 ? (
            <EmptyState
              icon={FolderKanban}
              title={t("emptyNoProjects")}
              description={t("emptyCreateDesc")}
              action={
                <Link to="/app/projects/new" className="btn btn-primary">
                  {t("createFirstBtn")}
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
                          {t("stepWord")} {proj.workflow_stage >= 6 ? 5 : proj.workflow_stage}/5
                        </span>
                      </div>
                      <div style={{ fontSize: "0.8125rem", color: "var(--text-muted)", marginTop: 2 }}>
                        {translateDomain(proj.domain)} · {proj.pending_questions_count} {t("questionsLeft")} · {t("lastUpdated")} {new Date(proj.updated_at).toLocaleDateString()}
                      </div>
                      {technicalView && (
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                          <span className="badge badge-confirmed mono">
                            {t("statusConfirmed")}: {proj.confirmed_count}
                          </span>
                          <span className="badge badge-missing mono">
                            {t("statusNeedsClarification")}: {proj.open_issues_count}
                          </span>
                          <span className="badge badge-neutral mono">
                            {t("sideDeliverablesCriteria")}: {proj.deliverables_completed}/{proj.deliverables_total}
                          </span>
                        </div>
                      )}
                    </div>

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <Link
                        to={getResumeStagePath(proj)}
                        onClick={() => setActiveProjectId(proj.id)}
                        className="btn btn-primary btn-sm"
                      >
                        {t("continueBtn")}
                      </Link>
                      {technicalView ? (
                        <>
                          <Link
                            to={`/app/projects/${proj.id}/analysis`}
                            onClick={() => setActiveProjectId(proj.id)}
                            className="btn btn-secondary btn-sm"
                          >
                            {t("devStep1")}
                          </Link>
                          <Link
                            to={`/app/projects/${proj.id}/deliverables`}
                            onClick={() => setActiveProjectId(proj.id)}
                            className="btn btn-secondary btn-sm"
                          >
                            {t("sideDeliverablesCriteria")}
                          </Link>
                        </>
                      ) : (
                        <>
                          {proj.pending_questions_count > 0 && (
                            <Link
                              to={`/app/projects/${proj.id}/clarifications`}
                              onClick={() => setActiveProjectId(proj.id)}
                              className="btn btn-secondary btn-sm"
                            >
                              {t("step4Short")} ({proj.pending_questions_count})
                            </Link>
                          )}
                          {proj.max_unlocked_stage >= 6 && (
                            <Link
                              to={`/app/projects/${proj.id}/brief`}
                              onClick={() => setActiveProjectId(proj.id)}
                              className="btn btn-secondary btn-sm"
                            >
                              {t("step6Short")}
                            </Link>
                          )}
                        </>
                      )}
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        aria-label={`${t("deleteBtn")} ${proj.title}`}
                        onClick={() => void handleDeleteProject(proj)}
                      >
                        <Trash2 size={14} />
                        <span>{t("deleteBtn")}</span>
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
                    {t("previousBtn")}
                  </button>
                  <span style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>
                    {page} {t("ofWord")} {totalPages}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    {t("nextBtn")}
                  </button>
                </div>
              )}
            </div>
          )}

          {sharedProjects.length > 0 && (
            <div style={{ marginTop: 22, paddingTop: 16, borderTop: "1px solid var(--border-subtle)" }}>
              <h3 style={{ margin: "0 0 10px", fontSize: "1rem", fontWeight: 700 }}>
                {t("sharedWithMeHeading")} ({sharedProjects.length})
              </h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {sharedProjects.map((proj) => (
                  <div key={proj.id} className="card card-compact" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                    <div>
                      <strong>{proj.title}</strong>
                      <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
                        {translateDomain(proj.domain)} · {t("sideInvitedCollab")} · {t("lastUpdated")} {new Date(proj.updated_at).toLocaleDateString()}
                      </div>
                    </div>
                    <Link
                      to={getResumeStagePath(proj)}
                      onClick={() => setActiveProjectId(proj.id)}
                      className="btn btn-secondary btn-sm"
                    >
                      {t("openProjectBtn")}
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

      </div>

      {showDeletedModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="deleted-projects-modal-title"
          onClick={() => setShowDeletedModal(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1000,
            background: "rgba(15, 23, 42, 0.55)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <div
            className="card cf-modal-card"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: 540,
              maxHeight: "82vh",
              overflowY: "auto",
              boxShadow: "0 20px 50px rgba(0,0,0,0.25)",
            }}
          >
            <div className="card-header" style={{ marginBottom: 10 }}>
              <div>
                <h2 id="deleted-projects-modal-title" className="card-title" style={{ margin: 0 }}>
                  {t("deletedSectionTitle")} ({deletedProjects.length})
                </h2>
                <p style={{ margin: "4px 0 0", fontSize: "0.84rem", color: "var(--text-secondary)" }}>
                  {t("deletedSectionDesc")}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                aria-label="Close"
                onClick={() => setShowDeletedModal(false)}
              >
                <X size={15} />
              </button>
            </div>

            {deletedProjects.length === 0 ? (
              <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.9rem" }}>
                No recently deleted projects.
              </p>
            ) : (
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
                        background: "var(--bg-page)",
                      }}
                    >
                      <div>
                        <strong style={{ fontSize: "0.95rem" }}>{dp.title}</strong>
                        <div style={{ fontSize: "0.8rem", color: "var(--warning)" }}>
                          {t("removeInLabel")} {daysLeft} {daysLeft === 1 ? t("dayWord") : t("daysWord")}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => void handleRestoreProject(dp.id)}
                      >
                        <RotateCcw size={14} />
                        <span>{t("restoreDeletedBtn")}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
