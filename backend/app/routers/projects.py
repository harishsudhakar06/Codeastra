from fastapi import APIRouter, Depends, File, Query, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.core.exceptions import ForbiddenError
from app.core.rate_limit import rate_limit
from app.core.security import get_current_user
from app.database import get_db
from app.models.user import User
from app.schemas.project import (
    ActivityLogResponse,
    AnalysisRunResponse,
    BudgetAssessmentResponse,
    ChangeRequestCreate,
    ChangeRequestDecideRequest,
    ChangeRequestResponse,
    DecisionRegisterOut,
    DeliveryStatusUpdateRequest,
    DeveloperPlanOut,
    DomainCorrectionRequest,
    ExpertDecisionRequest,
    ExpertRecommendationOut,
    InviteCreateRequest,
    InviteResponse,
    ProjectCreate,
    ProjectDetailResponse,
    ProjectMemberResponse,
    ProjectReadinessResponse,
    ProjectRequestCreate,
    ProjectSummaryResponse,
    ProjectUpdate,
    RequestPreviewResponse,
    RequirementGroupsResponse,
    TraceabilityRowOut,
    WorkflowUpdateRequest,
)
from app.services.budget_engine import BudgetFeasibilityEngine
from app.services.document_extractor import DocumentExtractorService
from app.services.governance_engine import GovernanceEngine
from app.services.project_service import ProjectService
from app.services.readiness_engine import ReadinessIntelligenceEngine

router = APIRouter(prefix="/projects", tags=["Projects"])


@router.get("", response_model=list[ProjectSummaryResponse])
def list_projects(
    response: Response,
    include_deleted: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ProjectSummaryResponse]:
    projects, total = ProjectService.list_accessible_projects(
        db, current_user, include_deleted=include_deleted, limit=limit, offset=offset
    )
    response.headers["X-Total-Count"] = str(total)
    return [ProjectService.to_summary(p, current_user) for p in projects]


