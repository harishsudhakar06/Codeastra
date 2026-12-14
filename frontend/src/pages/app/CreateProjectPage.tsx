import { ArrowLeft, Building2, Factory, Globe, GraduationCap, HelpCircle, Palette, ShoppingBag, Smartphone, Stethoscope, Truck, Workflow } from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../../api/client";
import { GuidedWorkflow } from "../../components/GuidedWorkflow";
import { useAuth } from "../../context/AuthContext";
import { useI18n } from "../../context/LanguageContext";
import { useProjectWorkspace } from "../../context/ProjectContext";
import type { DomainCatalogItem, ProjectSummary } from "../../types";

const FALLBACK_DOMAINS: DomainCatalogItem[] = [
  { name: "Auto-detect", subdomains: [], modules: [], default_roles: [] },
  { name: "Logistics and Supply Chain", subdomains: ["Warehouse & Yard Ops", "Last-Mile Fulfillment", "Cold Chain Freight"], modules: [], default_roles: [] },
  { name: "Healthcare and Hospitals", subdomains: ["Outpatient Clinic", "Hospital EMR & Bed Management", "Pharmacy & Lab"], modules: [], default_roles: [] },
  { name: "Education, Schools and Colleges", subdomains: ["K-12 School ERP", "University LMS", "Campus Events & Fests"], modules: [], default_roles: [] },
  { name: "Libraries and Information Management", subdomains: ["Public / University Library", "Digital Archives & Lending"], modules: [], default_roles: [] },
  { name: "Retail and E-commerce", subdomains: ["B2B Wholesale Portal", "D2C Storefront", "Multi-Vendor Marketplace"], modules: [], default_roles: [] },
  { name: "Manufacturing and Industrial Operations", subdomains: ["Production Line Telemetry", "Quality Control", "Predictive Maintenance"], modules: [], default_roles: [] },
  { name: "Banking and Financial Services", subdomains: ["Commercial Lending", "Payments & Treasury", "Risk & Compliance"], modules: [], default_roles: [] },
  { name: "Agriculture and Farm Management", subdomains: ["Crop & Field Ops", "Agri-Supply Traceability"], modules: [], default_roles: [] },
  { name: "Construction and Infrastructure", subdomains: ["Site Execution & BOQ", "Subcontractor Billing"], modules: [], default_roles: [] },
  { name: "Hospitality and Tourism", subdomains: ["Hotel PMS & Booking", "Tour & Itinerary Ops"], modules: [], default_roles: [] },
  { name: "Human Resources and Workforce Management", subdomains: ["Payroll & Attendance", "Talent & Performance"], modules: [], default_roles: [] },
  { name: "Government and Public Services", subdomains: ["Citizen Portal & Permits", "Case Management"], modules: [], default_roles: [] },
  { name: "Transportation and Fleet Management", subdomains: ["Dispatch & Telematics", "Driver Scheduling"], modules: [], default_roles: [] },
  { name: "Real Estate and Property Management", subdomains: ["Leasing & Tenant Portal", "Facility Maintenance"], modules: [], default_roles: [] },
  { name: "General Business Management", subdomains: ["B2B SaaS Portal", "Internal Operations ERP"], modules: [], default_roles: [] },
  { name: "Custom Domain", subdomains: [], modules: [], default_roles: [] },
];

