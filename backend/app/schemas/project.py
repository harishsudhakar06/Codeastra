import re
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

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
    "inferred",
    "client_selected",
    "missing",
    "ambiguous",
    "conflicting",
    "unresolved",
    "suggested",
]
RequirementSource = Literal[
    "client_explicit",
    "system_inferred",
    "client_clarification",
    "system_suggested",
    "team_refined",
]
QuestionStatus = Literal[
    "pending",
    "answered",
    "approved",
    "rejected",
    "deferred",
    "unresolved",
    "not_applicable",
    "cancelled",
    "dismissed",
]
ApprovalState = Literal[
    "client_stated",
    "inferred",
    "extracted",
    "suggested",
    "proposed",
    "client_selected",
    "approved",
    "rejected",
    "deferred",
    "implemented",
    "verified",
]
ClarificationMode = Literal["guided", "quick", "autonomous"]


class ClarificationModeUpdate(BaseModel):
    clarification_mode: ClarificationMode
    prefer_plain_language: bool | None = None
    detail_level: Literal["concise", "standard", "detailed"] | None = None


class ClarificationBatchItem(BaseModel):
    question_id: str
    answer_text: str = Field(default="", max_length=4000)
    selected_option: str | None = Field(default=None, max_length=255)
    status: QuestionStatus | None = None
    defer: bool = False


class ClarificationBatchRequest(BaseModel):
    items: list[ClarificationBatchItem] = Field(..., min_length=1, max_length=50)


class AlternativeActionRequest(BaseModel):
    action: Literal["select", "reject", "reset"]


class PrototypeActionRequest(BaseModel):
    action: Literal["select", "reject", "request_changes"]
    notes: str = Field(default="", max_length=1000)


class PublicDemoAnalyzeRequest(BaseModel):
    project_title: str = Field(default="Sample Project", min_length=2, max_length=200)
    raw_text: str = Field(..., min_length=10, max_length=6000)
    clarification_mode: ClarificationMode = "guided"


class DomainCorrectionRequest(BaseModel):
    domain: str = Field(..., min_length=2, max_length=120)
    subdomain: str | None = Field(default=None, max_length=120)
    secondary_domains: list[str] | None = None
    custom_domain: str | None = Field(default=None, max_length=120)
    reanalyze: bool = True


class ProjectCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=200)
    client_name: str = Field(default="", max_length=150)
    domain: str = Field(default="Auto-detect", max_length=120)
    subdomain: str = Field(default="", max_length=120)
    secondary_domains: list[str] = Field(default_factory=list)
    custom_domain: str = Field(default="", max_length=120)
    project_type: str = Field(default="", max_length=120)
    summary: str = Field(default="", max_length=2000)

    @field_validator("title")
    @classmethod
    def validate_project_title(cls, value: str) -> str:
        cleaned = (value or "").strip()
        if len(cleaned) < 3 or not re.search(r"[^\W_]{2,}", cleaned, flags=re.UNICODE):
            raise ValueError("Project title must contain at least 3 characters with readable words.")
        return cleaned


class ProjectUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=200)
    client_name: str | None = Field(default=None, max_length=150)
    domain: str | None = Field(default=None, max_length=120)
    subdomain: str | None = Field(default=None, max_length=120)
    secondary_domains: list[str] | None = None
    custom_domain: str | None = Field(default=None, max_length=120)
    project_type: str | None = Field(default=None, max_length=120)
    summary: str | None = Field(default=None, max_length=2000)
    status: ProjectStatus | None = None
    expected_version: int | None = None


class ProjectRequestCreate(BaseModel):
    raw_text: str = Field(..., min_length=15, max_length=80000)
    stakeholder_notes: str = Field(default="", max_length=10000)
    target_timeline: str = Field(default="", max_length=120)
    budget_range: str = Field(default="", max_length=120)
    replace_existing: bool = Field(
        default=False,
        description="When true, replaces previous unconfirmed analysis items before running intelligence.",
    )

    @field_validator("raw_text")
    @classmethod
    def validate_raw_text_non_empty(cls, value: str) -> str:
        cleaned = (value or "").strip()
        if len(cleaned) < 15:
            raise ValueError("Please enter at least 15 non-whitespace characters describing the client request.")
        return cleaned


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
    expected_version: int | None = None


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
    source_statement: str = ""
    source_location: str = ""
    source_start: int = -1
    source_end: int = -1
    stakeholder_role: str = ""
    requirement_type: str = "functional"
    provenance: str = "extracted"
    approval_status: str = "extracted"
    priority_rationale: str = ""
    dependencies: list[str] = []
    conflict_with_id: str | None
    confidence: float
    version: int = 1
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ClarificationAnswerRequest(BaseModel):
    answer_text: str = Field(default="", max_length=4000)
    selected_option: str | None = Field(default=None, max_length=255)
    status: QuestionStatus | None = None
    dismiss: bool = False
    defer: bool = False


