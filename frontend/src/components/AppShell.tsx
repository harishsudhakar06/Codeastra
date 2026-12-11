import {
  Bell,
  Briefcase,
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
  Settings,
  Users,
  X,
} from "lucide-react";
import React, { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useProjectWorkspace } from "../context/ProjectContext";
import { getResumeStagePath } from "../utils/workflow";
import { BrandLogo } from "./BrandLogo";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const { projects, activeProjectId, setActiveProjectId, unreadNotifications } =
    useProjectWorkspace();
  const { projectId: routeProjectId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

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

  const handleProjectSwitch = (newId: string) => {
    setActiveProjectId(newId);
    const chosen = projects.find((p) => p.id === newId);
    if (routeProjectId && chosen) {
      navigate(getResumeStagePath(chosen));
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const closeMobile = () => setSidebarOpen(false);

  return (
    <div className="app-layout">
      <div
        className={`sidebar-backdrop ${sidebarOpen ? "open" : ""}`}
        onClick={closeMobile}
      />

      <aside className={`app-sidebar ${sidebarOpen ? "open" : ""}`} aria-label="Application sidebar">
        <div className="sidebar-brand">
          <Link to="/" onClick={closeMobile}>
            <BrandLogo lightText />
          </Link>
          <button
            type="button"
            className="btn btn-ghost mobile-only"
            style={{ color: "#cbd5e1", padding: 4 }}
            onClick={closeMobile}
            aria-label="Close sidebar"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="sidebar-nav">
          <div>
            <div className="sidebar-section-label">Workspace</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <NavLink
                to="/app/client-dashboard"
                className={({ isActive }) => `sidebar-link ${isActive ? "active" : ""}`}
                onClick={closeMobile}
              >
                <span className="sidebar-link-main">
                  <LayoutDashboard size={17} />
                  <span>My Projects</span>
                </span>
              </NavLink>

              <NavLink
                to="/app/team-dashboard"
                className={({ isActive }) => `sidebar-link ${isActive ? "active" : ""}`}
                onClick={closeMobile}
              >
                <span className="sidebar-link-main">
                  <Users size={17} />
                  <span>Shared With Me</span>
                </span>
              </NavLink>

              <NavLink
                to="/app/projects/new"
                className={({ isActive }) => `sidebar-link ${isActive ? "active" : ""}`}
                onClick={closeMobile}
              >
                <span className="sidebar-link-main">
                  <FilePlus2 size={17} />
                  <span>Create Project</span>
                </span>
              </NavLink>
            </div>
          </div>

          <div>
            <div className="sidebar-section-label">Scoping Journey</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {[
                { stage: 1, label: "1. Create Project", to: projectLink("setup", "/app/projects/new"), icon: FilePlus2 },
                { stage: 2, label: "2. Add Client Request", to: projectLink("request", "/app/request-input"), icon: FileText },
                { stage: 3, label: "3. AI Analysis", to: projectLink("analysis", "/app/analysis"), icon: ListChecks },
                { stage: 4, label: "4. Important Decisions", to: projectLink("clarifications", "/app/clarifications"), icon: MessageSquareMore, badge: activeProject?.pending_questions_count },
                { stage: 6, label: "5. Project Brief & Export", to: projectLink("brief", "/app/brief"), icon: FileEdit },
              ].map((item) => {
                const Icon = item.icon;
                const isLocked =
                  item.stage === 1
                    ? false
                    : !activeProject || item.stage > maxUnlocked;
                if (isLocked) {
                  return (
                    <span
                      key={item.stage}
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
                    key={item.stage}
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
                <>
                  <span
                    className="sidebar-link"
                    style={{ opacity: 0.45, cursor: "not-allowed" }}
                    title="Complete Step 2 (Analyze Request) first"
                  >
                    <span className="sidebar-link-main">
                      <CheckSquare size={17} />
                      <span>Deliverables &amp; Criteria</span>
                    </span>
                    <Lock size={13} aria-hidden="true" />
                  </span>
                  <span
                    className="sidebar-link"
                    style={{ opacity: 0.45, cursor: "not-allowed" }}
                    title="Create a project and run analysis first"
                  >
                    <span className="sidebar-link-main">
                      <History size={17} />
                      <span>Version History</span>
                    </span>
                    <Lock size={13} aria-hidden="true" />
                  </span>
                </>
              ) : (
                <>
                  <NavLink
                    to={projectLink("deliverables", "/app/deliverables")}
                    className={({ isActive }) => `sidebar-link ${isActive ? "active" : ""}`}
                    onClick={closeMobile}
                  >
                    <span className="sidebar-link-main">
                      <CheckSquare size={17} />
                      <span>Deliverables &amp; Criteria</span>
                    </span>
                  </NavLink>

                  <NavLink
                    to={projectLink("history", "/app/history")}
                    className={({ isActive }) => `sidebar-link ${isActive ? "active" : ""}`}
                    onClick={closeMobile}
                  >
                    <span className="sidebar-link-main">
                      <History size={17} />
                      <span>Version History</span>
                    </span>
                  </NavLink>
                </>
              )}
            </div>
          </div>

          <div>
            <div className="sidebar-section-label">Account &amp; Access</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {currentProjectId && (
                <NavLink
                  to={projectLink("members", "/app/members")}
                  className={({ isActive }) => `sidebar-link ${isActive ? "active" : ""}`}
                  onClick={closeMobile}
                >
                  <span className="sidebar-link-main">
                    <Users size={17} />
                    <span>Team &amp; Invites</span>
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
                  <span>Notification Centre</span>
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
                  <span>Profile & Settings</span>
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
            <div style={{ fontSize: "0.75rem", color: "#94A3B8", textTransform: "capitalize" }}>
              {activeProject?.my_role === "developer"
                ? "Invited Collaborator"
                : activeProject?.my_role === "owner"
                  ? "Project Owner"
                  : "ClarityFlow Account"}
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="btn btn-ghost btn-sm"
            style={{ color: "#CBD5E1", padding: "6px 8px" }}
            title="Log out"
            aria-label="Log out"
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
              className="btn btn-ghost mobile-only"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={20} />
            </button>

            <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, maxWidth: 420, flex: 1 }}>
              <Briefcase size={16} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
              {projects.length > 0 ? (
                <select
                  aria-label="Active Project"
                  className="select"
                  style={{ padding: "6px 10px", fontSize: "0.875rem" }}
                  value={currentProjectId}
                  onChange={(e) => handleProjectSwitch(e.target.value)}
                >
                  {projects.map((proj) => (
                    <option key={proj.id} value={proj.id}>
                      {proj.title} ({proj.certainty_score}%)
                    </option>
                  ))}
                </select>
              ) : (
                <span style={{ fontSize: "0.875rem", color: "var(--text-muted)" }}>
                  No projects yet
                </span>
              )}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Link
              to="/app/projects/new"
              className="btn btn-primary btn-sm"
            >
              <FilePlus2 size={15} />
              <span>New Project</span>
            </Link>

            <Link
              to="/app/notifications"
              className="btn btn-secondary btn-sm"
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

        <main className="app-content">{children}</main>
      </div>
    </div>
  );
}
