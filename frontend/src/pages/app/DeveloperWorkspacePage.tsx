import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Code2,
  Cpu,
  FileDown,
  GitBranch,
  Layers,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { BudgetAssessmentCard } from "../../components/BudgetAssessmentCard";
import { IntelligenceScorePanel } from "../../components/CertaintyMeter";
import { EmptyState } from "../../components/EmptyState";
import { ExpertRecommendationCard, ReadinessAssessmentCard } from "../../components/ExpertRecommendationCard";
import { PriorityBadge, RequirementStatusBadge } from "../../components/StatusBadge";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { ProjectDetail } from "../../types";

export function DeveloperWorkspacePage() {
  const { projectId: routeId } = useParams();
  const navigate = useNavigate();
  const { activeProjectId, projects, setTechnicalView } = useProjectWorkspace();
  const projectId = routeId || activeProjectId || projects[0]?.id || "";

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [techStats, setTechStats] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState<"architecture" | "requirements" | "dependencies" | "deliverables">("architecture");
  const [reqFilter, setReqFilter] = useState<"all" | "functional" | "non_functional">("all");
  const [downloadingPkg, setDownloadingPkg] = useState(false);

  const loadWorkspace = useCallback(async () => {
    if (!projectId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const [detail, tech] = await Promise.all([
        api.getProjectDetail(projectId),
        api.getTechnicalWorkspace(projectId),
      ]);
      setProject(detail);
      setTechStats(tech);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Developer Workspace access requires an authorized developer role or completed demo brief handover."
      );
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const handleReturnCustomer = () => {
    setTechnicalView(false);
    if (projectId) {
      navigate(`/app/projects/${projectId}/brief`);
    } else {
      navigate("/app/client-dashboard");
    }
  };

  const handleDownloadHandover = async () => {
    if (!project || downloadingPkg) return;
    setDownloadingPkg(true);
    try {
      const pkg = await api.getHandoverPackage(project.id);
      const blob = new Blob([JSON.stringify(pkg, null, 2)], {
        type: "application/json;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const safeName = project.title.replace(/[^a-zA-Z0-9_-]+/g, "_") || "ClarityFlow";
      a.download = `${safeName}_Developer_Handover.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to download handover package.");
    } finally {
      setDownloadingPkg(false);
    }
  };

  if (!projectId) {
    return (
      <EmptyState
        icon={Code2}
        title="No project selected"
        description="Complete Stage 5 on a project and click Hand Over to Development to open its technical workspace."
        action={
          <Link to="/app/client-dashboard" className="btn btn-primary">
            Go to My Projects
          </Link>
        }
      />
    );
  }

  if (loading) {
    return <div className="card">Loading Developer Workspace & technical specifications...</div>;
  }

  if (error || !project) {
    return (
      <div className="card" style={{ display: "grid", gap: 12 }}>
        <div className="alert alert-error">{error || "Developer Workspace unavailable."}</div>
        <div>
          <button type="button" className="btn btn-secondary" onClick={handleReturnCustomer}>
            <ArrowLeft size={15} />
            <span>Return to Customer Mode</span>
          </button>
        </div>
      </div>
    );
  }

  const reqs = project.requirements || [];
  const links = project.links || [];
  const impactFlags = project.impact_flags || [];
  const devPlan = project.developer_recommendations;
  const isNfr = (c: string) => ["non_functional", "security_compliance", "constraint"].includes(c);
  const filteredReqs = reqs.filter((r) => {
    if (reqFilter === "functional") return !isNfr(r.category);
    if (reqFilter === "non_functional") return isNfr(r.category);
    return true;
  });

  const unresolvedTech = reqs.filter((r) =>
    ["conflicting", "missing", "ambiguous", "unresolved"].includes(r.status)
  );

  return (
    <div>
      {/* Developer Mode Header & Seamless Switch Back to Customer Mode */}
      <div className="page-header">
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span className="badge badge-confirmed">
              <Code2 size={13} /> Developer Mode · Technical Workspace
            </span>
            {project.is_scope_frozen ? (
              <span className="badge badge-client_selected">
                <ShieldCheck size={13} /> Approved Scope v{project.approved_scope_version ?? 1}
              </span>
            ) : (
              <span className="badge badge-ambiguous">Draft Technical Baseline</span>
            )}
          </div>
          <h1 className="page-title" style={{ marginTop: 6 }}>
            {project.title} — Technical Handover
          </h1>
          <p className="page-subtitle">
            {project.domain} · {reqs.length} structured requirements · {links.length} dependency link(s) · {project.deliverables.length} deliverables
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleReturnCustomer}
          >
            <ArrowLeft size={14} />
            <span>Return to Customer Mode</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void api.downloadBriefPdf(project.id, `${project.title}_Brief.pdf`)}
          >
            <FileDown size={14} />
            <span>Export PDF Brief</span>
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={downloadingPkg}
            onClick={() => void handleDownloadHandover()}
          >
            <FileDown size={14} />
            <span>{downloadingPkg ? "Exporting..." : "Download Handover Package (.json)"}</span>
          </button>
        </div>
      </div>

      {/* Workspace Navigation Tabs (Separate from 5 customer stages) */}
      <div className="card card-compact" style={{ marginBottom: 16, display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === "architecture" ? "btn-primary" : "btn-secondary"}`}
          onClick={() => setActiveTab("architecture")}
        >
          <Cpu size={14} />
          <span>Architecture, Roles & Feasibility</span>
        </button>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === "requirements" ? "btn-primary" : "btn-secondary"}`}
          onClick={() => setActiveTab("requirements")}
        >
          <Layers size={14} />
          <span>Technical Requirements ({reqs.length})</span>
        </button>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === "dependencies" ? "btn-primary" : "btn-secondary"}`}
          onClick={() => setActiveTab("dependencies")}
        >
          <GitBranch size={14} />
          <span>Dependencies, Change Impact & Risks ({links.length})</span>
        </button>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === "deliverables" ? "btn-primary" : "btn-secondary"}`}
          onClick={() => setActiveTab("deliverables")}
        >
          <CheckCircle2 size={14} />
          <span>Deliverables, Criteria & Register ({project.deliverables.length})</span>
        </button>
      </div>

      {activeTab === "architecture" && (
        <div style={{ display: "grid", gap: 16 }}>
          <ReadinessAssessmentCard readiness={project.readiness_assessment} />

          <BudgetAssessmentCard
            assessment={project.budget_assessment}
            technicalView
          />

          <div className="card card-compact">
            <IntelligenceScorePanel
              extractionConfidence={project.extraction_confidence}
              requirementCompleteness={project.requirement_completeness}
              conflictSeverity={project.conflict_severity}
              conflictCount={project.conflict_count}
              riskCount={project.risk_count}
              riskSeverity={project.risk_severity}
              clarificationProgress={project.clarification_progress}
              deliverableApprovalProgress={project.deliverable_approval_progress}
              certaintyScore={project.certainty_score}
              certaintyExplanation={project.certainty_explanation}
              metricsBreakdown={project.metrics_breakdown}
              pendingQuestionsCount={project.pending_questions_count}
              deferredQuestionsCount={project.deferred_questions_count}
              answeredQuestionsCount={project.clarifications.filter((q) => q.status === "answered").length}
            />
          </div>

          {devPlan && (
            <div className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
                <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700 }}>
                  Architecture, Tech Stack & Team Composition
                </h2>
                <span className="badge badge-client_selected">
                  Complexity: {devPlan.complexity_level}
                </span>
              </div>
              <p style={{ margin: "0 0 12px", fontSize: "0.84rem", color: "var(--text-secondary)" }}>
                {devPlan.indicative_note}
              </p>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 10, marginBottom: 14 }}>
                {devPlan.recommended_roles.map((r) => (
                  <div key={r.role} style={{ padding: 10, borderRadius: 8, border: "1px solid var(--border-subtle)", background: "var(--bg-page)" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: "0.88rem" }}>
                      <Users size={14} style={{ color: "var(--accent)" }} />
                      <span>{r.count}x {r.role}</span>
                    </div>
                    <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)", marginTop: 4 }}>{r.why}</div>
                    {r.skills.length > 0 && (
                      <div style={{ marginTop: 6, display: "flex", flexWrap: "wrap", gap: 4 }}>
                        {r.skills.map((sk) => (
                          <span key={sk} className="badge badge-neutral" style={{ fontSize: "0.7rem" }}>
                            {sk}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div style={{ display: "grid", gap: 10, fontSize: "0.86rem" }}>
                {devPlan.architecture_options.length > 0 && (
                  <div>
                    <strong>Recommended Architecture Options:</strong>
                    <ul style={{ margin: "4px 0 0", paddingLeft: 18, color: "var(--text-secondary)" }}>
                      {devPlan.architecture_options.map((opt, idx) => (
                        <li key={idx}>{opt}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {devPlan.key_integrations.length > 0 && (
                  <div>
                    <strong>Integration Endpoints:</strong>{" "}
                    <span style={{ color: "var(--text-secondary)" }}>{devPlan.key_integrations.join(" · ")}</span>
                  </div>
                )}
                {devPlan.security_considerations.length > 0 && (
                  <div>
                    <strong>Security & Non-Functional Baseline:</strong>
                    <ul style={{ margin: "4px 0 0", paddingLeft: 18, color: "var(--text-secondary)" }}>
                      {devPlan.security_considerations.map((s, idx) => (
                        <li key={idx}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
              {techStats && (
                <div style={{ marginTop: 10, fontSize: "0.78rem", color: "var(--text-muted)" }} className="mono">
                  Server Snapshot Stats: {String(techStats.requirements_count ?? reqs.length)} reqs · {String(techStats.dependency_links_count ?? links.length)} links · {String(techStats.impact_flags_open ?? 0)} open impact flags
                </div>
              )}
            </div>
          )}

          {(project.expert_recommendations || []).filter((r) => r.decision_status !== "dismissed").map((rec) => (
            <ExpertRecommendationCard key={rec.key} rec={rec} technicalView isOwner={false} />
          ))}
        </div>
      )}

      {activeTab === "requirements" && (
        <div className="card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
            <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700 }}>
              Structured Requirements & Source Traceability
            </h2>
            <div style={{ display: "flex", gap: 6 }}>
              <button type="button" className={`btn btn-sm ${reqFilter === "all" ? "btn-primary" : "btn-secondary"}`} onClick={() => setReqFilter("all")}>
                All ({reqs.length})
              </button>
              <button type="button" className={`btn btn-sm ${reqFilter === "functional" ? "btn-primary" : "btn-secondary"}`} onClick={() => setReqFilter("functional")}>
                Functional ({reqs.filter((r) => !isNfr(r.category)).length})
              </button>
              <button type="button" className={`btn btn-sm ${reqFilter === "non_functional" ? "btn-primary" : "btn-secondary"}`} onClick={() => setReqFilter("non_functional")}>
                Non-Functional ({reqs.filter((r) => isNfr(r.category)).length})
              </button>
            </div>
          </div>
          <div style={{ display: "grid", gap: 10 }}>
            {filteredReqs.map((r) => (
              <div key={r.id} className="card card-compact" style={{ background: "var(--bg-page)" }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 4 }}>
                  <span className="mono" style={{ fontWeight: 700, color: "var(--accent)", fontSize: "0.8rem" }}>{r.code}</span>
                  <RequirementStatusBadge status={r.status} />
                  <PriorityBadge priority={r.priority} />
                  <span className="badge badge-neutral">{r.category} · {Math.round((r.confidence || 0) * 100)}%</span>
                </div>
                <strong style={{ display: "block", fontSize: "0.95rem" }}>{r.title}</strong>
                <p style={{ margin: "2px 0 0", fontSize: "0.85rem", color: "var(--text-secondary)" }}>{r.description}</p>
                {r.source_statement && (
                  <div style={{ marginTop: 6, fontSize: "0.78rem", color: "var(--text-muted)" }}>
                    <strong>Client Source Quote:</strong> &ldquo;{r.source_statement}&rdquo;
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === "dependencies" && (
        <div style={{ display: "grid", gap: 16 }}>
          <div className="card">
            <h2 style={{ margin: "0 0 10px", fontSize: "1.1rem", fontWeight: 700 }}>
              Dependency Graph & Change-Impact Flags
            </h2>
            {links.length === 0 ? (
              <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.88rem" }}>No dependency edges recorded yet.</p>
            ) : (
              <div style={{ display: "grid", gap: 8 }}>
                {links.map((l) => (
                  <div key={l.id} style={{ padding: 10, borderRadius: 8, border: "1px solid var(--border-subtle)", background: "var(--bg-page)", fontSize: "0.85rem" }}>
                    <strong>{l.source_label}</strong> → <span className="badge badge-client_selected">{l.link_type}</span> → <strong>{l.target_label}</strong>
                    {l.reason && <div style={{ color: "var(--text-secondary)", marginTop: 3 }}>{l.reason}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            <h2 style={{ margin: "0 0 10px", fontSize: "1.1rem", fontWeight: 700 }}>
              Open Impact Flags ({impactFlags.filter((f) => f.status === "open").length}) & Unresolved Technical Decisions ({unresolvedTech.length})
            </h2>
            {impactFlags.filter((f) => f.status === "open").length === 0 && unresolvedTech.length === 0 ? (
              <div className="alert alert-success">No open dependency change impacts or unresolved technical blockers.</div>
            ) : (
              <div style={{ display: "grid", gap: 8 }}>
                {impactFlags
                  .filter((f) => f.status === "open")
                  .map((f) => (
                    <div key={f.id} className="alert alert-warning" style={{ margin: 0, flexDirection: "column", alignItems: "flex-start" }}>
                      <strong><AlertTriangle size={14} /> Impact Flag: {f.trigger_code} → {f.target_label}</strong>
                      <span style={{ fontSize: "0.82rem" }}>{f.path_explanation}</span>
                    </div>
                  ))}
                {unresolvedTech.map((r) => (
                  <div key={r.id} style={{ padding: 10, borderRadius: 8, border: "1px solid var(--border-subtle)", fontSize: "0.84rem" }}>
                    <span className="mono" style={{ marginRight: 6 }}>{r.code}</span>
                    <strong>{r.title}</strong>{" "}
                    <span className="badge badge-conflicting"><ShieldAlert size={11} /> {r.status}</span>
                    {r.rationale && <div style={{ color: "var(--text-secondary)", marginTop: 3 }}>{r.rationale}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "deliverables" && (
        <div style={{ display: "grid", gap: 16 }}>
          <div className="card">
            <h2 style={{ margin: "0 0 10px", fontSize: "1.1rem", fontWeight: 700 }}>
              Requirement-to-Deliverable Traceability & Acceptance Criteria
            </h2>
            <div style={{ display: "grid", gap: 8 }}>
              {(project.traceability_matrix || []).map((row) => (
                <div key={row.requirement_id} style={{ padding: 10, borderRadius: 8, border: "1px solid var(--border-subtle)", background: "var(--bg-page)", fontSize: "0.84rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                    <strong><span className="mono">{row.requirement_code}</span>: {row.requirement_title}</strong>
                    <span className={`badge ${row.criteria_status === "confirmed" ? "badge-confirmed" : "badge-ambiguous"}`}>
                      {row.criteria_status === "confirmed" ? "Confirmed Criteria" : "Proposed Criteria"}
                    </span>
                  </div>
                  <div style={{ color: "var(--text-secondary)", marginTop: 4 }}>
                    <strong>Deliverables:</strong> {row.deliverable_titles.join(", ") || "Unmapped"}
                  </div>
                  <div style={{ color: "var(--text-secondary)", marginTop: 2 }}>
                    <strong>Acceptance Criteria:</strong> {row.acceptance_criteria}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {project.decision_register && (
            <div className="card">
              <h2 style={{ margin: "0 0 10px", fontSize: "1.1rem", fontWeight: 700 }}>
                Permanent Decision & Assumption Register
              </h2>
              <div style={{ display: "grid", gap: 6 }}>
                {project.decision_register.entries.slice(0, 30).map((e, i) => (
                  <div key={i} style={{ padding: 8, borderRadius: 6, border: "1px solid var(--border-subtle)", fontSize: "0.82rem" }}>
                    <strong>{e.item}</strong> <span className="badge badge-neutral">{e.status} · {e.actor}</span>
                    {e.rationale && <div style={{ color: "var(--text-secondary)", marginTop: 2 }}>{e.rationale}</div>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
