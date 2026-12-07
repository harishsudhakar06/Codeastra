import {
  AlertCircle,
  Bell,
  CheckCircle2,
  FilePlus2,
  FolderKanban,
  Gauge,
  HelpCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api/client";
import { CertaintyMeter } from "../../components/CertaintyMeter";
import { EmptyState } from "../../components/EmptyState";
import { StatCard } from "../../components/StatCard";
import { ProjectStatusBadge } from "../../components/StatusBadge";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { DashboardData } from "../../types";
import { getResumeStagePath } from "../../utils/workflow";

export function ClientDashboardPage() {
  const { setActiveProjectId } = useProjectWorkspace();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api
      .getClientDashboard()
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load dashboard.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return <div className="card">Loading client dashboard...</div>;
  }
  if (error || !data) {
    return <div className="alert alert-error">{error || "Unable to load dashboard."}</div>;
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Project Workspace</h1>
          <p className="page-subtitle">
            ClarityFlow converts client emails, meeting notes, and RFPs into validated requirements
            and clear project briefs—catching gaps and conflicts early.
          </p>
        </div>
        <Link to="/app/projects/new" className="btn btn-primary">
          <FilePlus2 size={16} />
          <span>Start a Project</span>
        </Link>
      </div>

      <div className="stats-grid">
        <StatCard
          label="Total Projects"
          value={data.total_projects}
          icon={FolderKanban}
          tone="accent"
        />
        <StatCard
          label="Requiring Clarification"
          value={data.projects_requiring_clarification}
          icon={AlertCircle}
          tone="warning"
        />
        <StatCard
          label="Confirmed Requirements"
          value={data.confirmed_requirements}
          icon={CheckCircle2}
          tone="success"
        />
        <StatCard
          label="Pending Questions"
          value={data.pending_questions}
          icon={HelpCircle}
          tone="danger"
        />
        <StatCard
          label="Avg. Certainty Score"
          value={`${data.average_certainty_score}%`}
          icon={Gauge}
          tone={data.average_certainty_score >= 75 ? "success" : "warning"}
        />
      </div>

      <div className="two-col-grid">
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Your Projects</h2>
            <Link to="/app/projects/new" className="btn btn-secondary btn-sm">
              + New Request
            </Link>
          </div>

          {data.projects.length === 0 ? (
            <EmptyState
              icon={FolderKanban}
              title="No projects yet"
              description="Create your first project and submit an unstructured project request to generate requirements and clarification questions."
              action={
                <Link to="/app/projects/new" className="btn btn-primary">
                  Create First Project
                </Link>
              }
            />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {data.projects.map((proj) => (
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
                          Step {proj.workflow_stage >= 6 ? proj.workflow_stage - 1 : proj.workflow_stage}/6
                        </span>
                      </div>
                      <div style={{ fontSize: "0.8125rem", color: "var(--text-muted)", marginTop: 2 }}>
                        {proj.domain} · {proj.confirmed_count} confirmed ·{" "}
                        {proj.pending_questions_count} pending questions
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <Link
                        to={getResumeStagePath(proj)}
                        onClick={() => setActiveProjectId(proj.id)}
                        className="btn btn-primary btn-sm"
                      >
                        Continue Project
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
                    </div>
                  </div>
                  <CertaintyMeter score={proj.certainty_score} compact />
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Notifications</h2>
              <Link to="/app/notifications" style={{ fontSize: "0.8125rem", color: "var(--accent)", fontWeight: 600 }}>
                View all ({data.unread_notifications} unread)
              </Link>
            </div>
            {data.notifications.length === 0 ? (
              <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--text-muted)" }}>
                No notifications yet.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {data.notifications.slice(0, 4).map((n) => (
                  <Link
                    key={n.id}
                    to={n.link_path}
                    style={{
                      display: "block",
                      padding: 10,
                      borderRadius: 8,
                      background: n.is_read ? "var(--bg-page)" : "var(--accent-soft)",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: "0.85rem" }}>
                      <Bell size={13} />
                      <span>{n.title}</span>
                    </div>
                    <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)", marginTop: 3 }}>
                      {n.message}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Recent Project Activity</h2>
              <Link to="/app/history" style={{ fontSize: "0.8125rem", color: "var(--accent)", fontWeight: 600 }}>
                Full history
              </Link>
            </div>
            {data.recent_activity.length === 0 ? (
              <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--text-muted)" }}>
                Activity logs will appear once a project request is analyzed.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {data.recent_activity.slice(0, 6).map((act) => (
                  <div
                    key={act.id}
                    style={{
                      paddingBottom: 10,
                      borderBottom: "1px solid var(--border-subtle)",
                      fontSize: "0.84rem",
                    }}
                  >
                    <div style={{ fontWeight: 600 }}>{act.actor_name}</div>
                    <div style={{ color: "var(--text-secondary)" }}>{act.summary}</div>
                    <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: 2 }}>
                      {new Date(act.created_at).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
