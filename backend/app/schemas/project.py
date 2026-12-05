from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

ProjectStatus = Literal["draft", "needs_clarification", "in_review", "scoped"]
RequirementCategory = Literal[
    "functional",
    "non_functional",
    "security_compliance",
    "integration",
    "constraint",
    "user_role",
]
RequirementPriority = Literal["critical", "high", "medium", "low"]
RequirementStatus = Literal[
    "confirmed",
    "client_selected",
    "missing",
    "ambiguous",
    "conflicting",
    "unresolved",
    "suggested",
]
RequirementSource = Literal[
    "client_explicit",
    "client_clarification",
    "system_suggested",
    "team_refined",
]
QuestionStatus = Literal["pending", "answered", "dismissed"]


class ProjectCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=200)
    client_name: str = Field(default="", max_length=150)
    domain: str = Field(default="Auto-detect", max_length=120)
    summary: str = Field(default="", max_length=2000)


class ProjectUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=200)
    client_name: str | None = Field(default=None, max_length=150)
    domain: str | None = Field(default=None, max_length=120)
    summary: str | None = Field(default=None, max_length=2000)
    status: ProjectStatus | None = None


class ProjectRequestCreate(BaseModel):
    raw_text: str = Field(..., min_length=15, max_length=20000)
    stakeholder_notes: str = Field(default="", max_length=5000)
    target_timeline: str = Field(default="", max_length=120)
    budget_range: str = Field(default="", max_length=120)
    replace_existing: bool = Field(
        default=False,
        description="When true, replaces previous unconfirmed analysis items before running intelligence.",
    )


class ProjectRequestResponse(BaseModel):
    id: str
    project_id: str
    submitted_by_id: str
    raw_text: str
    stakeholder_notes: str
    target_timeline: str
    budget_range: str
    analysis_metadata: dict
    version: int
    created_at: datetime

    model_config = {"from_attributes": True}


class RequirementCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=255)
    description: str = Field(..., min_length=3, max_length=5000)
    category: RequirementCategory = "functional"
    priority: RequirementPriority = "medium"
    status: RequirementStatus = "confirmed"
    rationale: str = Field(default="", max_length=1000)


class RequirementUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=255)
    description: str | None = Field(default=None, min_length=3, max_length=5000)
    category: RequirementCategory | None = None
    priority: RequirementPriority | None = None
    status: RequirementStatus | None = None
    rationale: str | None = Field(default=None, max_length=1000)


class RequirementResponse(BaseModel):
    id: str
    project_id: str
    request_id: str | None
    code: str
    title: str
    description: str
    category: str
    priority: str
    status: str
    source: str
    rationale: str
    conflict_with_id: str | None
    confidence: float
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ClarificationAnswerRequest(BaseModel):
    answer_text: str = Field(default="", max_length=4000)
    selected_option: str | None = Field(default=None, max_length=255)
    dismiss: bool = False


class ClarificationResponse(BaseModel):
    id: str
    project_id: str
    requirement_id: str | None
    question_text: str
    category: str
    priority: str
    reason: str
    options: list[str]
    status: str
    answer_text: str | None
    selected_option: str | None
    answered_by_id: str | None
    answered_at: datetime | None
    created_at: datetime

    model_config = {"from_attributes": True}


class DeliverableCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=255)
    description: str = Field(default="", max_length=3000)
    phase: str = Field(default="Core Implementation", max_length=80)
    priority: RequirementPriority = "medium"
    acceptance_criteria: str = Field(default="", max_length=2000)
    due_label: str = Field(default="Sprint 1", max_length=60)


class DeliverableUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=255)
    description: str | None = Field(default=None, max_length=3000)
    phase: str | None = Field(default=None, max_length=80)
    priority: RequirementPriority | None = None
    acceptance_criteria: str | None = Field(default=None, max_length=2000)
    is_completed: bool | None = None
    due_label: str | None = Field(default=None, max_length=60)


class DeliverableResponse(BaseModel):
    id: str
    project_id: str
    requirement_id: str | None
    title: str
    description: str
    phase: str
    priority: str
    acceptance_criteria: str
    is_completed: bool
    source: str
    due_label: str
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ProjectBriefUpdate(BaseModel):
    executive_summary: str | None = None
    project_context: str | None = None
    confirmed_scope: str | None = None
    open_questions_summary: str | None = None
    risks_and_conflicts: str | None = None
    deliverables_summary: str | None = None
    timeline_and_budget: str | None = None
    next_steps: str | None = None


class ProjectBriefResponse(BaseModel):
    id: str
    project_id: str
    executive_summary: str
    project_context: str
    confirmed_scope: str
    open_questions_summary: str
    risks_and_conflicts: str
    deliverables_summary: str
    timeline_and_budget: str
    next_steps: str
    version: int
    last_edited_by_id: str | None
    updated_at: datetime

    model_config = {"from_attributes": True}


class ActivityLogResponse(BaseModel):
    id: str
    project_id: str
    actor_id: str | None
    actor_name: str
    action_type: str
    summary: str
    details: dict
    created_at: datetime

    model_config = {"from_attributes": True}


class NotificationResponse(BaseModel):
    id: str
    user_id: str
    project_id: str | None
    title: str
    message: str
    level: str
    link_path: str
    is_read: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class ProjectSummaryResponse(BaseModel):
    id: str
    title: str
    client_name: str
    domain: str
    summary: str
    status: str
    certainty_score: int
    detected_context: dict
    owner_id: str
    assigned_team_id: str | None
    created_at: datetime
    updated_at: datetime
    confirmed_count: int = 0
    pending_questions_count: int = 0
    open_issues_count: int = 0
    deliverables_completed: int = 0
    deliverables_total: int = 0

    model_config = {"from_attributes": True}


class ProjectDetailResponse(ProjectSummaryResponse):
    requests: list[ProjectRequestResponse] = []
    requirements: list[RequirementResponse] = []
    clarifications: list[ClarificationResponse] = []
    deliverables: list[DeliverableResponse] = []
    brief: ProjectBriefResponse | None = None
    activities: list[ActivityLogResponse] = []


class AnalysisRunResponse(BaseModel):
    project: ProjectSummaryResponse
    request: ProjectRequestResponse
    extracted_count: int
    confirmed_count: int
    suggested_count: int
    missing_count: int
    ambiguous_count: int
    conflicting_count: int
    questions_generated: int
    deliverables_generated: int
    certainty_score: int
    nlp_pipeline_mode: str


class DashboardResponse(BaseModel):
    role: str
    total_projects: int
    projects_requiring_clarification: int
    confirmed_requirements: int
    pending_questions: int
    average_certainty_score: int
    status_breakdown: dict[str, int]
    projects: list[ProjectSummaryResponse]
    recent_activity: list[ActivityLogResponse]
    notifications: list[NotificationResponse]
    unread_notifications: int
