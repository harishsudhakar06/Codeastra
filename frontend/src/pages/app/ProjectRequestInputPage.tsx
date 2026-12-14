import {
  ArrowLeft,
  ArrowRight,
  FileText,
  Sparkles,
  Upload,
} from "lucide-react";

const CURRENCY_OPTIONS = [
  { code: "USD", symbol: "$", label: "USD ($) — US Dollar" },
  { code: "INR", symbol: "₹", label: "INR (₹) — Indian Rupee" },
  { code: "JPY", symbol: "¥", label: "JPY (¥) — Japanese Yen" },
  { code: "EUR", symbol: "€", label: "EUR (€) — Euro" },
  { code: "GBP", symbol: "£", label: "GBP (£) — British Pound" },
  { code: "AUD", symbol: "A$", label: "AUD (A$) — Australian Dollar" },
  { code: "CAD", symbol: "C$", label: "CAD (C$) — Canadian Dollar" },
  { code: "SGD", symbol: "S$", label: "SGD (S$) — Singapore Dollar" },
  { code: "AED", symbol: "AED ", label: "AED — UAE Dirham" },
  { code: "CNY", symbol: "¥", label: "CNY (¥) — Chinese Yuan" },
  { code: "OTHER", symbol: "", label: "Other Currency" },
] as const;

const BUDGET_PRESETS_BY_CURRENCY: Record<string, Array<{ tier: "starter" | "standard" | "growth" | "enterprise"; label: string }>> = {
  USD: [
    { tier: "starter", label: "Under $5,000 (Lean MVP)" },
    { tier: "standard", label: "$5,000 – $20,000 (Standard)" },
    { tier: "growth", label: "$20,000 – $75,000 (Growth)" },
    { tier: "enterprise", label: "$75,000+ (Enterprise)" },
  ],
  INR: [
    { tier: "starter", label: "Under ₹1,00,000 (Starter)" },
    { tier: "standard", label: "₹1,00,000 – ₹4,00,000 (Standard)" },
    { tier: "growth", label: "₹4,00,000 – ₹15,00,000 (Growth)" },
    { tier: "enterprise", label: "₹15,00,000+ (Enterprise)" },
  ],
  JPY: [
    { tier: "starter", label: "Under ¥500,000 (Starter)" },
    { tier: "standard", label: "¥500,000 – ¥2,500,000 (Standard)" },
    { tier: "growth", label: "¥2,500,000 – ¥8,000,000 (Growth)" },
    { tier: "enterprise", label: "¥8,000,000+ (Enterprise)" },
  ],
  EUR: [
    { tier: "starter", label: "Under €5,000 (Lean MVP)" },
    { tier: "standard", label: "€5,000 – €20,000 (Standard)" },
    { tier: "growth", label: "€20,000 – €70,000 (Growth)" },
    { tier: "enterprise", label: "€70,000+ (Enterprise)" },
  ],
  GBP: [
    { tier: "starter", label: "Under £4,000 (Lean MVP)" },
    { tier: "standard", label: "£4,000 – £18,000 (Standard)" },
    { tier: "growth", label: "£18,000 – £60,000 (Growth)" },
    { tier: "enterprise", label: "£60,000+ (Enterprise)" },
  ],
};

function getPresetsForCurrency(code: string) {
  if (BUDGET_PRESETS_BY_CURRENCY[code]) return BUDGET_PRESETS_BY_CURRENCY[code];
  const sym = CURRENCY_OPTIONS.find((c) => c.code === code)?.symbol || "";
  return [
    { tier: "starter" as const, label: `Starter (${sym}Lean MVP)` },
    { tier: "standard" as const, label: `Standard (${sym}Mid-tier)` },
    { tier: "growth" as const, label: `Growth (${sym}Multi-module)` },
    { tier: "enterprise" as const, label: `Enterprise (${sym}Full Scale)` },
  ];
}