@router.post("", response_model=ProjectSummaryResponse, status_code=status.HTTP_201_CREATED)
def create_project(
    payload: ProjectCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectSummaryResponse:
    project = ProjectService.create_project(db, current_user, payload)
    return ProjectService.to_summary(project, current_user)


@router.get("/{project_id}", response_model=ProjectDetailResponse)
def get_project_detail(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectDetailResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    is_dev = ProjectService.is_developer_user(current_user, project)
    summary = ProjectService.to_summary(project, current_user)
    budget_assessment = BudgetFeasibilityEngine.assess_project(db, project)
    expert_recs = ReadinessIntelligenceEngine.build_expert_recommendations(db, project)
    readiness, dev_plan = ReadinessIntelligenceEngine.assess_project_readiness(
        db,
        project,
        budget_assessment=budget_assessment,
        expert_recommendations=expert_recs,
    )
    req_groups = ReadinessIntelligenceEngine.group_requirements_by_module(project)
    traceability = GovernanceEngine.build_traceability_matrix(project)
    register = GovernanceEngine.build_decision_assumption_register(project)
    brief_validation = GovernanceEngine.validate_brief_quality(project, budget_assessment=budget_assessment)
    is_frozen = bool(project.brief and project.brief.approved_at)
    if not is_dev:
        budget_assessment["parameters_used"] = {}
        dev_plan = {
            **dev_plan,
            "architecture_options": [],
            "security_considerations": [],
        }
    return ProjectDetailResponse(
        **summary.model_dump(),
        requests=project.requests,
        requirements=project.requirements,
        findings=project.findings,
        clarifications=project.clarifications,
        deliverables=project.deliverables,
        brief=project.brief,
        activities=project.activities,
        links=project.links,
        requirement_versions=project.requirement_versions if is_dev else [],
        impact_flags=project.impact_flags,
        budget_assessment=BudgetAssessmentResponse(**budget_assessment),
        readiness_assessment=ProjectReadinessResponse(**readiness),
        expert_recommendations=[ExpertRecommendationOut(**r) for r in expert_recs],
        developer_recommendations=DeveloperPlanOut(**dev_plan),
        requirement_groups=RequirementGroupsResponse(**req_groups),
        is_scope_frozen=is_frozen,
        approved_scope_version=project.brief.approved_project_version if is_frozen else None,
        project_health_status=readiness.get("health_status", "Attention Needed"),
        change_requests=list(getattr(project, "change_requests", None) or []),
        traceability_matrix=[TraceabilityRowOut(**row) for row in traceability],
        decision_register=DecisionRegisterOut(**register),
        brief_validation=brief_validation,
        delivery_summary=ProjectService.build_delivery_summary(project),
    )


@router.post(
    "/{project_id}/change-requests",
    response_model=ChangeRequestResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_change_request(
    project_id: str,
    payload: ChangeRequestCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ChangeRequestResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    cr = ProjectService.create_change_request(db, project, current_user, payload)
    return ChangeRequestResponse.model_validate(cr)


@router.post(
    "/{project_id}/change-requests/{cr_id}/decide",
    response_model=ChangeRequestResponse,
)
def decide_change_request(
    project_id: str,
    cr_id: str,
    payload: ChangeRequestDecideRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ChangeRequestResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    cr = ProjectService.decide_change_request(
        db, project, cr_id, payload.decision, payload.decision_notes, current_user
    )
    return ChangeRequestResponse.model_validate(cr)


@router.get("/{project_id}/handover-package")
def get_project_handover_package(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    is_dev = ProjectService.is_developer_user(current_user, project)
    budget_eval = BudgetFeasibilityEngine.assess_project(db, project)
    if not is_dev:
        budget_eval["parameters_used"] = {}
    expert_recs = ReadinessIntelligenceEngine.build_expert_recommendations(db, project)
    readiness, dev_plan = ReadinessIntelligenceEngine.assess_project_readiness(
        db, project, budget_assessment=budget_eval, expert_recommendations=expert_recs
    )
    return GovernanceEngine.build_handover_package(
        db,
        project,
        is_dev=is_dev,
        budget_assessment=budget_eval,
        readiness=readiness,
        dev_plan=dev_plan,
        expert_recs=expert_recs,
    )


@router.post(
    "/{project_id}/expert-recommendations/{rec_key}/decision",
    response_model=list[ExpertRecommendationOut],
)
def decide_expert_recommendation(
    project_id: str,
    rec_key: str,
    payload: ExpertDecisionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ExpertRecommendationOut]:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    updated = ProjectService.decide_expert_recommendation(
        db, project, rec_key, payload.decision, current_user
    )
    expert_recs = ReadinessIntelligenceEngine.build_expert_recommendations(db, updated)
    return [ExpertRecommendationOut(**r) for r in expert_recs]


@router.get("/{project_id}/budget-assessment", response_model=BudgetAssessmentResponse)
def get_project_budget_assessment(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BudgetAssessmentResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    data = BudgetFeasibilityEngine.assess_project(db, project)
    if not ProjectService.is_developer_user(current_user, project):
        data["parameters_used"] = {}
    return BudgetAssessmentResponse(**data)


@router.get("/{project_id}/technical-workspace")
def get_technical_workspace(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    if not ProjectService.is_developer_user(current_user, project):
        raise ForbiddenError("Technical workspace access is restricted to authorized developers.")
    summary = ProjectService.to_summary(project, current_user)
    budget_eval = BudgetFeasibilityEngine.assess_project(db, project)
    return {
        "project": summary.model_dump(),
        "delivery_summary": ProjectService.build_delivery_summary(project),
        "requirements_count": len(project.requirements or []),
        "metrics_breakdown": summary.metrics_breakdown,
        "budget_parameters": budget_eval.get("parameters_used", {}),
        "dependency_links_count": len(project.links or []),
        "impact_flags_open": sum(1 for f in (project.impact_flags or []) if f.status == "open"),
        "requirement_versions_count": len(project.requirement_versions or []),
    }


@router.post("/{project_id}/handover", response_model=ProjectSummaryResponse)
def handover_project_to_development(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectSummaryResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    updated = ProjectService.handover_to_development(db, project, current_user)
    return ProjectService.to_summary(updated, current_user)


@router.post("/{project_id}/delivery-status", response_model=ProjectSummaryResponse)
def update_project_delivery_status(
    project_id: str,
    payload: DeliveryStatusUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectSummaryResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    updated = ProjectService.update_delivery_status(
        db,
        project,
        current_user,
        payload.status,
        notes=payload.notes,
        expected_version=payload.expected_version,
    )
    return ProjectService.to_summary(updated, current_user)


@router.patch("/{project_id}", response_model=ProjectSummaryResponse)
def update_project(
    project_id: str,
    payload: ProjectUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectSummaryResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    updated = ProjectService.update_project(db, project, current_user, payload)
    return ProjectService.to_summary(updated)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(
    project_id: str,
    permanent: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    project = ProjectService.get_project_with_access(
        db, project_id, current_user, require_owner=True, include_deleted=permanent
    )
    ProjectService.soft_delete_project(db, project, current_user, permanent=permanent)


@router.post("/{project_id}/restore", response_model=ProjectSummaryResponse)
def restore_project(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectSummaryResponse:
    project = ProjectService.get_project_with_access(
        db, project_id, current_user, require_owner=True, include_deleted=True
    )
    restored = ProjectService.restore_project(db, project, current_user)
    return ProjectService.to_summary(restored)


@router.post(
    "/{project_id}/requests/preview",
    response_model=RequestPreviewResponse,
    dependencies=[Depends(rate_limit("request_analysis", 20, 60))],
)
def preview_project_request(
    project_id: str,
    payload: ProjectRequestCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RequestPreviewResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    return ProjectService.preview_request_diff(db, project, current_user, payload)


@router.post(
    "/{project_id}/extract-document",
    dependencies=[Depends(rate_limit("request_analysis", 20, 60))],
)
async def extract_project_document(
    project_id: str,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    ProjectService.get_project_with_access(db, project_id, current_user)
    raw_bytes = await file.read()
    extracted = DocumentExtractorService.extract(file.filename or "requirements.pdf", raw_bytes)
    return {
        "filename": extracted.filename,
        "file_type": extracted.file_type,
        "page_count": extracted.page_count,
        "char_count": extracted.char_count,
        "extracted_text": extracted.extracted_text,
        "was_truncated": extracted.was_truncated,
        "detected_timeline": extracted.detected_timeline,
        "detected_budget": extracted.detected_budget,
    }


@router.post(
    "/{project_id}/requests",
    response_model=AnalysisRunResponse,
    dependencies=[Depends(rate_limit("request_analysis", 20, 60))],
)
def submit_project_request(
    project_id: str,
    payload: ProjectRequestCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AnalysisRunResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    return ProjectService.submit_and_analyze_request(db, project, current_user, payload)


@router.post("/{project_id}/domain", response_model=ProjectSummaryResponse)
def correct_project_domain(
    project_id: str,
    payload: DomainCorrectionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectSummaryResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    updated = ProjectService.correct_domain_and_reanalyze(db, project, current_user, payload)
    return ProjectService.to_summary(updated)


@router.patch("/{project_id}/workflow", response_model=ProjectSummaryResponse)
def update_workflow_stage(
    project_id: str,
    payload: WorkflowUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectSummaryResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    updated = ProjectService.set_workflow_stage(db, project, current_user, payload.target_stage)
    return ProjectService.to_summary(updated)


@router.get("/{project_id}/history", response_model=list[ActivityLogResponse])
def get_project_history(
    project_id: str,
    response: Response,
    view: str = Query(default="customer", pattern="^(customer|developer)$"),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ActivityLogResponse]:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    if view == "developer" and not ProjectService.is_developer_user(current_user, project):
        raise ForbiddenError("Developer role or project developer invitation is required for developer history.")
    items = ProjectService.list_history(project, view_mode=view)
    response.headers["X-Total-Count"] = str(len(items))
    sliced = items[offset : offset + limit]
    return [ActivityLogResponse.model_validate(item) for item in sliced]


@router.get("/{project_id}/members", response_model=list[ProjectMemberResponse])
def list_project_members(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ProjectMemberResponse]:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    return ProjectService.list_members(db, project)


@router.delete("/{project_id}/members/{member_user_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_project_member(
    project_id: str,
    member_user_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    project = ProjectService.get_project_with_access(db, project_id, current_user, require_owner=True)
    ProjectService.remove_member(db, project, member_user_id, current_user)


@router.get("/{project_id}/invites", response_model=list[InviteResponse])
def list_project_invites(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[InviteResponse]:
    project = ProjectService.get_project_with_access(db, project_id, current_user, require_owner=True)
    return ProjectService.list_invites(db, project)


@router.post("/{project_id}/invites", response_model=InviteResponse, status_code=status.HTTP_201_CREATED)
def create_project_invite(
    project_id: str,
    payload: InviteCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> InviteResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user, require_owner=True)
    return ProjectService.create_invite(db, project, current_user, payload)


@router.delete("/{project_id}/invites/{invite_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_project_invite(
    project_id: str,
    invite_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    project = ProjectService.get_project_with_access(db, project_id, current_user, require_owner=True)
    ProjectService.revoke_invite(db, project, invite_id, current_user)
