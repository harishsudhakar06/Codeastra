from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.exceptions import ForbiddenError, NotFoundError
from app.database import get_db
from app.core.security import get_current_user
from app.models.assistant import BudgetEstimationProfile
from app.models.user import User
from app.schemas.project import BudgetEstimationConfigOut, BudgetEstimationConfigUpdate
from app.services.budget_engine import BudgetFeasibilityEngine

router = APIRouter(prefix="/budget-config", tags=["Budget Feasibility Config"])


def _require_admin(user: User) -> None:
    if (user.role or "").lower() not in {"admin", "team"}:
        raise ForbiddenError("Only workspace administrators may configure budget estimation parameters.")


@router.get("", response_model=list[BudgetEstimationConfigOut])
def list_budget_configs(
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[BudgetEstimationConfigOut]:
    BudgetFeasibilityEngine.ensure_default_profiles(db)
    db.commit()
    rows = db.query(BudgetEstimationProfile).order_by(BudgetEstimationProfile.domain.asc()).all()
    return [BudgetEstimationConfigOut.model_validate(r) for r in rows]


@router.put("/{domain}", response_model=BudgetEstimationConfigOut)
def update_budget_config(
    domain: str,
    payload: BudgetEstimationConfigUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BudgetEstimationConfigOut:
    _require_admin(current_user)
    BudgetFeasibilityEngine.ensure_default_profiles(db)
    profile = (
        db.query(BudgetEstimationProfile)
        .filter(BudgetEstimationProfile.domain == domain)
        .first()
    )
    if not profile:
        raise NotFoundError(f"Budget estimation profile for '{domain}'")
    data = payload.model_dump(exclude_unset=True)
    for k, v in data.items():
        setattr(profile, k, v)
    profile.updated_by_id = current_user.id
    db.commit()
    db.refresh(profile)
    return BudgetEstimationConfigOut.model_validate(profile)
