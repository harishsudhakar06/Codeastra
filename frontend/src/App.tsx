import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ProjectProvider } from "./context/ProjectContext";
import { ClientDashboardPage } from "./pages/app/ClientDashboardPage";
import { ClarificationCentrePage } from "./pages/app/ClarificationCentrePage";
import { CreateProjectPage } from "./pages/app/CreateProjectPage";
import { DeliverablesChecklistPage } from "./pages/app/DeliverablesChecklistPage";
import { EditableProjectBriefPage } from "./pages/app/EditableProjectBriefPage";
import { NotificationCentrePage } from "./pages/app/NotificationCentrePage";
import { ProfileSettingsPage } from "./pages/app/ProfileSettingsPage";
import { ProjectHistoryPage } from "./pages/app/ProjectHistoryPage";
import { ProjectRequestInputPage } from "./pages/app/ProjectRequestInputPage";
import { RequirementAnalysisPage } from "./pages/app/RequirementAnalysisPage";
import { TeamDashboardPage } from "./pages/app/TeamDashboardPage";
import { ForgotPasswordPage } from "./pages/auth/ForgotPasswordPage";
import { LoginPage } from "./pages/auth/LoginPage";
import { RegisterPage } from "./pages/auth/RegisterPage";
import { ResetPasswordPage } from "./pages/auth/ResetPasswordPage";
import { FeaturesPage } from "./pages/public/FeaturesPage";
import { HowItWorksPage } from "./pages/public/HowItWorksPage";
import { LandingPage } from "./pages/public/LandingPage";

function RoleDashboardRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return (
    <Navigate
      to={user.role === "team" ? "/app/team-dashboard" : "/app/client-dashboard"}
      replace
    />
  );
}

function AppPage({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute>
      <AppShell>{children}</AppShell>
    </ProtectedRoute>
  );
}

export function App() {
  return (
    <AuthProvider>
      <ProjectProvider>
        <BrowserRouter>
          <Routes>
            {/* Public pages */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/features" element={<FeaturesPage />} />
            <Route path="/how-it-works" element={<HowItWorksPage />} />

            {/* Authentication pages */}
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />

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
                <ProtectedRoute allowedRoles={["team"]}>
                  <AppShell>
                    <TeamDashboardPage />
                  </AppShell>
                </ProtectedRoute>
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
              path="/app/projects/:projectId/request"
              element={
                <AppPage>
                  <ProjectRequestInputPage />
                </AppPage>
              }
            />
            <Route
              path="/app/request-input"
              element={
                <AppPage>
                  <ProjectRequestInputPage />
                </AppPage>
              }
            />
            <Route
              path="/app/projects/:projectId/analysis"
              element={
                <AppPage>
                  <RequirementAnalysisPage />
                </AppPage>
              }
            />
            <Route
              path="/app/analysis"
              element={
                <AppPage>
                  <RequirementAnalysisPage />
                </AppPage>
              }
            />
            <Route
              path="/app/projects/:projectId/clarifications"
              element={
                <AppPage>
                  <ClarificationCentrePage />
                </AppPage>
              }
            />
            <Route
              path="/app/clarifications"
              element={
                <AppPage>
                  <ClarificationCentrePage />
                </AppPage>
              }
            />
            <Route
              path="/app/projects/:projectId/deliverables"
              element={
                <AppPage>
                  <DeliverablesChecklistPage />
                </AppPage>
              }
            />
            <Route
              path="/app/deliverables"
              element={
                <AppPage>
                  <DeliverablesChecklistPage />
                </AppPage>
              }
            />
            <Route
              path="/app/projects/:projectId/brief"
              element={
                <AppPage>
                  <EditableProjectBriefPage />
                </AppPage>
              }
            />
            <Route
              path="/app/brief"
              element={
                <AppPage>
                  <EditableProjectBriefPage />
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
  );
}

export default App;