class ClarificationResponse(BaseModel):
    id: str
    project_id: str
    requirement_id: str | None
    question_text: str
    category: str
    priority: str
    slot_name: str = ""
    reason: str
    options: list[str]
    status: str
    answer_text: str | None
    selected_option: str | None
    answered_by_id: str | None
    answered_at: datetime | None
    created_at: datetime

    model_config = {"from_attributes": True}


class FindingResponse(BaseModel):
    id: str
    project_id: str
    requirement_id: str | None = None
    request_id: str | None = None
    finding_key: str
    classification: str
    title: str
    description: str
    source_quote: str = ""
    reason: str = ""
    severity: str = "medium"
    confidence_band: str = "Medium"
    review_status: str = "pending"
    slot_name: str = ""
    version: int = 1
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class FindingUpdate(BaseModel):
    review_status: Literal["pending", "accepted", "rejected", "edited"] | None = None
    title: str | None = Field(default=None, min_length=3, max_length=255)
    description: str | None = Field(default=None, max_length=5000)
    severity: RequirementPriority | None = None
    expected_version: int | None = None


class FindingsBulkAcceptRequest(BaseModel):
    finding_ids: list[str] = Field(default_factory=list)


class FindingsBulkAcceptResponse(BaseModel):
    accepted_count: int
    skipped_count: int
    accepted_ids: list[str]
    skipped_reasons: list[dict]
    message: str


class DeliverableCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=255)
    description: str = Field(default="", max_length=3000)
    phase: str = Field(default="Core Implementation", max_length=80)
    priority: RequirementPriority = "medium"
    priority_rationale: str = Field(default="", max_length=1000)
    acceptance_criteria: str = Field(default="", max_length=2000)
    dependencies: str = Field(default="", max_length=1500)
    related_requirement_codes: list[str] = Field(default_factory=list)
    estimated_effort: str = Field(default="", max_length=120)
    is_confirmed: bool = False
    approval_status: ApprovalState | None = None
    due_label: str = Field(default="Unscheduled", max_length=60)


class DeliverableUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=255)
    description: str | None = Field(default=None, max_length=3000)
    phase: str | None = Field(default=None, max_length=80)
    priority: RequirementPriority | None = None
    priority_rationale: str | None = Field(default=None, max_length=1000)
    acceptance_criteria: str | None = Field(default=None, max_length=2000)
    dependencies: str | None = Field(default=None, max_length=1500)
    related_requirement_codes: list[str] | None = None
    estimated_effort: str | None = Field(default=None, max_length=120)
    is_completed: bool | None = None
    is_confirmed: bool | None = None
    approval_status: ApprovalState | None = None
    approval_notes: str | None = Field(default=None, max_length=1000)
    due_label: str | None = Field(default=None, max_length=60)


class DeliverableApprovalRequest(BaseModel):
    approval_status: Literal["approved", "rejected", "deferred", "proposed", "implemented", "verified"]
    notes: str = Field(default="", max_length=1000)


class DeliverableResponse(BaseModel):
    id: str
    project_id: str
    requirement_id: str | None
    code: str = "DEL-001"
    title: str
    description: str
    phase: str
    priority: str
    priority_rationale: str = ""
    acceptance_criteria: str
    dependencies: str
    related_requirement_codes: list[str] = []
    is_completed: bool
    is_confirmed: bool
    approval_status: str = "proposed"
    approval_history: list[dict] = []
    estimated_effort: str = ""
    source: str
    due_label: str
    version: int = 1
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
    reviewed_sections: list[str] | None = None
    manual_edited_sections: list[str] | None = None
    mark_reviewed: bool | None = None
    is_autosave: bool = False
    change_summary: str | None = Field(default=None, max_length=400)
    expected_version: int | None = None


