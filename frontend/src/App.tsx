import { BrowserRouter, Navigate, Route, Routes, useParams } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { LanguageProvider } from "./context/LanguageContext";
import { ProjectProvider, useProjectWorkspace } from "./context/ProjectContext";
import { ThemeProvider } from "./context/ThemeContext";
import { ClientDashboardPage } from "./pages/app/ClientDashboardPage";
import { ClarificationCentrePage } from "./pages/app/ClarificationCentrePage";
import { CreateProjectPage } from "./pages/app/CreateProjectPage";
import { DeliverablesChecklistPage } from "./pages/app/DeliverablesChecklistPage";
import { DeveloperWorkspacePage } from "./pages/app/DeveloperWorkspacePage";
import { EditableProjectBriefPage } from "./pages/app/EditableProjectBriefPage";
import { FinalReviewExportPage } from "./pages/app/FinalReviewExportPage";
import { NotificationCentrePage } from "./pages/app/NotificationCentrePage";
import { ProfileSettingsPage } from "./pages/app/ProfileSettingsPage";
import { ProjectHistoryPage } from "./pages/app/ProjectHistoryPage";
import { ProjectMembersPage } from "./pages/app/ProjectMembersPage";
import { ProjectRequestInputPage } from "./pages/app/ProjectRequestInputPage";
import { RequirementAnalysisPage } from "./pages/app/RequirementAnalysisPage";
import { TeamDashboardPage } from "./pages/app/TeamDashboardPage";
import { AcceptInvitePage } from "./pages/auth/AcceptInvitePage";
import { ForgotPasswordPage } from "./pages/auth/ForgotPasswordPage";
import { LoginPage } from "./pages/auth/LoginPage";
import { RegisterPage } from "./pages/auth/RegisterPage";
import { ResetPasswordPage } from "./pages/auth/ResetPasswordPage";
import { FeaturesPage } from "./pages/public/FeaturesPage";
import { HowItWorksPage } from "./pages/public/HowItWorksPage";
import { LandingPage } from "./pages/public/LandingPage";
import { getStagePath } from "./utils/workflow";

function RoleDashboardRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (["developer", "team", "admin"].includes((user.role || "").toLowerCase())) {
    return <Navigate to="/app/team-dashboard" replace />;
  }
  return <Navigate to="/app/client-dashboard" replace />;
}

function DeveloperRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { projects, loadingProjects } = useProjectWorkspace();
  if (!user) return <Navigate to="/login" replace />;
  if (loadingProjects) return <div className="card">Checking developer workspace access...</div>;
  const hasDevAccess =
    ["developer", "team", "admin"].includes((user.role || "").toLowerCase()) ||
    projects.some((p) => p.my_role === "developer" || p.can_access_technical_view);
  if (!hasDevAccess) {
    return <Navigate to="/app/client-dashboard" replace />;
  }
  return <>{children}</>;
}

function StageGuard({ stage, children }: { stage: number; children: React.ReactNode }) {
  const { projectId: routeId } = useParams();
  const { projects, activeProjectId, loadingProjects } = useProjectWorkspace();
  if (loadingProjects) {
    return <div className="card">Verifying project workflow step...</div>;
  }

  const targetId = routeId || activeProjectId || projects[0]?.id;
  if (!targetId) {
    return <Navigate to="/app/projects/new" replace />;
  }
  const project = projects.find((p) => p.id === targetId);
  if (!project) {
    return <Navigate to="/app/client-dashboard" replace />;
  }
  if (stage >= 3 && !project.completed_stages.includes(2)) {
    return <Navigate to={getStagePath(2, project.id)} replace />;
  }
  if (stage >= 4 && !project.completed_stages.includes(3)) {
    return <Navigate to={getStagePath(3, project.id)} replace />;
  }
  if (stage > project.max_unlocked_stage && !project.completed_stages.includes(stage)) {
    return <Navigate to={getStagePath(project.max_unlocked_stage, project.id)} replace />;
  }
  return <>{children}</>;
}

