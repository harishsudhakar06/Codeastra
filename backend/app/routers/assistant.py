from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.exceptions import ForbiddenError, NotFoundError
from app.core.security import get_current_user
from app.database import get_db
from app.models.assistant import DomainKnowledgeEntry, ExpertProfile
from app.models.user import User
from app.schemas.assistant import (
    AssistantChatRequest,
    AssistantChatResponse,
    ExpertAdminOut,
    ExpertCreateRequest,
    ExpertPublicOut,
    ExpertUpdateRequest,
    KnowledgeEntryCreate,
    KnowledgeEntryOut,
)
from app.services.assistant.assistant_service import AssistantService
from app.services.assistant.expert_matcher import ExpertMatcher

router = APIRouter(prefix="/assistant", tags=["ClarityFlow Assistant"])
_assistant_service = AssistantService()


def _require_directory_admin(user: User) -> None:
    if (user.role or "").lower() not in {"admin", "team"}:
        raise ForbiddenError(
            "Only workspace administrators may manage verified expert contacts or global knowledge entries."
        )


@router.post("/chat", response_model=AssistantChatResponse)
def assistant_chat(
    payload: AssistantChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AssistantChatResponse:
    result = _assistant_service.chat(
        db=db,
        user=current_user,
        message=payload.message,
        project_id=payload.project_id,
        context_state=payload.context_state,
        stage=payload.stage,
        technical_view=payload.technical_view,
    )
    return AssistantChatResponse(**result)


@router.get("/suggestions", response_model=list[str])
def assistant_suggestions(
    project_id: str | None = Query(default=None),
    stage: int | None = Query(default=None, ge=1, le=7),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[str]:
    return _assistant_service.get_suggestions(db, current_user, project_id=project_id, stage=stage)


@router.get("/domains")
def list_assistant_domains(_: User = Depends(get_current_user)) -> list[dict]:
    return _assistant_service.knowledge.list_domains()


@router.get("/knowledge", response_model=list[KnowledgeEntryOut])
def list_knowledge_entries(
    domain: str | None = Query(default=None),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[KnowledgeEntryOut]:
    q = db.query(DomainKnowledgeEntry).filter(DomainKnowledgeEntry.is_active.is_(True))
    if domain:
        q = q.filter(DomainKnowledgeEntry.domain.ilike(f"%{domain.strip()}%"))
    items = q.order_by(DomainKnowledgeEntry.created_at.desc()).all()
    return [KnowledgeEntryOut.model_validate(x) for x in items]


@router.post("/knowledge", response_model=KnowledgeEntryOut, status_code=status.HTTP_201_CREATED)
def add_knowledge_entry(
    payload: KnowledgeEntryCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> KnowledgeEntryOut:
    _require_directory_admin(current_user)
    entry = DomainKnowledgeEntry(
        domain=payload.domain.strip(),
        topic=payload.topic.strip(),
        keywords=[k.strip() for k in payload.keywords if k and k.strip()],
        question_patterns=[q.strip() for q in payload.question_patterns if q and q.strip()],
        answer_summary=payload.answer_summary.strip(),
        example_text=payload.example_text.strip(),
        recommended_roles=[r.strip() for r in payload.recommended_roles if r and r.strip()],
        created_by_id=current_user.id,
        is_active=True,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return KnowledgeEntryOut.model_validate(entry)


@router.get("/experts", response_model=list[ExpertAdminOut] | list[ExpertPublicOut])
def list_experts(
    domain: str | None = Query(default=None),
    query: str = Query(default=""),
    include_unverified: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    is_admin = (current_user.role or "").lower() in {"admin", "team"}
    if include_unverified and is_admin:
        q = db.query(ExpertProfile)
        if domain:
            q = q.filter(ExpertProfile.domain.ilike(f"%{domain.strip()}%"))
        return [ExpertAdminOut.model_validate(x) for x in q.order_by(ExpertProfile.created_at.desc()).all()]

    if domain or query:
        matched = ExpertMatcher.find_matching_experts(db, domain or "", query, limit=20)
        return [ExpertPublicOut.model_validate(x) for x in matched]

    rows = (
        db.query(ExpertProfile)
        .filter(ExpertProfile.is_verified.is_(True), ExpertProfile.consent_to_list.is_(True))
        .order_by(ExpertProfile.experience_years.desc())
        .all()
    )
    return [ExpertPublicOut.model_validate(x) for x in rows]


@router.post("/experts", response_model=ExpertAdminOut, status_code=status.HTTP_201_CREATED)
def create_expert(
    payload: ExpertCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ExpertAdminOut:
    _require_directory_admin(current_user)
    exp = ExpertProfile(
        full_name=payload.full_name.strip(),
        phone_number=payload.phone_number.strip(),
        email=payload.email.strip(),
        domain=payload.domain.strip(),
        specialization=payload.specialization.strip(),
        location=payload.location.strip(),
        experience_years=payload.experience_years,
        availability=payload.availability.strip(),
        bio_note=payload.bio_note.strip(),
        is_verified=payload.is_verified,
        consent_to_list=payload.consent_to_list,
        created_by_id=current_user.id,
    )
    db.add(exp)
    db.commit()
    db.refresh(exp)
    return ExpertAdminOut.model_validate(exp)


@router.patch("/experts/{expert_id}", response_model=ExpertAdminOut)
def update_expert(
    expert_id: str,
    payload: ExpertUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ExpertAdminOut:
    _require_directory_admin(current_user)
    exp = db.query(ExpertProfile).filter(ExpertProfile.id == expert_id).first()
    if not exp:
        raise NotFoundError("Expert profile")
    for field_name in (
        "full_name",
        "phone_number",
        "email",
        "domain",
        "specialization",
        "location",
        "experience_years",
        "availability",
        "bio_note",
        "is_verified",
        "consent_to_list",
    ):
        val = getattr(payload, field_name)
        if val is not None:
            setattr(exp, field_name, val.strip() if isinstance(val, str) else val)
    db.commit()
    db.refresh(exp)
    return ExpertAdminOut.model_validate(exp)


@router.delete("/experts/{expert_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_expert(
    expert_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    _require_directory_admin(current_user)
    exp = db.query(ExpertProfile).filter(ExpertProfile.id == expert_id).first()
    if not exp:
        raise NotFoundError("Expert profile")
    db.delete(exp)
    db.commit()
