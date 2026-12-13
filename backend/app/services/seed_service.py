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
    Ensure domain budget defaults exist and provision the clean Customer Demo
    (`client@clarityflow.demo`) and clean Developer Demo (`developer@clarityflow.demo`)
    with ZERO pre-created projects or stale sample records.
    """
    BudgetFeasibilityEngine.ensure_default_profiles(db)

    demo_client = db.query(User).filter(User.email == "client@clarityflow.demo").first()
    if not demo_client:
        demo_client = User(
            email="client@clarityflow.demo",
            full_name="ClarityFlow Customer Demo",
            password_hash=hash_password("ClarityDemo123!"),
            role="client",
            organization="ClarityFlow Demo Sandbox",
            job_title="Product Owner",
        )
        db.add(demo_client)
        db.flush()
    else:
        legacy_projects = (
            db.query(Project)
            .filter(
                Project.owner_id == demo_client.id,
                Project.title.in_(LEGACY_SAMPLE_TITLES),
            )
            .all()
        )
        for lp in legacy_projects:
            db.delete(lp)

    demo_dev = db.query(User).filter(User.email == "developer@clarityflow.demo").first()
    if not demo_dev:
        demo_dev = User(
            email="developer@clarityflow.demo",
            full_name="ClarityFlow Developer Demo",
            password_hash=hash_password("ClarityDevDemo123!"),
            role="developer",
            organization="ClarityFlow Engineering Sandbox",
            job_title="Software Architect",
        )
        db.add(demo_dev)
        db.flush()

    db.commit()


def reset_demo_workspace(db: Session, demo_user: User) -> dict[str, int]:
    """
    Reset a demo account to its clean initial empty state:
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