export function CreateProjectPage() {
  const { projectId } = useParams();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const { t, translateDomain } = useI18n();
  const { projects, refreshWorkspace, setActiveProjectId, syncProjectSummary, technicalView } = useProjectWorkspace();
  const navigate = useNavigate();

  const existingProject: ProjectSummary | null = projectId
    ? projects.find((p) => p.id === projectId) || null
    : null;

  const [title, setTitle] = useState("");
  const [clientName, setClientName] = useState(user?.organization || "");
  const [projectType, setProjectType] = useState(() => searchParams.get("type") || "Website / Web App");
  const [domain, setDomain] = useState("Auto-detect");
  const [subdomain, setSubdomain] = useState("");
  const [customDomain, setCustomDomain] = useState("");
  const [secondaryDomains, setSecondaryDomains] = useState<string[]>([]);
  const [domainCatalog, setDomainCatalog] = useState<DomainCatalogItem[]>(FALLBACK_DOMAINS);
  const [showMoreDomains, setShowMoreDomains] = useState(false);
  const [formStep, setFormStep] = useState<1 | 2>(1);
  const [showOptional, setShowOptional] = useState(false);
  const [summary, setSummary] = useState("");
  const [loadingExisting, setLoadingExisting] = useState(Boolean(projectId));
  const [loadedProject, setLoadedProject] = useState<ProjectSummary | null>(existingProject);
  const [error, setError] = useState("");
  const [savedNotice, setSavedNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  useEffect(() => {
    api.getSupportedDomains().then((items) => {
      if (Array.isArray(items) && items.length > 0) {
        setDomainCatalog(items);
      }
    }).catch(() => {
      // Keep fallback domain catalog
    });
  }, []);

  useEffect(() => {
    if (!projectId) {
      setLoadedProject(null);
      setTitle("");
      setClientName(user?.organization || "");
      setProjectType(searchParams.get("type") || "Website / Web App");
      setDomain("Auto-detect");
      setSubdomain("");
      setCustomDomain("");
      setSecondaryDomains([]);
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
        const ctx = (res.detected_context || {}) as Record<string, unknown>;
        const rawCustom = String(ctx.custom_domain || "");
        if (rawCustom && res.domain === rawCustom) {
          setDomain("Custom Domain");
          setCustomDomain(rawCustom);
        } else {
          setDomain(res.domain || "Auto-detect");
          setCustomDomain(rawCustom);
        }
        setSubdomain(String(ctx.subdomain || ""));
        if (typeof ctx.project_type === "string" && ctx.project_type) {
          setProjectType(ctx.project_type);
        }
        setSecondaryDomains(Array.isArray(ctx.secondary_domains) ? (ctx.secondary_domains as string[]) : []);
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
    if (submitLockRef.current || submitting) return false;
    setError("");
    setSavedNotice("");
    const cleanedTitle = title.trim();
    if (cleanedTitle.length < 3 || !/[^\W_]{2,}/u.test(cleanedTitle)) {
      setError("Project title must be at least 3 readable characters.");
      return false;
    }
    submitLockRef.current = true;
    setSubmitting(true);
    try {
      if (domain === "Custom Domain" && !customDomain.trim()) {
        setError("Enter your custom domain name or choose one of the industry profiles.");
        return false;
      }
      if (loadedProject) {
        const updated = await api.updateProject(loadedProject.id, {
          title: cleanedTitle,
          client_name: clientName.trim(),
          domain,
          subdomain: subdomain.trim(),
          secondary_domains: secondaryDomains,
          custom_domain: customDomain.trim(),
          project_type: projectType,
          summary: summary.trim(),
        });
        setLoadedProject(updated);
        await refreshWorkspace();
        setSavedNotice("Project details updated.");
        return true;
      }

      const created = await api.createProject({
        title: cleanedTitle,
        client_name: clientName.trim(),
        domain,
        subdomain: subdomain.trim(),
        secondary_domains: secondaryDomains,
        custom_domain: customDomain.trim(),
        project_type: projectType,
        summary: summary.trim(),
      });
      syncProjectSummary(created);
      setActiveProjectId(created.id);
      void refreshWorkspace({ silent: true });
      navigate(`/app/projects/${created.id}/request`);
      return false;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save project.");
      return false;
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  if (projectId && loadingExisting) {
    return <div className="card">Loading project setup...</div>;
  }

  if (projectId && error && !loadedProject) {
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
      <GuidedWorkflow
        currentStage={1}
        project={loadedProject}
        hideStatusBar
        onContinue={saveAndContinue}
      />

      <div className="card">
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
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className={`btn btn-sm ${formStep === 1 ? "btn-primary" : "btn-secondary"}`}
              onClick={() => setFormStep(1)}
            >
              {t("cpPart1Tab")}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${formStep === 2 ? "btn-primary" : "btn-secondary"}`}
              onClick={() => {
                if (title.trim().length < 3) {
                  setError("Please enter a project title (at least 3 characters) first.");
                  return;
                }
                setError("");
                setFormStep(2);
              }}
            >
              {t("cpPart2Tab")}
            </button>
          </div>
          <span style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
            {t("cpPartWord")} {formStep} {t("ofWord")} 2
          </span>
        </div>

        {error && <div className="alert alert-error">{error}</div>}
        {savedNotice && <div className="alert alert-success">{savedNotice}</div>}

        {loadingExisting ? (
          <p style={{ margin: 0, color: "var(--text-muted)" }}>{t("loadingText")}</p>
        ) : (
          <form onSubmit={handleSubmit}>
            {formStep === 1 && (
              <>
                <div className="field">
                  <label htmlFor="proj-title">
                    {t("cpNameQuestion")} <span style={{ color: "var(--danger)" }}>*</span>
                  </label>
                  <input
                    id="proj-title"
                    className="input"
                    type="text"
                    required
                    minLength={3}
                    placeholder={t("cpNamePlaceholder")}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label>{t("cpCompanyLabel")}</label>
                  <input
                    id="proj-client"
                    className="input"
                    type="text"
                    placeholder={t("cpCompanyPlaceholder")}
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label>What type of requirement is this? (Website, Mobile App, Logo, etc.)</label>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
                    {[
                      { value: "Website / Web App", label: "Website / Web App", icon: Globe },
                      { value: "Mobile App", label: "Mobile App", icon: Smartphone },
                      { value: "Logo & Brand Identity", label: "Logo & Brand Design", icon: Palette },
                      { value: "Software & Automation", label: "Software / Automation", icon: Workflow },
                      { value: "Custom Solution", label: "Other / Custom", icon: HelpCircle },
                    ].map((opt) => {
                      const TypeIcon = opt.icon;
                      const selected = projectType === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setProjectType(opt.value)}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            minHeight: 44,
                            padding: "8px 10px",
                            borderRadius: 10,
                            border: selected ? "2px solid var(--accent)" : "1px solid var(--border-strong)",
                            background: selected ? "var(--accent-soft)" : "var(--bg-surface)",
                            color: "var(--text-primary)",
                            fontWeight: selected ? 700 : 500,
                            fontSize: "0.86rem",
                            cursor: "pointer",
                            textAlign: "left",
                          }}
                        >
                          <TypeIcon size={16} style={{ color: "var(--accent)", flexShrink: 0 }} />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div style={{ display: "flex", gap: 10, justifyContent: "space-between", marginTop: 18 }}>
                  <Link to="/app/client-dashboard" className="btn btn-secondary">
                    <ArrowLeft size={15} />
                    <span>{t("wfBack")}</span>
                  </Link>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      if (title.trim().length < 3) {
                        setError("Project title must be at least 3 characters.");
                        return;
                      }
                      setError("");
                      setFormStep(2);
                    }}
                  >
                    {t("cpNextBusinessBtn")}
                  </button>
                </div>
              </>
            )}

            {formStep === 2 && (
              <>
                <div className="field">
                  <label>{t("cpBusinessQuestion")}</label>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, marginBottom: 10 }}>
                    {[
                      { value: "Retail and E-commerce", label: t("domainShop"), icon: ShoppingBag },
                      { value: "Healthcare and Hospitals", label: t("domainHospital"), icon: Stethoscope },
                      { value: "Logistics and Supply Chain", label: t("domainLogistics"), icon: Truck },
                      { value: "Education, Schools and Colleges", label: t("domainEducation"), icon: GraduationCap },
                      { value: "Manufacturing and Industrial Operations", label: t("domainManufacturing"), icon: Factory },
                      { value: "Auto-detect", label: t("domainOther"), icon: HelpCircle },
                    ].map((tile) => {
                      const TileIcon = tile.icon;
                      const activeTile = domain === tile.value;
                      return (
                        <button
                          key={tile.value}
                          type="button"
                          onClick={() => {
                            setDomain(tile.value);
                            setSubdomain("");
                          }}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            minHeight: 48,
                            padding: "10px 12px",
                            borderRadius: 10,
                            border: activeTile ? "2px solid var(--accent)" : "1px solid var(--border-strong)",
                            background: activeTile ? "var(--accent-soft)" : "var(--bg-surface)",
                            color: "var(--text-primary)",
                            fontWeight: activeTile ? 700 : 500,
                            fontSize: "0.9rem",
                            cursor: "pointer",
                            textAlign: "left",
                          }}
                        >
                          <TileIcon size={17} style={{ color: "var(--accent)", flexShrink: 0 }} />
                          <span>{tile.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setShowMoreDomains((v) => !v)}
                    >
                      <Building2 size={14} />
                      <span>{showMoreDomains ? t("cpHideIndustries") : t("cpMoreIndustries")}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setShowOptional((v) => !v)}
                    >
                      {showOptional ? t("cpHideOptional") : t("cpAddOptional")}
                    </button>
                  </div>

                  {showMoreDomains && (
                    <select
                      id="proj-domain"
                      className="select"
                      style={{ marginTop: 10 }}
                      value={domain}
                      onChange={(e) => {
                        setDomain(e.target.value);
                        setSubdomain("");
                      }}
                    >
                      {domainCatalog.map((opt) => (
                        <option key={opt.name} value={opt.name}>
                          {translateDomain(opt.name)}
                        </option>
                      ))}
                      {!domainCatalog.some((d) => d.name === domain) && domain && (
                        <option value={domain}>{translateDomain(domain)}</option>
                      )}
                    </select>
                  )}

                  {loadedProject && domain !== loadedProject.domain && (
                    <div className="alert alert-info" style={{ marginTop: 10, marginBottom: 0 }}>
                      <strong>Domain change preview:</strong> Saving will switch domain rules from{" "}
                      <em>{translateDomain(loadedProject.domain)}</em> to <em>{translateDomain(domain)}</em> while keeping your confirmed requirements.
                    </div>
                  )}
                </div>

                {domain === "Custom Domain" && (
                  <div className="field">
                    <label htmlFor="proj-custom-domain">
                      Custom Industry Name <span style={{ color: "var(--danger)" }}>*</span>
                    </label>
                    <input
                      id="proj-custom-domain"
                      className="input"
                      type="text"
                      placeholder="e.g. Veterinary Clinic, Legal Services"
                      value={customDomain}
                      onChange={(e) => setCustomDomain(e.target.value)}
                    />
                  </div>
                )}

                {(showOptional || technicalView) && (
                  <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--border-subtle)" }}>
                    <div className="form-two-col">
                      <div className="field">
                        <label htmlFor="proj-subdomain">Focus Area (Optional)</label>
                        <input
                          id="proj-subdomain"
                          className="input"
                          list="subdomain-suggestions"
                          placeholder="e.g. Online Grocery Store, Outpatient Clinic"
                          value={subdomain}
                          onChange={(e) => setSubdomain(e.target.value)}
                        />
                        <datalist id="subdomain-suggestions">
                          {(domainCatalog.find((d) => d.name === domain)?.subdomains || []).map((sd) => (
                            <option key={sd} value={sd} />
                          ))}
                        </datalist>
                      </div>

                      <div className="field">
                        <label>Supporting Areas (Optional)</label>
                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            gap: 6,
                            padding: "8px 10px",
                            border: "1px solid var(--border-subtle)",
                            borderRadius: 6,
                            background: "var(--bg-page)",
                            maxHeight: 96,
                            overflowY: "auto",
                          }}
                        >
                          {domainCatalog
                            .filter((d) => d.name !== "Auto-detect" && d.name !== "Custom Domain" && d.name !== domain)
                            .map((d) => {
                              const checked = secondaryDomains.includes(d.name);
                              return (
                                <label
                                  key={d.name}
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 4,
                                    fontSize: "0.75rem",
                                    padding: "2px 6px",
                                    borderRadius: 4,
                                    background: checked ? "var(--accent-soft)" : "var(--bg-surface)",
                                    border: "1px solid var(--border-subtle)",
                                    cursor: "pointer",
                                  }}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={(e) =>
                                      setSecondaryDomains((prev) =>
                                        e.target.checked
                                          ? [...prev, d.name]
                                          : prev.filter((item) => item !== d.name)
                                      )
                                    }
                                  />
                                  <span>{translateDomain(d.name)}</span>
                                </label>
                              );
                            })}
                        </div>
                      </div>
                    </div>

                    <div className="field" style={{ marginBottom: 0 }}>
                      <label htmlFor="proj-summary">Short Project Goal (Optional)</label>
                      <textarea
                        id="proj-summary"
                        className="textarea"
                        rows={2}
                        placeholder="One sentence describing what you want to achieve..."
                        value={summary}
                        onChange={(e) => setSummary(e.target.value)}
                      />
                    </div>
                  </div>
                )}

                {technicalView && (
                  <div
                    className="card card-compact"
                    style={{
                      marginTop: 14,
                      background: "var(--bg-page)",
                      border: "1px solid var(--accent)",
                    }}
                  >
                    <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--accent)", marginBottom: 6 }}>
                      TECHNICAL DOMAIN PROFILE &amp; RULE ENGINE CONFIG
                    </div>
                    {(() => {
                      const prof = domainCatalog.find((d) => d.name === domain);
                      return (
                        <div style={{ display: "grid", gap: 4, fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                          <div>
                            <strong>Selected Rule Profile:</strong> <span className="mono">{domain}</span>
                          </div>
                          <div>
                            <strong>Default Modules:</strong>{" "}
                            {prof?.modules?.length ? prof.modules.join(", ") : "Core Scoping & Clarifications"}
                          </div>
                          <div>
                            <strong>Pre-mapped Stakeholder Roles:</strong>{" "}
                            {prof?.default_roles?.length ? prof.default_roles.join(", ") : "Owner, Staff, Admin"}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}

                <div style={{ display: "flex", gap: 10, justifyContent: "space-between", marginTop: 18 }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setFormStep(1)}
                  >
                    <ArrowLeft size={15} />
                    <span>{t("cpPrevNameBtn")}</span>
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={submitting}>
                    {submitting
                      ? "..."
                      : loadedProject
                      ? t("cpSaveNextBtn")
                      : t("cpNextDescribeBtn")}
                  </button>
                </div>
              </>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
