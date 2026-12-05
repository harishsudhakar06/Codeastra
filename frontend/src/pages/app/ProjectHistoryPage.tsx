import { History } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { EmptyState } from "../../components/EmptyState";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { ActivityLog } from "../../types";

export function ProjectHistoryPage() {
  const { projectId: routeId } = useParams();
  const { activeProjectId, projects } = useProjectWorkspace();
  const projectId = routeId || activeProjectId || projects[0]?.id || "";
  const activeProject = projects.find((p) => p.id === projectId);

  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!projectId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    api
      .getProjectHistory(projectId)
      .then((res) => setLogs(res))
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load history."))
      .finally(() => setLoading(false));
  }, [projectId]);

  if (!projectId) {
    return (
      <EmptyState
        icon={History}
        title="No project selected"
        description="Select or create a project to inspect its scoping and decision audit timeline."
        action={
          <Link to="/app/projects/new" className="btn btn-primary">
            Create Project
          </Link>
        }
      />
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Project History</h1>
          <p className="page-subtitle">
            {activeProject ? `Audit timeline for ${activeProject.title}` : "Project activity log"}
          </p>
        </div>
        <Link to={`/app/projects/${projectId}/analysis`} className="btn btn-secondary btn-sm">
          Back to Analysis
        </Link>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {loading ? (
        <div className="card">Loading project history...</div>
      ) : logs.length === 0 ? (
        <EmptyState
          icon={History}
          title="No recorded events yet"
          description="Actions such as request analysis, clarification responses, requirement edits, and PDF exports appear here."
        />
      ) : (
        <div className="card">
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {logs.map((log) => (
              <div
                key={log.id}
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  gap: 10,
                  paddingBottom: 14,
                  borderBottom: "1px solid var(--border-subtle)",
                }}
              >
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                    <span className="badge badge-neutral mono">
                      {log.action_type}
                    </span>
                    <strong style={{ fontSize: "0.9rem" }}>{log.actor_name}</strong>
                  </div>
                  <div style={{ fontSize: "0.9rem", color: "var(--text-secondary)" }}>
                    {log.summary}
                  </div>
                </div>
                <div className="mono" style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                  {new Date(log.created_at).toLocaleString()}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
