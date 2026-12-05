import { CheckCircle2, MessageSquareMore } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { CertaintyMeter } from "../../components/CertaintyMeter";
import { EmptyState } from "../../components/EmptyState";
import { PriorityBadge } from "../../components/StatusBadge";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { ClarificationQuestion, ProjectDetail } from "../../types";

export function ClarificationCentrePage() {
  const { projectId: routeId } = useParams();
  const { activeProjectId, projects, refreshWorkspace } = useProjectWorkspace();
  const projectId = routeId || activeProjectId || projects[0]?.id || "";

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [customAnswers, setCustomAnswers] = useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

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
      setError(err instanceof Error ? err.message : "Failed to load clarification questions.");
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
        icon={MessageSquareMore}
        title="No project selected"
        description="Select or create a project to view adaptive clarification questions."
        action={
          <Link to="/app/projects/new" className="btn btn-primary">
            Create Project
          </Link>
        }
      />
    );
  }

  if (loading) return <div className="card">Loading clarification centre...</div>;
  if (error || !project) return <div className="alert alert-error">{error || "Project unavailable."}</div>;

  const pending = project.clarifications.filter((q) => q.status === "pending");
  const resolved = project.clarifications.filter((q) => q.status !== "pending");

  const handleAnswer = async (q: ClarificationQuestion, dismiss = false) => {
    setError("");
    setFeedback("");
    setSubmittingId(q.id);
    try {
      await api.answerClarification(project.id, q.id, {
        selected_option: selectedOptions[q.id] || null,
        answer_text: customAnswers[q.id] || "",
        dismiss,
      });
      await loadProject();
      await refreshWorkspace();
      setFeedback(
        dismiss
          ? "Question dismissed. Linked requirement marked unresolved."
          : "Clarification saved! Linked requirements, deliverables, brief, and certainty score updated."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit answer.");
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Clarification Centre</h1>
          <p className="page-subtitle">
            {project.title} — Resolve missing details, ambiguities, and scope conflicts.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <Link to={`/app/projects/${project.id}/deliverables`} className="btn btn-secondary btn-sm">
            Deliverables ({project.deliverables.length})
          </Link>
          <Link to={`/app/projects/${project.id}/brief`} className="btn btn-primary btn-sm">
            View Project Brief
          </Link>
        </div>
      </div>

      <div className="card card-compact" style={{ marginBottom: 20 }}>
        <CertaintyMeter score={project.certainty_score} />
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {feedback && <div className="alert alert-success">{feedback}</div>}

      <h2 style={{ fontSize: "1.05rem", fontWeight: 700, marginBottom: 12 }}>
        Pending Questions ({pending.length})
      </h2>

      {pending.length === 0 ? (
        <div className="card" style={{ marginBottom: 24 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, color: "#047857" }}>
            <CheckCircle2 size={20} />
            <strong>All clarification questions have been addressed for this project.</strong>
          </div>
          <div style={{ marginTop: 12, display: "flex", gap: 10 }}>
            <Link to={`/app/projects/${project.id}/deliverables`} className="btn btn-secondary btn-sm">
              Review Deliverables
            </Link>
            <Link to={`/app/projects/${project.id}/brief`} className="btn btn-primary btn-sm">
              Finalize & Export Brief
            </Link>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 16, marginBottom: 28 }}>
          {pending.map((q) => {
            const chosen = selectedOptions[q.id] || "";
            const custom = customAnswers[q.id] || "";
            return (
              <div key={q.id} className="card">
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    flexWrap: "wrap",
                    marginBottom: 8,
                  }}
                >
                  <PriorityBadge priority={q.priority} />
                  <span className="badge badge-neutral">
                    {q.category.replace("_", " ")}
                  </span>
                </div>

                <h3 style={{ margin: "0 0 6px", fontSize: "1.05rem", fontWeight: 600 }}>
                  {q.question_text}
                </h3>
                {q.reason && (
                  <p style={{ margin: "0 0 14px", fontSize: "0.875rem", color: "var(--text-secondary)" }}>
                    <strong>Why this matters:</strong> {q.reason}
                  </p>
                )}

                {q.options && q.options.length > 0 && (
                  <div style={{ marginBottom: 14 }}>
                    <div
                      style={{
                        fontSize: "0.78rem",
                        fontWeight: 600,
                        color: "var(--text-muted)",
                        marginBottom: 8,
                      }}
                    >
                      SELECT AN OPTION (OR WRITE CUSTOM CLARIFICATION BELOW):
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {q.options.map((opt) => {
                        const isSelected = chosen === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() =>
                              setSelectedOptions((prev) => ({
                                ...prev,
                                [q.id]: isSelected ? "" : opt,
                              }))
                            }
                            style={{
                              textAlign: "left",
                              padding: "10px 12px",
                              borderRadius: 8,
                              border: isSelected
                                ? "2px solid var(--accent)"
                                : "1px solid var(--border-strong)",
                              background: isSelected ? "var(--accent-soft)" : "#FFFFFF",
                              color: "var(--text-primary)",
                              fontWeight: isSelected ? 600 : 400,
                              fontSize: "0.9rem",
                              cursor: "pointer",
                            }}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="field" style={{ marginBottom: 12 }}>
                  <label htmlFor={`ans-${q.id}`}>Additional Details / Custom Answer</label>
                  <textarea
                    id={`ans-${q.id}`}
                    className="textarea"
                    rows={2}
                    placeholder="Provide specific constraints, dates, APIs, or policy decisions..."
                    value={custom}
                    onChange={(e) =>
                      setCustomAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                    }
                  />
                </div>

                <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={submittingId === q.id}
                    onClick={() => handleAnswer(q, true)}
                  >
                    Dismiss for Now
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={submittingId === q.id || (!chosen && !custom.trim())}
                    onClick={() => handleAnswer(q, false)}
                  >
                    {submittingId === q.id ? "Updating Scope..." : "Confirm & Update Requirements"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {resolved.length > 0 && (
        <div>
          <h2 style={{ fontSize: "1.05rem", fontWeight: 700, marginBottom: 12 }}>
            Answered & Dismissed ({resolved.length})
          </h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {resolved.map((q) => (
              <div key={q.id} className="card card-compact" style={{ background: "var(--bg-page)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 4 }}>
                  <strong style={{ fontSize: "0.95rem" }}>{q.question_text}</strong>
                  <span
                    className={`badge ${
                      q.status === "answered" ? "badge-client_selected" : "badge-unresolved"
                    }`}
                  >
                    {q.status === "answered" ? "Answered" : "Dismissed"}
                  </span>
                </div>
                {q.selected_option && (
                  <div style={{ fontSize: "0.85rem", color: "#1E40AF", fontWeight: 500 }}>
                    Selected: {q.selected_option}
                  </div>
                )}
                {q.answer_text && q.answer_text !== q.selected_option && (
                  <div style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginTop: 2 }}>
                    Note: {q.answer_text}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
