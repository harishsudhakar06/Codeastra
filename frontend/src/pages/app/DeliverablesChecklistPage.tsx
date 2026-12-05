import { CheckSquare, Plus, Square, Trash2 } from "lucide-react";
import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { EmptyState } from "../../components/EmptyState";
import { PriorityBadge } from "../../components/StatusBadge";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { Deliverable, ProjectDetail, RequirementPriority } from "../../types";

export function DeliverablesChecklistPage() {
  const { projectId: routeId } = useParams();
  const { activeProjectId, projects, refreshWorkspace } = useProjectWorkspace();
  const projectId = routeId || activeProjectId || projects[0]?.id || "";

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState("");
  const [phase, setPhase] = useState("Core Implementation");
  const [priority, setPriority] = useState<RequirementPriority>("high");
  const [dueLabel, setDueLabel] = useState("Sprint 1");
  const [acceptanceCriteria, setAcceptanceCriteria] = useState("");
  const [saving, setSaving] = useState(false);

  const loadProject = async () => {
    if (!projectId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const detail = await api.getProjectDetail(projectId);
      setProject(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load deliverables.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProject();
  }, [projectId]);

  if (!projectId) {
    return (
      <EmptyState
        icon={CheckSquare}
        title="No project selected"
        description="Create a project and run analysis to generate a traceable deliverables checklist."
        action={
          <Link to="/app/projects/new" className="btn btn-primary">
            Create Project
          </Link>
        }
      />
    );
  }

  if (loading) return <div className="card">Loading deliverables checklist...</div>;
  if (error || !project) return <div className="alert alert-error">{error || "Project unavailable."}</div>;

  const completed = project.deliverables.filter((d) => d.is_completed).length;
  const total = project.deliverables.length;
  const pct = total ? Math.round((completed / total) * 100) : 0;

  const handleToggle = async (d: Deliverable) => {
    try {
      await api.updateDeliverable(project.id, d.id, { is_completed: !d.is_completed });
      await loadProject();
      await refreshWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update deliverable.");
    }
  };

  const handleDelete = async (d: Deliverable) => {
    try {
      await api.deleteDeliverable(project.id, d.id);
      await loadProject();
      await refreshWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove deliverable.");
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.createDeliverable(project.id, {
        title,
        phase,
        priority,
        due_label: dueLabel,
        acceptance_criteria: acceptanceCriteria,
      });
      setTitle("");
      setAcceptanceCriteria("");
      setShowAdd(false);
      await loadProject();
      await refreshWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add deliverable.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Deliverables Checklist</h1>
          <p className="page-subtitle">
            {project.title} — {completed} of {total} deliverables completed ({pct}%)
          </p>
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowAdd((prev) => !prev)}
          >
            <Plus size={15} />
            <span>Add Deliverable</span>
          </button>
          <Link to={`/app/projects/${project.id}/brief`} className="btn btn-primary btn-sm">
            Go to Project Brief
          </Link>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="card card-compact" style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", marginBottom: 6 }}>
          <span style={{ fontWeight: 600 }}>Checklist Completion</span>
          <span className="mono" style={{ fontWeight: 700 }}>{pct}%</span>
        </div>
        <div style={{ height: 8, background: "#E2E8F0", borderRadius: 9999, overflow: "hidden" }}>
          <div
            style={{
              width: `${pct}%`,
              height: "100%",
              background: "#047857",
              transition: "width 0.25s ease",
            }}
          />
        </div>
      </div>

      {showAdd && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h2 className="card-title" style={{ marginBottom: 12 }}>
            Add Deliverable Milestone
          </h2>
          <form onSubmit={handleAdd}>
            <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr", gap: 12 }}>
              <div className="field">
                <label htmlFor="del-title">Deliverable Title</label>
                <input
                  id="del-title"
                  className="input"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="del-phase">Phase</label>
                <select
                  id="del-phase"
                  className="select"
                  value={phase}
                  onChange={(e) => setPhase(e.target.value)}
                >
                  <option value="Discovery & Architecture">Discovery & Architecture</option>
                  <option value="Core Implementation">Core Implementation</option>
                  <option value="Security & QA">Security & QA</option>
                  <option value="Launch & Handover">Launch & Handover</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="del-prio">Priority</label>
                <select
                  id="del-prio"
                  className="select"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as RequirementPriority)}
                >
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="del-due">Target Milestone</label>
                <input
                  id="del-due"
                  className="input"
                  value={dueLabel}
                  onChange={(e) => setDueLabel(e.target.value)}
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="del-ac">Acceptance Criteria</label>
              <input
                id="del-ac"
                className="input"
                placeholder="Testable definition of done..."
                value={acceptanceCriteria}
                onChange={(e) => setAcceptanceCriteria(e.target.value)}
              />
            </div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowAdd(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                {saving ? "Saving..." : "Save Deliverable"}
              </button>
            </div>
          </form>
        </div>
      )}

      {project.deliverables.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title="No deliverables yet"
          description="Submit a project request or add custom deliverables to track implementation milestones."
          action={
            <Link to={`/app/projects/${project.id}/request`} className="btn btn-primary">
              Submit Request
            </Link>
          }
        />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {project.deliverables.map((d) => (
            <div
              key={d.id}
              className="card card-compact"
              style={{
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "space-between",
                gap: 14,
                background: d.is_completed ? "#F8FAFC" : "#FFFFFF",
              }}
            >
              <div style={{ display: "flex", alignItems: "flex-start", gap: 12, flex: 1 }}>
                <button
                  type="button"
                  onClick={() => handleToggle(d)}
                  style={{
                    background: "transparent",
                    border: "none",
                    padding: 2,
                    cursor: "pointer",
                    color: d.is_completed ? "#047857" : "var(--text-muted)",
                    marginTop: 2,
                  }}
                  aria-label={`Mark ${d.title} as ${d.is_completed ? "incomplete" : "complete"}`}
                >
                  {d.is_completed ? <CheckSquare size={20} /> : <Square size={20} />}
                </button>

                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span
                      style={{
                        fontWeight: 600,
                        fontSize: "0.95rem",
                        textDecoration: d.is_completed ? "line-through" : "none",
                        color: d.is_completed ? "var(--text-muted)" : "var(--text-primary)",
                      }}
                    >
                      {d.title}
                    </span>
                    <PriorityBadge priority={d.priority} />
                    <span className="badge badge-neutral">{d.phase}</span>
                    <span className="mono" style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                      {d.due_label}
                    </span>
                  </div>
                  {d.description && (
                    <p style={{ margin: "4px 0 0", fontSize: "0.875rem", color: "var(--text-secondary)" }}>
                      {d.description}
                    </p>
                  )}
                  {d.acceptance_criteria && (
                    <div style={{ marginTop: 4, fontSize: "0.8rem", color: "var(--text-muted)" }}>
                      <strong>Acceptance:</strong> {d.acceptance_criteria}
                    </div>
                  )}
                </div>
              </div>

              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => handleDelete(d)}
                aria-label={`Delete ${d.title}`}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
