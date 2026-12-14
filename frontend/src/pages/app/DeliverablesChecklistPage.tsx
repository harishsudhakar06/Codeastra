import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CheckSquare,
  Edit3,
  History,
  Plus,
  ShieldCheck,
  Square,
  Trash2,
} from "lucide-react";
import React, { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { EmptyState } from "../../components/EmptyState";
import { GuidedWorkflow } from "../../components/GuidedWorkflow";
import { ApprovalStatusBadge, PriorityBadge } from "../../components/StatusBadge";
import { useI18n } from "../../context/LanguageContext";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { ApprovalState, Deliverable, ProjectDetail, RequirementPriority } from "../../types";

type DeliverableApprovalOption = Extract<
  ApprovalState,
  "approved" | "rejected" | "deferred" | "proposed" | "implemented" | "verified"
>;

export function DeliverablesChecklistPage() {
  const { projectId: routeId } = useParams();
  const { t, translateSystemText } = useI18n();
  const { activeProjectId, projects, refreshWorkspace, syncProjectSummary, technicalView } = useProjectWorkspace();
  const projectId = routeId || activeProjectId || projects[0]?.id || "";

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [mutatingIds, setMutatingIds] = useState<Record<string, boolean>>({});

  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState("");
  const [phase, setPhase] = useState("Core Implementation");
  const [priority, setPriority] = useState<RequirementPriority>("high");
  const [dueLabel, setDueLabel] = useState("Unscheduled");
  const [acceptanceCriteria, setAcceptanceCriteria] = useState("");
  const [dependencies, setDependencies] = useState("");
  const [confirmOnCreate, setConfirmOnCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [groupByPhase, setGroupByPhase] = useState(true);
  const [bulkBusy, setBulkBusy] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<{
    title: string;
    phase: string;
    due_label: string;
    acceptance_criteria: string;
    dependencies: string;
  }>({ title: "", phase: "", due_label: "", acceptance_criteria: "", dependencies: "" });

  const loadProject = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!projectId) {
        setLoading(false);
        return;
      }
      if (!options?.silent) {
        setProject(null);
        setLoading(true);
        setError("");
      }
      try {
        const detail = await api.getProjectDetail(projectId);
        setProject(detail);
        syncProjectSummary(detail);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load deliverables.");
      } finally {
        if (!options?.silent) {
          setLoading(false);
        }
      }
    },
    [projectId, syncProjectSummary]
  );

  useEffect(() => {
    void loadProject();
  }, [loadProject]);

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

  if (loading && !project) return <div className="card">Loading deliverables review...</div>;
  if (error && !project) {
    return (
      <div className="card" style={{ maxWidth: 680, display: "grid", gap: 12 }}>
        <div className="alert alert-error" role="alert">{error}</div>
        <div>
          <Link to="/app/client-dashboard" className="btn btn-secondary">
            Back to My Projects
          </Link>
        </div>
      </div>
    );
  }
  if (!project) return null;

  const getStatus = (d: Deliverable): string =>
    d.approval_status || (d.is_confirmed ? "approved" : "proposed");

  const isApprovedState = (d: Deliverable) =>
    ["approved", "implemented", "verified"].includes(getStatus(d));

  const proposedCount = project.deliverables.filter((d) => getStatus(d) === "proposed").length;
  const approvedCount = project.deliverables.filter((d) =>
    ["approved", "implemented", "verified"].includes(getStatus(d))
  ).length;
  const deferredCount = project.deliverables.filter((d) => getStatus(d) === "deferred").length;
  const rejectedCount = project.deliverables.filter((d) => getStatus(d) === "rejected").length;
  const verifiedCount = project.deliverables.filter((d) => getStatus(d) === "verified").length;
  const completedCount = project.deliverables.filter((d) => d.is_completed).length;

  const confirmedList = project.deliverables.filter(isApprovedState);
  const proposedList = project.deliverables.filter((d) => !isApprovedState(d));
  const total = project.deliverables.length;

  const handleToggleCompleted = async (d: Deliverable) => {
    if (mutatingIds[d.id]) return;

    const prevDeliverables = project.deliverables;
    const nextCompleted = !d.is_completed;
    setError("");
    setFeedback("");
    setMutatingIds((prev) => ({ ...prev, [d.id]: true }));

    // Optimistic update on ONLY this deliverable's completion state (never marks verified automatically)
    setProject((prev) =>
      prev
        ? {
            ...prev,
            deliverables: prev.deliverables.map((item) =>
              item.id === d.id ? { ...item, is_completed: nextCompleted } : item
            ),
          }
        : prev
    );

    try {
      const updated = await api.updateDeliverable(project.id, d.id, {
        is_completed: nextCompleted,
      });
      setProject((prev) =>
        prev
          ? {
              ...prev,
              deliverables: prev.deliverables.map((item) =>
                item.id === d.id ? updated : item
              ),
            }
          : prev
      );
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
      setFeedback(
        nextCompleted
          ? `Marked "${updated.title}" completed (approval history preserved; separate verification remains optional).`
          : `Marked "${updated.title}" incomplete.`
      );
    } catch (err) {
      // Roll back optimistic change on API failure
      setProject((prev) => (prev ? { ...prev, deliverables: prevDeliverables } : prev));
      setError(
        err instanceof Error
          ? `${err.message} Previous completion state restored.`
          : "Failed to update deliverable completion. Previous state restored."
      );
    } finally {
      setMutatingIds((prev) => {
        const next = { ...prev };
        delete next[d.id];
        return next;
      });
    }
  };

  const handleApprovalAction = async (
    d: Deliverable,
    nextState: DeliverableApprovalOption
  ) => {
    if (mutatingIds[d.id]) return;

    const prevDeliverables = project.deliverables;
    const nextConfirmed = ["approved", "implemented", "verified"].includes(nextState);
    setError("");
    setFeedback("");
    setMutatingIds((prev) => ({ ...prev, [d.id]: true }));

    // Optimistic update on ONLY this deliverable (never alters is_completed or other deliverables)
    setProject((prev) =>
      prev
        ? {
            ...prev,
            deliverables: prev.deliverables.map((item) =>
              item.id === d.id
                ? { ...item, approval_status: nextState, is_confirmed: nextConfirmed }
                : item
            ),
          }
        : prev
    );

    try {
      const updated = await api.approveDeliverableStatus(
        project.id,
        d.id,
        nextState,
        `Status changed to ${nextState} in Deliverables Review.`
      );
      setProject((prev) =>
        prev
          ? {
              ...prev,
              deliverables: prev.deliverables.map((item) =>
                item.id === d.id ? updated : item
              ),
            }
          : prev
      );
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
      setFeedback(
        nextState === "approved"
          ? `Confirmed "${updated.title}" in PostgreSQL (audit history recorded).`
          : nextState === "verified"
          ? `Verified deliverable "${updated.title}" (audit history recorded).`
          : `Updated "${updated.title}" to ${nextState.toUpperCase()}.`
      );
    } catch (err) {
      // Roll back optimistic change on API failure
      setProject((prev) => (prev ? { ...prev, deliverables: prevDeliverables } : prev));
      setError(
        err instanceof Error
          ? `${err.message} Previous approval state restored.`
          : "Failed to update deliverable approval state. Previous state restored."
      );
    } finally {
      setMutatingIds((prev) => {
        const next = { ...prev };
        delete next[d.id];
        return next;
      });
    }
  };

  const startEdit = (d: Deliverable) => {
    setEditingId(d.id);
    setEditForm({
      title: d.title,
      phase: d.phase,
      due_label: d.due_label,
      acceptance_criteria: d.acceptance_criteria,
      dependencies: d.dependencies || "",
    });
  };

  const saveEdit = async (d: Deliverable) => {
    if (saving || mutatingIds[d.id]) return;
    setSaving(true);
    setError("");
    setMutatingIds((prev) => ({ ...prev, [d.id]: true }));
    try {
      const updated = await api.updateDeliverable(project.id, d.id, editForm);
      setProject((prev) =>
        prev
          ? {
              ...prev,
              deliverables: prev.deliverables.map((item) =>
                item.id === d.id ? updated : item
              ),
            }
          : prev
      );
      setEditingId(null);
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
      setFeedback(`Updated deliverable "${updated.title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save deliverable changes.");
    } finally {
      setSaving(false);
      setMutatingIds((prev) => {
        const next = { ...prev };
        delete next[d.id];
        return next;
      });
    }
  };

  const handleDelete = async (d: Deliverable) => {
    if (mutatingIds[d.id]) return;
    const prevDeliverables = project.deliverables;
    setError("");
    setFeedback("");
    setMutatingIds((prev) => ({ ...prev, [d.id]: true }));
    setProject((prev) =>
      prev ? { ...prev, deliverables: prev.deliverables.filter((item) => item.id !== d.id) } : prev
    );

    try {
      await api.deleteDeliverable(project.id, d.id);
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
      setFeedback(`Removed deliverable "${d.title}".`);
    } catch (err) {
      setProject((prev) => (prev ? { ...prev, deliverables: prevDeliverables } : prev));
      setError(err instanceof Error ? err.message : "Failed to remove deliverable.");
    } finally {
      setMutatingIds((prev) => {
        const next = { ...prev };
        delete next[d.id];
        return next;
      });
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const created = await api.createDeliverable(project.id, {
        title,
        phase,
        priority,
        due_label: dueLabel,
        acceptance_criteria: acceptanceCriteria,
        dependencies,
        is_confirmed: confirmOnCreate,
      });
      setProject((prev) =>
        prev ? { ...prev, deliverables: [...prev.deliverables, created] } : prev
      );
      setTitle("");
      setAcceptanceCriteria("");
      setDependencies("");
      setShowAdd(false);
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
      setFeedback(`Added deliverable "${created.title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add deliverable.");
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmChecklistAndContinue = async (): Promise<boolean> => {
    if (project.deliverables.length === 0) {
      setError("Add or generate at least one deliverable before confirming deliverables.");
      return false;
    }
    if (approvedCount === 0) {
      // Never block Draft Brief — simply navigate to brief without confirming 0-approved scope
      return true;
    }
    const updatedSummary = await api.confirmDeliverablesReview(project.id);
    syncProjectSummary(updatedSummary);
    return true;
  };

  const handleBulkDeliverable = async (
    action: "approve" | "defer" | "mark_completed",
    targetPhase?: string
  ) => {
    if (bulkBusy) return;
    setBulkBusy(true);
    setError("");
    setFeedback("");
    try {
      const res = await api.bulkDeliverableAction(project.id, {
        action,
        phase: targetPhase,
      });
      await loadProject({ silent: true });
      void refreshWorkspace({ silent: true });
      setFeedback(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bulk deliverable update failed.");
    } finally {
      setBulkBusy(false);
    }
  };

  const deliverablesByPhase = Array.from(
    project.deliverables.reduce((map, d) => {
      const key = d.phase || "Core Implementation";
      const list = map.get(key) || [];
      list.push(d);
      map.set(key, list);
      return map;
    }, new Map<string, Deliverable[]>())
  );

  const renderDeliverableCard = (d: Deliverable) => {
    const isEditing = editingId === d.id;
    const isBusy = Boolean(mutatingIds[d.id]);
    const currentStatus = getStatus(d);

    return (
      <div
        key={d.id}
        className="card card-compact"
        style={{
          borderLeft: isApprovedState(d) ? "4px solid var(--success)" : "4px dashed var(--accent)",
          background: d.is_completed ? "var(--bg-subtle)" : "var(--bg-surface)",
          opacity: isBusy ? 0.78 : 1,
          transition: "opacity 0.15s ease",
        }}
      >
        {isEditing ? (
          <div style={{ display: "grid", gap: 10 }}>
            <div className="form-two-col">
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Title</label>
                <input
                  className="input"
                  value={editForm.title}
                  onChange={(e) => setEditForm((p) => ({ ...p, title: e.target.value }))}
                />
              </div>
              <div className="form-two-col">
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Phase</label>
                  <input
                    className="input"
                    value={editForm.phase}
                    onChange={(e) => setEditForm((p) => ({ ...p, phase: e.target.value }))}
                  />
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Target</label>
                  <input
                    className="input"
                    value={editForm.due_label}
                    onChange={(e) => setEditForm((p) => ({ ...p, due_label: e.target.value }))}
                  />
                </div>
              </div>
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Acceptance Criteria</label>
              <input
                className="input"
                value={editForm.acceptance_criteria}
                onChange={(e) =>
                  setEditForm((p) => ({ ...p, acceptance_criteria: e.target.value }))
                }
              />
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Dependencies</label>
              <input
                className="input"
                value={editForm.dependencies}
                onChange={(e) => setEditForm((p) => ({ ...p, dependencies: e.target.value }))}
              />
            </div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={saving}
                onClick={() => setEditingId(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={saving}
                onClick={() => void saveEdit(d)}
              >
                {saving ? "Saving..." : "Save Deliverable"}
              </button>
            </div>
          </div>
        ) : (
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "space-between",
              gap: 14,
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", gap: 12, flex: 1, minWidth: 240 }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  {(technicalView || project.my_role === "developer") && d.code && (
                    <span className="mono" style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text-muted)" }}>
                      {d.code}
                    </span>
                  )}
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
                  <ApprovalStatusBadge status={currentStatus} />
                  {d.is_completed && (
                    <span className="badge badge-neutral">Completed</span>
                  )}
                  <PriorityBadge priority={d.priority} />
                  <span className="badge badge-neutral">{translateSystemText(d.phase)}</span>
                  <span className="mono" style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                    {d.due_label}
                  </span>
                </div>
                {d.description && (
                  <p style={{ margin: "4px 0 0", fontSize: "0.875rem", color: "var(--text-secondary)" }}>
                    {d.description}
                  </p>
                )}
                {(technicalView || project.my_role === "developer") && d.related_requirement_codes && d.related_requirement_codes.length > 0 && (
                  <div style={{ marginTop: 4, fontSize: "0.78rem", color: "var(--text-muted)" }}>
                    <strong>Linked Requirements:</strong>{" "}
                    <span className="mono">{d.related_requirement_codes.join(", ")}</span>
                  </div>
                )}
                {d.acceptance_criteria ? (
                  <div style={{ marginTop: 4, fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                    <strong>How you will know it is done:</strong> {d.acceptance_criteria}
                  </div>
                ) : (
                  <div style={{ marginTop: 4 }}>
                    <span className="badge badge-missing">Needs criteria</span>
                  </div>
                )}
                {(technicalView || project.my_role === "developer") && d.dependencies && (
                  <div style={{ marginTop: 2, fontSize: "0.8rem", color: "var(--text-muted)" }}>
                    <strong>Dependencies:</strong> {d.dependencies}
                  </div>
                )}
                {(technicalView || project.my_role === "developer") && d.estimated_effort && (
                  <div style={{ marginTop: 2, fontSize: "0.78rem", color: "var(--text-muted)" }}>
                    <strong>Effort Basis:</strong> {d.estimated_effort}
                  </div>
                )}
                {(() => {
                  const delivImpacts = (project.impact_flags || []).filter(
                    (f) => f.target_type === "deliverable" && f.target_id === d.id && f.status === "open"
                  );
                  if (delivImpacts.length === 0) return null;
                  return (
                    <div style={{ marginTop: 8, display: "grid", gap: 6 }}>
                      {delivImpacts.map((flag) => (
                        <div
                          key={flag.id}
                          style={{
                            padding: "8px 10px",
                            borderRadius: 8,
                            border: `1px solid ${flag.severity_flag === "review_needed" ? "#B45309" : "var(--border-subtle)"}`,
                            background: "var(--warning-soft)",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 10,
                            flexWrap: "wrap",
                            fontSize: "0.8rem",
                          }}
                        >
                          <div>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, color: "#92400E" }}>
                              <AlertTriangle size={13} />
                              <span>
                                {flag.severity_flag === "review_needed" ? "Review needed" : "Possibly affected"}
                                {flag.trigger_code ? ` · Triggered by ${flag.trigger_code}` : ""}
                              </span>
                            </div>
                            <div style={{ color: "var(--text-secondary)", marginTop: 2 }}>
                              {flag.path_explanation}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={isBusy}
                            onClick={async () => {
                              setMutatingIds((prev) => ({ ...prev, [d.id]: true }));
                              try {
                                await api.resolveImpactFlag(project.id, flag.id, "resolved");
                                await loadProject({ silent: true });
                                setFeedback(`Marked impact review complete for "${d.title}".`);
                              } catch (err) {
                                setError(err instanceof Error ? err.message : "Failed to mark impact reviewed.");
                              } finally {
                                setMutatingIds((prev) => {
                                  const next = { ...prev };
                                  delete next[d.id];
                                  return next;
                                });
                              }
                            }}
                          >
                            Mark Reviewed
                          </button>
                        </div>
                      ))}
                    </div>
                  );
                })()}
                {expandedHistoryId === d.id && (
                  <div
                    style={{
                      marginTop: 8,
                      padding: "8px 10px",
                      borderRadius: 6,
                      background: "var(--bg-page)",
                      border: "1px solid var(--border-subtle)",
                      fontSize: "0.76rem",
                    }}
                  >
                    <strong>Approval History:</strong>
                    {d.approval_history && d.approval_history.length > 0 ? (
                      <ul style={{ margin: "4px 0 0", paddingLeft: 16 }}>
                        {d.approval_history.map((ev, i) => (
                          <li key={i}>
                            <span className="mono">
                              {ev.previous_status} → {ev.new_status}
                            </span>{" "}
                            by <strong>{ev.actor}</strong> (
                            {new Date(ev.timestamp).toLocaleString()})
                            {ev.notes ? ` — ${ev.notes}` : ""}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div style={{ color: "var(--text-muted)", marginTop: 2 }}>
                        No state transitions recorded yet (awaiting client decision).
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              {isApprovedState(d) && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={isBusy}
                  onClick={() => void handleToggleCompleted(d)}
                >
                  {d.is_completed ? "Mark Incomplete" : "Mark Done"}
                </button>
              )}
              {currentStatus === "proposed" && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={isBusy}
                  onClick={() => void handleApprovalAction(d, "approved")}
                >
                  Confirm Deliverable
                </button>
              )}
              {d.is_completed && currentStatus !== "verified" && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={isBusy}
                  onClick={() => void handleApprovalAction(d, "verified")}
                  title="Separately verify completed deliverable"
                >
                  <ShieldCheck size={14} />
                  <span>Mark Verified</span>
                </button>
              )}
              <select
                aria-label={`Approval state for ${d.title}`}
                className="select"
                disabled={isBusy}
                style={{ width: "auto", padding: "5px 10px", fontSize: "0.8rem" }}
                value={currentStatus}
                onChange={(e) =>
                  void handleApprovalAction(
                    d,
                    e.target.value as DeliverableApprovalOption
                  )
                }
              >
                <option value="proposed">Proposed (Unapproved)</option>
                <option value="approved">Approved</option>
                <option value="deferred">Deferred</option>
                <option value="rejected">Rejected</option>
                <option value="implemented">Implemented</option>
                <option value="verified">Verified</option>
              </select>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={isBusy}
                onClick={() => setExpandedHistoryId((prev) => (prev === d.id ? null : d.id))}
                title="View approval history"
                aria-label={`History for ${d.title}`}
              >
                <History size={14} />
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={isBusy}
                onClick={() => startEdit(d)}
                aria-label={`Edit ${d.title}`}
              >
                <Edit3 size={14} />
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={isBusy}
                onClick={() => void handleDelete(d)}
                aria-label={`Delete ${d.title}`}
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t("delivPageTitle")}</h1>
          <p className="page-subtitle">
            {project.title} — {approvedCount} approved · {proposedCount} proposed ·{" "}
            {completedCount}/{total} completed · {verifiedCount} verified
          </p>
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setShowAdd((prev) => !prev)}
        >
          <Plus size={15} />
          <span>Add Deliverable</span>
        </button>
      </div>

      <GuidedWorkflow
        currentStage={5}
        project={project}
        continueDisabled={total === 0}
        continueDisabledReason={
          total === 0 ? "Add at least one deliverable first." : undefined
        }
        continueLabel={approvedCount > 0 ? "Confirm Scope & Continue to Brief" : "Continue to Draft Brief"}
        onContinue={handleConfirmChecklistAndContinue}
        customNeedsReview={
          approvedCount === 0
            ? "0 deliverables approved yet (Proposed/Completed items are NOT confirmed scope). Approve at least one or continue to Draft Brief."
            : `${approvedCount} deliverable(s) explicitly approved; ${proposedCount} proposed.`
        }
      />

      {total > 0 && (
        <div
          className="card card-compact"
          style={{
            marginBottom: 14,
            display: "flex",
            flexWrap: "wrap",
            gap: 8,
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className={`btn btn-sm ${groupByPhase ? "btn-primary" : "btn-secondary"}`}
              onClick={() => setGroupByPhase(true)}
            >
              Group by Module / Phase ({deliverablesByPhase.length})
            </button>
            <button
              type="button"
              className={`btn btn-sm ${!groupByPhase ? "btn-primary" : "btn-secondary"}`}
              onClick={() => setGroupByPhase(false)}
            >
              Approved vs Proposed View
            </button>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {proposedCount > 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={bulkBusy}
                onClick={() => void handleBulkDeliverable("approve")}
              >
                Approve All ({total})
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={bulkBusy}
              onClick={() => void handleBulkDeliverable("defer")}
            >
              Defer All Proposed
            </button>
          </div>
        </div>
      )}

      {/* Dynamic Status Counters */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(135px, 1fr))",
          gap: 10,
          marginBottom: 16,
        }}
      >
        <div className="card card-compact" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: "0.8rem", fontWeight: 600 }}>{t("delivProposed")}</span>
          <span className="mono badge badge-missing">{proposedCount}</span>
        </div>
        <div className="card card-compact" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: "0.8rem", fontWeight: 600 }}>{t("delivApproved")}</span>
          <span className="mono badge badge-confirmed">{approvedCount}</span>
        </div>
        <div className="card card-compact" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: "0.8rem", fontWeight: 600 }}>{t("delivDeferred")}</span>
          <span className="mono badge badge-unresolved">{deferredCount}</span>
        </div>
        <div className="card card-compact" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: "0.8rem", fontWeight: 600 }}>{t("delivRejected")}</span>
          <span className="mono badge badge-conflicting">{rejectedCount}</span>
        </div>
        <div className="card card-compact" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: "0.8rem", fontWeight: 600 }}>{t("delivCompleted")}</span>
          <span className="mono badge badge-neutral">{completedCount}</span>
        </div>
        <div className="card card-compact" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: "0.8rem", fontWeight: 600 }}>{t("delivVerified")}</span>
          <span className="mono badge badge-confirmed">{verifiedCount}</span>
        </div>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      {feedback && (
        <div className="alert alert-success" role="status">
          {feedback}
        </div>
      )}

      {project.deliverables_confirmed && (
        <div className="alert alert-success" style={{ alignItems: "center" }}>
          <CheckCircle2 size={17} />
          <span>Deliverables checklist review confirmed for this project.</span>
        </div>
      )}

      {showAdd && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h2 className="card-title" style={{ marginBottom: 12 }}>
            Add Deliverable Milestone
          </h2>
          <form onSubmit={handleAdd}>
            <div className="form-two-col">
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
              <div className="form-two-col">
                <div className="field">
                  <label htmlFor="del-phase">Phase</label>
                  <select
                    id="del-phase"
                    className="select"
                    value={phase}
                    onChange={(e) => setPhase(e.target.value)}
                  >
                    <option value="Discovery & Architecture">Discovery & Architecture</option>
                    <option value="Core Functional Delivery">Core Functional Delivery</option>
                    <option value="Core Implementation">Core Implementation</option>
                    <option value="Security & Access Control">Security & Access Control</option>
                    <option value="Verification & Launch">Verification & Launch</option>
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
              </div>
            </div>
            <div className="form-two-col">
              <div className="field">
                <label htmlFor="del-ac">How you will know it is done (Given / When / Then)</label>
                <input
                  id="del-ac"
                  className="input"
                  placeholder="Given [context], When [action], Then [measurable result]..."
                  value={acceptanceCriteria}
                  onChange={(e) => setAcceptanceCriteria(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="del-deps">Dependencies (Optional)</label>
                <input
                  id="del-deps"
                  className="input"
                  placeholder="e.g. Event Management module, Stripe credentials"
                  value={dependencies}
                  onChange={(e) => setDependencies(e.target.value)}
                />
              </div>
            </div>
            <div className="form-two-col" style={{ alignItems: "center" }}>
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="del-due">Target Schedule Label</label>
                <input
                  id="del-due"
                  className="input"
                  value={dueLabel}
                  onChange={(e) => setDueLabel(e.target.value)}
                />
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.875rem" }}>
                <input
                  type="checkbox"
                  checked={confirmOnCreate}
                  onChange={(e) => setConfirmOnCreate(e.target.checked)}
                />
                <span>Approve Deliverable immediately on creation</span>
              </label>
            </div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 14 }}>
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

      {total === 0 ? (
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
      ) : groupByPhase ? (
        <div style={{ display: "grid", gap: 20 }}>
          {deliverablesByPhase.map(([phaseName, items]) => {
            const phaseApproved = items.filter(isApprovedState).length;
            return (
              <div key={phaseName} style={{ display: "grid", gap: 10 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 8,
                    paddingBottom: 6,
                    borderBottom: "1px solid var(--border-subtle)",
                  }}
                >
                  <div>
                    <h2 style={{ fontSize: "1rem", fontWeight: 700, margin: 0 }}>
                      {phaseName} ({items.length})
                    </h2>
                    <div style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                      {phaseApproved} approved · {items.length - phaseApproved} awaiting decision / deferred
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={bulkBusy}
                      onClick={() => void handleBulkDeliverable("approve", phaseName)}
                    >
                      Approve Group
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={bulkBusy}
                      onClick={() => void handleBulkDeliverable("defer", phaseName)}
                    >
                      Defer Group
                    </button>
                  </div>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {items.map(renderDeliverableCard)}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div style={{ display: "grid", gap: 22 }}>
          <div>
            <h2 style={{ fontSize: "1.02rem", fontWeight: 700, marginBottom: 10 }}>
              Approved Deliverables ({confirmedList.length})
            </h2>
            {confirmedList.length === 0 ? (
              <div className="card card-compact" style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>
                No deliverables explicitly approved yet. Use <strong>Confirm Deliverable</strong> on
                proposed items below to approve them into committed scope.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {confirmedList.map(renderDeliverableCard)}
              </div>
            )}
          </div>

          <div>
            <h2 style={{ fontSize: "1.02rem", fontWeight: 700, marginBottom: 10 }}>
              Proposed, Deferred &amp; Rejected Deliverables ({proposedList.length})
            </h2>
            {proposedList.length === 0 ? (
              <div className="card card-compact" style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>
                All deliverables have been reviewed and approved.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {proposedList.map(renderDeliverableCard)}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Requirement-to-Deliverable Traceability & Proposed Acceptance Criteria */}
      {(project.traceability_matrix || []).length > 0 && (
        <section className="card" style={{ marginTop: 22 }}>
          <div style={{ marginBottom: 12 }}>
            <h2 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 700 }}>
              Requirement-to-Deliverable Traceability &amp; Acceptance Criteria
            </h2>
            <p style={{ margin: "4px 0 0", fontSize: "0.84rem", color: "var(--text-secondary)" }}>
              Every important requirement maps to its deliverable and testable acceptance criteria. Vague items receive proposed measurable criteria (never confirmed automatically).
            </p>
          </div>
          <div style={{ display: "grid", gap: 10 }}>
            {(project.traceability_matrix || []).map((row) => (
              <div
                key={row.requirement_id}
                className="card card-compact"
                style={{
                  background: "var(--bg-page)",
                  borderLeft: `4px solid ${row.criteria_status === "confirmed" ? "var(--accent)" : "var(--warning)"}`,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
                  <div style={{ flex: 1, minWidth: 230 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
                      {technicalView && (
                        <span className="mono" style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--accent)" }}>
                          {row.requirement_code}
                        </span>
                      )}
                      <strong>{row.requirement_title}</strong>
                      <span className={`badge ${row.criteria_status === "confirmed" ? "badge-confirmed" : "badge-ambiguous"}`}>
                        {row.criteria_status === "confirmed"
                          ? "Confirmed Criteria"
                          : row.criteria_status === "attached_pending_approval"
                          ? "Mapped (Pending Deliverable Approval)"
                          : "Proposed Criteria (Needs Confirmation)"}
                      </span>
                      {row.is_vague_spec && (
                        <span className="badge badge-neutral">Specifics Proposed</span>
                      )}
                    </div>
                    <div style={{ fontSize: "0.83rem", color: "var(--text-secondary)" }}>
                      <strong>Deliverable:</strong>{" "}
                      {row.deliverable_titles.length > 0
                        ? row.deliverable_titles.join(", ")
                        : "Not mapped yet — add deliverable below"}
                    </div>
                    <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)", marginTop: 3 }}>
                      <strong>Acceptance Criteria:</strong> {row.acceptance_criteria}
                    </div>
                  </div>
                  {!row.is_mapped && (project.my_role || "owner") === "owner" && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={saving}
                      onClick={async () => {
                        setSaving(true);
                        setError("");
                        try {
                          await api.createDeliverable(project.id, {
                            title: `Deliver ${row.requirement_title}`,
                            description: `Direct implementation deliverable mapped to ${row.requirement_code}.`,
                            phase: "Core Implementation",
                            priority: "high",
                            acceptance_criteria: (row.proposed_criteria || []).join(" "),
                            related_requirement_codes: [row.requirement_code],
                            is_confirmed: true,
                          });
                          await loadProject({ silent: true });
                          setFeedback(`Mapped deliverable with confirmed acceptance criteria for ${row.requirement_title}.`);
                        } catch (err) {
                          setError(err instanceof Error ? err.message : "Failed to map deliverable.");
                        } finally {
                          setSaving(false);
                        }
                      }}
                    >
                      <CheckCircle2 size={13} />
                      <span>Confirm Criteria &amp; Add Deliverable</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div
        className="card card-compact"
        style={{
          marginTop: 22,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 10,
        }}
      >
        <Link to={`/app/projects/${project.id}/clarifications`} className="btn btn-secondary">
          <ArrowLeft size={15} />
          <span>{t("wfBack")}: {t("step4Short")}</span>
        </Link>
        <Link to={`/app/projects/${project.id}/brief`} className="btn btn-primary">
          <span>{t("wfContinue")}: {t("step6Short")}</span>
          <ArrowRight size={15} />
        </Link>
      </div>
    </div>
  );
}
