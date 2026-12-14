import type {
  AcceptInviteResult,
  ActivityLog,
  AnalysisRunResponse,
  ApprovalState,
  AssistantChatResponse,
  AuthTokenResponse,
  BudgetAssessment,
  BudgetEstimationConfig,
  BulkActionResult,
  ClarificationMode,
  ClarificationQuestion,
  DashboardData,
  Deliverable,
  DemoSample,
  DomainCatalogItem,
  ExpertAdminOut,
  ExpertProfileOut,
  Finding,
  FindingsBulkAcceptResult,
  ForgotPasswordResponse,
  ImpactFlag,
  ImpactPreview,
  InvitePreview,
  KnowledgeEntryOut,
  LinkStatus,
  LinkType,
  NodeType,
  NotificationItem,
  ProjectBrief,
  ProjectBriefRevision,
  ProjectDetail,
  ProjectInvite,
  ProjectMember,
  ProjectSummary,
  PublicDemoAnalysis,
  QuestionStatus,
  RequestPreviewResponse,
  Requirement,
  RequirementLink,
  RequirementPriority,
  RequirementStatus,
  RequirementVersion,
  User,
} from "../types";

function resolveApiBase(raw?: string): string {
  const val = (raw || "").trim().replace(/\/+$/, "");
  if (!val) return "/api/v1";
  if (val.startsWith("/")) return val;
  const withScheme = val.startsWith("http://") || val.startsWith("https://")
    ? val
    : `${val.startsWith("localhost") || val.startsWith("127.0.0.1") ? "http" : "https"}://${val}`;
  return withScheme.endsWith("/api/v1") ? withScheme : `${withScheme}/api/v1`;
}

