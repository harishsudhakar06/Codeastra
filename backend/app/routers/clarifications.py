from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.database import get_db
from app.models.user import User
from app.schemas.project import (
    BulkActionResultResponse,
    ClarificationAnswerRequest,
    ClarificationBatchRequest,
    ClarificationBulkActionRequest,
    ClarificationResponse,
)
from app.services.project_service import ProjectService

router = APIRouter(prefix="/projects/{project_id}/clarifications", tags=["Clarifications"])


@router.get("", response_model=list[ClarificationResponse])
def list_clarifications(
    project_id: str,
    response: Response,
    limit: int = Query(default=200, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ClarificationResponse]:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    items = list(project.clarifications or [])
    response.headers["X-Total-Count"] = str(len(items))
    return [ClarificationResponse.model_validate(q) for q in items[offset : offset + limit]]


@router.post("/batch-answer", response_model=list[ClarificationResponse])
def batch_answer_clarifications(
    project_id: str,
    payload: ClarificationBatchRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ClarificationResponse]:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    questions = ProjectService.batch_answer_clarifications(db, project, current_user, payload)
    return [ClarificationResponse.model_validate(q) for q in questions]


@router.post("/{question_id}/answer", response_model=ClarificationResponse)
def answer_clarification(
    project_id: str,
    question_id: str,
    payload: ClarificationAnswerRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ClarificationResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    question = ProjectService.answer_clarification(db, project, question_id, current_user, payload)
    return ClarificationResponse.model_validate(question)


@router.post("/defer-remaining", response_model=list[ClarificationResponse])
def defer_remaining_clarifications(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ClarificationResponse]:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    questions = ProjectService.defer_remaining_clarifications(db, project, current_user)
    return [ClarificationResponse.model_validate(q) for q in questions]


@router.post("/bulk-action", response_model=BulkActionResultResponse)
def bulk_clarification_action(
    project_id: str,
    payload: ClarificationBulkActionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BulkActionResultResponse:
    project = ProjectService.get_project_with_access(db, project_id, current_user)
    return ProjectService.bulk_clarification_action(db, project, current_user, payload)
