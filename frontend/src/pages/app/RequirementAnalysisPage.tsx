import { Check, ListChecks, Plus, Sparkles, Trash2 } from "lucide-react";
import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { CertaintyMeter } from "../../components/CertaintyMeter";
import { EmptyState } from "../../components/EmptyState";
import {
  PriorityBadge,
  ProjectStatusBadge,
  RequirementStatusBadge,
} from "../../components/StatusBadge";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type {
  ProjectDetail,
  Requirement,
  RequirementCategory,
  RequirementPriority,
  RequirementStatus,
} from "../../types";

const STATUS_TABS: Array<{ key: "all" | RequirementStatus; label: string }> = [
  { key: "all", label: "All" },
  { key: "confirmed", label: "Confirmed" },
  { key: "client_selected", label: "Client-selected" },
  { key: "missing", label: "Missing" },
  { key: "ambiguous", label: "Ambiguous" },
  { key: "conflicting", label: "Conflicting" },
  { key: "unresolved", label: "Unresolved" },
  { key: "suggested", label: "Suggested (AI)" },
];

export function RequirementAnalysisPage() {
  const { projectId: routeId } = useParams();
  const { activeProjectId, projects, refreshWorkspace } = useProjectWorkspace();
  const projectId = routeId || activeProjectId || projects[0]?.id || "";

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | RequirementStatus>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Add requirement form
  const [showAdd, setShowAdd] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newCat, setNewCat] = useState<RequirementCategory>("functional");
  const [newPrio, setNewPrio] = useState<RequirementPriority>("high");
  const [newStatus, setNewStatus] = useState<RequirementStatus>("confirmed");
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
      setError(err instanceof Error ? err.message : "Failed to load requirement analysis.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProject();
  }, [projectId]);

  const filteredRequirements = useMemo(() => {
    if (!project) return [];
    return project.requirements.filter((req) => {
      if (statusFilter !== "all" && req.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          req.code.toLowerCase().includes(q) ||
          req.title.toLowerCase().includes(q) ||
          req.description.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [project, statusFilter, search]);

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
  if (error || !project) return <div className="alert alert-error">{error || "Project unavailable."}</div>;

  const handleStatusChange = async (req: Requirement, nextStatus: RequirementStatus) => {
    try {
      await api.updateRequirement(project.id, req.id, { status: nextStatus });
      await loadProject();
      await refreshWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update requirement.");
    }
  };

  const handleDelete = async (req: Requirement) => {
    try {
      await api.deleteRequirement(project.id, req.id);
      await loadProject();
      await refreshWorkspace();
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
      await loadProject();
      await refreshWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add requirement.");
    } finally {
      setSaving(false);
    }
  };

  const ctx = project.detected_context as {
    detected_personas?: string[];
    target_platforms?: string[];
    recommended_frameworks?: string[];
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h1 className="page-title">{project.title}</h1>
            <ProjectStatusBadge status={project.status} />
          </div>
          <p className="page-subtitle">
            Domain: {project.domain} · {project.requirements.length} classified items ·{" "}
            {project.pending_questions_count} pending clarifications
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link to={`/app/projects/${project.id}/request`} className="btn btn-secondary btn-sm">
            Re-Analyze Request
          </Link>
          <Link to={`/app/projects/${project.id}/clarifications`} className="btn btn-primary btn-sm">
            Clarification Centre ({project.pending_questions_count})
          </Link>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowAdd((prev) => !prev)}
          >
            <Plus size={14} />
            <span>Add Requirement</span>
          </button>
        </div>
      </div>

      {/* Context + Certainty Overview */}
      <div className="two-col-grid" style={{ marginBottom: 20 }}>
        <div className="card card-compact">
          <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text-muted)", marginBottom: 8 }}>
            DETECTED PROJECT CONTEXT
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, fontSize: "0.85rem" }}>
            <div>
              <strong>Personas:</strong>{" "}
              <span style={{ color: "var(--text-secondary)" }}>
                {ctx.detected_personas?.join(", ") || "Pending"}
              </span>
            </div>
            <div>
              <strong>Platforms:</strong>{" "}
              <span style={{ color: "var(--text-secondary)" }}>
                {ctx.target_platforms?.join(", ") || "Web"}
              </span>
            </div>
            <div>
              <strong>Standards:</strong>{" "}
              <span style={{ color: "var(--text-secondary)" }}>
                {ctx.recommended_frameworks?.join(", ") || "OWASP"}
              </span>
            </div>
          </div>
        </div>

        <div className="card card-compact" style={{ display: "flex", alignItems: "center" }}>
          <CertaintyMeter score={project.certainty_score} />
        </div>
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

      {/* Provenance Guardrail Banner */}
      <div className="alert alert-info" style={{ alignItems: "center" }}>
        <Sparkles size={17} style={{ flexShrink: 0 }} />
        <span>
          <strong>Provenance Guardrail:</strong> Items marked <strong>Suggested (AI)</strong> are
          system recommendations and are never treated as client-confirmed scope until you
          explicitly approve them.
        </span>
      </div>

      {/* Filters */}
      <div
        className="card card-compact"
        style={{
          marginBottom: 16,
          display: "flex",
          flexWrap: "wrap",
          gap: 10,
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {STATUS_TABS.map((tab) => {
            const count =
              tab.key === "all"
                ? project.requirements.length
                : project.requirements.filter((r) => r.status === tab.key).length;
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

        <input
          type="search"
          className="input"
          style={{ maxWidth: 250, padding: "7px 10px", fontSize: "0.875rem" }}
          placeholder="Search requirements..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {filteredRequirements.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          title="No matching requirements"
          description="Submit a project request or clear your active filter to view requirements."
          action={
            <Link to={`/app/projects/${project.id}/request`} className="btn btn-primary">
              Go to Request Input
            </Link>
          }
        />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {filteredRequirements.map((req) => (
            <div
              key={req.id}
              className="card card-compact"
              style={{
                borderLeft:
                  req.status === "conflicting"
                    ? "4px solid #BE123C"
                    : req.status === "suggested"
                    ? "4px dashed #7C3AED"
                    : req.status === "confirmed" || req.status === "client_selected"
                    ? "4px solid #047857"
                    : "4px solid #D97706",
              }}
            >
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
                    <span className="mono" style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--text-muted)" }}>
                      {req.code}
                    </span>
                    <RequirementStatusBadge status={req.status} />
                    <PriorityBadge priority={req.priority} />
                    <span className="badge badge-neutral">
                      {req.category.replace("_", " ")}
                    </span>
                    <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                      Source: {req.source.replace("_", " ")}
                    </span>
                  </div>

                  <h3 style={{ margin: "0 0 4px", fontSize: "1rem", fontWeight: 600 }}>
                    {req.title}
                  </h3>
                  <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-secondary)", whiteSpace: "pre-line" }}>
                    {req.description}
                  </p>
                  {req.rationale && (
                    <div
                      style={{
                        marginTop: 8,
                        padding: "6px 10px",
                        borderRadius: 6,
                        background: "var(--bg-page)",
                        fontSize: "0.8rem",
                        color: "var(--text-secondary)",
                      }}
                    >
                      <strong>Analysis Note:</strong> {req.rationale}
                    </div>
                  )}
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  {req.status === "suggested" && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => handleStatusChange(req, "client_selected")}
                    >
                      <Check size={14} />
                      <span>Accept Suggestion</span>
                    </button>
                  )}

                  <select
                    aria-label={`Change status for ${req.code}`}
                    className="select"
                    style={{ width: "auto", padding: "6px 10px", fontSize: "0.8125rem" }}
                    value={req.status}
                    onChange={(e) => handleStatusChange(req, e.target.value as RequirementStatus)}
                  >
                    <option value="confirmed">Confirmed</option>
                    <option value="client_selected">Client-selected</option>
                    <option value="missing">Missing</option>
                    <option value="ambiguous">Ambiguous</option>
                    <option value="conflicting">Conflicting</option>
                    <option value="unresolved">Unresolved</option>
                    <option value="suggested">Suggested</option>
                  </select>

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
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