function AppPage({ stage, children }: { stage?: number; children: React.ReactNode }) {
  return (
    <ProtectedRoute>
      <AppShell>
        {stage ? <StageGuard stage={stage}>{children}</StageGuard> : children}
      </AppShell>
    </ProtectedRoute>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <AuthProvider>
          <ProjectProvider>
            <BrowserRouter>
          <Routes>
            {/* Public pages */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/features" element={<FeaturesPage />} />
            <Route path="/how-it-works" element={<HowItWorksPage />} />

            {/* Authentication & invites */}
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/invite/:token" element={<AcceptInvitePage />} />

            {/* Authenticated application */}
            <Route
              path="/app"
              element={
                <ProtectedRoute>
                  <RoleDashboardRedirect />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/client-dashboard"
              element={
                <AppPage>
                  <ClientDashboardPage />
                </AppPage>
              }
            />
            <Route
              path="/app/team-dashboard"
              element={
                <AppPage>
                  <DeveloperRoute>
                    <TeamDashboardPage />
                  </DeveloperRoute>
                </AppPage>
              }
            />
            <Route
              path="/app/projects/:projectId/developer-workspace"
              element={
                <AppPage>
                  <DeveloperRoute>
                    <DeveloperWorkspacePage />
                  </DeveloperRoute>
                </AppPage>
              }
            />
            <Route
              path="/app/projects/new"
              element={
                <AppPage>
                  <CreateProjectPage />
                </AppPage>
              }
            />
            <Route
              path="/app/projects/:projectId/setup"
              element={
                <AppPage stage={1}>
                  <CreateProjectPage />
                </AppPage>
              }
            />
            <Route
              path="/app/projects/:projectId/request"
              element={
                <AppPage stage={2}>
                  <ProjectRequestInputPage />
                </AppPage>
              }
            />
            <Route
              path="/app/request-input"
              element={
                <AppPage stage={2}>
                  <ProjectRequestInputPage />
                </AppPage>
              }
            />
            <Route
              path="/app/projects/:projectId/analysis"
              element={
                <AppPage stage={3}>
                  <RequirementAnalysisPage />
                </AppPage>
              }
            />
            <Route
              path="/app/analysis"
              element={
                <AppPage stage={3}>
                  <RequirementAnalysisPage />
                </AppPage>
              }
            />
            <Route
              path="/app/projects/:projectId/clarifications"
              element={
                <AppPage stage={4}>
                  <ClarificationCentrePage />
                </AppPage>
              }
            />
            <Route
              path="/app/clarifications"
              element={
                <AppPage stage={4}>
                  <ClarificationCentrePage />
                </AppPage>
              }
            />
            <Route
              path="/app/projects/:projectId/deliverables"
              element={
                <AppPage stage={5}>
                  <DeliverablesChecklistPage />
                </AppPage>
              }
            />
            <Route
              path="/app/deliverables"
              element={
                <AppPage stage={5}>
                  <DeliverablesChecklistPage />
                </AppPage>
              }
            />
            <Route
              path="/app/projects/:projectId/brief"
              element={
                <AppPage stage={6}>
                  <EditableProjectBriefPage />
                </AppPage>
              }
            />
            <Route
              path="/app/brief"
              element={
                <AppPage stage={6}>
                  <EditableProjectBriefPage />
                </AppPage>
              }
            />
            <Route
              path="/app/projects/:projectId/review"
              element={
                <AppPage stage={7}>
                  <FinalReviewExportPage />
                </AppPage>
              }
            />
            <Route
              path="/app/review"
              element={
                <AppPage stage={7}>
                  <FinalReviewExportPage />
                </AppPage>
              }
            />
            <Route
              path="/app/notifications"
              element={
                <AppPage>
                  <NotificationCentrePage />
                </AppPage>
              }
            />
            <Route
              path="/app/projects/:projectId/history"
              element={
                <AppPage>
                  <ProjectHistoryPage />
                </AppPage>
              }
            />
            <Route
              path="/app/history"
              element={
                <AppPage>
                  <ProjectHistoryPage />
                </AppPage>
              }
            />
            <Route
              path="/app/projects/:projectId/members"
              element={
                <AppPage>
                  <ProjectMembersPage />
                </AppPage>
              }
            />
            <Route
              path="/app/members"
              element={
                <AppPage>
                  <ProjectMembersPage />
                </AppPage>
              }
            />
            <Route
              path="/app/settings"
              element={
                <AppPage>
                  <ProfileSettingsPage />
                </AppPage>
              }
            />

            <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </ProjectProvider>
      </AuthProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}

export default App;