function parseBudgetParts(saved: string): { currency: string; amount: string } {
  const raw = (saved || "").trim();
  if (!raw) return { currency: "USD", amount: "" };
  for (const opt of CURRENCY_OPTIONS) {
    if (opt.code === "OTHER") continue;
    if (raw.startsWith(opt.code)) {
      return { currency: opt.code, amount: raw.slice(opt.code.length).trim() };
    }
    if (opt.symbol && raw.startsWith(opt.symbol.trim())) {
      const rest = raw.slice(opt.symbol.trim().length).trim();
      const cleaned = rest.replace(new RegExp(`\\s*\\(?${opt.code}\\)?$`, "i"), "").trim();
      return { currency: opt.code, amount: cleaned };
    }
  }
  const suffixMatch = raw.match(/\b(USD|INR|JPY|EUR|GBP|AUD|CAD|SGD|AED|CNY)\b/i);
  if (suffixMatch) {
    const code = suffixMatch[1].toUpperCase();
    return {
      currency: code,
      amount: raw.replace(suffixMatch[0], "").replace(/[$₹¥€£]/g, "").trim(),
    };
  }
  return { currency: "OTHER", amount: raw };
}

function formatBudgetForSave(currency: string, amount: string): string {
  const clean = amount.trim();
  if (!clean) return "";
  const opt = CURRENCY_OPTIONS.find((c) => c.code === currency);
  if (!opt || opt.code === "OTHER") return clean;
  if (/[$₹¥€£]|USD|INR|JPY|EUR|GBP|AUD|CAD|SGD|AED|CNY/i.test(clean)) {
    return clean;
  }
  return `${opt.symbol}${clean} (${opt.code})`;
}
import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { EmptyState } from "../../components/EmptyState";
import { GuidedWorkflow } from "../../components/GuidedWorkflow";
import { useI18n } from "../../context/LanguageContext";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { AnalysisRunResponse, ClarificationMode, ProjectDetail, RequestPreviewResponse } from "../../types";

