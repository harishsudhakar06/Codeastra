from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.project import Notification, Project
from app.models.user import User
from app.services.budget_engine import BudgetFeasibilityEngine

LEGACY_SAMPLE_TITLES = {
    "Northstar Telehealth Patient Intake & Billing Portal",
    "VeloPay Merchant Payout & Reconciliation Console",
}


def seed_demo_data(db: Session, *, reset_existing_projects: bool = False) -> None:
    """
    Ensure domain budget defaults exist and provision the SINGLE dedicated ClarityFlow
    demo account (`client@clarityflow.demo`) using the exact same role/workflow schema
    as normal registered customers, with zero legacy projects or deprecated demo accounts.
    """
    BudgetFeasibilityEngine.ensure_default_profiles(db)

    # Remove deprecated dual-demo account if left over in older databases
    legacy_dev_demo = db.query(User).filter(User.email == "developer@clarityflow.demo").first()
    if legacy_dev_demo:
        for lp in db.query(Project).filter(Project.owner_id == legacy_dev_demo.id).all():
            db.delete(lp)
        db.delete(legacy_dev_demo)
        db.flush()

    demo_client = db.query(User).filter(User.email == "client@clarityflow.demo").first()
    if not demo_client:
        demo_client = User(
            email="client@clarityflow.demo",
            full_name="ClarityFlow Demo",
            password_hash=hash_password("ClarityDemo123!"),
            role="client",
            organization="ClarityFlow Demo Sandbox",
            job_title="Product Owner",
            is_active=True,
        )
        db.add(demo_client)
        db.flush()
    else:
        # Normalize account metadata so old DB rows can never remain stuck on an old "team" role
        demo_client.role = "client"
        demo_client.is_active = True
        demo_client.full_name = "ClarityFlow Demo"
        demo_client.organization = "ClarityFlow Demo Sandbox"
        demo_client.job_title = "Product Owner"

        if reset_existing_projects:
            for stale in db.query(Project).filter(Project.owner_id == demo_client.id).all():
                db.delete(stale)
            db.query(Notification).filter(Notification.user_id == demo_client.id).delete(
                synchronize_session=False
            )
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
