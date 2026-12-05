import type {
  ActivityLog,
  AnalysisRunResponse,
  AuthTokenResponse,
  ClarificationQuestion,
  DashboardData,
  Deliverable,
  ForgotPasswordResponse,
  NotificationItem,
  ProjectBrief,
  ProjectDetail,
  ProjectSummary,
  Requirement,
  User,
  UserRole,
} from "../types";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api/v1";
const TOKEN_KEY = "clarityflow_token";

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has("Content-Type") && options.body && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const contentType = res.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  const data = isJson ? await res.json() : await res.text();

  if (!res.ok) {
    let message = "Request failed";
    if (typeof data === "object" && data !== null) {
      if (typeof data.detail === "string") {
        message = data.detail;
      } else if (Array.isArray(data.detail)) {
        message = data.detail
          .map((item: { msg?: string; loc?: string[] }) => item.msg || "Validation error")
          .join("; ");
      }
    } else if (typeof data === "string" && data) {
      message = data;
    }
    throw new ApiError(message, res.status);
  }

  return data as T;
}

export const api = {
  // Auth
  register: (payload: {
    email: string;
    full_name: string;
    password: string;
    role: UserRole;
    organization?: string;
    job_title?: string;
  }) =>
    request<AuthTokenResponse>("/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    request<AuthTokenResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  logout: () => request<{ message: string }>("/auth/logout", { method: "POST" }),

  getMe: () => request<User>("/auth/me"),

  forgotPassword: (email: string) =>
    request<ForgotPasswordResponse>("/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),

  resetPassword: (payload: { token: string; new_password: string }) =>
    request<{ message: string }>("/auth/reset-password", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Users
  updateProfile: (payload: {
    full_name?: string;
    organization?: string;
    job_title?: string;
    notification_preferences?: Record<string, boolean>;
  }) =>
    request<User>("/users/profile", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  changePassword: (payload: { current_password: string; new_password: string }) =>
    request<{ message: string }>("/users/change-password", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Dashboard
  getClientDashboard: () => request<DashboardData>("/dashboard/client"),
  getTeamDashboard: () => request<DashboardData>("/dashboard/team"),

  // Projects
  listProjects: () => request<ProjectSummary[]>("/projects"),
  createProject: (payload: {
    title: string;
    client_name?: string;
    domain?: string;
    summary?: string;
  }) =>
    request<ProjectSummary>("/projects", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getProjectDetail: (projectId: string) => request<ProjectDetail>(`/projects/${projectId}`),
  updateProject: (projectId: string, payload: Partial<ProjectSummary>) =>
    request<ProjectSummary>(`/projects/${projectId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteProject: (projectId: string) =>
    request<void>(`/projects/${projectId}`, { method: "DELETE" }),

  submitProjectRequest: (
    projectId: string,
    payload: {
      raw_text: string;
      stakeholder_notes?: string;
      target_timeline?: string;
      budget_range?: string;
      replace_existing?: boolean;
    }
  ) =>
    request<AnalysisRunResponse>(`/projects/${projectId}/requests`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getProjectHistory: (projectId: string) =>
    request<ActivityLog[]>(`/projects/${projectId}/history`),

  // Requirements
  createRequirement: (
    projectId: string,
    payload: {
      title: string;
      description: string;
      category: string;
      priority: string;
      status: string;
      rationale?: string;
    }
  ) =>
    request<Requirement>(`/projects/${projectId}/requirements`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateRequirement: (
    projectId: string,
    reqId: string,
    payload: Partial<Pick<Requirement, "title" | "description" | "category" | "priority" | "status" | "rationale">>
  ) =>
    request<Requirement>(`/projects/${projectId}/requirements/${reqId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteRequirement: (projectId: string, reqId: string) =>
    request<void>(`/projects/${projectId}/requirements/${reqId}`, { method: "DELETE" }),

  // Clarifications
  answerClarification: (
    projectId: string,
    questionId: string,
    payload: { answer_text?: string; selected_option?: string | null; dismiss?: boolean }
  ) =>
    request<ClarificationQuestion>(`/projects/${projectId}/clarifications/${questionId}/answer`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Deliverables
  createDeliverable: (
    projectId: string,
    payload: {
      title: string;
      description?: string;
      phase?: string;
      priority?: string;
      acceptance_criteria?: string;
      due_label?: string;
    }
  ) =>
    request<Deliverable>(`/projects/${projectId}/deliverables`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateDeliverable: (
    projectId: string,
    delivId: string,
    payload: Partial<
      Pick<
        Deliverable,
        "title" | "description" | "phase" | "priority" | "acceptance_criteria" | "is_completed" | "due_label"
      >
    >
  ) =>
    request<Deliverable>(`/projects/${projectId}/deliverables/${delivId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteDeliverable: (projectId: string, delivId: string) =>
    request<void>(`/projects/${projectId}/deliverables/${delivId}`, { method: "DELETE" }),

  // Brief
  updateBrief: (projectId: string, payload: Partial<ProjectBrief>) =>
    request<ProjectBrief>(`/projects/${projectId}/brief`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  syncBrief: (projectId: string) =>
    request<ProjectBrief>(`/projects/${projectId}/brief/sync`, { method: "POST" }),

  downloadBriefPdf: async (projectId: string, filenameFallback = "ClarityFlow_Brief.pdf") => {
    const token = getStoredToken();
    const res = await fetch(`${API_BASE}/projects/${projectId}/brief/pdf`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      throw new ApiError("Failed to export PDF brief.", res.status);
    }
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filenameFallback;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },

  // Notifications
  listNotifications: () => request<NotificationItem[]>("/notifications"),
  markNotificationRead: (id: string) =>
    request<NotificationItem>(`/notifications/${id}/read`, { method: "POST" }),
  markAllNotificationsRead: () =>
    request<{ message: string }>("/notifications/read-all", { method: "POST" }),
};