class ProjectBriefRevisionResponse(BaseModel):
    id: str
    brief_id: str
    project_id: str
    version: int
    change_type: str
    change_summary: str
    changed_by_id: str | None
    changed_by_name: str
    sections_snapshot: dict
    created_at: datetime

    model_config = {"from_attributes": True}


class BriefSyncResolveRequest(BaseModel):
    section_key: str
    resolution: Literal["accept_system", "keep_manual"]


class BriefApproveRequest(BaseModel):
    acknowledged_unresolved: bool = True
    approval_notes: str = Field(default="", max_length=600)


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
    reviewed_sections: list[str] = []
    manual_edited_sections: list[str] = []
    pending_sync_updates: dict = {}
    autosaved_at: datetime | None = None
    approved_at: datetime | None = None
    approved_by_id: str | None = None
    approved_by_name: str = ""
    approved_project_version: int | None = None
    approved_scope_snapshot: dict = {}
    version: int
    last_edited_by_id: str | None
    updated_at: datetime
    revisions: list[ProjectBriefRevisionResponse] = []

    model_config = {"from_attributes": True}


class RequirementBulkActionRequest(BaseModel):
    action: Literal[
        "confirm_explicit",
        "authorize_inferred",
        "set_priority",
        "set_status",
        "delete_selected",
    ]
    requirement_ids: list[str] = Field(default_factory=list)
    priority: RequirementPriority | None = None
    status: RequirementStatus | None = None
    notes: str = Field(default="", max_length=500)


class ClarificationBulkActionRequest(BaseModel):
    action: Literal["defer_optional", "mark_not_applicable", "cancel"]
    question_ids: list[str] = Field(default_factory=list)
    reason: str = Field(default="", max_length=500)


class DeliverableBulkActionRequest(BaseModel):
    action: Literal["approve", "defer", "reject", "mark_completed", "verify"]
    deliverable_ids: list[str] = Field(default_factory=list)
    phase: str | None = Field(default=None, max_length=80)
    notes: str = Field(default="", max_length=500)


class BulkActionResultResponse(BaseModel):
    action: str
    updated_count: int
    skipped_count: int
    updated_ids: list[str] = []
    skipped_reasons: list[dict] = []
    message: str


class WorkflowUpdateRequest(BaseModel):
    target_stage: int = Field(..., ge=1, le=7)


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
    extraction_confidence: int = 0
    requirement_completeness: int = 0
    conflict_count: int = 0
    conflict_severity: int = 0
    risk_count: int = 0
    risk_severity: str = "None"
    clarification_progress: int = 0
    deliverable_approval_progress: int = 0
    certainty_explanation: str = ""
    metrics_breakdown: dict = {}
    workflow_stage: int = 1
    completed_stages: list[int] = []
    max_unlocked_stage: int = 1
    deliverables_confirmed: bool = False
    brief_reviewed: bool = False
    last_brief_saved_at: datetime | None = None
    clarification_mode: str = "guided"
    interaction_preferences: dict = {}
    alternatives: list[dict] = []
    prototype_concepts: list[dict] = []
    detected_context: dict
    owner_id: str
    assigned_team_id: str | None
    my_role: str = "owner"
    version: int = 1
    slot_answers: dict = {}
    deleted_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
    confirmed_count: int = 0
    inferred_count: int = 0
    pending_questions_count: int = 0
    deferred_questions_count: int = 0
    open_issues_count: int = 0
    unapproved_suggestions_count: int = 0
    deliverables_completed: int = 0
    deliverables_confirmed_count: int = 0
    deliverables_deferred_count: int = 0
    deliverables_rejected_count: int = 0
    deliverables_verified_count: int = 0
    deliverables_total: int = 0
    can_access_technical_view: bool = False
    delivery_status: str = "not_handed_over"
    handed_over_at: datetime | None = None
    closure_submitted_at: datetime | None = None
    closure_completed_at: datetime | None = None
    closure_completed_by_name: str = ""
    closure_notes: str = ""

    model_config = {"from_attributes": True}


