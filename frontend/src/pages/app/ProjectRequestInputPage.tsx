import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  History,
  Lock,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { EmptyState } from "../../components/EmptyState";
import { GuidedWorkflow } from "../../components/GuidedWorkflow";
import { ProjectStatusBadge } from "../../components/StatusBadge";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { AnalysisRunResponse, ClarificationMode, ProjectDetail } from "../../types";

const SAMPLE_PRESETS: Array<{
  id: string;
  label: string;
  raw_text: string;
  stakeholder_notes: string;
  target_timeline: string;
  budget_range: string;
}> = [
  {
    id: "retail-bookstore",
    label: "Retail Bookstore",
    raw_text:
      "I need a modern website for my bookstore.\nStudents should be able to buy books online.\nIt should be ready quickly.",
    stakeholder_notes: "Small campus academic bookshop looking for a practical launch.",
    target_timeline: "Fast / urgent turnaround",
    budget_range: "Lean starter budget",
  },
  {
    id: "edu-learning",
    label: "EdTech Learning",
    raw_text:
      "Build an application for students to learn, attend tests and check their performance.",
    stakeholder_notes: "Students should review quiz scores; faculty curriculum details TBD.",
    target_timeline: "Before next semester",
    budget_range: "Mid-tier MVP",
  },
  {
    id: "mfg-monitoring",
    label: "Manufacturing Monitor",
    raw_text:
      "We need a system to monitor production and alert us when something goes wrong.",
    stakeholder_notes: "Plant supervisors work across 3 rotating assembly line shifts.",
    target_timeline: "8 weeks pilot",
    budget_range: "Industrial pilot",
  },
  {
    id: "design-poster",
    label: "Festival Poster",
    raw_text: "Create a professional festival poster urgently.",
    stakeholder_notes: "Needs both print standee and Instagram square formats.",
    target_timeline: "Urgent (this week)",
    budget_range: "Fixed creative brief",
  },
  {
    id: "b2b-saas",
    label: "B2B SaaS (Complex)",
    raw_text: `We need a B2B SaaS procurement and invoice approval portal for our finance teams.
Vendors must upload invoices and track payout status in real time.
Managers need a role-based admin dashboard to approve invoices above $5,000.
Make the application fast, modern, scalable, and user-friendly.
External vendors should submit invoices with no login required, even though they need role-based vendor dashboards.
We also want native iOS and Android apps alongside our web-only portal within 2 weeks on a very low budget.`,
    stakeholder_notes:
      "Finance currently tracks vendor approvals across email threads and shared spreadsheets.",
    target_timeline: "2 weeks (negotiable)",
    budget_range: "Limited MVP budget",
  },
];

