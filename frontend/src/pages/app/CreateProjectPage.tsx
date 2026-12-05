import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import { useProjectWorkspace } from "../../context/ProjectContext";

const DOMAIN_OPTIONS = [
  "Auto-detect",
  "Healthcare & Clinical Systems",
  "FinTech & Payments",
  "E-Commerce & Marketplace",
  "AI & Data Analytics Platform",
  "B2B SaaS & Enterprise Workflow",
  "General Web & Software Platform",
];

export function CreateProjectPage() {
  const { user } = useAuth();
  const { refreshWorkspace, setActiveProjectId } = useProjectWorkspace();
  const navigate = useNavigate();

  const [title, setTitle] = useState("");
  const [clientName, setClientName] = useState(user?.organization || "");
  const [domain, setDomain] = useState("Auto-detect");
  const [summary, setSummary] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const created = await api.createProject({
        title,
        client_name: clientName,
        domain,
        summary,
      });
      setActiveProjectId(created.id);
      await refreshWorkspace();
      navigate(`/app/projects/${created.id}/request`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create project.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ maxWidth: 720 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Create New Project</h1>
          <p className="page-subtitle">
            Initialize a scoping workspace, then submit your unstructured project request for NLP
            analysis.
          </p>
        </div>
      </div>

      <div className="card">
        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="proj-title">Project Title</label>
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

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            <div className="field">
              <label htmlFor="proj-client">Client / Organization Name</label>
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
              {submitting ? "Creating..." : "Create & Continue to Request Input"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
