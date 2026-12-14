import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "../api/client";
import type { ProjectSummary } from "../types";
import { useAuth } from "./AuthContext";

interface ProjectContextValue {
  projects: ProjectSummary[];
  activeProjectId: string | null;
  setActiveProjectId: (id: string | null) => void;
  unreadNotifications: number;
  loadingProjects: boolean;
  technicalView: boolean;
  isDeveloperAuthorized: boolean;
  setTechnicalView: (val: boolean, verifiedAuthorized?: boolean) => void;
  refreshWorkspace: (options?: { silent?: boolean }) => Promise<void>;
  syncProjectSummary: (updated: ProjectSummary) => void;
}

const ProjectContext = createContext<ProjectContextValue | undefined>(undefined);

export function ProjectProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [activeProjectId, setActiveProjectIdState] = useState<string | null>(
    localStorage.getItem("clarityflow_active_project")
  );
  const [unreadNotifications, setUnreadNotifications] = useState<number>(0);
  const [loadingProjects, setLoadingProjects] = useState<boolean>(false);
  const [technicalView, setTechnicalViewState] = useState<boolean>(
    localStorage.getItem("clarityflow_technical_view") === "true"
  );

  const activeProj = projects.find((p) => p.id === activeProjectId);
  const isDeveloperAuthorized = Boolean(
    user &&
      (["developer", "team", "admin"].includes((user.role || "").toLowerCase()) ||
        activeProj?.my_role === "developer" ||
        activeProj?.can_access_technical_view)
  );
  const effectiveTechnicalView = isDeveloperAuthorized ? technicalView : false;

  const setTechnicalView = useCallback(
    (val: boolean, verifiedAuthorized?: boolean) => {
      if (!isDeveloperAuthorized && !verifiedAuthorized) {
        setTechnicalViewState(false);
        localStorage.removeItem("clarityflow_technical_view");
        return;
      }
      setTechnicalViewState(val);
      localStorage.setItem("clarityflow_technical_view", val ? "true" : "false");
    },
    [isDeveloperAuthorized]
  );

  useEffect(() => {
    if (!loadingProjects && !isDeveloperAuthorized && technicalView) {
      setTechnicalViewState(false);
      localStorage.removeItem("clarityflow_technical_view");
    }
  }, [isDeveloperAuthorized, technicalView, loadingProjects]);

  const setActiveProjectId = useCallback((id: string | null) => {
    setActiveProjectIdState(id);
    if (id) {
      localStorage.setItem("clarityflow_active_project", id);
    } else {
      localStorage.removeItem("clarityflow_active_project");
    }
  }, []);

  const syncProjectSummary = useCallback((updated: ProjectSummary) => {
    setProjects((prev) => {
      const exists = prev.some((p) => p.id === updated.id);
      if (!exists) return [updated, ...prev];
      return prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p));
    });
  }, []);

  const refreshWorkspace = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!user) {
        setProjects([]);
        setActiveProjectIdState(null);
        localStorage.removeItem("clarityflow_active_project");
        setUnreadNotifications(0);
        return;
      }
      if (!options?.silent) {
        setLoadingProjects(true);
      }
      try {
        const [projList, notifs] = await Promise.all([
          api.listProjects(),
          api.listNotifications(),
        ]);
        setProjects(projList);
        setUnreadNotifications(notifs.filter((n) => !n.is_read).length);

        if (projList.length > 0) {
          setActiveProjectIdState((prev) => {
            if (prev && projList.some((p) => p.id === prev)) {
              return prev;
            }
            const firstId = projList[0].id;
            localStorage.setItem("clarityflow_active_project", firstId);
            return firstId;
          });
        } else {
          setActiveProjectId(null);
        }
      } catch {
        // Handled by individual pages
      } finally {
        if (!options?.silent) {
          setLoadingProjects(false);
        }
      }
    },
    [user, setActiveProjectId]
  );

  useEffect(() => {
    void refreshWorkspace();
  }, [refreshWorkspace]);

  return (
    <ProjectContext.Provider
      value={{
        projects,
        activeProjectId,
        setActiveProjectId,
        unreadNotifications,
        loadingProjects,
        technicalView: effectiveTechnicalView,
        isDeveloperAuthorized,
        setTechnicalView,
        refreshWorkspace,
        syncProjectSummary,
      }}
    >
      {children}
    </ProjectContext.Provider>
  );
}

export function useProjectWorkspace(): ProjectContextValue {
  const ctx = useContext(ProjectContext);
  if (!ctx) {
    throw new Error("useProjectWorkspace must be used inside ProjectProvider");
  }
  return ctx;
}