const API_BASE = resolveApiBase(import.meta.env.VITE_API_BASE_URL);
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
    organization?: string;
    job_title?: string;
  }) =>
    request<AuthTokenResponse>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ ...payload, role: "client" }),
    }),

  login: (payload: { email: string; password: string }) =>
    request<AuthTokenResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  demoLogin: () =>
    request<AuthTokenResponse>("/auth/demo-login", {
      method: "POST",
    }),

  demoReset: () =>
    request<{ message: string; deleted_projects: number }>("/auth/demo-reset", {
      method: "POST",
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
  listProjects: (params?: { include_deleted?: boolean; limit?: number; offset?: number }) => {
    const qs = new URLSearchParams();
    if (params?.include_deleted) qs.set("include_deleted", "true");
    if (params?.limit) qs.set("limit", String(params.limit));
    if (params?.offset) qs.set("offset", String(params.offset));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request<ProjectSummary[]>(`/projects${suffix}`);
  },
  createProject: (payload: {
    title: string;
    client_name?: string;
    domain?: string;
    subdomain?: string;
    secondary_domains?: string[];
    custom_domain?: string;
    project_type?: string;
    summary?: string;
  }) =>
    request<ProjectSummary>("/projects", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getProjectDetail: (projectId: string) => request<ProjectDetail>(`/projects/${projectId}`),
  updateProject: (
    projectId: string,
    payload: Partial<ProjectSummary> & {
      subdomain?: string;
      secondary_domains?: string[];
      custom_domain?: string;
      project_type?: string;
      expected_version?: number;
    }
  ) =>
    request<ProjectSummary>(`/projects/${projectId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteProject: (projectId: string, permanent = false) =>
    request<void>(`/projects/${projectId}?permanent=${permanent ? "true" : "false"}`, {
      method: "DELETE",
    }),
  restoreProject: (projectId: string) =>
    request<ProjectSummary>(`/projects/${projectId}/restore`, { method: "POST" }),

  listMembers: (projectId: string) =>
    request<ProjectMember[]>(`/projects/${projectId}/members`),
  removeMember: (projectId: string, memberUserId: string) =>
    request<void>(`/projects/${projectId}/members/${memberUserId}`, { method: "DELETE" }),
  listInvites: (projectId: string) =>
    request<ProjectInvite[]>(`/projects/${projectId}/invites`),
  createInvite: (projectId: string, expiresHours = 72) =>
    request<ProjectInvite>(`/projects/${projectId}/invites`, {
      method: "POST",
      body: JSON.stringify({ role: "developer", expires_hours: expiresHours }),
    }),
  revokeInvite: (projectId: string, inviteId: string) =>
    request<void>(`/projects/${projectId}/invites/${inviteId}`, { method: "DELETE" }),
  previewInvite: (token: string) =>
    request<InvitePreview>(`/invites/${encodeURIComponent(token)}`),
  acceptInvite: (token: string) =>
    request<AcceptInviteResult>(`/invites/${encodeURIComponent(token)}/accept`, {
      method: "POST",
    }),

  extractProjectDocument: (projectId: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<{
      filename: string;
      file_type: string;
      page_count: number;
      char_count: number;
      extracted_text: string;
      was_truncated: boolean;
      detected_timeline?: string;
      detected_budget?: string;
    }>(`/projects/${projectId}/extract-document`, {
      method: "POST",
      body: fd,
    });
  },

  previewProjectRequest: (
    projectId: string,
    payload: {
      raw_text: string;
      stakeholder_notes?: string;
      target_timeline?: string;
      budget_range?: string;
      replace_existing?: boolean;
    }
  ) =>
    request<RequestPreviewResponse>(`/projects/${projectId}/requests/preview`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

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

  updateWorkflowStage: (projectId: string, targetStage: number) =>
    request<ProjectSummary>(`/projects/${projectId}/workflow`, {
      method: "PATCH",
      body: JSON.stringify({ target_stage: targetStage }),
    }),

  correctDomain: (
    projectId: string,
    domain: string,
    reanalyze = true,
    options?: { subdomain?: string; secondary_domains?: string[]; custom_domain?: string }
  ) =>
    request<ProjectSummary>(`/projects/${projectId}/domain`, {
      method: "POST",
      body: JSON.stringify({
        domain,
        reanalyze,
        subdomain: options?.subdomain,
        secondary_domains: options?.secondary_domains,
        custom_domain: options?.custom_domain,
      }),
    }),

  getProjectHistory: (projectId: string, view: "customer" | "developer" = "customer") =>
    request<ActivityLog[]>(`/projects/${projectId}/history?view=${view}`),

  // Stage 3: Dependencies, Cycle Check & Impact Preview
  listDependencies: (projectId: string) =>
    request<RequirementLink[]>(`/projects/${projectId}/dependencies`),
  createDependency: (
    projectId: string,
    payload: {
      source_type: NodeType;
      source_id: string;
      target_type: NodeType;
      target_id: string;
      link_type: LinkType;
      reason?: string;
    }
  ) =>
    request<RequirementLink>(`/projects/${projectId}/dependencies`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateDependency: (
    projectId: string,
    linkId: string,
    payload: { status?: LinkStatus; reason?: string }
  ) =>
    request<RequirementLink>(`/projects/${projectId}/dependencies/${linkId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteDependency: (projectId: string, linkId: string) =>
    request<void>(`/projects/${projectId}/dependencies/${linkId}`, { method: "DELETE" }),
  listImpactFlags: (projectId: string) =>
    request<ImpactFlag[]>(`/projects/${projectId}/dependencies/impact`),
  resolveImpactFlag: (
    projectId: string,
    flagId: string,
    status: "open" | "resolved" | "dismissed"
  ) =>
    request<ImpactFlag>(`/projects/${projectId}/dependencies/impact/${flagId}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  previewRequirementImpact: (projectId: string, reqId: string) =>
    request<ImpactPreview>(`/projects/${projectId}/dependencies/requirements/${reqId}/preview`),
  listRequirementVersions: (projectId: string) =>
    request<RequirementVersion[]>(`/projects/${projectId}/dependencies/versions`),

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
    payload: Partial<Pick<Requirement, "title" | "description" | "category" | "priority" | "status" | "rationale">> & {
      expected_version?: number;
    }
  ) =>
    request<Requirement>(`/projects/${projectId}/requirements/${reqId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteRequirement: (projectId: string, reqId: string) =>
    request<void>(`/projects/${projectId}/requirements/${reqId}`, { method: "DELETE" }),

  bulkRequirementAction: (
    projectId: string,
    payload: {
      action: "confirm_explicit" | "authorize_inferred" | "set_priority" | "set_status" | "delete_selected";
      requirement_ids: string[];
      priority?: RequirementPriority;
      status?: RequirementStatus;
      notes?: string;
    }
  ) =>
    request<BulkActionResult>(`/projects/${projectId}/requirements/bulk-action`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Findings (Phase 1A)
  listFindings: (projectId: string, params?: { classification?: string; review_status?: string }) => {
    const qs = new URLSearchParams();
    if (params?.classification) qs.set("classification", params.classification);
    if (params?.review_status) qs.set("review_status", params.review_status);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request<Finding[]>(`/projects/${projectId}/findings${suffix}`);
  },
  updateFinding: (
    projectId: string,
    findingId: string,
    payload: {
      review_status?: "pending" | "accepted" | "rejected" | "edited";
      title?: string;
      description?: string;
      severity?: RequirementPriority;
      expected_version?: number;
    }
  ) =>
    request<Finding>(`/projects/${projectId}/findings/${findingId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  bulkAcceptFindings: (projectId: string, findingIds: string[] = []) =>
    request<FindingsBulkAcceptResult>(`/projects/${projectId}/findings/bulk-accept`, {
      method: "POST",
      body: JSON.stringify({ finding_ids: findingIds }),
    }),

  // Clarifications
  answerClarification: (
    projectId: string,
    questionId: string,
    payload: {
      answer_text?: string;
      selected_option?: string | null;
      status?: QuestionStatus;
      dismiss?: boolean;
      defer?: boolean;
    }
  ) =>
    request<ClarificationQuestion>(`/projects/${projectId}/clarifications/${questionId}/answer`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  deferRemainingClarifications: (projectId: string) =>
    request<ClarificationQuestion[]>(`/projects/${projectId}/clarifications/defer-remaining`, {
      method: "POST",
    }),

  bulkClarificationAction: (
    projectId: string,
    payload: {
      action: "defer_optional" | "mark_not_applicable" | "cancel";
      question_ids?: string[];
      reason?: string;
    }
  ) =>
    request<BulkActionResult>(`/projects/${projectId}/clarifications/bulk-action`, {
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
      dependencies?: string;
      related_requirement_codes?: string[];
      is_confirmed?: boolean;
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
        | "title"
        | "description"
        | "phase"
        | "priority"
        | "acceptance_criteria"
        | "dependencies"
        | "is_completed"
        | "is_confirmed"
        | "due_label"
      >
    >
  ) =>
    request<Deliverable>(`/projects/${projectId}/deliverables/${delivId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteDeliverable: (projectId: string, delivId: string) =>
    request<void>(`/projects/${projectId}/deliverables/${delivId}`, { method: "DELETE" }),

  confirmDeliverablesReview: (projectId: string) =>
    request<ProjectSummary>(`/projects/${projectId}/deliverables/confirm-review`, {
      method: "POST",
    }),

  approveDeliverableStatus: (
    projectId: string,
    deliverableId: string,
    approval_status: Extract<ApprovalState, "approved" | "rejected" | "deferred" | "proposed" | "implemented" | "verified">,
    notes = ""
  ) =>
    request<Deliverable>(`/projects/${projectId}/deliverables/${deliverableId}/approve`, {
      method: "POST",
      body: JSON.stringify({ approval_status, notes }),
    }),

  bulkDeliverableAction: (
    projectId: string,
    payload: {
      action: "approve" | "defer" | "reject" | "mark_completed" | "verify";
      deliverable_ids?: string[];
      phase?: string;
      notes?: string;
    }
  ) =>
    request<BulkActionResult>(`/projects/${projectId}/deliverables/bulk-action`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Brief
  updateBrief: (
    projectId: string,
    payload: Partial<ProjectBrief> & {
      mark_reviewed?: boolean;
      is_autosave?: boolean;
      change_summary?: string;
      expected_version?: number;
    }
  ) =>
    request<ProjectBrief>(`/projects/${projectId}/brief`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  syncBrief: (projectId: string) =>
    request<ProjectBrief>(`/projects/${projectId}/brief/sync`, { method: "POST" }),

  resolveBriefSync: (
    projectId: string,
    section_key: string,
    resolution: "accept_system" | "keep_manual"
  ) =>
    request<ProjectBrief>(`/projects/${projectId}/brief/resolve-sync`, {
      method: "POST",
      body: JSON.stringify({ section_key, resolution }),
    }),

  approveProjectScope: (
    projectId: string,
    payload: { acknowledged_unresolved: boolean; approval_notes?: string }
  ) =>
    request<ProjectBrief>(`/projects/${projectId}/brief/approve`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  decideExpertRecommendation: (
    projectId: string,
    recKey: string,
    decision: "active" | "acknowledged" | "deferred" | "dismissed"
  ) =>
    request<import("../types").ExpertRecommendation[]>(
      `/projects/${projectId}/expert-recommendations/${encodeURIComponent(recKey)}/decision`,
      {
        method: "POST",
        body: JSON.stringify({ decision }),
      }
    ),

  createChangeRequest: (
    projectId: string,
    payload: {
      change_type: "add" | "modify" | "remove";
      target_requirement_code?: string;
      title: string;
      description?: string;
      justification?: string;
    }
  ) =>
    request<import("../types").ChangeRequestItem>(
      `/projects/${projectId}/change-requests`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),

  decideChangeRequest: (
    projectId: string,
    crId: string,
    decision: "approve" | "reject",
    decision_notes = ""
  ) =>
    request<import("../types").ChangeRequestItem>(
      `/projects/${projectId}/change-requests/${crId}/decide`,
      {
        method: "POST",
        body: JSON.stringify({ decision, decision_notes }),
      }
    ),

  getHandoverPackage: (projectId: string) =>
    request<Record<string, unknown>>(`/projects/${projectId}/handover-package`),

  getTechnicalWorkspace: (projectId: string) =>
    request<Record<string, unknown>>(`/projects/${projectId}/technical-workspace`),

  handoverProject: (projectId: string) =>
    request<ProjectSummary>(`/projects/${projectId}/handover`, { method: "POST" }),

  updateDeliveryStatus: (
    projectId: string,
    payload: {
      status: "in_progress" | "ready_for_review" | "completed" | "on_hold";
      notes?: string;
      expected_version?: number;
    }
  ) =>
    request<ProjectSummary>(`/projects/${projectId}/delivery-status`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listBriefRevisions: (projectId: string) =>
    request<ProjectBriefRevision[]>(`/projects/${projectId}/brief/revisions`),

  downloadBriefPdf: async (
    projectId: string,
    filenameFallback = "ClarityFlow_Brief.pdf",
    lang?: string
  ) => {
    const token = getStoredToken();
    const activeLang = lang || (typeof window !== "undefined" ? window.localStorage.getItem("clarityflow_lang") : null) || "en";
    const res = await fetch(
      `${API_BASE}/projects/${projectId}/brief/pdf?lang=${encodeURIComponent(activeLang)}`,
      {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }
    );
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

  // Round 2: Adaptive Clarification, Alternatives, Prototypes & Live Demo
  getPublicSamples: () => request<DemoSample[]>("/public/samples"),
  getSupportedDomains: () => request<DomainCatalogItem[]>("/public/domains"),
  publicDemoAnalyze: (payload: {
    project_title?: string;
    raw_text: string;
    clarification_mode?: ClarificationMode;
  }) =>
    request<PublicDemoAnalysis>("/public/demo-analyze", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateClarificationMode: (
    projectId: string,
    payload: {
      clarification_mode: ClarificationMode;
      prefer_plain_language?: boolean;
      detail_level?: "concise" | "standard" | "detailed";
    }
  ) =>
    request<ProjectSummary>(`/projects/${projectId}/clarification-mode`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  batchAnswerClarifications: (
    projectId: string,
    items: Array<{
      question_id: string;
      answer_text?: string;
      selected_option?: string | null;
      status?: QuestionStatus;
      defer?: boolean;
    }>
  ) =>
    request<ClarificationQuestion[]>(`/projects/${projectId}/clarifications/batch-answer`, {
      method: "POST",
      body: JSON.stringify({ items }),
    }),
  actOnAlternative: (
    projectId: string,
    alternativeId: string,
    action: "select" | "reject" | "reset"
  ) =>
    request<ProjectSummary>(`/projects/${projectId}/alternatives/${alternativeId}/action`, {
      method: "POST",
      body: JSON.stringify({ action }),
    }),
  actOnPrototypeConcept: (
    projectId: string,
    conceptId: string,
    action: "select" | "reject" | "request_changes",
    notes?: string
  ) =>
    request<ProjectSummary>(`/projects/${projectId}/prototypes/${conceptId}/action`, {
      method: "POST",
      body: JSON.stringify({ action, notes: notes || "" }),
    }),

  // Universal Local Help Assistant & Verified Expert Directory
  assistantChat: (payload: {
    message: string;
    project_id?: string | null;
    stage?: number;
    technical_view?: boolean;
    context_state?: Record<string, unknown>;
  }) =>
    request<AssistantChatResponse>("/assistant/chat", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  assistantSuggestions: (projectId?: string | null, stage?: number) => {
    const qs = new URLSearchParams();
    if (projectId) qs.set("project_id", projectId);
    if (stage) qs.set("stage", String(stage));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request<string[]>(`/assistant/suggestions${suffix}`);
  },

  assistantDomains: () =>
    request<Array<{ slug: string; domain: string; summary: string; faq_count: number; roles_count: number }>>(
      "/assistant/domains"
    ),

  listAssistantKnowledge: (domain?: string) => {
    const qs = domain ? `?domain=${encodeURIComponent(domain)}` : "";
    return request<KnowledgeEntryOut[]>(`/assistant/knowledge${qs}`);
  },

  addAssistantKnowledge: (payload: {
    domain: string;
    topic: string;
    keywords: string[];
    question_patterns?: string[];
    answer_summary: string;
    example_text?: string;
    recommended_roles?: string[];
  }) =>
    request<KnowledgeEntryOut>("/assistant/knowledge", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listExperts: (params?: { domain?: string; query?: string; include_unverified?: boolean }) => {
    const qs = new URLSearchParams();
    if (params?.domain) qs.set("domain", params.domain);
    if (params?.query) qs.set("query", params.query);
    if (params?.include_unverified) qs.set("include_unverified", "true");
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request<(ExpertAdminOut | ExpertProfileOut)[]>(`/assistant/experts${suffix}`);
  },

  createExpert: (payload: {
    full_name: string;
    phone_number: string;
    email?: string;
    domain: string;
    specialization?: string;
    location?: string;
    experience_years?: number;
    availability?: string;
    bio_note?: string;
    is_verified: boolean;
    consent_to_list: boolean;
  }) =>
    request<ExpertAdminOut>("/assistant/experts", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateExpert: (
    expertId: string,
    payload: Partial<{
      is_verified: boolean;
      consent_to_list: boolean;
      availability: string;
      specialization: string;
    }>
  ) =>
    request<ExpertAdminOut>(`/assistant/experts/${expertId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteExpert: (expertId: string) =>
    request<void>(`/assistant/experts/${expertId}`, { method: "DELETE" }),

  getBudgetAssessment: (projectId: string) =>
    request<BudgetAssessment>(`/projects/${projectId}/budget-assessment`),

  listBudgetConfigs: () =>
    request<BudgetEstimationConfig[]>("/budget-config"),

  updateBudgetConfig: (
    domain: string,
    payload: Partial<Omit<BudgetEstimationConfig, "id" | "domain">>
  ) =>
    request<BudgetEstimationConfig>(`/budget-config/${encodeURIComponent(domain)}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
};
