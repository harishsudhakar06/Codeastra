import { Copy, FileDown, FileEdit, RefreshCw, Save } from "lucide-react";
import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { CertaintyMeter } from "../../components/CertaintyMeter";
import { EmptyState } from "../../components/EmptyState";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { ProjectBrief, ProjectDetail } from "../../types";

const BRIEF_FIELDS: Array<{ key: keyof ProjectBrief; label: string; rows: number }> = [
  { key: "executive_summary", label: "1. Executive Summary", rows: 3 },
  { key: "project_context", label: "2. Project Context & Domain Signals", rows: 4 },
  { key: "confirmed_scope", label: "3. Confirmed & Client-Selected Scope", rows: 5 },
  { key: "open_questions_summary", label: "4. Open Clarification Questions", rows: 4 },
  { key: "risks_and_conflicts", label: "5. Risks, Conflicts & System Suggestions (Not Confirmed)", rows: 5 },
  { key: "deliverables_summary", label: "6. Deliverables Overview", rows: 4 },
  { key: "timeline_and_budget", label: "7. Timeline & Budget Guardrails", rows: 3 },
  { key: "next_steps", label: "8. Recommended Next Steps", rows: 3 },
];

export function EditableProjectBriefPage() {
  const { projectId: routeId } = useParams();
  const { activeProjectId, projects } = useProjectWorkspace();
  const projectId = routeId || activeProjectId || projects[0]?.id || "";

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const populateForm = (brief: ProjectBrief | null) => {
    if (!brief) return;
    setForm({
      executive_summary: brief.executive_summary,
      project_context: brief.project_context,
      confirmed_scope: brief.confirmed_scope,
      open_questions_summary: brief.open_questions_summary,
      risks_and_conflicts: brief.risks_and_conflicts,
      deliverables_summary: brief.deliverables_summary,
      timeline_and_budget: brief.timeline_and_budget,
      next_steps: brief.next_steps,
    });
  };

  useEffect(() => {
    if (!projectId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    api
      .getProjectDetail(projectId)
      .then((res) => {
        setProject(res);
        populateForm(res.brief);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Failed to load project brief.");
      })
      .finally(() => setLoading(false));
  }, [projectId]);

  if (!projectId) {
    return (
      <EmptyState
        icon={FileEdit}
        title="No project selected"
        description="Create a project and run scoping analysis to generate an editable brief."
        action={
          <Link to="/app/projects/new" className="btn btn-primary">
            Create Project
          </Link>
        }
      />
    );
  }

  if (loading) return <div className="card">Loading project brief...</div>;
  if (error && !project) return <div className="alert alert-error">{error}</div>;
  if (!project) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMessage("");
    setSaving(true);
    try {
      const updatedBrief = await api.updateBrief(project.id, form);
      setProject((prev) => (prev ? { ...prev, brief: updatedBrief } : prev));
      setMessage(`Project Brief saved (v${updatedBrief.version}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save brief.");
    } finally {
      setSaving(false);
    }
  };

  const handleSync = async () => {
    setError("");
    setMessage("");
    setSyncing(true);
    try {
      const synced = await api.syncBrief(project.id);
      setProject((prev) => (prev ? { ...prev, brief: synced } : prev));
      populateForm(synced);
      setMessage(`Synchronized brief with latest requirements & clarifications (v${synced.version}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to sync brief.");
    } finally {
      setSyncing(false);
    }
  };

  const handleCopy = async () => {
    const markdown = [
      `# ${project.title} — ClarityFlow Project Brief`,
      `Domain: ${project.domain} | Certainty Score: ${project.certainty_score}%`,
      "",
      ...BRIEF_FIELDS.map((f) => `## ${f.label}\n${form[f.key] || ""}\n`),
    ].join("\n");

    try {
      await navigator.clipboard.writeText(markdown);
      setMessage("Structured Project Brief copied to clipboard.");
    } catch {
      setError("Clipboard access denied by browser.");
    }
  };

  const handlePdfExport = async () => {
    setError("");
    setExporting(true);
    try {
      const safeName = project.title.replace(/[^a-zA-Z0-9_-]+/g, "_") || "ClarityFlow";
      await api.downloadBriefPdf(project.id, `${safeName}_Brief.pdf`);
      setMessage("PDF Project Brief exported and downloaded.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to export PDF.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Editable Project Brief</h1>
          <p className="page-subtitle">
            {project.title} · Brief v{project.brief?.version ?? 1} · Last updated{" "}
            {project.brief ? new Date(project.brief.updated_at).toLocaleString() : "N/A"}
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleSync} disabled={syncing}>
            <RefreshCw size={14} />
            <span>{syncing ? "Syncing..." : "Sync from Requirements"}</span>
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopy}>
            <Copy size={14} />
            <span>Copy Brief</span>
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handlePdfExport} disabled={exporting}>
            <FileDown size={14} />
            <span>{exporting ? "Generating PDF..." : "Export PDF"}</span>
          </button>
        </div>
      </div>

      <div className="card card-compact" style={{ marginBottom: 20 }}>
        <CertaintyMeter score={project.certainty_score} />
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {message && <div className="alert alert-success">{message}</div>}

      <form onSubmit={handleSave} className="card">
        {BRIEF_FIELDS.map((field) => (
          <div key={field.key} className="field">
            <label htmlFor={`brief-${field.key}`}>{field.label}</label>
            <textarea
              id={`brief-${field.key}`}
              className="textarea"
              rows={field.rows}
              value={form[field.key] || ""}
              onChange={(e) => setForm((prev) => ({ ...prev, [field.key]: e.target.value }))}
            />
          </div>
        ))}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <button type="button" className="btn btn-secondary" onClick={handlePdfExport} disabled={exporting}>
            <FileDown size={15} />
            <span>Download PDF</span>
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Save size={15} />
            <span>{saving ? "Saving Brief..." : "Save Changes"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
