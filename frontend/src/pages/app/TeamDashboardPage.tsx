import {
  AlertTriangle,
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
import { StatCard } from "../../components/StatCard";
import { ProjectStatusBadge, RequirementStatusBadge } from "../../components/StatusBadge";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { DashboardData, RequirementStatus } from "../../types";
import { getResumeStagePath } from "../../utils/workflow";

const ALL_STATUSES: RequirementStatus[] = [
  "confirmed",
  "client_selected",
  "missing",
  "ambiguous",
  "conflicting",
  "unresolved",
  "suggested",
];

export function TeamDashboardPage() {
  const { setActiveProjectId } = useProjectWorkspace();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api
      .getTeamDashboard()
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load team dashboard.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return <div className="card">Loading project team dashboard...</div>;
  }
  if (error || !data) {
    return <div className="alert alert-error">{error || "Unable to load team dashboard."}</div>;
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Shared With Me (Invited Projects)</h1>
          <p className="page-subtitle">
            Projects where you were invited as a developer or stakeholder collaborator. Global team access is disabled — only invited memberships appear here.
          </p>
        </div>
        <Link to="/app/projects/new" className="btn btn-primary">
          <FilePlus2 size={16} />
          <span>New Scoping Project</span>
        </Link>
      </div>

      <div className="stats-grid">
        <StatCard
          label="Shared Projects"
          value={data.total_projects}
          icon={FolderKanban}
          tone="accent"
        />
        <StatCard
          label="Requiring Clarification"
          value={data.projects_requiring_clarification}
          icon={AlertTriangle}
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
          label="Team Avg. Certainty"
          value={`${data.average_certainty_score}%`}
          icon={Gauge}
          tone={data.average_certainty_score >= 75 ? "success" : "warning"}
        />
      </div>

      {/* Requirement Provenance Distribution */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-header">
          <h2 className="card-title">Portfolio Requirement Classification Breakdown</h2>
          <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
            System suggestions remain strictly separated from confirmed scope
          </span>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          {ALL_STATUSES.map((status) => (
            <div
              key={status}
              style={{
                padding: "10px 14px",
                borderRadius: 8,
                background: "var(--bg-page)",
                border: "1px solid var(--border-subtle)",
                display: "flex",
                alignItems: "center",
                gap: 10,
              }}
            >
              <RequirementStatusBadge status={status} />
              <span className="mono" style={{ fontWeight: 700, fontSize: "1rem" }}>
                {data.status_breakdown[status] ?? 0}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="two-col-grid">
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Invited Collaborator Projects</h2>
          </div>

          {data.projects.length === 0 ? (
            <div style={{ padding: "20px 8px", color: "var(--text-secondary)", fontSize: "0.9rem" }}>
              No projects have been shared with you yet. Ask a project owner to share an invite link from{" "}
              <strong>Team &amp; Invites</strong>, or create your own project from{" "}
              <Link to="/app/client-dashboard" style={{ color: "var(--accent)", fontWeight: 600 }}>
                My Projects
              </Link>
              .
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Project &amp; Owner</th>
                    <th>Status</th>
                    <th>Certainty</th>
                    <th>Issues / Qs</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.projects.map((proj) => (
                  <tr key={proj.id}>
                    <td>
                      <Link
                        to={getResumeStagePath(proj)}
                        onClick={() => setActiveProjectId(proj.id)}
                        style={{ fontWeight: 600, color: "var(--accent)" }}
                      >
                        {proj.title}
                      </Link>
                      <div style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                        {proj.client_name} · {proj.domain} · Stage {proj.workflow_stage}/7
                      </div>
                    </td>
                    <td>
                      <ProjectStatusBadge status={proj.status} />
                    </td>
                    <td style={{ minWidth: 135 }}>
                      <CertaintyMeter score={proj.certainty_score} compact />
                    </td>
                    <td>
                      <div className="mono" style={{ fontSize: "0.8rem" }}>
                        {proj.open_issues_count} open · {proj.pending_questions_count} Qs
                      </div>
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <Link
                          to={getResumeStagePath(proj)}
                          onClick={() => setActiveProjectId(proj.id)}
                          className="btn btn-primary btn-sm"
                        >
                          Resume ({proj.workflow_stage}/7)
                        </Link>
                        {proj.max_unlocked_stage >= 3 && (
                          <Link
                            to={`/app/projects/${proj.id}/analysis`}
                            onClick={() => setActiveProjectId(proj.id)}
                            className="btn btn-secondary btn-sm"
                          >
                            Analysis
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              </table>
            </div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Notifications</h2>
              <Link to="/app/notifications" style={{ fontSize: "0.8125rem", color: "var(--accent)", fontWeight: 600 }}>
                Manage ({data.unread_notifications} unread)
              </Link>
            </div>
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
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Recent Team & Client Activity</h2>
            </div>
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
          </div>
        </div>
      </div>
    </div>
  );
}
