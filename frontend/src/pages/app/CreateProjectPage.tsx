import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { GuidedWorkflow } from "../../components/GuidedWorkflow";
import { useAuth } from "../../context/AuthContext";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { ProjectSummary } from "../../types";

const DOMAIN_OPTIONS = [
  "Auto-detect",
  "Retail & Bookstore E-Commerce",
  "Education & Learning Management",
  "Manufacturing & Operations Monitoring",
  "Creative & Design Services",
  "Education Technology (EdTech) / College Event Management",
  "Event Management Systems",
  "Healthcare & Clinical Systems",
  "FinTech & Payments",
  "E-Commerce & Marketplace",
  "AI & Data Analytics Platform",
  "B2B SaaS & Enterprise Workflow",
  "General Web & Software Platform",
];

export function CreateProjectPage() {
  const { projectId } = useParams();
  const { user } = useAuth();
  const { projects, refreshWorkspace, setActiveProjectId } = useProjectWorkspace();
  const navigate = useNavigate();

  const existingProject: ProjectSummary | null = projectId
    ? projects.find((p) => p.id === projectId) || null
    : null;

  const [title, setTitle] = useState("");
  const [clientName, setClientName] = useState(user?.organization || "");
  const [domain, setDomain] = useState("Auto-detect");
  const [summary, setSummary] = useState("");
  const [loadingExisting, setLoadingExisting] = useState(Boolean(projectId));
  const [loadedProject, setLoadedProject] = useState<ProjectSummary | null>(existingProject);
  const [error, setError] = useState("");
  const [savedNotice, setSavedNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!projectId) {
      setLoadedProject(null);
      setTitle("");
      setClientName(user?.organization || "");
      setDomain("Auto-detect");
      setSummary("");
      setLoadingExisting(false);
      return;
    }

    let active = true;
    setLoadingExisting(true);
    api
      .getProjectDetail(projectId)
      .then((res) => {
        if (!active) return;
        setLoadedProject(res);
        setTitle(res.title);
        setClientName(res.client_name);
        setDomain(res.domain || "Auto-detect");
        setSummary(res.summary);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load project.");
      })
      .finally(() => {
        if (active) setLoadingExisting(false);
      });
    return () => {
      active = false;
    };
  }, [projectId, user?.organization]);

  const saveAndContinue = async (): Promise<boolean> => {
    setError("");
    setSavedNotice("");
    if (title.trim().length < 3) {
      setError("Project title must be at least 3 characters.");
      return false;
    }
    setSubmitting(true);
    try {
      if (loadedProject) {
        const updated = await api.updateProject(loadedProject.id, {
          title: title.trim(),
          client_name: clientName.trim(),
          domain,
          summary: summary.trim(),
        });
        setLoadedProject(updated);
        await refreshWorkspace();
        setSavedNotice("Project details updated.");
        return true;
      }

      const created = await api.createProject({
        title: title.trim(),
        client_name: clientName.trim(),
        domain,
        summary: summary.trim(),
      });
      setActiveProjectId(created.id);
      await refreshWorkspace();
      navigate(`/app/projects/${created.id}/request`);
      return false;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save project.");
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await saveAndContinue();
    if (ok && loadedProject) {
      await api.updateWorkflowStage(loadedProject.id, 2);
      await refreshWorkspace();
      navigate(`/app/projects/${loadedProject.id}/request`);
    }
  };

  return (
    <div style={{ maxWidth: 960 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">
            {loadedProject ? "Project Setup & Context" : "Create New Project"}
          </h1>
          <p className="page-subtitle">
            {loadedProject
              ? `Editing Stage 1 details for "${loadedProject.title}".`
              : "Initialize a scoping workspace, then submit your unstructured project request for NLP analysis."}
          </p>
        </div>
      </div>

      <GuidedWorkflow
        currentStage={1}
        project={loadedProject}
        continueDisabled={title.trim().length < 3 || loadingExisting}
        continueDisabledReason={
          title.trim().length < 3 ? "Enter a project title (min 3 chars) to continue." : undefined
        }
        continueLabel={
          loadedProject
            ? "Save & Continue to Stage 2: Client Request"
            : "Create & Continue to Stage 2: Client Request"
        }
        onContinue={saveAndContinue}
      />

      <div className="card">
        {error && <div className="alert alert-error">{error}</div>}
        {savedNotice && <div className="alert alert-success">{savedNotice}</div>}

        {loadingExisting ? (
          <p style={{ margin: 0, color: "var(--text-muted)" }}>Loading project details...</p>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="proj-title">
                Project Title <span style={{ color: "var(--danger)" }}>*</span>
              </label>
              <input
                id="proj-title"
                className="input"
                type="text"
                required
                minLength={3}
                placeholder="e.g. Regional Logistics & Fleet Dispatch Portal"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="form-two-col">
              <div className="field">
                <label htmlFor="proj-client">Client or Organization Name</label>
                <input
                  id="proj-client"
                  className="input"
                  type="text"
                  placeholder="e.g. Meridian Freight Co."
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="proj-domain">Domain Profile</label>
                <select
                  id="proj-domain"
                  className="select"
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                >
                  {DOMAIN_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="field">
              <label htmlFor="proj-summary">High-Level Goal (Optional)</label>
              <textarea
                id="proj-summary"
                className="textarea"
                rows={3}
                placeholder="Briefly describe the business objective before submitting detailed request notes..."
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
              />
            </div>

            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => navigate(-1)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting
                  ? "Saving..."
                  : loadedProject
                  ? "Save & Continue to Client Request"
                  : "Create & Continue to Client Request"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
