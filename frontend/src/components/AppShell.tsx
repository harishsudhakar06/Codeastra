import {
  ArrowLeft,
  Bell,
  CheckCircle2,
  ClipboardCheck,
  Code2,
  Cpu,
  FileEdit,
  FilePlus2,
  FileText,
  GitBranch,
  History,
  Layers,
  LayoutDashboard,
  ListChecks,
  Lock,
  LogOut,
  Menu,
  MessageSquareMore,
  PlayCircle,
  RotateCcw,
  Settings,
  Users,
} from "lucide-react";
import React, { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate, useParams } from "react-router-dom";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "../context/LanguageContext";
import { useProjectWorkspace } from "../context/ProjectContext";
import { BrandLogo } from "./BrandLogo";
import { DemoIntroModal } from "./DemoIntroModal";
import { HelpAssistantWidget } from "./HelpAssistantWidget";
import { PreferencesBar } from "./PreferencesBar";
import { getDisplayStepForPath, getResumeStagePath } from "../utils/workflow";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const { t } = useI18n();
  const {
    projects,
    activeProjectId,
    setActiveProjectId,
    unreadNotifications,
    technicalView,
    isDeveloperAuthorized,
    setTechnicalView,
    refreshWorkspace,
  } = useProjectWorkspace();
  const { projectId: routeProjectId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [showDemoIntro, setShowDemoIntro] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [resetDemoError, setResetDemoError] = useState("");
  const [resettingDemo, setResettingDemo] = useState(false);

  const isDemoAccount = (user?.email || "").toLowerCase() === "client@clarityflow.demo";
  const hasSharedDeveloperAccess =
    ["developer", "team", "admin"].includes((user?.role || "").toLowerCase()) ||
    projects.some((p) => p.my_role === "developer" || p.can_access_technical_view);

  useEffect(() => {
    if (!user) return;
    let shouldAutoPlay = false;
    try {
      if (sessionStorage.getItem("clarityflow_play_intro") === "1") {
        sessionStorage.removeItem("clarityflow_play_intro");
        shouldAutoPlay = true;
      }
    } catch {
      // Ignore storage errors
    }
    if (
      shouldAutoPlay ||
      (isDemoAccount && localStorage.getItem("clarityflow_demo_intro_done") !== "true")
    ) {
      setShowDemoIntro(true);
    }
  }, [user, isDemoAccount]);

  const handleCloseDemoIntro = () => {
    localStorage.setItem("clarityflow_demo_intro_done", "true");
    setShowDemoIntro(false);
  };

  const handleConfirmResetDemoWorkspace = async () => {
    if (!isDemoAccount || resettingDemo) return;
    setResettingDemo(true);
    setResetDemoError("");
    try {
      await api.demoReset();
      setActiveProjectId(null);
      await refreshWorkspace();
      setConfirmResetOpen(false);
      navigate("/app/client-dashboard", { replace: true });
    } catch (err) {
      setResetDemoError(err instanceof Error ? err.message : "Failed to reset demo workspace.");
    } finally {
      setResettingDemo(false);
    }
  };

  const isDeveloperWorkspaceRoute =
    location.pathname.includes("/developer-workspace") ||
    location.pathname.includes("/team-dashboard");
  const isCreatingNew = location.pathname === "/app/projects/new";
  const currentProjectId = isCreatingNew
    ? ""
    : routeProjectId || activeProjectId || projects[0]?.id || "";
  const activeProject = isCreatingNew
    ? undefined
    : projects.find((p) => p.id === currentProjectId);
  const maxUnlocked = activeProject?.max_unlocked_stage ?? 1;

  useEffect(() => {
    if (routeProjectId && routeProjectId !== activeProjectId) {
      setActiveProjectId(routeProjectId);
    }
  }, [routeProjectId, activeProjectId, setActiveProjectId]);

  useEffect(() => {
    if (!isDeveloperWorkspaceRoute && technicalView) {
      setTechnicalView(false);
    }
  }, [isDeveloperWorkspaceRoute, technicalView, setTechnicalView]);

  const projectLink = (subpath: string, fallback: string) =>
    currentProjectId ? `/app/projects/${currentProjectId}/${subpath}` : fallback;

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const closeMobile = () => setSidebarOpen(false);

  const handleToggleSidebar = () => {
    if (typeof window !== "undefined" && window.innerWidth <= 960) {
      setSidebarOpen((prev) => !prev);
    } else {
      setSidebarCollapsed((prev) => !prev);
    }
  };

  return (
    <div className="app-layout">
      <div
        className={`sidebar-backdrop ${sidebarOpen ? "open" : ""}`}
        onClick={closeMobile}
      />

      <aside
        className={`app-sidebar ${sidebarOpen ? "open" : ""} ${sidebarCollapsed ? "collapsed" : ""}`}
        aria-label="Application sidebar"
      >
        <div className="sidebar-brand">
          <Link to="/" onClick={closeMobile}>
            <BrandLogo lightText />
          </Link>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ color: "#e2e8f0", padding: "6px 8px", minHeight: 34 }}
            onClick={handleToggleSidebar}
            aria-label={t("toggleSidebarLabel")}
            title={t("toggleSidebarLabel")}
          >
            <Menu size={18} />
          </button>
        </div>

        <nav className="sidebar-nav">
          {isDeveloperWorkspaceRoute && isDeveloperAuthorized ? (
            <>
              <div>
                <div className="sidebar-section-label">Developer Workspace</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <NavLink
                    to="/app/team-dashboard"
                    className={({ isActive }) => `sidebar-link ${isActive ? "active" : ""}`}
                    onClick={closeMobile}
                  >
                    <span className="sidebar-link-main">
                      <Code2 size={17} />
                      <span>Developer Portfolio</span>
                    </span>
                  </NavLink>
                </div>
              </div>

              {currentProjectId && (
                <div>
                  <div className="sidebar-section-label">Project Delivery</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {[
                      { tab: "architecture", label: "Architecture & Stack", icon: Cpu },
                      { tab: "requirements", label: "Technical Requirements", icon: Layers },
                      { tab: "dependencies", label: "Dependencies & Impact", icon: GitBranch },
                      { tab: "deliverables", label: "Deliverables & Criteria", icon: CheckCircle2 },
                      { tab: "completion", label: "Completion & Closure", icon: ClipboardCheck },
                      { tab: "history", label: "Version & Handover History", icon: History },
                    ].map((item) => {
                      const Icon = item.icon;
                      const curTab = new URLSearchParams(location.search).get("tab") || "architecture";
                      const active =
                        location.pathname.includes("/developer-workspace") && curTab === item.tab;
                      return (
                        <Link
                          key={item.tab}
                          to={`/app/projects/${currentProjectId}/developer-workspace?tab=${item.tab}`}
                          className={`sidebar-link ${active ? "active" : ""}`}
                          onClick={closeMobile}
                        >
                          <span className="sidebar-link-main">
                            <Icon size={17} />
                            <span>{item.label}</span>
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <div className="sidebar-section-label">Mode Navigation</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <button
                    type="button"
                    className="sidebar-link"
                    style={{ width: "100%", textAlign: "left", background: "rgba(255,255,255,0.12)", border: "none", cursor: "pointer" }}
                    onClick={() => {
                      setTechnicalView(false);
                      closeMobile();
                      if (currentProjectId) {
                        navigate(`/app/projects/${currentProjectId}/brief`);
                      } else {
                        navigate("/app/client-dashboard");
                      }
                    }}
                  >
                    <span className="sidebar-link-main">
                      <ArrowLeft size={17} />
                      <span>Return to Customer Mode</span>
                    </span>
                  </button>
                </div>
              </div>
            </>
          ) : (
            <>
              <div>
                <div className="sidebar-section-label">{t("sideWorkspace")}</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <NavLink
                    to="/app/client-dashboard"
                    className={({ isActive }) => `sidebar-link ${isActive ? "active" : ""}`}
                    onClick={closeMobile}
                  >
                    <span className="sidebar-link-main">
                      <LayoutDashboard size={17} />
                      <span>{t("sideMyProjects")}</span>
                    </span>
                  </NavLink>

                  {hasSharedDeveloperAccess && (
                    <NavLink
                      to={
                        currentProjectId && activeProject?.can_access_technical_view
                          ? `/app/projects/${currentProjectId}/developer-workspace`
                          : "/app/team-dashboard"
                      }
                      className={({ isActive }) => `sidebar-link ${isActive ? "active" : ""}`}
                      onClick={() => {
                        setTechnicalView(true);
                        closeMobile();
                      }}
                    >
                      <span className="sidebar-link-main">
                        <GitBranch size={17} />
                        <span>Developer Workspace</span>
                      </span>
                    </NavLink>
                  )}

                  <NavLink
                    to="/app/projects/new"
                    className={({ isActive }) => `sidebar-link ${isActive ? "active" : ""}`}
                    onClick={closeMobile}
                  >
                    <span className="sidebar-link-main">
                      <FilePlus2 size={17} />
                      <span>{t("sideCreateProject")}</span>
                    </span>
                  </NavLink>
                </div>
              </div>

              <div>
                <div className="sidebar-section-label">
                  {t("sideScopingJourney")}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {[
                    { stage: 1, label: `1. ${t("step1Short")}`, to: projectLink("setup", "/app/projects/new"), icon: FilePlus2 },
                    { stage: 2, label: `2. ${t("step2Short")}`, to: projectLink("request", "/app/request-input"), icon: FileText },
                    { stage: 3, label: `3. ${t("step3Short")}`, to: projectLink("analysis", "/app/analysis"), icon: ListChecks },
                    { stage: 4, label: `4. ${t("step4Short")}`, to: projectLink("clarifications", "/app/clarifications"), icon: MessageSquareMore, badge: activeProject?.pending_questions_count },
                    { stage: 6, label: `5. ${t("step6Short")}`, to: projectLink("brief", "/app/brief"), icon: FileEdit },
                  ].map((item, idx) => {
                    const Icon = item.icon;
                    const isLocked =
                      item.stage === 1
                        ? false
                        : !activeProject || item.stage > maxUnlocked;
                    if (isLocked) {
                      return (
                        <span
                          key={`${item.stage}-${idx}`}
                          className="sidebar-link"
                          style={{ opacity: 0.45, cursor: "not-allowed" }}
                          title="Complete the current required input or essential clarification first"
                        >
                          <span className="sidebar-link-main">
                            <Icon size={17} />
                            <span>{item.label}</span>
                          </span>
                          <Lock size={13} aria-hidden="true" />
                        </span>
                      );
                    }
                    return (
                      <NavLink
                        key={`${item.stage}-${idx}`}
                        to={item.to}
                        className={({ isActive }) => `sidebar-link ${isActive ? "active" : ""}`}
                        onClick={closeMobile}
                      >
                        <span className="sidebar-link-main">
                          <Icon size={17} />
                          <span>{item.label}</span>
                        </span>
                        {item.badge && item.badge > 0 ? (
                          <span className="sidebar-pill">{item.badge}</span>
                        ) : null}
                      </NavLink>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          <div>
            <div className="sidebar-section-label">{t("sideAccountAccess")}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {currentProjectId && activeProject?.my_role !== "developer" && (
                <NavLink
                  to={projectLink("members", "/app/members")}
                  className={({ isActive }) => `sidebar-link ${isActive ? "active" : ""}`}
                  onClick={closeMobile}
                >
                  <span className="sidebar-link-main">
                    <Users size={17} />
                    <span>{t("sideTeamInvites")}</span>
                  </span>
                </NavLink>
              )}

              <NavLink
                to="/app/notifications"
                className={({ isActive }) => `sidebar-link ${isActive ? "active" : ""}`}
                onClick={closeMobile}
              >
                <span className="sidebar-link-main">
                  <Bell size={17} />
                  <span>{t("sideNotifications")}</span>
                </span>
                {unreadNotifications > 0 && (
                  <span className="sidebar-pill">{unreadNotifications}</span>
                )}
              </NavLink>

              <NavLink
                to="/app/settings"
                className={({ isActive }) => `sidebar-link ${isActive ? "active" : ""}`}
                onClick={closeMobile}
              >
                <span className="sidebar-link-main">
                  <Settings size={17} />
                  <span>{t("sideProfileSettings")}</span>
                </span>
              </NavLink>
            </div>
          </div>
        </nav>

        <div className="sidebar-footer">
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: "0.8125rem",
                fontWeight: 600,
                color: "#F8FAFC",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {user?.full_name}
            </div>
            <div style={{ fontSize: "0.75rem", color: "#DCCBFF", textTransform: "capitalize" }}>
              {activeProject?.my_role === "developer"
                ? t("sideInvitedCollab")
                : activeProject?.my_role === "owner"
                  ? t("sideProjectOwner")
                  : t("sideAccountDefault")}
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="btn btn-ghost btn-sm"
            style={{ color: "#CBD5E1", padding: "6px 8px" }}
            title={t("sideLogout")}
            aria-label={t("sideLogout")}
          >
            <LogOut size={16} />
          </button>
        </div>
      </aside>

      <div className="app-main">
        <header className="app-topbar">
          <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0, flex: 1 }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm header-action-item"
              onClick={handleToggleSidebar}
              aria-label={t("toggleSidebarLabel")}
              title={t("toggleSidebarLabel")}
              style={{ minHeight: 36, padding: "6px 8px" }}
            >
              <Menu size={20} />
            </button>

            <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
              {activeProject ? (
                <Link
                  key={activeProject.id}
                  to={getResumeStagePath(activeProject)}
                  className="header-live-pill"
                  title={activeProject.title}
                >
                  <span className="header-live-dot" aria-hidden="true" />
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 280 }}>
                    {activeProject.title}
                  </span>
                  <span className="badge badge-confirmed" style={{ fontSize: "0.7rem" }}>
                    {t("stepWord")} {getDisplayStepForPath(location.pathname, activeProject.workflow_stage)}/5
                  </span>
                </Link>
              ) : isCreatingNew ? (
                <div className="header-live-pill">
                  <span className="header-live-dot" aria-hidden="true" />
                  <span>{t("step1Short")}</span>
                  <span className="badge badge-confirmed" style={{ fontSize: "0.7rem" }}>
                    {t("stepWord")} 1/5
                  </span>
                </div>
              ) : (
                <div className="header-live-pill">
                  <span className="header-live-dot" aria-hidden="true" />
                  <span>{projects.length > 0 ? t("appName") : t("topNoProjects")}</span>
                </div>
              )}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            {isDeveloperAuthorized && (
              <div
                role="group"
                aria-label="Detail view toggle"
                className="header-action-item"
                style={{
                  display: "inline-flex",
                  borderRadius: 8,
                  border: "1px solid var(--border-subtle)",
                  overflow: "hidden",
                  background: "var(--bg-page)",
                }}
              >
                <button
                  type="button"
                  className={`btn btn-sm ${!isDeveloperWorkspaceRoute ? "btn-primary" : "btn-ghost"}`}
                  style={{ borderRadius: 0, minHeight: 34, padding: "4px 10px" }}
                  onClick={() => {
                    setTechnicalView(false);
                    if (isDeveloperWorkspaceRoute) {
                      if (currentProjectId) {
                        navigate(`/app/projects/${currentProjectId}/brief`);
                      } else {
                        navigate("/app/client-dashboard");
                      }
                    }
                  }}
                >
                  Customer Mode
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${isDeveloperWorkspaceRoute ? "btn-primary" : "btn-ghost"}`}
                  style={{ borderRadius: 0, minHeight: 34, padding: "4px 10px" }}
                  onClick={() => {
                    setTechnicalView(true);
                    if (currentProjectId && activeProject?.can_access_technical_view) {
                      navigate(`/app/projects/${currentProjectId}/developer-workspace`);
                    } else {
                      navigate("/app/team-dashboard");
                    }
                  }}
                >
                  Developer Mode
                </button>
              </div>
            )}

            <div className="header-action-item">
              <PreferencesBar compact />
            </div>

            <button
              type="button"
              className="btn btn-secondary btn-sm header-action-item"
              onClick={() => setShowDemoIntro(true)}
              title="Play interactive introduction video with voice narration"
            >
              <PlayCircle size={14} />
              <span>Watch Intro</span>
            </button>

            {isDemoAccount && (
              <button
                type="button"
                className="btn btn-secondary btn-sm header-action-item"
                disabled={resettingDemo}
                onClick={() => {
                  setResetDemoError("");
                  setConfirmResetOpen(true);
                }}
                title="Reset demo workspace back to 0 projects"
              >
                <RotateCcw size={14} />
                <span>{resettingDemo ? "Resetting..." : "Reset Demo"}</span>
              </button>
            )}

            <Link
              to="/app/notifications"
              className="btn btn-secondary btn-sm header-action-item"
              aria-label="Notifications"
              style={{ position: "relative" }}
            >
              <Bell size={15} />
              {unreadNotifications > 0 && (
                <span
                  style={{
                    background: "var(--danger)",
                    color: "#fff",
                    borderRadius: 9999,
                    padding: "0 5px",
                    fontSize: "0.7rem",
                    fontWeight: 700,
                  }}
                >
                  {unreadNotifications}
                </span>
              )}
            </Link>
          </div>
        </header>

        {isDeveloperAuthorized && isDeveloperWorkspaceRoute && (
          <div
            style={{
              background: "var(--accent-soft)",
              borderBottom: "1px solid var(--border-strong)",
              padding: "6px 24px",
              fontSize: "0.78rem",
              fontWeight: 600,
              color: "var(--accent)",
            }}
          >
            {t("techActiveStrip")}
          </div>
        )}

        <main className="app-content">{children}</main>
      </div>

      <HelpAssistantWidget activeProject={activeProject} technicalView={technicalView} />
      <DemoIntroModal open={showDemoIntro} onClose={handleCloseDemoIntro} />

      {confirmResetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-demo-modal-title"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.52)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            zIndex: 1200,
          }}
          onClick={() => {
            if (!resettingDemo) setConfirmResetOpen(false);
          }}
        >
          <div
            className="card"
            style={{ maxWidth: 440, width: "100%", margin: 0 }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="reset-demo-modal-title" style={{ margin: "0 0 8px", fontSize: "1.08rem" }}>
              Reset Demo Workspace?
            </h3>
            <p style={{ margin: "0 0 14px", fontSize: "0.9rem", color: "var(--text-secondary)" }}>
              This will permanently clear all demo projects, analyses, and briefs in the demo workspace back to 0 projects. Signing in again no longer deletes your work automatically.
            </p>
            {resetDemoError && (
              <div className="alert alert-danger" style={{ marginBottom: 12 }}>
                {resetDemoError}
              </div>
            )}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={resettingDemo}
                onClick={() => setConfirmResetOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={resettingDemo}
                onClick={() => void handleConfirmResetDemoWorkspace()}
              >
                {resettingDemo ? "Resetting..." : "Confirm Reset Demo"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
