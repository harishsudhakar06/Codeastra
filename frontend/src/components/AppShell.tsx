import {
  Bell,
  CheckSquare,
  FileEdit,
  FilePlus2,
  FileText,
  History,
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
  const [resettingDemo, setResettingDemo] = useState(false);

  const isDemoAccount = ["client@clarityflow.demo", "developer@clarityflow.demo"].includes(
    (user?.email || "").toLowerCase()
  );
  const hasSharedDeveloperAccess =
    ["developer", "team", "admin"].includes((user?.role || "").toLowerCase()) ||
    projects.some((p) => p.my_role === "developer");

  useEffect(() => {
    if (
      (user?.email || "").toLowerCase() === "client@clarityflow.demo" &&
      localStorage.getItem("clarityflow_demo_intro_done") !== "true"
    ) {
      setShowDemoIntro(true);
    }
  }, [user?.email]);

  const handleCloseDemoIntro = () => {
    localStorage.setItem("clarityflow_demo_intro_done", "true");
    setShowDemoIntro(false);
  };

  const handleResetDemoWorkspace = async () => {
    if (!isDemoAccount || resettingDemo) return;
    if (!window.confirm("Reset the Demo Workspace back to a clean empty state (0 projects)?")) {
      return;
    }
    setResettingDemo(true);
    try {
      await api.demoReset();
      setActiveProjectId(null);
      await refreshWorkspace();
      navigate("/app/client-dashboard", { replace: true });
    } catch {
      // Ignore error on cancellation
    } finally {
      setResettingDemo(false);
    }
  };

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
                  to="/app/team-dashboard"
                  className={({ isActive }) => `sidebar-link ${isActive ? "active" : ""}`}
                  onClick={closeMobile}
                >
                  <span className="sidebar-link-main">
                    <Users size={17} />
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

              {!activeProject || maxUnlocked < 3 ? (
                <span
                  className="sidebar-link"
                  style={{ opacity: 0.45, cursor: "not-allowed" }}
                  title="Complete Step 2 (Analyze Request) first"
                >
                  <span className="sidebar-link-main">
                    <CheckSquare size={17} />
                    <span>{t("sideDeliverablesCriteria")}</span>
                  </span>
                  <Lock size={13} aria-hidden="true" />
                </span>
              ) : (
                <NavLink
                  to={projectLink("deliverables", "/app/deliverables")}
                  className={({ isActive }) => `sidebar-link ${isActive ? "active" : ""}`}
                  onClick={closeMobile}
                >
                  <span className="sidebar-link-main">
                    <CheckSquare size={17} />
                    <span>{t("sideDeliverablesCriteria")}</span>
                  </span>
                </NavLink>
              )}

              {!activeProject ? (
                <span
                  className="sidebar-link"
                  style={{ opacity: 0.45, cursor: "not-allowed" }}
                  title="Create or select a project first"
                >
                  <span className="sidebar-link-main">
                    <History size={17} />
                    <span>{t("sideVersionHistory")}</span>
                  </span>
                  <Lock size={13} aria-hidden="true" />
                </span>
              ) : (
                <NavLink
                  to={projectLink("history", "/app/history")}
                  className={({ isActive }) => `sidebar-link ${isActive ? "active" : ""}`}
                  onClick={closeMobile}
                >
                  <span className="sidebar-link-main">
                    <History size={17} />
                    <span>{t("sideVersionHistory")}</span>
                  </span>
                </NavLink>
              )}
            </div>
          </div>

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
            <div style={{ fontSize: "0.75rem", color: "#A7F3D0", textTransform: "capitalize" }}>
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
                  to={`/app/projects/${activeProject.id}/analysis`}
                  className="header-live-pill"
                  title={activeProject.title}
                >
                  <span className="header-live-dot" aria-hidden="true" />
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 280 }}>
                    {activeProject.title}
                  </span>
                  <span className="badge badge-confirmed" style={{ fontSize: "0.7rem" }}>
                    {t("stepWord")} {activeProject.workflow_stage >= 6 ? 5 : activeProject.workflow_stage}/5
                  </span>
                </Link>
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
                  className={`btn btn-sm ${!technicalView ? "btn-primary" : "btn-ghost"}`}
                  style={{ borderRadius: 0, minHeight: 34, padding: "4px 10px" }}
                  onClick={() => setTechnicalView(false)}
                >
                  {t("customerViewLabel")}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${technicalView ? "btn-primary" : "btn-ghost"}`}
                  style={{ borderRadius: 0, minHeight: 34, padding: "4px 10px" }}
                  onClick={() => setTechnicalView(true)}
                >
                  {t("technicalViewLabel")}
                </button>
              </div>
            )}

            <div className="header-action-item">
              <PreferencesBar compact />
            </div>

            {isDemoAccount && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm header-action-item"
                  onClick={() => setShowDemoIntro(true)}
                  title="Replay interactive introduction video"
                >
                  <PlayCircle size={14} />
                  <span>Watch Intro</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm header-action-item"
                  disabled={resettingDemo}
                  onClick={() => void handleResetDemoWorkspace()}
                  title="Reset demo workspace back to 0 projects"
                >
                  <RotateCcw size={14} />
                  <span>{resettingDemo ? "Resetting..." : "Reset Demo"}</span>
                </button>
              </>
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

        {isDeveloperAuthorized && technicalView && (
          <div
            style={{
              background: "var(--accent-soft)",
              borderBottom: "1px solid var(--border-subtle)",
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
    </div>
  );
}