export function ProjectRequestInputPage() {
  const { projectId: routeId } = useParams();
  const { activeProjectId, projects, refreshWorkspace, technicalView } = useProjectWorkspace();
  const { t } = useI18n();
  const navigate = useNavigate();

  const projectId = routeId || activeProjectId || projects[0]?.id || "";

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [rawText, setRawText] = useState("");
  const [stakeholderNotes, setStakeholderNotes] = useState("");
  const [targetTimeline, setTargetTimeline] = useState("");
  const [budgetCurrency, setBudgetCurrency] = useState("USD");
  const [budgetPreset, setBudgetPreset] = useState("");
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
  const [inputStep, setInputStep] = useState<1 | 2>(1);

  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [uploadedDocInfo, setUploadedDocInfo] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [assessmentReady, setAssessmentReady] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<AnalysisRunResponse | null>(null);
  const [previewReport, setPreviewReport] = useState<RequestPreviewResponse | null>(null);
  const submitLockRef = useRef(false);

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
    setAssessmentReady(false);

    api
      .getProjectDetail(projectId)
      .then((res) => {
        if (!active) return;
        setProject(res);
        setPreferredMode(res.clarification_mode || "guided");
        setAssessmentReady(res.requests.length > 0 && res.requirements.length > 0);
        const draftKey = `clarityflow_req_draft_${projectId}`;
        let restoredDraft: { rawText?: string; targetTimeline?: string } | null = null;
        try {
          const saved = sessionStorage.getItem(draftKey);
          if (saved) restoredDraft = JSON.parse(saved) as { rawText?: string; targetTimeline?: string };
        } catch {
          // ignore storage parse failure
        }
        if (res.requests.length > 0) {
          setRawText(restoredDraft?.rawText || res.requests[0].raw_text);
          setStakeholderNotes(res.requests[0].stakeholder_notes);
          setTargetTimeline(restoredDraft?.targetTimeline ?? res.requests[0].target_timeline);
          const parsedBudget = parseBudgetParts(res.requests[0].budget_range);
          setBudgetCurrency(parsedBudget.currency);
          const rawSavedBudget = res.requests[0].budget_range || "";
          const matchingPreset = getPresetsForCurrency(parsedBudget.currency).find(
            (p) => p.label === rawSavedBudget || parsedBudget.amount === p.label
          );
          if (matchingPreset) {
            setBudgetPreset(matchingPreset.label);
            setBudgetRange(matchingPreset.label);
          } else if (rawSavedBudget.trim()) {
            setBudgetPreset("__custom__");
            setBudgetRange(parsedBudget.amount || rawSavedBudget);
          } else {
            setBudgetPreset("");
            setBudgetRange("");
          }
        } else {
          setRawText(restoredDraft?.rawText || "");
          setStakeholderNotes("");
          setTargetTimeline(restoredDraft?.targetTimeline || "");
          setBudgetCurrency("USD");
          setBudgetPreset("");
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

  useEffect(() => {
    if (!projectId || !project) return;
    try {
      sessionStorage.setItem(
        `clarityflow_req_draft_${projectId}`,
        JSON.stringify({ rawText, targetTimeline })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [projectId, project, rawText, targetTimeline]);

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

  if (loading && !project) {
    return <div className="card">Loading client request workspace...</div>;
  }

  if (error && !project) {
    return (
      <div className="card" style={{ maxWidth: 680, display: "grid", gap: 12 }}>
        <div className="alert alert-error" role="alert">{error}</div>
        <div>
          <Link to="/app/client-dashboard" className="btn btn-secondary">
            <ArrowLeft size={15} />
            <span>Back to My Projects</span>
          </Link>
        </div>
      </div>
    );
  }

  const handlePreviewChanges = async () => {
    if (submitLockRef.current || previewing || analyzing) return;
    setError("");
    if (rawText.trim().length < 15) {
      setError("Please enter at least 15 characters describing the client request before previewing changes.");
      return;
    }
    submitLockRef.current = true;
    setPreviewing(true);
    try {
      const preview = await api.previewProjectRequest(projectId, {
        raw_text: rawText,
        stakeholder_notes: stakeholderNotes,
        target_timeline: targetTimeline,
        budget_range: formatBudgetForSave(budgetCurrency, budgetRange),
        replace_existing: replaceExisting,
      });
      setPreviewReport(preview);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to preview request changes.");
    } finally {
      submitLockRef.current = false;
      setPreviewing(false);
    }
  };

  const runSubmitAnalysis = async (navigateToStep3 = false) => {
    if (submitLockRef.current || analyzing) return;
    submitLockRef.current = true;
    setError("");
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
        budget_range: formatBudgetForSave(budgetCurrency, budgetRange),
        replace_existing: replaceExisting,
      });
      try {
        sessionStorage.removeItem(`clarityflow_req_draft_${projectId}`);
      } catch {
        // Ignore storage errors
      }
      if (preferredMode !== (project?.clarification_mode || "guided")) {
        void api.updateClarificationMode(projectId, {
          clarification_mode: preferredMode,
        }).catch(() => {});
      }
      if (res.extracted_count > 0 && navigateToStep3) {
        void refreshWorkspace({ silent: true });
        navigate(`/app/projects/${projectId}/analysis`);
        return;
      }
      void refreshWorkspace({ silent: true });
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
      submitLockRef.current = false;
      setAnalyzing(false);
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || analyzing || previewing) return;
    setError("");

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

    await runSubmitAnalysis(true);
  };

  const latestAnalyzedText = project?.requests?.[0]?.raw_text?.trim() || "";
  const isEditedUnanalyzed = Boolean(
    rawText.trim() && (!latestAnalyzedText || rawText.trim() !== latestAnalyzedText)
  );
  const effectiveAssessmentReady = assessmentReady && !isEditedUnanalyzed && !analyzing;

  const handleReviewAssessment = () => {
    if (!effectiveAssessmentReady || loading) return;
    if ((project?.workflow_stage ?? 1) < 3) {
      void api.updateWorkflowStage(projectId, 3).catch(() => {});
      void refreshWorkspace({ silent: true });
    }
    navigate(`/app/projects/${projectId}/analysis`);
  };

  return (
    <div>
      <GuidedWorkflow
        currentStage={2}
        project={project}
        hideStatusBar
      />

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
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
              className="btn btn-primary"
              disabled={!effectiveAssessmentReady}
              onClick={() => void handleReviewAssessment()}
            >
              <span>Continue to Step 3: Review Analysis</span>
              <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}

      {!result && effectiveAssessmentReady && (
        <div
          className="card card-compact"
          style={{
            maxWidth: 900,
            marginBottom: 14,
            background: "var(--accent-soft)",
            border: "1px solid var(--accent)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <span style={{ fontSize: "0.9rem", fontWeight: 600, color: "var(--text-primary)" }}>
            Requirements already analyzed ({project?.requirements.length ?? 0} items). Edit below or continue to Step 3.
          </span>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void handleReviewAssessment()}
          >
            <span>Continue to Step 3: Review Analysis</span>
            <ArrowRight size={14} />
          </button>
        </div>
      )}

      <div style={{ maxWidth: 900 }}>
        {/* Clean Step-by-Step Form */}
        <form onSubmit={handleAnalyze} noValidate>
          <div className="card" style={{ marginBottom: 16 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 8,
                marginBottom: 16,
                paddingBottom: 12,
                borderBottom: "1px solid var(--border-subtle)",
              }}
            >
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={`btn btn-sm ${inputStep === 1 ? "btn-primary" : "btn-secondary"}`}
                  onClick={() => setInputStep(1)}
                >
                  {t("reqPart1Tab")}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${inputStep === 2 ? "btn-primary" : "btn-secondary"}`}
                  onClick={() => {
                    if (rawText.trim().length < 15) {
                      setError("Please describe your project (at least 15 characters) first.");
                      return;
                    }
                    setError("");
                    setInputStep(2);
                  }}
                >
                  {t("reqPart2Tab")}
                </button>
              </div>
              <span style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
                {t("cpPartWord")} {inputStep} {t("ofWord")} 2
              </span>
            </div>

            {inputStep === 1 && (
              <>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                  <div style={{ display: "inline-flex", gap: 6 }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${writeMode === "free" ? "btn-primary" : "btn-secondary"}`}
                      onClick={() => setWriteMode("free")}
                    >
                      {t("reqWriteFreely")}
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${writeMode === "guided_form" ? "btn-primary" : "btn-secondary"}`}
                      onClick={() => setWriteMode("guided_form")}
                    >
                      {t("reqHelpMeWrite")}
                    </button>
                  </div>

                  {project && (
                    <label
                      className="btn btn-secondary btn-sm"
                      style={{ cursor: uploadingDoc ? "wait" : "pointer", opacity: uploadingDoc ? 0.7 : 1 }}
                      title="Upload a PDF, Word (.docx), or TXT requirements document"
                    >
                      <Upload size={14} />
                      <span>{uploadingDoc ? "Extracting PDF..." : "Upload PDF / Document"}</span>
                      <input
                        type="file"
                        accept=".pdf,.docx,.txt,.md,.csv"
                        disabled={uploadingDoc || analyzing}
                        style={{ display: "none" }}
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          if (!file || !project) return;
                          setError("");
                          setUploadedDocInfo("");
                          setUploadingDoc(true);
                          try {
                            const res = await api.extractProjectDocument(project.id, file);
                            setRawText((prev) =>
                              prev.trim() ? `${prev.trim()}\n\n${res.extracted_text}` : res.extracted_text
                            );
                            if (res.detected_timeline && !targetTimeline.trim()) {
                              setTargetTimeline(res.detected_timeline);
                            }
                            if (res.detected_budget && !budgetRange.trim()) {
                              const parsed = parseBudgetParts(res.detected_budget);
                              setBudgetCurrency(parsed.currency);
                              setBudgetPreset("__custom__");
                              setBudgetRange(res.detected_budget);
                            }
                            setPreviewReport(null);
                            setWriteMode("free");
                            setUploadedDocInfo(
                              `Extracted ${res.char_count.toLocaleString()} characters from "${res.filename}" (${res.page_count} page${res.page_count === 1 ? "" : "s"}). Review or edit below, then click Next.`
                            );
                          } catch (err) {
                            setError(err instanceof Error ? err.message : "Could not extract text from uploaded file.");
                          } finally {
                            setUploadingDoc(false);
                          }
                        }}
                      />
                    </label>
                  )}
                </div>

                {uploadedDocInfo && (
                  <div className="alert alert-success" role="status" style={{ marginBottom: 12 }}>
                    <FileText size={16} style={{ flexShrink: 0 }} />
                    <span>{uploadedDocInfo}</span>
                  </div>
                )}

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
                      Fill any questions below and click Compose:
                    </strong>
                    <input
                      className="input"
                      placeholder="1. What problem are you trying to solve?"
                      value={helpProblem}
                      onChange={(e) => setHelpProblem(e.target.value)}
                    />
                    <input
                      className="input"
                      placeholder="2. Who will use this (customers, staff, managers)?"
                      value={helpUsers}
                      onChange={(e) => setHelpUsers(e.target.value)}
                    />
                    <input
                      className="input"
                      placeholder="3. Must-have features (orders, invoices, alerts)?"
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
                      placeholder="5. Target deadline?"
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

                <div className="field" style={{ marginBottom: 10 }}>
                  <label htmlFor="req-raw">
                    {t("reqWhatDoYouWant")} <span style={{ color: "var(--danger)" }}>*</span>
                  </label>
                  <textarea
                    id="req-raw"
                    className="textarea"
                    rows={7}
                    required
                    minLength={15}
                    aria-describedby="req-raw-hint"
                    placeholder="Example: Customers should browse items, place orders, and pay in cash or online. Staff need a simple order dashboard."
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
                      justifyContent: "flex-end",
                      marginTop: 4,
                    }}
                  >
                    <span className="mono">{rawText.length} / 80,000</span>
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginTop: 16 }}>
                  <Link
                    to={project ? `/app/projects/${project.id}/setup` : "/app/projects/new"}
                    className="btn btn-secondary"
                  >
                    <ArrowLeft size={15} />
                    <span>{t("wfBack")}</span>
                  </Link>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={analyzing || previewing}
                      onClick={() => {
                        if (rawText.trim().length < 15) {
                          setError("Please write at least 15 characters describing what you need.");
                          return;
                        }
                        setError("");
                        setInputStep(2);
                      }}
                    >
                      <span>{t("reqNextDetailsBtn")}</span>
                      <ArrowRight size={16} />
                    </button>
                  </div>
                </div>
              </>
            )}

            {inputStep === 2 && (
              <>
                <div className="form-two-col" style={{ marginBottom: 12 }}>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label htmlFor="req-timeline">{t("reqTimelineLabel")}</label>
                    <input
                      id="req-timeline"
                      className="input"
                      type="text"
                      placeholder="e.g. 8 weeks, or Q3 Launch"
                      value={targetTimeline}
                      onChange={(e) => setTargetTimeline(e.target.value)}
                    />
                  </div>

                  <div className="field" style={{ marginBottom: 0 }}>
                    <label htmlFor="req-budget-preset">{t("reqBudgetLabel")}</label>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <select
                        id="req-budget-currency"
                        aria-label={t("reqCurrencyLabel")}
                        className="select"
                        style={{ width: 155, flexShrink: 0 }}
                        value={budgetCurrency}
                        onChange={(e) => {
                          const nextCurr = e.target.value;
                          setBudgetCurrency(nextCurr);
                          if (budgetPreset && budgetPreset !== "__custom__") {
                            setBudgetPreset("");
                            setBudgetRange("");
                          }
                        }}
                      >
                        {CURRENCY_OPTIONS.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                      <select
                        id="req-budget-preset"
                        aria-label="Budget Range Preset"
                        className="select"
                        style={{ flex: 1, minWidth: 180 }}
                        value={budgetPreset}
                        onChange={(e) => {
                          const val = e.target.value;
                          setBudgetPreset(val);
                          if (val === "__custom__") {
                            setBudgetRange("");
                          } else {
                            setBudgetRange(val);
                          }
                        }}
                      >
                        <option value="">Select budget range or enter custom...</option>
                        {getPresetsForCurrency(budgetCurrency).map((p) => (
                          <option key={p.tier} value={p.label}>
                            {p.label}
                          </option>
                        ))}
                        <option value="__custom__">Enter my own amount...</option>
                      </select>
                    </div>
                    {(budgetPreset === "__custom__" || (budgetRange && budgetPreset === "")) && (
                      <input
                        id="req-budget"
                        className="input"
                        type="text"
                        style={{ marginTop: 8 }}
                        placeholder="Enter exact amount (e.g. 25,000 or 50,000 - 80,000)"
                        value={budgetRange}
                        onChange={(e) => setBudgetRange(e.target.value)}
                      />
                    )}
                  </div>
                </div>

                <div className="field" style={{ marginBottom: 12 }}>
                  <label htmlFor="req-notes">{t("reqNotesLabel")}</label>
                  <textarea
                    id="req-notes"
                    className="textarea"
                    rows={2}
                    placeholder="Optional: current workflow or special constraints..."
                    value={stakeholderNotes}
                    onChange={(e) => setStakeholderNotes(e.target.value)}
                  />
                </div>

                {project && project.requests.length > 0 && (
                  <div
                    style={{
                      marginBottom: 14,
                      padding: "10px 12px",
                      borderRadius: 6,
                      background: "var(--bg-page)",
                      border: "1px solid var(--border-subtle)",
                      fontSize: "0.86rem",
                    }}
                  >
                    <div style={{ fontWeight: 600, marginBottom: 6 }}>
                      Re-analysis Option (Version {project.requests.length} already exists)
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
                        <span>Compare with previous version</span>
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
                        <span>Replace unconfirmed drafts</span>
                      </label>
                    </div>
                  </div>
                )}

                {previewReport && (
                  <div
                    style={{
                      marginBottom: 14,
                      padding: "14px",
                      borderRadius: 8,
                      background: "var(--accent-soft)",
                      border: "1px solid var(--border-strong)",
                    }}
                  >
                    <div style={{ fontWeight: 700, marginBottom: 8 }}>
                      Change Preview ({replaceExisting ? "Replace unconfirmed drafts" : "Compare changes"})
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                      <span className="badge badge-confirmed">Added: {previewReport.added.length}</span>
                      <span className="badge badge-ambiguous">Changed: {previewReport.changed.length}</span>
                      <span className="badge badge-conflicting">Removed: {previewReport.removed.length}</span>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => void runSubmitAnalysis(true)}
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
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {technicalView && (
                  <div
                    className="card card-compact"
                    style={{ marginBottom: 14, background: "var(--bg-page)", border: "1px solid var(--accent)" }}
                  >
                    <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--accent)", marginBottom: 4 }}>
                      TECHNICAL PIPELINE SETTINGS
                    </div>
                    <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                      Engine: Deterministic YAML Rules + Semantic Embeddings · Input: {rawText.length} chars (batch chunking up to 80,000) · Target Profile: <span className="mono">{project?.domain || "Auto-detect"}</span>
                    </div>
                  </div>
                )}

                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginTop: 16 }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setInputStep(1)}
                    disabled={analyzing}
                  >
                    <ArrowLeft size={15} />
                    <span>{t("wfBack")}</span>
                  </button>

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={analyzing || previewing || loading}
                    >
                      <Sparkles size={16} />
                      <span>
                        {analyzing
                          ? analysisPhase || t("reqBtnAnalyzing")
                          : project && project.requests.length > 0 && !previewReport
                            ? `${t("reqBtnPreview")} & Continue to Step 3`
                            : "Analyze & Continue to Step 3"}
                      </span>
                      <ArrowRight size={15} />
                    </button>

                    {effectiveAssessmentReady && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={analyzing || loading}
                        onClick={() => void handleReviewAssessment()}
                      >
                        <span>Next: {t("reqBtnContinueReview")}</span>
                        <ArrowRight size={16} />
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