class BudgetAssessmentResponse(BaseModel):
    client_budget_display: str
    currency: str
    estimated_min: float | None = None
    estimated_max: float | None = None
    estimated_range_display: str
    feasibility_status: Literal[
        "Realistic",
        "Tight",
        "Underestimated",
        "Unrealistic",
        "Insufficient Information",
    ]
    difference_summary: str
    cost_drivers: list[str] = []
    high_cost_items: list[str] = []
    cost_reduction_suggestions: list[str] = []
    timeline_budget_joint_assessment: str
    timeline_budget_explanation: str
    assumptions: list[str] = []
    disclaimer: str
    parameters_used: dict = {}


class BudgetEstimationConfigOut(BaseModel):
    id: str
    domain: str
    base_setup_cost_usd: float
    per_module_cost_usd: float
    per_role_cost_usd: float
    per_integration_cost_usd: float
    security_compliance_multiplier: float
    testing_overhead_pct: float
    deployment_buffer_pct: float
    multi_branch_multiplier: float
    rush_timeline_multiplier: float
    notes: str

    model_config = {"from_attributes": True}


class BudgetEstimationConfigUpdate(BaseModel):
    base_setup_cost_usd: float | None = Field(default=None, gt=0)
    per_module_cost_usd: float | None = Field(default=None, gt=0)
    per_role_cost_usd: float | None = Field(default=None, ge=0)
    per_integration_cost_usd: float | None = Field(default=None, ge=0)
    security_compliance_multiplier: float | None = Field(default=None, ge=1.0, le=3.0)
    testing_overhead_pct: float | None = Field(default=None, ge=0.0, le=1.0)
    deployment_buffer_pct: float | None = Field(default=None, ge=0.0, le=1.0)
    multi_branch_multiplier: float | None = Field(default=None, ge=1.0, le=3.0)
    rush_timeline_multiplier: float | None = Field(default=None, ge=1.0, le=3.0)
    notes: str | None = Field(default=None, max_length=1000)


class ReadinessCheckOut(BaseModel):
    dimension: str
    status: Literal["pass", "warn", "fail"]
    detail: str


class ProjectReadinessResponse(BaseModel):
    readiness_state: Literal[
        "Ready for development planning",
        "Ready with outstanding decisions",
        "Needs further clarification",
        "Not ready due to critical unresolved issues",
    ]
    health_status: Literal["Healthy", "Attention Needed", "At Risk"] = "Attention Needed"
    summary: str
    blocking_reasons: list[str] = []
    warnings: list[str] = []
    recommended_actions: list[str] = []
    checks: list[ReadinessCheckOut] = []


class ExpertContactSummaryOut(BaseModel):
    id: str
    full_name: str
    domain: str
    specialization: str = ""
    location: str = ""
    experience_years: int = 0
    availability: str = ""
    phone_number: str = ""
    is_verified: bool = True


class ExpertRecommendationOut(BaseModel):
    key: str
    expertise: str
    reason: str
    areas_for_review: list[str] = []
    related_requirement_codes: list[str] = []
    related_question_ids: list[str] = []
    importance: Literal["important", "optional"] = "optional"
    suggested_next_action: str = ""
    decision_status: Literal["active", "acknowledged", "deferred", "dismissed"] = "active"
    disclaimer: str
    verified_contacts: list[ExpertContactSummaryOut] = []
    no_verified_contact_note: str = ""


class ExpertDecisionRequest(BaseModel):
    decision: Literal["active", "acknowledged", "deferred", "dismissed"]


class DeveloperRolePlanOut(BaseModel):
    role: str
    count: int = 1
    skills: list[str] = []
    why: str = ""


class DeveloperPlanOut(BaseModel):
    complexity_level: str = "Medium"
    recommended_roles: list[DeveloperRolePlanOut] = []
    architecture_options: list[str] = []
    technical_dependencies_count: int = 0
    key_integrations: list[str] = []
    security_considerations: list[str] = []
    indicative_note: str = ""


class RequirementModuleGroupOut(BaseModel):
    module_name: str
    requirement_ids: list[str] = []
    requirement_count: int = 0
    confirmed_count: int = 0
    needs_attention_count: int = 0
    conflicting_count: int = 0
    missing_count: int = 0
    ambiguous_count: int = 0
    inferred_count: int = 0
    suggested_count: int = 0
    dependency_count: int = 0
    review_summary: str = ""
    unresolved_issues: list[str] = []


