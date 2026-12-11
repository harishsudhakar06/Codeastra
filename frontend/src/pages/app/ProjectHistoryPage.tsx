import { History } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { EmptyState } from "../../components/EmptyState";
import { useI18n } from "../../context/LanguageContext";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { ActivityLog, ProjectDetail } from "../../types";

export function ProjectHistoryPage() {
  const { projectId: routeId } = useParams();
  const { t } = useI18n();
  const { activeProjectId, projects } = useProjectWorkspace();
  const projectId = routeId || activeProjectId || projects[0]?.id || "";
  const activeProject = projects.find((p) => p.id === projectId);

  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!projectId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    Promise.all([api.getProjectHistory(projectId), api.getProjectDetail(projectId)])
      .then(([hist, proj]) => {
        setLogs(hist);
        setDetail(proj);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load history."))
      .finally(() => setLoading(false));
  }, [projectId]);

  if (!projectId) {
    return (
      <EmptyState
        icon={History}
        title="No project selected"
        description="Select or create a project to inspect its version history and requirement changes."
        action={
          <Link to="/app/projects/new" className="btn btn-primary">
            Start a Project
          </Link>
        }
      />
    );
  }

  const briefRevisions = detail?.brief?.revisions || [];
  const requestVersions = detail?.requests || [];

  const getChangedSectionNames = (idx: number): string[] => {
    if (idx + 1 >= briefRevisions.length) return [];
    const curr = briefRevisions[idx]?.sections_snapshot || {};
    const prev = briefRevisions[idx + 1]?.sections_snapshot || {};
    const sectionLabels: Array<[string, string]> = [
      ["executive_summary", "Project Overview"],
      ["project_context", "Context & Stakeholders"],
      ["confirmed_scope", "Confirmed Scope & Dependencies"],
      ["open_questions_summary", "Unresolved Questions"],
      ["risks_and_conflicts", "Assumptions, Risks & Conflicts"],
      ["deliverables_summary", "Deliverables & Acceptance Criteria"],
      ["timeline_and_budget", "Timeline & Budget"],
      ["next_steps", "Recommended Next Steps"],
    ];
    return sectionLabels
      .filter(([key]) => String(curr[key] || "").trim() !== String(prev[key] || "").trim())
      .map(([, label]) => label);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t("historyPageTitle")}</h1>
          <p className="page-subtitle">
            {activeProject
              ? `Version snapshots and requirement changes for ${activeProject.title}`
              : "Project version history"}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link to={`/app/projects/${projectId}/brief`} className="btn btn-secondary btn-sm">
            Project Brief
          </Link>
          <Link to={`/app/projects/${projectId}/review`} className="btn btn-primary btn-sm">
            Export &amp; Track
          </Link>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {loading ? (
        <div className="card">Loading version history...</div>
      ) : (
        <div style={{ display: "grid", gap: 20 }}>
          {briefRevisions.length > 0 && (
            <div className="card">
              <div className="card-header">
                <h2 className="card-title">
                  Brief Revisions &amp; What Changed ({briefRevisions.length})
                </h2>
              </div>
              <div style={{ display: "grid", gap: 10 }}>
                {briefRevisions.map((rev, idx) => {
                  const changed = getChangedSectionNames(idx);
                  return (
                    <div
                      key={rev.id}
                      style={{
                        padding: 12,
                        borderRadius: 6,
                        background: "var(--bg-page)",
                        border: "1px solid var(--border-subtle)",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span className="badge badge-neutral mono">Brief v{rev.version}</span>
                          <strong>{rev.changed_by_name}</strong>
                        </div>
                        <span className="mono" style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                          {new Date(rev.created_at).toLocaleString()}
                        </span>
                      </div>
                      <div style={{ marginTop: 4, fontSize: "0.86rem", color: "var(--text-secondary)" }}>
                        {rev.change_summary}
                      </div>
                      {changed.length > 0 && (
                        <div style={{ marginTop: 6, fontSize: "0.78rem", color: "var(--accent)", fontWeight: 600 }}>
                          Sections updated since v{briefRevisions[idx + 1].version}: {changed.join(", ")}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {requestVersions.length > 0 && (
            <div className="card">
              <div className="card-header">
                <h2 className="card-title">
                  Retained Client Request Analyses ({requestVersions.length})
                </h2>
              </div>
              <div style={{ display: "grid", gap: 10 }}>
                {requestVersions.map((reqDoc) => (
                  <div
                    key={reqDoc.id}
                    style={{
                      padding: 12,
                      borderRadius: 6,
                      background: "var(--bg-page)",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                      <span className="badge badge-neutral mono">Request v{reqDoc.version}</span>
                      <span className="mono" style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                        {new Date(reqDoc.created_at).toLocaleString()}
                      </span>
                    </div>
                    <div style={{ fontSize: "0.85rem", color: "var(--text-secondary)", whiteSpace: "pre-line" }}>
                      {reqDoc.raw_text}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Activity &amp; Requirement Change Log ({logs.length})</h2>
            </div>
            {logs.length === 0 ? (
              <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--text-muted)" }}>
                Actions such as request analysis, requirement edits, clarification answers, and PDF exports appear here.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {logs.map((log) => (
                  <div
                    key={log.id}
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      justifyContent: "space-between",
                      gap: 10,
                      paddingBottom: 12,
                      borderBottom: "1px solid var(--border-subtle)",
                    }}
                  >
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                        <span className="badge badge-neutral mono">
                          {log.action_type.replace(/_/g, " ")}
                        </span>
                        <strong style={{ fontSize: "0.9rem" }}>{log.actor_name}</strong>
                      </div>
                      <div style={{ fontSize: "0.88rem", color: "var(--text-secondary)" }}>
                        {log.summary}
                      </div>
                    </div>
                    <div className="mono" style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                      {new Date(log.created_at).toLocaleString()}
                    </div>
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
