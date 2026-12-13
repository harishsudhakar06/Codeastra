from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.project import Notification, Project
from app.models.user import User
from app.services.budget_engine import BudgetFeasibilityEngine

LEGACY_SAMPLE_TITLES = {
    "Northstar Telehealth Patient Intake & Billing Portal",
    "VeloPay Merchant Payout & Reconciliation Console",
}


def seed_demo_data(db: Session) -> None:
    """
    Ensure domain budget defaults exist and provision the clean Demo Account
    (`client@clarityflow.demo`) with ZERO pre-created projects or stale sample records.
    """
    BudgetFeasibilityEngine.ensure_default_profiles(db)

    demo_user = db.query(User).filter(User.email == "client@clarityflow.demo").first()
    if not demo_user:
        demo_user = User(
            email="client@clarityflow.demo",
            full_name="ClarityFlow Judge Demo",
            password_hash=hash_password("ClarityDemo123!"),
            role="client",
            organization="ClarityFlow Demo Sandbox",
            job_title="Product Owner",
        )
        db.add(demo_user)
        db.flush()
    else:
        # Remove any legacy pre-seeded sample projects if they existed from earlier versions
        legacy_projects = (
            db.query(Project)
            .filter(
                Project.owner_id == demo_user.id,
                Project.title.in_(LEGACY_SAMPLE_TITLES),
            )
            .all()
        )
        for lp in legacy_projects:
            db.delete(lp)

    db.commit()


def reset_demo_workspace(db: Session, demo_user: User) -> dict[str, int]:
    """
    Reset the demo account to its clean initial empty state:
    no projects, no requests, no analyses, no clarifications, no briefs.
    """
    owned_projects = db.query(Project).filter(Project.owner_id == demo_user.id).all()
    deleted_projects = len(owned_projects)
    for proj in owned_projects:
        db.delete(proj)
    db.query(Notification).filter(Notification.user_id == demo_user.id).delete(
        synchronize_session=False
    )
    db.commit()
    return {"deleted_projects": deleted_projects}