class RequirementGroupsResponse(BaseModel):
    total_requirements: int = 0
    confirmed_count: int = 0
    ambiguous_count: int = 0
    missing_count: int = 0
    conflicting_count: int = 0
    inferred_count: int = 0
    suggested_count: int = 0
    unresolved_count: int = 0
    functional_group_count: int = 0
    critical_attention_count: int = 0
    needs_confirmation_count: int = 0
    clearly_understood_count: int = 0
    attention_items_count: int = 0
    review_summary_text: str = ""
    level_1_critical_ids: list[str] = []
    level_2_needs_confirmation_ids: list[str] = []
    level_3_clear_ids: list[str] = []
    groups: list[RequirementModuleGroupOut] = []


class ChangeRequestCreate(BaseModel):
    change_type: Literal["add", "modify", "remove"] = "add"
    target_requirement_code: str = Field(default="", max_length=24)
    title: str = Field(..., min_length=3, max_length=255)
    description: str = Field(default="", max_length=5000)
    justification: str = Field(default="", max_length=2000)


class ChangeRequestDecideRequest(BaseModel):
    decision: Literal["approve", "reject"]
    decision_notes: str = Field(default="", max_length=2000)


class ChangeRequestResponse(BaseModel):
    id: str
    project_id: str
    baseline_version: int
    change_type: str
    target_requirement_code: str = ""
    title: str
    description: str = ""
    justification: str = ""
    affected_requirement_codes: list[str] = []
    affected_deliverable_codes: list[str] = []
    proposed_acceptance_criteria: list[str] = []
    effort_impact_summary: str = ""
    budget_impact_summary: str = ""
    timeline_impact_summary: str = ""
    status: str = "pending"
    requested_by_id: str | None = None
    requested_by_name: str = ""
    reviewed_by_id: str | None = None
    reviewed_by_name: str = ""
    decision_notes: str = ""
    reviewed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class TraceabilityRowOut(BaseModel):
    requirement_id: str
    requirement_code: str
    requirement_title: str
    requirement_status: str
    deliverable_codes: list[str] = []
    deliverable_titles: list[str] = []
    acceptance_criteria: str = ""
    criteria_status: str = "proposed"
    proposed_criteria: list[str] = []
    is_vague_spec: bool = False
    is_mapped: bool = False


class DecisionRegisterEntryOut(BaseModel):
    category: str
    item: str
    rationale: str = ""
    actor: str = ""
    timestamp: str = ""
    status: str = ""


class DecisionRegisterOut(BaseModel):
    confirmed_count: int = 0
    rejected_count: int = 0
    undecided_count: int = 0
    assumptions_count: int = 0
    entries: list[DecisionRegisterEntryOut] = []


class ProjectDetailResponse(ProjectSummaryResponse):
    requests: list[ProjectRequestResponse] = []
    requirements: list[RequirementResponse] = []
    findings: list[FindingResponse] = []
    clarifications: list[ClarificationResponse] = []
    deliverables: list[DeliverableResponse] = []
    brief: ProjectBriefResponse | None = None
    activities: list[ActivityLogResponse] = []
    links: list["RequirementLinkResponse"] = []
    requirement_versions: list["RequirementVersionResponse"] = []
    impact_flags: list["ImpactFlagResponse"] = []
    budget_assessment: BudgetAssessmentResponse | None = None
    readiness_assessment: ProjectReadinessResponse | None = None
    expert_recommendations: list[ExpertRecommendationOut] = []
    developer_recommendations: DeveloperPlanOut | None = None
    requirement_groups: RequirementGroupsResponse | None = None
    is_scope_frozen: bool = False
    approved_scope_version: int | None = None
    project_health_status: str = "Attention Needed"
    change_requests: list[ChangeRequestResponse] = []
    traceability_matrix: list[TraceabilityRowOut] = []
    decision_register: DecisionRegisterOut | None = None
    brief_validation: dict[str, Any] | None = None
    delivery_summary: dict[str, Any] | None = None


