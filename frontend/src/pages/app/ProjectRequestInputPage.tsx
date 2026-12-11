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
import { useI18n } from "../../context/LanguageContext";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { AnalysisRunResponse, ClarificationMode, ProjectDetail, RequestPreviewResponse } from "../../types";

const SAMPLE_PRESETS: Array<{
  id: string;
  label: string;
  raw_text: string;
  stakeholder_notes: string;
  target_timeline: string;
  budget_range: string;
}> = [
  {
    id: "wholesale-portal",
    label: "B2B Wholesale & Inventory",
    raw_text:
      "We need a B2B Wholesale & Inventory Portal for verified trade buyers and retail dealers.\nWholesale buyers should browse tiered bulk pricing, upload CSV purchase orders, and check real-time warehouse stock levels.\nWarehouse staff must scan barcode shipments, manage low-stock reorder thresholds, and generate GST invoices.\nCredit accounts need Net-30 credit limits approved by finance managers.\nThe portal must support desktop and tablet browsers cleanly.",
    stakeholder_notes: "Buyers currently place repeat wholesale orders by phone and email.",
    target_timeline: "10 weeks",
    budget_range: "$45,000",
  },
  {
    id: "logistics-fleet",
    label: "Logistics & Fleet",
    raw_text:
      "Build a multi-warehouse Logistics & Fleet Dispatch Portal.\nDispatchers must assign routes, track GPS shipments in real time, and log proof of delivery signatures.\nDrivers need a mobile-friendly manifest checklist and automated delay alerts when dock windows slip.",
    stakeholder_notes: "Dispatch managers want automated SLA alerts; cold-chain temperature sensors under evaluation.",
    target_timeline: "12 weeks",
    budget_range: "$55,000",
  },
  {
    id: "hospital-clinic",
    label: "Healthcare & Clinic",
    raw_text:
      "Build a HIPAA patient clinic and outpatient portal where doctors review EHR records, manage e-prescriptions, and coordinate lab results.\nPatients should book appointments online and receive discharge instructions.\nBilling staff need insurance claim tracking and co-pay invoicing.",
    stakeholder_notes: "HL7 FHIR integration with external lab partners should be phased if needed.",
    target_timeline: "14 weeks",
    budget_range: "$65,000",
  },
  {
    id: "library-catalog",
    label: "Public Library System",
    raw_text:
      "We need a modern library management portal where patrons search the MARC/ISBN catalog, place holds, renew borrowed items, and access digital e-books.\nLibrarians must manage acquisitions, issue member cards, track overdue fines, and run circulation reports.",
    stakeholder_notes: "Self-checkout kiosk RFID integration may be included.",
    target_timeline: "8 weeks",
    budget_range: "$28,000",
  },
  {
    id: "mfg-monitoring",
    label: "Manufacturing Ops",
    raw_text:
      "We need a system to monitor production lines across 3 shifts, log OEE downtime alerts, track batch QA inspections, and trigger predictive maintenance tickets when machine telemetry exceeds thresholds.",
    stakeholder_notes: "Plant supervisors want immediate downtime escalation via SMS or dashboard.",
    target_timeline: "8 weeks pilot",
    budget_range: "Industrial pilot",
  },
  {
    id: "b2b-saas",
    label: "Complex SaaS (With Conflicts)",
    raw_text: `We need a B2B SaaS procurement and invoice approval portal for our finance teams.
Vendors must upload invoices and track payout status in real time.
Managers need a role-based admin dashboard to approve invoices above $5,000.
Make the application fast, modern, scalable, and user-friendly.
External vendors should submit invoices with no login required, even though they need role-based vendor dashboards.
We also want native iOS and Android apps alongside our web-only portal within 2 weeks on a very low budget.`,
    stakeholder_notes: "Finance currently tracks vendor approvals across email threads and shared spreadsheets.",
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
  const { t, translateDomain } = useI18n();
  const navigate = useNavigate();

  const projectId = routeId || activeProjectId || projects[0]?.id || "";

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [rawText, setRawText] = useState("");
  const [stakeholderNotes, setStakeholderNotes] = useState("");
  const [targetTimeline, setTargetTimeline] = useState("");
  const [budgetRange, setBudgetRange] = useState("");
  const [preferredMode, setPreferredMode] = useState<ClarificationMode>("guided");
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [writeMode, setWriteMode] = useState<"free" | "guided_form">("free");
  const [helpProblem, setHelpProblem] = useState("");
  const [helpUsers, setHelpUsers] = useState("");
  const [helpMustHaves, setHelpMustHaves] = useState("");
  const [helpSuccess, setHelpSuccess] = useState("");
  const [helpDeadline, setHelpDeadline] = useState("");
  const [analysisPhase, setAnalysisPhase] = useState<string>("");

  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [assessmentReady, setAssessmentReady] = useState(false);
  const [error, setError] = useState("");
  const [sampleNotice, setSampleNotice] = useState("");
  const [result, setResult] = useState<AnalysisRunResponse | null>(null);
  const [previewReport, setPreviewReport] = useState<RequestPreviewResponse | null>(null);

  useEffect(() => {
    if (!projectId) return;
    let active = true;
    setLoading(true);
    setProject(null);
    setRawText("");
    setStakeholderNotes("");
    setTargetTimeline("");
    setBudgetRange("");
    setError("");
    setResult(null);
    setPreviewReport(null);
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
      `Loaded "${preset.label}" sample request into the editor below. Review or edit the text, then click "Analyze Request" when ready.`
    );
    setPreviewReport(null);
    setRawText(preset.raw_text);
    setStakeholderNotes(preset.stakeholder_notes);
    setTargetTimeline(preset.target_timeline);
    setBudgetRange(preset.budget_range);
  };

  const handlePreviewChanges = async () => {
    if (previewing || analyzing) return;
    setError("");
    setSampleNotice("");
    if (rawText.trim().length < 15) {
      setError("Please enter at least 15 characters describing the client request before previewing changes.");
      return;
    }
    setPreviewing(true);
    try {
      const preview = await api.previewProjectRequest(projectId, {
        raw_text: rawText,
        stakeholder_notes: stakeholderNotes,
        target_timeline: targetTimeline,
        budget_range: budgetRange,
        replace_existing: replaceExisting,
      });
      setPreviewReport(preview);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to preview request changes.");
    } finally {
      setPreviewing(false);
    }
  };

  const runSubmitAnalysis = async () => {
    if (analyzing) return;
    setError("");
    setSampleNotice("");
    setResult(null);
    setAssessmentReady(false);
    setAnalyzing(true);
    setAnalysisPhase("Reading request...");
    const timer1 = window.setTimeout(() => setAnalysisPhase("Checking domain rules & gaps..."), 500);
    const timer2 = window.setTimeout(() => setAnalysisPhase("Preparing clarification questions..."), 1100);
    try {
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
      setPreviewReport(null);
      const valid = res.extracted_count > 0 && updated.requirements.length > 0;
      setResult(res);
      setAssessmentReady(valid);
    } catch (err) {
      setAssessmentReady(false);
      setError(err instanceof Error ? err.message : "Analysis failed. Please try again.");
    } finally {
      window.clearTimeout(timer1);
      window.clearTimeout(timer2);
      setAnalysisPhase("");
      setAnalyzing(false);
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (analyzing || previewing) return;
    setError("");
    setSampleNotice("");

    if (rawText.trim().length < 15) {
      setError("Please enter at least 15 characters describing the client request before running analysis.");
      return;
    }

    if (
      latestAnalyzedText &&
      rawText.trim() === latestAnalyzedText &&
      !replaceExisting &&
      !previewReport
    ) {
      setError("This exact request has already been analyzed. Update the wording or switch to Replace Unconfirmed Drafts to re-run.");
      return;
    }

    if (project && project.requests.length > 0 && !previewReport) {
      await handlePreviewChanges();
      return;
    }

    await runSubmitAnalysis();
  };

  const latestAnalyzedText = project?.requests?.[0]?.raw_text?.trim() || "";
  const isEditedUnanalyzed = Boolean(
    rawText.trim() && (!latestAnalyzedText || rawText.trim() !== latestAnalyzedText)
  );
  const effectiveAssessmentReady = assessmentReady && !isEditedUnanalyzed && !analyzing;

  const handleReviewAssessment = async () => {
    if (!effectiveAssessmentReady || loading) return;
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
                  {project.title}
                </span>
                <span className="badge badge-neutral">{translateDomain(project.domain)}</span>
                <ProjectStatusBadge status={project.status} />
              </>
            )}
          </div>
          <h1 className="page-title" style={{ fontSize: "1.75rem" }}>
            {t("reqPageTitle")}
          </h1>
          <p className="page-subtitle" style={{ fontSize: "0.975rem", lineHeight: 1.55, marginTop: 6 }}>
            {t("reqPageSubtitle")}
          </p>
        </div>
      </div>

      <GuidedWorkflow
        currentStage={2}
        project={project}
        continueDisabled={!effectiveAssessmentReady}
        continueDisabledReason={
          analyzing
            ? "Analyzing your request — please wait a moment."
            : isEditedUnanalyzed
            ? "You edited the request text — click 'Analyze Request' below so your updated output feeds Step 3."
            : !effectiveAssessmentReady
            ? "Paste or load a sample request and click Analyze Request below."
            : undefined
        }
        continueLabel="Review Analysis"
        customNeedsReview={
          effectiveAssessmentReady && project
            ? `${project.requests.length} request version(s) analyzed. Click Review Analysis to inspect findings.`
            : "Paste a client email, RFP, or rough idea and click Analyze Request."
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
          style={{ flexDirection: "column", gap: 10, padding: "16px 18px" }}
        >
          <div style={{ fontWeight: 700, fontSize: "0.95rem" }}>
            Request Analyzed — Domain: {result.project.domain} · Scope Certainty:{" "}
            {result.certainty_score}%
          </div>
          <div style={{ fontSize: "0.875rem", lineHeight: 1.5 }}>
            Found <strong>{result.confirmed_count}</strong> explicit confirmed requirement(s),{" "}
            <strong>{result.inferred_count ?? 0}</strong> inferred assumption(s),{" "}
            <strong>{result.missing_count + result.ambiguous_count}</strong> gap(s) needing
            clarification, <strong>{result.conflicting_count}</strong> conflict(s), and{" "}
            <strong>{result.suggested_count}</strong> unapproved suggestion(s). Prepared{" "}
            <strong>{result.questions_generated}</strong> targeted clarification question(s) and
            an initial 12-section project brief.
          </div>
          <div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!effectiveAssessmentReady}
              onClick={() => void handleReviewAssessment()}
            >
              <span>Review Analysis</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </div>
      )}

      <div className="two-col-grid" style={{ alignItems: "start" }}>
        {/* Left Column: Clean Request Input Form */}
        <form onSubmit={handleAnalyze} noValidate>
          <section className="card" style={{ marginBottom: 16 }}>
            <div className="card-header" style={{ flexWrap: "wrap", gap: 8 }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <h2 className="card-title" style={{ margin: 0 }}>Client Request or Project Idea</h2>
                <div style={{ display: "inline-flex", gap: 4 }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${writeMode === "free" ? "btn-primary" : "btn-secondary"}`}
                    onClick={() => setWriteMode("free")}
                  >
                    Write freely
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${writeMode === "guided_form" ? "btn-primary" : "btn-secondary"}`}
                    onClick={() => setWriteMode("guided_form")}
                  >
                    Help me write
                  </button>
                </div>
              </div>
              <select
                aria-label="Load sample request"
                className="select"
                style={{ width: 230, minHeight: 36, padding: "4px 8px", fontSize: "0.85rem" }}
                defaultValue=""
                disabled={analyzing}
                onChange={(e) => {
                  if (e.target.value) {
                    handleLoadSample(e.target.value);
                    e.target.value = "";
                  }
                }}
              >
                <option value="">Load a sample request...</option>
                {SAMPLE_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </div>

            {writeMode === "guided_form" && (
              <div
                style={{
                  padding: 12,
                  borderRadius: 8,
                  background: "var(--accent-soft)",
                  border: "1px solid var(--border-subtle)",
                  marginBottom: 12,
                  display: "grid",
                  gap: 8,
                }}
              >
                <strong style={{ fontSize: "0.88rem" }}>
                  Answer any of these 5 helper prompts and click Compose into Request:
                </strong>
                <input
                  className="input"
                  placeholder="1. What problem are you trying to solve?"
                  value={helpProblem}
                  onChange={(e) => setHelpProblem(e.target.value)}
                />
                <input
                  className="input"
                  placeholder="2. Who are the users (e.g., customers, staff, managers)?"
                  value={helpUsers}
                  onChange={(e) => setHelpUsers(e.target.value)}
                />
                <input
                  className="input"
                  placeholder="3. Must-have features (e.g., bookings, invoices, alerts)?"
                  value={helpMustHaves}
                  onChange={(e) => setHelpMustHaves(e.target.value)}
                />
                <input
                  className="input"
                  placeholder="4. How will you measure success?"
                  value={helpSuccess}
                  onChange={(e) => setHelpSuccess(e.target.value)}
                />
                <input
                  className="input"
                  placeholder="5. Target deadline or rollout schedule?"
                  value={helpDeadline}
                  onChange={(e) => setHelpDeadline(e.target.value)}
                />
                <div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      const lines = [
                        helpProblem.trim() && `Goal / Problem: ${helpProblem.trim()}.`,
                        helpUsers.trim() && `Users: ${helpUsers.trim()}.`,
                        helpMustHaves.trim() && `Must-have capabilities: ${helpMustHaves.trim()}.`,
                        helpSuccess.trim() && `Success measure: ${helpSuccess.trim()}.`,
                        helpDeadline.trim() && `Target deadline: ${helpDeadline.trim()}.`,
                      ].filter(Boolean);
                      if (lines.length > 0) {
                        setRawText(lines.join("\n"));
                        if (helpDeadline.trim() && !targetTimeline.trim()) setTargetTimeline(helpDeadline.trim());
                        setWriteMode("free");
                      }
                    }}
                  >
                    Compose into Request Box
                  </button>
                </div>
              </div>
            )}

            <div className="field" style={{ marginBottom: 8 }}>
              <label htmlFor="req-raw">
                Paste email, meeting notes, RFP, or rough idea{" "}
                <span style={{ color: "var(--danger)" }}>*</span>
              </label>
              <textarea
                id="req-raw"
                className="textarea"
                rows={9}
                required
                minLength={15}
                aria-describedby="req-raw-hint"
                placeholder="Paste the client's email, RFP excerpt, meeting notes, or rough product idea..."
                value={rawText}
                onChange={(e) => {
                  setRawText(e.target.value);
                  setPreviewReport(null);
                }}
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
                  Stored verbatim as received so team and client always share the same source text.
                </span>
                <span className="mono">{rawText.length} / 80,000 chars (min 15)</span>
              </div>
            </div>
          </section>

          <section className="card" style={{ marginBottom: 16 }}>
            <div className="card-header">
              <h2 className="card-title">Optional Context (Helpful, Never Required)</h2>
            </div>

            <div className="field">
              <label htmlFor="req-notes">Stakeholder &amp; Background Notes</label>
              <textarea
                id="req-notes"
                className="textarea"
                rows={2}
                aria-describedby="req-notes-hint"
                placeholder="Optional: current manual workflow, key decision-makers, or legacy system notes..."
                value={stakeholderNotes}
                onChange={(e) => setStakeholderNotes(e.target.value)}
              />
              <span id="req-notes-hint" className="field-hint">
                Optional background facts help ClarityFlow spot hidden assumptions and role gaps.
              </span>
            </div>

            <div className="form-two-col">
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="req-timeline">Target Timeline (Optional)</label>
                <input
                  id="req-timeline"
                  className="input"
                  type="text"
                  aria-describedby="req-timeline-hint"
                  placeholder="e.g. 8 weeks, or Q3 Launch"
                  value={targetTimeline}
                  onChange={(e) => setTargetTimeline(e.target.value)}
                />
                <span id="req-timeline-hint" className="field-hint">
                  Used to flag unrealistic deadlines relative to requested features.
                </span>
              </div>

              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="req-budget">Budget Range (Optional)</label>
                <input
                  id="req-budget"
                  className="input"
                  type="text"
                  aria-describedby="req-budget-hint"
                  placeholder="e.g. $25,000 - $40,000 or Lean MVP"
                  value={budgetRange}
                  onChange={(e) => setBudgetRange(e.target.value)}
                />
                <span id="req-budget-hint" className="field-hint">
                  Used to highlight scope-versus-budget risks in the brief.
                </span>
              </div>
            </div>

            {project && project.requests.length > 0 && (
              <div
                style={{
                  marginTop: 14,
                  padding: "10px 12px",
                  borderRadius: 6,
                  background: "var(--bg-page)",
                  border: "1px solid var(--border-subtle)",
                  fontSize: "0.84rem",
                }}
              >
                <div style={{ fontWeight: 600, marginBottom: 6 }}>
                  Re-analysis Mode (Project already has {project.requests.length} analyzed version)
                </div>
                <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                    <input
                      type="radio"
                      name="reanalysis-mode"
                      checked={!replaceExisting}
                      onChange={() => {
                        setReplaceExisting(false);
                        setPreviewReport(null);
                      }}
                    />
                    <span>Compare new request against prior version (track impact)</span>
                  </label>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                    <input
                      type="radio"
                      name="reanalysis-mode"
                      checked={replaceExisting}
                      onChange={() => {
                        setReplaceExisting(true);
                        setPreviewReport(null);
                      }}
                    />
                    <span>Replace unconfirmed draft items cleanly</span>
                  </label>
                </div>
              </div>
            )}

            {previewReport && (
              <div
                style={{
                  marginTop: 14,
                  padding: "14px",
                  borderRadius: 8,
                  background: "var(--accent-soft)",
                  border: "1px solid var(--border-strong)",
                }}
              >
                <div style={{ fontWeight: 700, marginBottom: 8, color: "var(--text-primary)" }}>
                  Resubmission Change Preview ({replaceExisting ? "Replace unconfirmed drafts" : "Incremental comparison"})
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                  <span className="badge badge-confirmed">Added: {previewReport.added.length}</span>
                  <span className="badge badge-ambiguous">Changed: {previewReport.changed.length}</span>
                  <span className="badge badge-conflicting">Removed: {previewReport.removed.length}</span>
                  <span className="badge badge-neutral">
                    Possible duplicates: {previewReport.possible_duplicates.length}
                  </span>
                </div>
                <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)", marginBottom: 10 }}>
                  {previewReport.protected_kept.length} approved/confirmed item(s) protected (never auto-deleted) ·{" "}
                  {previewReport.answered_questions_skipped} answered question(s) preserved ·{" "}
                  {previewReport.sentences_processed}/{previewReport.sentences_total} sentences parsed
                </div>

                {previewReport.added.length > 0 && (
                  <div style={{ marginBottom: 8, fontSize: "0.82rem" }}>
                    <strong>Added:</strong>{" "}
                    {previewReport.added.slice(0, 6).map((item) => item.title).join(" · ")}
                    {previewReport.added.length > 6 ? ` (+${previewReport.added.length - 6} more)` : ""}
                  </div>
                )}
                {previewReport.changed.length > 0 && (
                  <div style={{ marginBottom: 8, fontSize: "0.82rem" }}>
                    <strong>Changed:</strong>{" "}
                    {previewReport.changed
                      .slice(0, 6)
                      .map((item) => `${item.code ? `${item.code}: ` : ""}${item.new_title}`)
                      .join(" · ")}
                    {previewReport.changed.length > 6 ? ` (+${previewReport.changed.length - 6} more)` : ""}
                  </div>
                )}
                {previewReport.removed.length > 0 && (
                  <div style={{ marginBottom: 8, fontSize: "0.82rem" }}>
                    <strong>Removed (unconfirmed only):</strong>{" "}
                    {previewReport.removed.slice(0, 6).map((item) => item.title).join(" · ")}
                    {previewReport.removed.length > 6 ? ` (+${previewReport.removed.length - 6} more)` : ""}
                  </div>
                )}
                {previewReport.possible_duplicates.length > 0 && (
                  <div style={{ marginBottom: 10, fontSize: "0.82rem", color: "#92400E" }}>
                    <strong>Possible duplicates (kept separate for review):</strong>{" "}
                    {previewReport.possible_duplicates
                      .slice(0, 4)
                      .map((d) => `"${d.new_title}" ~ ${d.code || d.existing_title}`)
                      .join(" · ")}
                  </div>
                )}

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void runSubmitAnalysis()}
                    disabled={analyzing}
                  >
                    <Sparkles size={14} />
                    <span>{analyzing ? t("reqBtnAnalyzing") : t("reqBtnConfirmApply")}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setPreviewReport(null)}
                    disabled={analyzing}
                  >
                    Edit Request Further
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Primary Action */}
          <div className="card">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {project && project.requests.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => void handlePreviewChanges()}
                    disabled={previewing || analyzing || loading}
                  >
                    <span>{previewing ? "..." : t("reqBtnPreview")}</span>
                  </button>
                )}
                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ padding: "11px 22px", fontSize: "0.95rem" }}
                  disabled={analyzing || previewing || loading}
                >
                  <Sparkles size={16} />
                  <span>
                    {analyzing
                      ? analysisPhase || t("reqBtnAnalyzing")
                      : project && project.requests.length > 0 && !previewReport
                        ? `${t("reqBtnPreview")} / ${t("reqBtnAnalyze")}`
                        : t("reqBtnAnalyze")}
                  </span>
                </button>
              </div>

              {effectiveAssessmentReady && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={analyzing || loading}
                  onClick={() => void handleReviewAssessment()}
                >
                  <span>{t("reqBtnContinueReview")}</span>
                  <ArrowRight size={16} />
                </button>
              )}
            </div>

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
                  background: "var(--bg-surface)",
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
