from __future__ import annotations

from sqlalchemy.orm import Session

from app.models.user import User
from app.services.budget_engine import BudgetFeasibilityEngine
from app.services.project_service import ProjectService
from app.services.readiness_engine import ReadinessIntelligenceEngine


class ProjectContextEngine:
    """
    Reads real project state exclusively through ProjectService.get_project_with_access
    so tenant/user isolation and membership enforcement remain airtight.
    """

    @staticmethod
    def load_snapshot(db: Session, user: User, project_id: str | None) -> dict | None:
        if not project_id:
            return None
        project = ProjectService.get_project_with_access(db, project_id, user)
        reqs = list(project.requirements or [])
        questions = list(project.clarifications or [])
        deliverables = list(project.deliverables or [])
        links = list(project.links or [])
        impact_flags = list(project.impact_flags or [])

        confirmed = [r for r in reqs if r.status in {"confirmed", "client_selected"}]
        missing = [r for r in reqs if r.status == "missing"]
        ambiguous = [r for r in reqs if r.status == "ambiguous"]
        conflicting = [r for r in reqs if r.status == "conflicting"]
        unresolved = [r for r in reqs if r.status == "unresolved"]
        suggested = [r for r in reqs if r.status == "suggested"]
        nfr = [r for r in reqs if r.category in {"non_functional", "security_compliance"}]
        pending_qs = [q for q in questions if q.status == "pending"]
        answered_qs = [q for q in questions if q.status in {"answered", "approved"}]
        open_impacts = [f for f in impact_flags if f.status == "open"]

        ctx = dict(project.detected_context or {})
        latest_req = project.requests[0] if project.requests else None

        budget_assessment = BudgetFeasibilityEngine.assess_project(db, project)
        expert_recs = ReadinessIntelligenceEngine.build_expert_recommendations(db, project)
        readiness, dev_plan = ReadinessIntelligenceEngine.assess_project_readiness(
            db,
            project,
            budget_assessment=budget_assessment,
            expert_recommendations=expert_recs,
        )
        return {
            "project_id": project.id,
            "title": project.title,
            "domain": project.domain,
            "project_type": str(ctx.get("project_type") or ""),
            "workflow_stage": int(project.workflow_stage or 1),
            "my_role": getattr(project, "_my_role", "owner"),
            "certainty_score": int(project.certainty_score or 0),
            "target_timeline": latest_req.target_timeline if latest_req else "",
            "budget_range": latest_req.budget_range if latest_req else "",
            "budget_assessment": budget_assessment,
            "readiness_assessment": readiness,
            "expert_recommendations": expert_recs,
            "developer_plan": dev_plan,
            "total_requirements": len(reqs),
            "confirmed_count": len(confirmed),
            "missing": missing,
            "ambiguous": ambiguous,
            "conflicting": conflicting,
            "unresolved": unresolved,
            "suggested": suggested,
            "nfr_count": len(nfr),
            "pending_questions": pending_qs,
            "answered_questions_count": len(answered_qs),
            "deliverables_count": len(deliverables),
            "links_count": len(links),
            "open_impacts": open_impacts,
            "requirements": reqs,
        }