const EXPECTED_OUTPUTS = [
  "Confirmed requirements",
  "Missing information",
  "Ambiguous requirements",
  "Conflicting requirements",
  "Client clarification questions",
  "Alternative interpretations & wireframes",
  "Deliverables checklist",
  "Draft project brief",
];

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
  const [preferredMode, setPreferredMode] = useState<ClarificationMode>("guided");
  const [replaceExisting, setReplaceExisting] = useState(false);

  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [assessmentReady, setAssessmentReady] = useState(false);
  const [error, setError] = useState("");
  const [sampleNotice, setSampleNotice] = useState("");
  const [result, setResult] = useState<AnalysisRunResponse | null>(null);

  useEffect(() => {
    if (!projectId) return;
    let active = true;
    setLoading(true);
    setError("");
    setResult(null);
    setSampleNotice("");
    setAssessmentReady(false);

    api
      .getProjectDetail(projectId)
      .then((res) => {
        if (!active) return;
        setProject(res);
        setPreferredMode(res.clarification_mode || "guided");
        setAssessmentReady(res.requests.length > 0 && res.requirements.length > 0);
        if (res.requests.length > 0) {
          setRawText(res.requests[0].raw_text);
          setStakeholderNotes(res.requests[0].stakeholder_notes);
          setTargetTimeline(res.requests[0].target_timeline);
          setBudgetRange(res.requests[0].budget_range);
        } else {
          setRawText("");
          setStakeholderNotes("");
          setTargetTimeline("");
          setBudgetRange("");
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
        description="Create a project first so ClarityFlow can attach your request analysis, clarification questions, and project brief."
        action={
          <Link to="/app/projects/new" className="btn btn-primary">
            Create Project
          </Link>
        }
      />
    );
  }

  const handleLoadSample = (presetId?: string) => {
    const preset = SAMPLE_PRESETS.find((p) => p.id === presetId) || SAMPLE_PRESETS[0];
    setError("");
    setSampleNotice(
      `Loaded "${preset.label}" sample request into the editor below. Review or edit the text, then click "Run Requirements Intelligence" when ready.`
    );
    setRawText(preset.raw_text);
    setStakeholderNotes(preset.stakeholder_notes);
    setTargetTimeline(preset.target_timeline);
    setBudgetRange(preset.budget_range);
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (analyzing) return;
    setError("");
    setSampleNotice("");

    if (rawText.trim().length < 15) {
      setError("Please enter at least 15 characters describing the client request before running analysis.");
      return;
    }

    // Invalidate access to outdated assessment results while new analysis runs
    setResult(null);
    setAssessmentReady(false);
    setAnalyzing(true);
    try {
      // Send rawText verbatim so the original client request is preserved exactly
      const res = await api.submitProjectRequest(projectId, {
        raw_text: rawText,
        stakeholder_notes: stakeholderNotes,
        target_timeline: targetTimeline,
        budget_range: budgetRange,
        replace_existing: replaceExisting,
      });
      await api.updateClarificationMode(projectId, {
        clarification_mode: preferredMode,
      });
      await refreshWorkspace();
      const updated = await api.getProjectDetail(projectId);
      setProject(updated);
      const valid = res.extracted_count > 0 && updated.requirements.length > 0;
      setResult(res);
      setAssessmentReady(valid);
    } catch (err) {
      setAssessmentReady(false);
      setError(err instanceof Error ? err.message : "Analysis failed. Please try again.");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleReviewAssessment = async () => {
    if (!assessmentReady || analyzing || loading) return;
    try {
      await api.updateWorkflowStage(projectId, 3);
      await refreshWorkspace();
    } catch {
      // Navigate cleanly if stage 3 is already unlocked
    }
    navigate(`/app/projects/${projectId}/analysis`);
  };

  const toggleExpandHistory = (id: string) => {
    setExpandedHistoryIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div>
      <div className="page-header" style={{ marginBottom: 20 }}>
        <div style={{ maxWidth: 780 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 10,
              marginBottom: 8,
            }}
          >
            {project && (
              <>
                <span className="badge badge-client_selected">
                  Active Project: {project.title}
                </span>
                <span className="badge badge-neutral">{project.domain}</span>
                <ProjectStatusBadge status={project.status} />
              </>
            )}
          </div>
          <h1 className="page-title" style={{ fontSize: "1.75rem" }}>
            Analyze a Client Request
          </h1>
          <p className="page-subtitle" style={{ fontSize: "0.975rem", lineHeight: 1.55, marginTop: 6 }}>
            Paste an unstructured client request, email, meeting notes or project idea. ClarityFlow
            analyzes the information and separates confirmed requirements, missing details,
            ambiguities, conflicting statements and suggested requirements.
          </p>
        </div>
      </div>

      <GuidedWorkflow
        currentStage={2}
        project={project}
        continueDisabled={!assessmentReady || analyzing}
        continueDisabledReason={
          analyzing
            ? "Analysis in progress — wait for completion before reviewing."
            : !assessmentReady
            ? "Run Requirements Intelligence below to unlock Review Assessment."
            : undefined
        }
        continueLabel="Review Assessment (Stage 3)"
        customNeedsReview={
          assessmentReady && project
            ? `${project.requests.length} request version(s) recorded. Click Review Assessment beside Run Requirements Intelligence to inspect results.`
            : "Paste or load a sample client request and click Run Requirements Intelligence."
        }
      />

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      {sampleNotice && (
        <div className="alert alert-info" role="status">
          <Sparkles size={17} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{sampleNotice}</span>
        </div>
      )}

      {result && (
        <div
          className="alert alert-success"
          role="status"
          style={{ flexDirection: "column", gap: 12, padding: "16px 18px" }}
        >
          <div style={{ fontWeight: 700, fontSize: "0.95rem" }}>
            Analysis Complete ({result.nlp_pipeline_mode}) — Detected Domain:{" "}
            {result.project.domain} · Requirement Certainty: {result.certainty_score}%
          </div>
          <div style={{ fontSize: "0.875rem", lineHeight: 1.5 }}>
            Extracted <strong>{result.extracted_count}</strong> requirement items:{" "}
            <strong>{result.confirmed_count}</strong> confirmed,{" "}
            <strong>{result.ambiguous_count}</strong> ambiguous,{" "}
            <strong>{result.conflicting_count}</strong> conflicting,{" "}
            <strong>{result.missing_count}</strong> missing, and{" "}
            <strong>{result.suggested_count}</strong> system-suggested. Generated{" "}
            <strong>{result.questions_generated}</strong> clarification questions and{" "}
            <strong>{result.deliverables_generated}</strong> deliverables, and updated the draft
            project brief.
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!assessmentReady || analyzing}
              onClick={() => void handleReviewAssessment()}
            >
              <span>Review Assessment</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </div>
      )}

      <div className="two-col-grid" style={{ alignItems: "start" }}>
        {/* Left Column: Structured 3-Step Request Analysis Form */}
        <form onSubmit={handleAnalyze} noValidate>
          {/* Step 1 */}
          <section className="step-section" aria-labelledby="step-1-heading">
            <div className="step-header">
              <div className="step-title-group">
                <span className="step-number">STEP 1</span>
                <h2 id="step-1-heading" className="step-heading">
                  Original Client Request
                </h2>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {SAMPLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleLoadSample(preset.id)}
                    disabled={analyzing}
                    title={`Load ${preset.label} demo prompt`}
                  >
                    <Sparkles size={13} />
                    <span>{preset.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="field" style={{ marginBottom: 8 }}>
              <label htmlFor="req-raw">
                Client Request Text <span style={{ color: "var(--danger)" }}>*</span>
              </label>
              <textarea
                id="req-raw"
                className="textarea"
                rows={10}
                required
                minLength={15}
                aria-describedby="req-raw-hint"
                placeholder="Paste the client's email, RFP excerpt, Slack thread, or meeting notes exactly as received..."
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
              />
              <div
                id="req-raw-hint"
                className="field-hint"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 8,
                  marginTop: 4,
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <Lock size={12} aria-hidden="true" />
                  Your original client wording is stored verbatim and never silently rewritten.
                </span>
                <span className="mono">{rawText.length} chars (min 15)</span>
              </div>
            </div>
          </section>

          {/* Step 2 */}
          <section className="step-section" aria-labelledby="step-2-heading">
            <div className="step-header">
              <div className="step-title-group">
                <span className="step-number">STEP 2</span>
                <h2 id="step-2-heading" className="step-heading">
                  Additional Stakeholder Context (Optional)
                </h2>
              </div>
            </div>

            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="req-notes">Stakeholder Notes & Discovery Context</label>
              <textarea
                id="req-notes"
                className="textarea"
                rows={3}
                aria-describedby="req-notes-hint"
                placeholder="e.g. Client currently tracks approvals in Excel; legal requires EU data residency; legacy ERP cannot change until Q4."
                value={stakeholderNotes}
                onChange={(e) => setStakeholderNotes(e.target.value)}
              />
              <span id="req-notes-hint" className="field-hint">
                Add background facts from discovery calls, legacy system limits, or compliance
                expectations that were not written in the original client message.
              </span>
            </div>
          </section>

          {/* Step 3 */}
          <section className="step-section" aria-labelledby="step-3-heading">
            <div className="step-header">
              <div className="step-title-group">
                <span className="step-number">STEP 3</span>
                <h2 id="step-3-heading" className="step-heading">
                  Project Constraints (Optional)
                </h2>
              </div>
            </div>

            <div className="form-two-col">
              <div className="field">
                <label htmlFor="req-timeline">Target Delivery Timeline</label>
                <input
                  id="req-timeline"
                  className="input"
                  type="text"
                  aria-describedby="req-timeline-hint"
                  placeholder="e.g. 8–10 weeks, or Launch by Q3"
                  value={targetTimeline}
                  onChange={(e) => setTargetTimeline(e.target.value)}
                />
                <span id="req-timeline-hint" className="field-hint">
                  Helps ClarityFlow detect unrealistic deadlines relative to requested features.
                </span>
              </div>

              <div className="field">
                <label htmlFor="req-budget">Budget Guardrail</label>
                <input
                  id="req-budget"
                  className="input"
                  type="text"
                  aria-describedby="req-budget-hint"
                  placeholder="e.g. $40,000 - $60,000 or Lean MVP"
                  value={budgetRange}
                  onChange={(e) => setBudgetRange(e.target.value)}
                />
                <span id="req-budget-hint" className="field-hint">
                  Used to flag scope-versus-budget mismatches and phase recommendations.
                </span>
              </div>
            </div>

            <div className="field" style={{ marginTop: 6 }}>
              <label htmlFor="req-clarification-mode">
                Adaptive Clarification Style (Optional)
              </label>
              <select
                id="req-clarification-mode"
                className="select"
                value={preferredMode}
                onChange={(e) => setPreferredMode(e.target.value as ClarificationMode)}
              >
                <option value="guided">Guided Questioning (Recommended — 1 question at a time, plain language)</option>
                <option value="quick">Quick Clarification (Batched cards — fastest review)</option>
                <option value="autonomous">Autonomous Draft-First (Minimal blockers + AI alternatives upfront)</option>
              </select>
              <span className="field-hint">
                Adapts Stage 4 Clarification Resolution to how your client prefers to respond; can be switched anytime.
              </span>
            </div>

            <div
              style={{
                marginTop: 4,
                padding: "12px 14px",
                borderRadius: 8,
                background: "var(--bg-page)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              <label
                htmlFor="replace-existing-checkbox"
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 10,
                  cursor: "pointer",
                  fontSize: "0.875rem",
                  fontWeight: 600,
                  color: "var(--text-primary)",
                }}
              >
                <input
                  id="replace-existing-checkbox"
                  type="checkbox"
                  checked={replaceExisting}
                  onChange={(e) => setReplaceExisting(e.target.checked)}
                  style={{ marginTop: 3 }}
                />
                <span>
                  Replace previous unconfirmed items before re-analyzing
                  <span
                    style={{
                      display: "block",
                      fontWeight: 400,
                      fontSize: "0.8rem",
                      color: "var(--text-secondary)",
                      marginTop: 3,
                    }}
                  >
                    Recommended when revising an earlier draft. Confirmed and client-selected
                    requirements stay untouched; only older unconfirmed items and pending
                    questions are cleared before running the new analysis.
                  </span>
                </span>
              </label>
            </div>
          </section>

          {/* Primary Submit Action, Review Assessment Button & Expected Outputs */}
          <div className="card">
            <div className="form-two-col" style={{ alignItems: "stretch" }}>
              <button
                type="submit"
                className="btn btn-primary"
                style={{ width: "100%", padding: "12px 18px", fontSize: "0.95rem" }}
                disabled={analyzing || loading}
              >
                <Sparkles size={17} />
                <span>
                  {analyzing
                    ? "Running Requirements Intelligence..."
                    : "Run Requirements Intelligence"}
                </span>
              </button>

              <button
                type="button"
                className={`btn ${assessmentReady && !analyzing ? "btn-primary" : "btn-secondary"}`}
                style={{
                  width: "100%",
                  padding: "12px 18px",
                  fontSize: "0.95rem",
                  background:
                    assessmentReady && !analyzing ? "#047857" : undefined,
                  borderColor:
                    assessmentReady && !analyzing ? "#047857" : undefined,
                }}
                disabled={!assessmentReady || analyzing || loading}
                onClick={() => void handleReviewAssessment()}
                title={
                  !assessmentReady
                    ? "Run Requirements Intelligence first to generate a valid assessment"
                    : "Open Requirement Analysis for the latest completed run"
                }
              >
                <span>Review Assessment</span>
                <ArrowRight size={17} />
              </button>
            </div>

            {!assessmentReady && !analyzing && (
              <p style={{ margin: "10px 0 0", fontSize: "0.8rem", color: "var(--text-muted)" }}>
                <strong>Review Assessment</strong> activates once Requirements Intelligence
                completes without errors.
              </p>
            )}

            <div
              style={{
                marginTop: 16,
                paddingTop: 14,
                borderTop: "1px solid var(--border-subtle)",
              }}
            >
              <div
                style={{
                  fontSize: "0.8125rem",
                  fontWeight: 700,
                  color: "var(--text-primary)",
                }}
              >
                What ClarityFlow generates from this request:
              </div>
              <div className="output-preview-grid">
                {EXPECTED_OUTPUTS.map((item) => (
                  <div
                    key={item}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 7,
                      fontSize: "0.8125rem",
                      color: "var(--text-secondary)",
                    }}
                  >
                    <CheckCircle2 size={14} color="#047857" style={{ flexShrink: 0 }} />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </form>

        {/* Right Column: Preserved Submission History */}
        <aside className="card" aria-labelledby="submission-history-heading">
          <div className="card-header">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <History size={17} color="var(--accent)" />
              <h2 id="submission-history-heading" className="card-title">
                Submission History ({project?.requests.length ?? 0})
              </h2>
            </div>
          </div>

          {loading ? (
            <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--text-muted)" }}>
              Loading submission history...
            </p>
          ) : !project || project.requests.length === 0 ? (
            <div
              style={{
                padding: "24px 16px",
                borderRadius: 8,
                background: "var(--bg-page)",
                border: "1px dashed var(--border-strong)",
                textAlign: "center",
              }}
            >
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 10,
                  background: "#ffffff",
                  border: "1px solid var(--border-subtle)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--text-secondary)",
                  marginBottom: 10,
                }}
              >
                <Clock size={18} />
              </div>
              <h3 style={{ margin: "0 0 6px", fontSize: "0.95rem", fontWeight: 600 }}>
                No requests analyzed for this project yet
              </h3>
              <p
                style={{
                  margin: 0,
                  fontSize: "0.84rem",
                  color: "var(--text-secondary)",
                  lineHeight: 1.5,
                }}
              >
                When you run an analysis, each submitted request is saved here as a versioned
                snapshot with its timestamp, constraints, and exact original client wording so your
                team can always compare changes over time.
              </p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--text-muted)" }}>
                Each version preserves the exact original client request text submitted for analysis.
              </p>
              {project.requests.map((reqDoc) => {
                const isExpanded = Boolean(expandedHistoryIds[reqDoc.id]);
                const isLong = reqDoc.raw_text.length > 260;
                const displayText =
                  isExpanded || !isLong
                    ? reqDoc.raw_text
                    : `${reqDoc.raw_text.slice(0, 260)}...`;

                return (
                  <div
                    key={reqDoc.id}
                    style={{
                      padding: 14,
                      borderRadius: 8,
                      background: "var(--bg-page)",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: 6,
                        marginBottom: 8,
                      }}
                    >
                      <span className="badge badge-neutral mono">Version {reqDoc.version}</span>
                      <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                        {new Date(reqDoc.created_at).toLocaleString()}
                      </span>
                    </div>

                    <p
                      style={{
                        margin: 0,
                        fontSize: "0.84rem",
                        color: "var(--text-secondary)",
                        whiteSpace: "pre-line",
                        lineHeight: 1.5,
                      }}
                    >
                      {displayText}
                    </p>

                    {(reqDoc.target_timeline || reqDoc.budget_range) && (
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: 6,
                          marginTop: 8,
                          fontSize: "0.75rem",
                        }}
                      >
                        {reqDoc.target_timeline && (
                          <span className="badge badge-neutral">
                            Timeline: {reqDoc.target_timeline}
                          </span>
                        )}
                        {reqDoc.budget_range && (
                          <span className="badge badge-neutral">
                            Budget: {reqDoc.budget_range}
                          </span>
                        )}
                      </div>
                    )}

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        flexWrap: "wrap",
                        gap: 8,
                        marginTop: 10,
                        paddingTop: 8,
                        borderTop: "1px solid var(--border-subtle)",
                      }}
                    >
                      {isLong ? (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: "3px 6px", fontSize: "0.75rem" }}
                          onClick={() => toggleExpandHistory(reqDoc.id)}
                        >
                          {isExpanded ? "Show Less" : "Read Full Request"}
                        </button>
                      ) : (
                        <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                          Exact request preserved
                        </span>
                      )}

                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ padding: "3px 8px", fontSize: "0.75rem" }}
                        onClick={() => {
                          setRawText(reqDoc.raw_text);
                          setStakeholderNotes(reqDoc.stakeholder_notes);
                          setTargetTimeline(reqDoc.target_timeline);
                          setBudgetRange(reqDoc.budget_range);
                          setSampleNotice(
                            `Loaded Version ${reqDoc.version} back into the editor for review.`
                          );
                        }}
                      >
                        <RotateCcw size={12} />
                        <span>Load into Editor</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