class AnalysisRunResponse(BaseModel):
    project: ProjectSummaryResponse
    request: ProjectRequestResponse
    extracted_count: int
    confirmed_count: int
    inferred_count: int = 0
    suggested_count: int
    missing_count: int
    ambiguous_count: int
    conflicting_count: int
    questions_generated: int
    deliverables_generated: int
    certainty_score: int
    nlp_pipeline_mode: str
    diff_report: dict | None = None


class ProjectMemberResponse(BaseModel):
    id: str
    project_id: str
    user_id: str
    full_name: str
    email: str
    role: str
    invited_by_id: str | None = None
    created_at: datetime


class InviteCreateRequest(BaseModel):
    role: Literal["developer"] = "developer"
    expires_hours: int = Field(default=72, ge=1, le=720)


class InviteResponse(BaseModel):
    id: str
    project_id: str
    role: str
    expires_at: datetime
    used_at: datetime | None = None
    used_by_id: str | None = None
    created_at: datetime
    invite_token: str | None = None
    invite_url: str | None = None


class InvitePreviewResponse(BaseModel):
    project_id: str
    project_title: str
    domain: str
    role: str
    expires_at: datetime
    invited_by_name: str


NodeType = Literal["requirement", "decision", "deliverable", "brief_section"]
LinkType = Literal["depends_on", "requires", "implements", "informs", "blocks"]
LinkStatus = Literal["proposed", "confirmed", "rejected"]


class RequirementLinkCreate(BaseModel):
    source_type: NodeType = "requirement"
    source_id: str = Field(..., min_length=1, max_length=80)
    target_type: NodeType = "requirement"
    target_id: str = Field(..., min_length=1, max_length=80)
    link_type: LinkType = "depends_on"
    reason: str = Field(default="", max_length=1000)


class RequirementLinkUpdate(BaseModel):
    status: LinkStatus | None = None
    reason: str | None = Field(default=None, max_length=1000)


class RequirementLinkResponse(BaseModel):
    id: str
    project_id: str
    source_type: str
    source_id: str
    source_label: str
    target_type: str
    target_id: str
    target_label: str
    link_type: str
    origin: str
    status: str
    reason: str
    created_by_id: str | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class RequirementVersionResponse(BaseModel):
    id: str
    project_id: str
    requirement_id: str
    requirement_code: str
    version_number: int
    action: str
    title: str
    description: str
    status: str
    priority: str
    changed_by_id: str | None = None
    changed_by_name: str
    change_summary: str
    created_at: datetime

    model_config = {"from_attributes": True}


class ImpactFlagResponse(BaseModel):
    id: str
    project_id: str
    trigger_requirement_id: str | None = None
    trigger_code: str
    target_type: str
    target_id: str
    target_label: str
    severity_flag: str
    path_json: list[dict] = []
    path_explanation: str
    status: str
    created_at: datetime
    resolved_at: datetime | None = None

    model_config = {"from_attributes": True}


class ImpactFlagUpdate(BaseModel):
    status: Literal["open", "resolved", "dismissed"]


class ImpactPreviewItemResponse(BaseModel):
    target_type: str
    target_id: str
    target_label: str
    severity_flag: str
    depth: int
    path_json: list[dict] = []
    path_explanation: str


class ImpactPreviewResponse(BaseModel):
    trigger_id: str
    trigger_label: str
    affected_count: int
    impacts: list[ImpactPreviewItemResponse] = []


class AcceptInviteResponse(BaseModel):
    project_id: str
    project_title: str
    role: str
    message: str


class RequestDiffItem(BaseModel):
    code: str | None = None
    title: str
    status: str
    priority: str
    reason: str = ""


class RequestDiffChangeItem(BaseModel):
    code: str | None = None
    existing_title: str
    new_title: str
    detail: str


class RequestPreviewResponse(BaseModel):
    added: list[RequestDiffItem] = []
    changed: list[RequestDiffChangeItem] = []
    removed: list[RequestDiffItem] = []
    possible_duplicates: list[RequestDiffChangeItem] = []
    protected_kept: list[RequestDiffItem] = []
    answered_questions_skipped: int = 0
    sentences_total: int = 0
    sentences_processed: int = 0
    was_truncated: bool = False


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


class DeliveryStatusUpdateRequest(BaseModel):
    status: Literal["in_progress", "ready_for_review", "completed", "on_hold"]
    notes: str = Field(default="", max_length=2000)
    expected_version: int | None = None
