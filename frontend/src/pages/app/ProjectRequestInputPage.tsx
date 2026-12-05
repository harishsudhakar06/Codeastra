import { ArrowRight, FileText, Sparkles } from "lucide-react";
import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { EmptyState } from "../../components/EmptyState";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { AnalysisRunResponse, ProjectDetail } from "../../types";

const SAMPLE_MESSY_REQUEST = `We need a B2B SaaS procurement and invoice approval portal for our finance teams.
Vendors must upload invoices and track payout status in real time.
Managers need a role-based admin dashboard to approve invoices above $5,000.
Make the application fast, modern, scalable, and user-friendly.
External vendors should submit invoices with no login required, even though they need role-based vendor dashboards.
We also want native iOS and Android apps alongside our web-only portal within 2 weeks on a very low budget.`;

export function ProjectRequestInputPage() {
  const { projectId: routeId } = useParams();
  const { activeProjectId, projects, refreshWorkspace } = useProjectWorkspace();
  const navigate = useNavigate();

  const projectId = routeId || activeProjectId || projects[0]?.id || "";

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [rawText, setRawText] = useState("");
  const [stakeholderNotes, setStakeholderNotes] = useState("");
  const [targetTimeline, setTargetTimeline] = useState("");
  const [budgetRange, setBudgetRange] = useState("");
  const [replaceExisting, setReplaceExisting] = useState(false);

  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<AnalysisRunResponse | null>(null);

  useEffect(() => {
    if (!projectId) return;
    let active = true;
    setLoading(true);
    api
      .getProjectDetail(projectId)
      .then((res) => {
        if (!active) return;
        setProject(res);
        if (res.requests.length > 0 && !rawText) {
          setRawText(res.requests[0].raw_text);
          setStakeholderNotes(res.requests[0].stakeholder_notes);
          setTargetTimeline(res.requests[0].target_timeline);
          setBudgetRange(res.requests[0].budget_range);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load project.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [projectId]);

  if (!projectId) {
    return (
      <EmptyState
        icon={FileText}
        title="No project selected"
        description="Create a project first so ClarityFlow can attach your request analysis and clarification questions."
        action={
          <Link to="/app/projects/new" className="btn btn-primary">
            Create Project
          </Link>
        }
      />
    );
  }

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setResult(null);
    setAnalyzing(true);
    try {
      const res = await api.submitProjectRequest(projectId, {
        raw_text: rawText,
        stakeholder_notes: stakeholderNotes,
        target_timeline: targetTimeline,
        budget_range: budgetRange,
        replace_existing: replaceExisting,
      });
      setResult(res);
      await refreshWorkspace();
      const updated = await api.getProjectDetail(projectId);
      setProject(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed.");
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Project Request Input</h1>
          <p className="page-subtitle">
            {project ? `Project: ${project.title} (${project.domain})` : "Submit raw project requirements"}
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => {
            setRawText(SAMPLE_MESSY_REQUEST);
            setStakeholderNotes("Currently managed over email threads and Excel sheets.");
            setTargetTimeline("2 weeks (negotiable)");
            setBudgetRange("Limited MVP budget");
          }}
        >
          <Sparkles size={15} />
          <span>Load Sample Ambiguous Request</span>
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {result && (
        <div className="alert alert-success" style={{ flexDirection: "column", gap: 10 }}>
          <div style={{ fontWeight: 700 }}>
            Analysis Complete ({result.nlp_pipeline_mode}) — Detected Domain:{" "}
            {result.project.domain} | Certainty: {result.certainty_score}%
          </div>
          <div style={{ fontSize: "0.875rem" }}>
            Extracted {result.extracted_count} items: {result.confirmed_count} confirmed,{" "}
            {result.ambiguous_count} ambiguous, {result.conflicting_count} conflicting,{" "}
            {result.missing_count} missing, and {result.suggested_count} system suggestions.
            Generated {result.questions_generated} clarification questions and{" "}
            {result.deliverables_generated} deliverables.
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => navigate(`/app/projects/${projectId}/analysis`)}
            >
              <span>Inspect Requirement Analysis</span>
              <ArrowRight size={14} />
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => navigate(`/app/projects/${projectId}/clarifications`)}
            >
              Answer Clarification Questions ({result.questions_generated})
            </button>
          </div>
        </div>
      )}

      <div className="two-col-grid">
        <div className="card">
          <form onSubmit={handleAnalyze}>
            <div className="field">
              <label htmlFor="req-raw">Raw Client Project Request</label>
              <textarea
                id="req-raw"
                className="textarea"
                rows={10}
                required
                minLength={15}
                placeholder="Paste emails, meeting notes, RFP bullets, or rough product ideas..."
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
              />
              <span className="field-hint">
                ClarityFlow splits clauses, detects domain context, flags vague phrases and
                contradictions, and separates suggestions from confirmed facts.
              </span>
            </div>

            <div className="field">
              <label htmlFor="req-notes">Additional Stakeholder Notes (Optional)</label>
              <textarea
                id="req-notes"
                className="textarea"
                rows={3}
                placeholder="Legacy constraints, team preferences, compliance remarks..."
                value={stakeholderNotes}
                onChange={(e) => setStakeholderNotes(e.target.value)}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div className="field">
                <label htmlFor="req-timeline">Target Timeline</label>
                <input
                  id="req-timeline"
                  className="input"
                  type="text"
                  placeholder="e.g. 8–10 weeks"
                  value={targetTimeline}
                  onChange={(e) => setTargetTimeline(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="req-budget">Budget Guardrail</label>
                <input
                  id="req-budget"
                  className="input"
                  type="text"
                  placeholder="e.g. $40,000 - $60,000"
                  value={budgetRange}
                  onChange={(e) => setBudgetRange(e.target.value)}
                />
              </div>
            </div>

            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: "0.875rem",
                marginBottom: 18,
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={replaceExisting}
                onChange={(e) => setReplaceExisting(e.target.checked)}
              />
              <span>Replace previous unconfirmed items & pending questions before re-analyzing</span>
            </label>

            <button type="submit" className="btn btn-primary" disabled={analyzing || loading}>
              {analyzing ? "Running Requirements Intelligence..." : "Run Requirements Intelligence"}
            </button>
          </form>
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Submission History ({project?.requests.length ?? 0})</h2>
          </div>
          {!project || project.requests.length === 0 ? (
            <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--text-muted)" }}>
              No requests submitted for this project yet.
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {project.requests.map((reqDoc) => (
                <div
                  key={reqDoc.id}
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    background: "var(--bg-page)",
                    border: "1px solid var(--border-subtle)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: "0.8rem",
                      fontWeight: 700,
                      marginBottom: 4,
                    }}
                  >
                    <span className="mono">Version {reqDoc.version}</span>
                    <span style={{ color: "var(--text-muted)" }}>
                      {new Date(reqDoc.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p
                    style={{
                      margin: 0,
                      fontSize: "0.85rem",
                      color: "var(--text-secondary)",
                      whiteSpace: "pre-line",
                    }}
                  >
                    {reqDoc.raw_text.slice(0, 260)}
                    {reqDoc.raw_text.length > 260 ? "..." : ""}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
