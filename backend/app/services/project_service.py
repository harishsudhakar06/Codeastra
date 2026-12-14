import re
import secrets
import threading
from datetime import timedelta
from types import SimpleNamespace

from fastapi import HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.config import get_settings
from app.core.exceptions import BadRequestError, ConflictError, ForbiddenError, NotFoundError
from app.core.security import hash_token, utcnow
from app.models.project import (
    ActivityLog,
    ChangeRequest,
    ClarificationQuestion,
    Deliverable,
    Finding,
    ImpactFlag,
    Invite,
    Notification,
    Project,
    ProjectBrief,
    ProjectBriefRevision,
    ProjectMember,
    ProjectRequest,
    Requirement,
    RequirementLink,
    RequirementVersion,
)
from app.models.user import User
from app.schemas.project import (
    AcceptInviteResponse,
    AlternativeActionRequest,
    AnalysisRunResponse,
    BriefApproveRequest,
    BriefSyncResolveRequest,
    BulkActionResultResponse,
    ClarificationAnswerRequest,
    ClarificationBatchRequest,
    ClarificationBulkActionRequest,
    ClarificationModeUpdate,
    DashboardResponse,
    DeliverableApprovalRequest,
    DeliverableBulkActionRequest,
    DeliverableCreate,
    DeliverableUpdate,
    DomainCorrectionRequest,
    FindingResponse,
    FindingsBulkAcceptRequest,
    FindingsBulkAcceptResponse,
    FindingUpdate,
    ImpactFlagUpdate,
    ImpactPreviewResponse,
    InviteCreateRequest,
    InvitePreviewResponse,
    InviteResponse,
    ProjectBriefUpdate,
    ProjectCreate,
    ProjectMemberResponse,
    ProjectRequestCreate,
    ProjectRequestResponse,
    ProjectSummaryResponse,
    ProjectUpdate,
    PrototypeActionRequest,
    RequestDiffChangeItem,
    RequestDiffItem,
    RequestPreviewResponse,
    RequirementBulkActionRequest,
    RequirementCreate,
    RequirementLinkCreate,
    RequirementLinkUpdate,
    RequirementUpdate,
)
from app.services.budget_engine import BudgetFeasibilityEngine
from app.services.graph_service import DependencyGraphService
from app.services.nlp.change_monitor import ChangeMonitorService
from app.services.nlp.intelligence_pipeline import IntelligencePipeline
from app.services.nlp.yaml_profile_loader import list_slots_for_domain


class ProjectService:
    pipeline = IntelligencePipeline()
    change_monitor = ChangeMonitorService()
    _code_lock = threading.Lock()
    _allocated_high_water: dict[tuple[str, str], int] = {}

    @staticmethod
    def _parse_code_num(code: str, prefix: str) -> int:
        m = re.match(rf"^{re.escape(prefix)}-(\d+)$", (code or "").strip(), flags=re.IGNORECASE)
        return int(m.group(1)) if m else 0

    @classmethod
    def _allocate_codes(cls, db: Session, project_id: str, prefix: str, count: int) -> list[str]:
        """Atomically reserves `count` strictly-increasing codes (`REQ-XXX` / `DEL-XXX`) for a project."""
        if count <= 0:
            return []
        seq_attr = "next_req_seq" if prefix.upper() == "REQ" else "next_deliv_seq"
        model = Requirement if prefix.upper() == "REQ" else Deliverable
        with cls._code_lock:
            query = db.query(Project).filter(Project.id == project_id)
            dialect = db.bind.dialect.name if db.bind is not None else ""
            if dialect == "postgresql":
                query = query.with_for_update()
            proj_row = query.first()
            if not proj_row:
                raise NotFoundError("Project")

            existing_codes = [c for (c,) in db.query(model.code).filter(model.project_id == project_id).all()]
            max_existing = max((cls._parse_code_num(c, prefix) for c in existing_codes), default=0)
            current_seq = int(getattr(proj_row, seq_attr, 1) or 1)
            key = (str(project_id), prefix.upper())
            hw = cls._allocated_high_water.get(key, 0) if dialect != "postgresql" else 0
            start = max(current_seq, max_existing + 1, hw + 1)
            allocated = [f"{prefix.upper()}-{start + i:03d}" for i in range(count)]
            if dialect != "postgresql":
                cls._allocated_high_water[key] = start + count - 1
            setattr(proj_row, seq_attr, start + count)
            db.flush()
            return allocated

    @staticmethod
    def get_project_with_access(
        db: Session,
        project_id: str,
        user: User,
        *,
        require_owner: bool = False,
        include_deleted: bool = False,
    ) -> Project:
        project = db.query(Project).filter(Project.id == project_id).first()
        if not project or (project.deleted_at is not None and not include_deleted):
            raise NotFoundError("Project")

        member = (
            db.query(ProjectMember)
            .filter(ProjectMember.project_id == project.id, ProjectMember.user_id == user.id)
            .first()
        )
        if not member:
            raise ForbiddenError("You do not have access to this project.")
        if require_owner and member.role != "owner":
            raise ForbiddenError("Only the project owner can perform this action.")

        project._my_role = member.role  # type: ignore[attr-defined]
        return project

    @staticmethod
    def _purge_expired_deleted_projects(db: Session, user_id: str) -> None:
        cutoff = utcnow().replace(tzinfo=None) - timedelta(days=3)
        deleted_owned = (
            db.query(Project)
            .filter(Project.owner_id == user_id, Project.deleted_at.is_not(None))
            .all()
        )
        purged = False
        for proj in deleted_owned:
            d_at = proj.deleted_at.replace(tzinfo=None) if proj.deleted_at else None
            if d_at and d_at <= cutoff:
                db.delete(proj)
                purged = True
        if purged:
            db.commit()

    @staticmethod
    def list_accessible_projects(
        db: Session,
        user: User,
        *,
        include_deleted: bool = False,
        role_filter: str | None = None,
        limit: int | None = None,
        offset: int = 0,
    ) -> tuple[list[Project], int]:
        if include_deleted:
            ProjectService._purge_expired_deleted_projects(db, user.id)
        query = (
            db.query(Project, ProjectMember.role)
            .join(ProjectMember, ProjectMember.project_id == Project.id)
            .filter(ProjectMember.user_id == user.id)
        )
        if not include_deleted:
            query = query.filter(Project.deleted_at.is_(None))
        if role_filter:
            query = query.filter(ProjectMember.role == role_filter)

        total = query.count()
        ordered = query.order_by(Project.updated_at.desc())
        if offset:
            ordered = ordered.offset(offset)
        if limit is not None:
            ordered = ordered.limit(limit)

        rows = ordered.all()
        projects: list[Project] = []
        for proj, m_role in rows:
            proj._my_role = m_role  # type: ignore[attr-defined]
            projects.append(proj)
        return projects, total

    @classmethod
    def compute_workflow_state(cls, project: Project) -> dict:
        reqs = project.requirements or []
        questions = project.clarifications or []
        requests = project.requests or []
        deliverables = project.deliverables or []

        s1 = bool(project.title and len(project.title.strip()) >= 3)
        s2 = s1 and len(requests) > 0 and any(bool(r.raw_text.strip()) for r in requests)
        s3 = s2 and len(reqs) > 0
        pending_qs = sum(1 for q in questions if q.status == "pending")
        deferred_qs = sum(1 for q in questions if q.status in {"deferred", "dismissed"})
        critical_pending_qs = sum(
            1 for q in questions if q.status == "pending" and q.priority == "critical"
        )
        # Deferred or dismissed clarification questions MUST NOT count as resolved!
        s4 = s3 and pending_qs == 0 and deferred_qs == 0
        approved_delivs = sum(
            1
            for d in deliverables
            if getattr(d, "approval_status", None) in {"approved", "implemented", "verified"}
            or (getattr(d, "approval_status", None) is None and d.is_confirmed)
        )
        s5 = (
            s3
            and critical_pending_qs == 0
            and bool(project.deliverables_confirmed)
            and (len(deliverables) == 0 or approved_delivs >= 1)
        )
        s6 = s5 and project.brief is not None and bool(project.brief_reviewed)
        s7 = s6 and (project.workflow_stage or 1) >= 7

        flags = [s1, s2, s3, s4, s5, s6, s7]
        completed_stages = [idx for idx, done in enumerate(flags, start=1) if done]

        # Unlock smoothly without mandatory checkbox walls; only block Stage 5+ when
        # genuinely essential (critical) clarification questions remain open.
        if not s1:
            max_unlocked = 1
        elif not s2 or not s3:
            max_unlocked = 2
        elif critical_pending_qs > 0:
            max_unlocked = 4
        else:
            max_unlocked = 7

        current_stage = max(1, min(project.workflow_stage or 1, max_unlocked))
        return {
            "completed_stages": completed_stages,
            "max_unlocked_stage": max_unlocked,
            "workflow_stage": current_stage,
            "critical_pending_count": critical_pending_qs,
        }

    @staticmethod
    def is_demo_user(user: User | None) -> bool:
        return bool(user and (user.email or "").strip().lower() == "client@clarityflow.demo")

    @staticmethod
    def is_developer_user(user: User | None, project: Project | None = None) -> bool:
        if user and (user.role or "").lower() in {"developer", "team", "admin"}:
            return True
        if project is not None and getattr(project, "_my_role", "") == "developer":
            return True
        # Single judge demo account can transition into Developer Mode strictly after Stage 5 brief approval
        brief = getattr(project, "brief", None)
        if (
            ProjectService.is_demo_user(user)
            and project is not None
            and project.owner_id == user.id
            and brief is not None
            and (getattr(brief, "approved_at", None) is not None or bool(getattr(project, "brief_reviewed", False)))
        ):
            return True
        return False

    @classmethod
    def to_summary(cls, project: Project, user: User | None = None) -> ProjectSummaryResponse:
        reqs = project.requirements or []
        questions = project.clarifications or []
        deliverables = project.deliverables or []

        confirmed_count = sum(1 for r in reqs if r.status in {"confirmed", "client_selected"})
        inferred_count = sum(1 for r in reqs if r.status == "inferred")
        open_issues_count = sum(
            1 for r in reqs if r.status in {"missing", "ambiguous", "conflicting", "unresolved"}
        )
        unapproved_suggestions_count = sum(1 for r in reqs if r.status == "suggested")
        pending_q_count = sum(1 for q in questions if q.status == "pending")
        deferred_q_count = sum(
            1 for q in questions if q.status in {"deferred", "dismissed"}
        )
        deliv_done = sum(1 for d in deliverables if d.is_completed)
        deliv_confirmed = sum(
            1
            for d in deliverables
            if getattr(d, "approval_status", None) in {"approved", "implemented", "verified"}
            or (getattr(d, "approval_status", None) is None and d.is_confirmed)
        )
        deliv_deferred = sum(
            1 for d in deliverables if getattr(d, "approval_status", "proposed") == "deferred"
        )
        deliv_rejected = sum(
            1 for d in deliverables if getattr(d, "approval_status", "proposed") == "rejected"
        )
        deliv_verified = sum(
            1 for d in deliverables if getattr(d, "approval_status", "proposed") == "verified"
        )

        metrics = cls.pipeline.compute_intelligence_metrics(
            requirements=reqs,
            questions=questions,
            detected_context=project.detected_context or {},
            deliverables=deliverables,
        )
        wf = cls.compute_workflow_state(project)

        can_tech = cls.is_developer_user(user, project) if user is not None else (getattr(project, "_my_role", "") == "developer")
        return ProjectSummaryResponse(
            id=project.id,
            title=project.title,
            client_name=project.client_name,
            domain=project.domain,
            summary=project.summary,
            status=project.status,
            certainty_score=metrics["certainty_score"] if reqs else project.certainty_score,
            extraction_confidence=metrics["extraction_confidence"],
            requirement_completeness=metrics["requirement_completeness"],
            conflict_severity=metrics["conflict_severity"],
            conflict_count=metrics["conflict_count"],
            risk_count=metrics["risk_count"],
            risk_severity=metrics["risk_severity"],
            clarification_progress=metrics["clarification_progress"],
            deliverable_approval_progress=metrics["deliverable_approval_progress"],
            certainty_explanation=metrics["certainty_explanation"],
            metrics_breakdown=metrics["metrics_breakdown"] if can_tech else {},
            workflow_stage=wf["workflow_stage"],
            completed_stages=wf["completed_stages"],
            max_unlocked_stage=wf["max_unlocked_stage"],
            deliverables_confirmed=bool(project.deliverables_confirmed),
            brief_reviewed=bool(project.brief_reviewed),
            last_brief_saved_at=project.last_brief_saved_at,
            clarification_mode=getattr(project, "clarification_mode", "guided") or "guided",
            interaction_preferences=getattr(project, "interaction_preferences", None) or {},
            alternatives=getattr(project, "alternatives", None) or [],
            prototype_concepts=getattr(project, "prototype_concepts", None) or [],
            detected_context=project.detected_context or {},
            owner_id=project.owner_id,
            assigned_team_id=project.assigned_team_id,
            my_role=getattr(project, "_my_role", "owner"),
            version=int(getattr(project, "version", 1) or 1),
            slot_answers=dict(getattr(project, "slot_answers", None) or {}),
            deleted_at=getattr(project, "deleted_at", None),
            created_at=project.created_at,
            updated_at=project.updated_at,
            confirmed_count=confirmed_count,
            inferred_count=inferred_count,
            pending_questions_count=pending_q_count,
            deferred_questions_count=deferred_q_count,
            open_issues_count=open_issues_count,
            unapproved_suggestions_count=unapproved_suggestions_count,
            deliverables_completed=deliv_done,
            deliverables_confirmed_count=deliv_confirmed,
            deliverables_deferred_count=deliv_deferred,
            deliverables_rejected_count=deliv_rejected,
            deliverables_verified_count=deliv_verified,
            deliverables_total=len(deliverables),
            can_access_technical_view=can_tech,
            delivery_status=getattr(project, "delivery_status", "not_handed_over") or "not_handed_over",
            handed_over_at=getattr(project, "handed_over_at", None),
            closure_submitted_at=getattr(project, "closure_submitted_at", None),
            closure_completed_at=getattr(project, "closure_completed_at", None),
            closure_completed_by_name=getattr(project, "closure_completed_by_name", "") or "",
            closure_notes=getattr(project, "closure_notes", "") or "",
        )

    @staticmethod
    def create_project(db: Session, user: User, payload: ProjectCreate) -> Project:
        requested_domain = (payload.domain or "Auto-detect").strip() or "Auto-detect"
        custom_dom = (payload.custom_domain or "").strip()
        effective_domain = (
            custom_dom
            if requested_domain.lower() in {"custom", "custom domain"} and custom_dom
            else requested_domain
        )
        initial_ctx: dict = {}
        if payload.subdomain and payload.subdomain.strip():
            initial_ctx["subdomain"] = payload.subdomain.strip()
        if payload.secondary_domains:
            initial_ctx["secondary_domains"] = [
                d.strip() for d in payload.secondary_domains if d and d.strip()
            ]
        if custom_dom:
            initial_ctx["custom_domain"] = custom_dom
        if payload.project_type and payload.project_type.strip():
            initial_ctx["project_type"] = payload.project_type.strip()

        project = Project(
            title=payload.title.strip(),
            client_name=payload.client_name.strip() or user.organization or user.full_name,
            domain=effective_domain,
            summary=payload.summary.strip(),
            status="draft",
            certainty_score=0,
            workflow_stage=2,
            deliverables_confirmed=False,
            brief_reviewed=False,
            detected_context=initial_ctx,
            owner_id=user.id,
            assigned_team_id=None,
            version=1,
            next_req_seq=1,
            next_deliv_seq=1,
        )
        db.add(project)
        db.flush()

        db.add(
            ProjectMember(
                project_id=project.id,
                user_id=user.id,
                role="owner",
                invited_by_id=user.id,
            )
        )

        # Initialize empty brief skeleton
        brief = ProjectBrief(
            project_id=project.id,
            executive_summary=payload.summary.strip() or f"Draft brief for {project.title}.",
            project_context=f"Domain: {project.domain}",
            confirmed_scope="Submit a project request to extract and classify requirements.",
            open_questions_summary="No clarification questions generated yet.",
            risks_and_conflicts="Pending initial analysis.",
            deliverables_summary="Pending initial analysis.",
            timeline_and_budget="Unspecified",
            next_steps="Submit the initial project request in Project Request Input.",
            version=1,
            last_edited_by_id=user.id,
        )
        db.add(brief)

        ProjectService._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="project_created",
            summary=f"Created project '{project.title}'.",
        )
        db.commit()
        db.refresh(project)
        project._my_role = "owner"  # type: ignore[attr-defined]
        return project

    @staticmethod
    def update_project(db: Session, project: Project, user: User, payload: ProjectUpdate) -> Project:
        current_version = int(getattr(project, "version", 1) or 1)
        if payload.expected_version is not None and payload.expected_version != current_version:
            raise ConflictError(
                f"Project was modified by another action (expected v{payload.expected_version}, current v{current_version}). Refresh and retry.",
                current_version=current_version,
            )
        if payload.title is not None:
            project.title = payload.title.strip()
        if payload.client_name is not None:
            project.client_name = payload.client_name.strip()
        if payload.domain is not None:
            dom = payload.domain.strip()
            custom_dom = (payload.custom_domain or "").strip() if payload.custom_domain else ""
            project.domain = (
                custom_dom
                if dom.lower() in {"custom", "custom domain"} and custom_dom
                else dom
            )
        elif payload.custom_domain is not None and payload.custom_domain.strip():
            project.domain = payload.custom_domain.strip()
        if payload.summary is not None:
            project.summary = payload.summary.strip()
        if payload.status is not None:
            project.status = payload.status
        if (
            payload.subdomain is not None
            or payload.secondary_domains is not None
            or payload.custom_domain is not None
            or payload.project_type is not None
        ):
            ctx = dict(project.detected_context or {})
            if payload.subdomain is not None:
                ctx["subdomain"] = payload.subdomain.strip()
            if payload.secondary_domains is not None:
                ctx["secondary_domains"] = [d.strip() for d in payload.secondary_domains if d and d.strip()]
            if payload.custom_domain is not None:
                ctx["custom_domain"] = payload.custom_domain.strip()
            if payload.project_type is not None:
                ctx["project_type"] = payload.project_type.strip()
            project.detected_context = ctx

        project.version = current_version + 1
        ProjectService._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="project_updated",
            summary=f"Updated project metadata/status ({project.status}, v{project.version}).",
        )
        db.commit()
        db.refresh(project)
        return project

    @staticmethod
    def soft_delete_project(db: Session, project: Project, user: User, permanent: bool = False) -> None:
        if permanent:
            db.delete(project)
            db.commit()
            return
        project.deleted_at = utcnow()
        project.version = int(getattr(project, "version", 1) or 1) + 1
        ProjectService._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="project_deleted",
            summary=f"Moved project '{project.title}' to trash.",
        )
        db.commit()

    @staticmethod
    def restore_project(db: Session, project: Project, user: User) -> Project:
        project.deleted_at = None
        project.version = int(getattr(project, "version", 1) or 1) + 1
        ProjectService._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="project_restored",
            summary=f"Restored project '{project.title}' from trash.",
        )
        db.commit()
        db.refresh(project)
        return project

    @staticmethod
    def list_members(db: Session, project: Project) -> list[ProjectMemberResponse]:
        rows = (
            db.query(ProjectMember, User)
            .join(User, User.id == ProjectMember.user_id)
            .filter(ProjectMember.project_id == project.id)
            .order_by(ProjectMember.created_at.asc())
            .all()
        )
        return [
            ProjectMemberResponse(
                id=m.id,
                project_id=m.project_id,
                user_id=m.user_id,
                full_name=u.full_name,
                email=u.email,
                role=m.role,
                invited_by_id=m.invited_by_id,
                created_at=m.created_at,
            )
            for m, u in rows
        ]

    @staticmethod
    def list_invites(db: Session, project: Project) -> list[InviteResponse]:
        rows = (
            db.query(Invite)
            .filter(Invite.project_id == project.id)
            .order_by(Invite.created_at.desc())
            .all()
        )
        return [
            InviteResponse(
                id=inv.id,
                project_id=inv.project_id,
                role=inv.role,
                expires_at=inv.expires_at,
                used_at=inv.used_at,
                used_by_id=inv.used_by_id,
                created_at=inv.created_at,
            )
            for inv in rows
        ]

    @classmethod
    def create_invite(
        cls, db: Session, project: Project, user: User, payload: InviteCreateRequest
    ) -> InviteResponse:
        settings = get_settings()
        raw_token = secrets.token_urlsafe(24)
        expires_at = utcnow() + timedelta(hours=payload.expires_hours or settings.INVITE_EXPIRE_HOURS)
        invite = Invite(
            project_id=project.id,
            token_hash=hash_token(raw_token),
            role=payload.role,
            invited_by_id=user.id,
            expires_at=expires_at,
        )
        db.add(invite)
        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="invite_created",
            summary=f"Created {payload.role} invite link (expires in {payload.expires_hours}h).",
        )
        db.commit()
        db.refresh(invite)
        invite_url = f"{settings.FRONTEND_URL.rstrip('/')}/invite/{raw_token}"
        return InviteResponse(
            id=invite.id,
            project_id=invite.project_id,
            role=invite.role,
            expires_at=invite.expires_at,
            used_at=invite.used_at,
            used_by_id=invite.used_by_id,
            created_at=invite.created_at,
            invite_token=raw_token,
            invite_url=invite_url,
        )

    @classmethod
    def revoke_invite(cls, db: Session, project: Project, invite_id: str, user: User) -> None:
        invite = db.query(Invite).filter(Invite.id == invite_id, Invite.project_id == project.id).first()
        if not invite:
            raise NotFoundError("Invite")
        db.delete(invite)
        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="invite_revoked",
            summary="Revoked an unused project invite link.",
        )
        db.commit()

    @classmethod
    def remove_member(cls, db: Session, project: Project, member_user_id: str, user: User) -> None:
        member = (
            db.query(ProjectMember)
            .filter(ProjectMember.project_id == project.id, ProjectMember.user_id == member_user_id)
            .first()
        )
        if not member:
            raise NotFoundError("Project member")
        if member.role == "owner" or member.user_id == project.owner_id:
            raise BadRequestError("Project owner cannot be removed from the project.")
        db.delete(member)
        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="member_removed",
            summary="Removed a collaborator from the project.",
        )
        db.commit()

    @staticmethod
    def _validate_invite_token(db: Session, raw_token: str) -> tuple[Invite, Project]:
        inv = db.query(Invite).filter(Invite.token_hash == hash_token(raw_token.strip())).first()
        if not inv:
            raise NotFoundError("Invite link")
        now = utcnow()
        exp = inv.expires_at if inv.expires_at.tzinfo is not None else inv.expires_at.replace(tzinfo=now.tzinfo)
        if inv.used_at is not None:
            raise BadRequestError("This invite link has already been used.")
        if exp < now:
            raise BadRequestError("This invite link has expired.")
        proj = db.query(Project).filter(Project.id == inv.project_id, Project.deleted_at.is_(None)).first()
        if not proj:
            raise NotFoundError("Project")
        return inv, proj

    @classmethod
    def preview_invite(cls, db: Session, raw_token: str) -> InvitePreviewResponse:
        inv, proj = cls._validate_invite_token(db, raw_token)
        inviter = db.query(User).filter(User.id == (inv.invited_by_id or proj.owner_id)).first()
        return InvitePreviewResponse(
            project_id=proj.id,
            project_title=proj.title,
            domain=proj.domain,
            role=inv.role,
            expires_at=inv.expires_at,
            invited_by_name=inviter.full_name if inviter else "Project Owner",
        )

    @classmethod
    def accept_invite(cls, db: Session, raw_token: str, user: User) -> AcceptInviteResponse:
        inv, proj = cls._validate_invite_token(db, raw_token)
        existing_member = (
            db.query(ProjectMember)
            .filter(ProjectMember.project_id == proj.id, ProjectMember.user_id == user.id)
            .first()
        )
        if not existing_member:
            db.add(
                ProjectMember(
                    project_id=proj.id,
                    user_id=user.id,
                    role=inv.role,
                    invited_by_id=inv.invited_by_id,
                )
            )
        inv.used_at = utcnow()
        inv.used_by_id = user.id
        cls._log_activity(
            db,
            project_id=proj.id,
            actor=user,
            action_type="invite_accepted",
            summary=f"{user.full_name} joined the project as {inv.role}.",
        )
        db.commit()
        return AcceptInviteResponse(
            project_id=proj.id,
            project_title=proj.title,
            role=existing_member.role if existing_member else inv.role,
            message=f"Joined '{proj.title}' cleanly.",
        )

    @staticmethod
    def _append_approval_history(
        current_history: list | None,
        action: str,
        actor: User,
        previous_status: str,
        new_status: str,
        version: int = 1,
        notes: str = "",
    ) -> list[dict]:
        history = list(current_history or [])
        history.append(
            {
                "action": action,
                "actor": actor.full_name,
                "actor_id": actor.id,
                "timestamp": utcnow().isoformat(),
                "previous_status": previous_status,
                "new_status": new_status,
                "version": version,
                "notes": notes.strip(),
            }
        )
        return history

    @staticmethod
    def _create_brief_revision(
        db: Session,
        brief: ProjectBrief,
        actor: User,
        change_summary: str,
        is_manual_edit: bool = False,
    ) -> ProjectBriefRevision:
        rev = ProjectBriefRevision(
            brief_id=brief.id,
            project_id=brief.project_id,
            version=brief.version,
            change_type="manual_edit" if is_manual_edit else "system_sync",
            change_summary=change_summary[:255],
            changed_by_id=actor.id,
            changed_by_name=actor.full_name,
            sections_snapshot={
                "executive_summary": brief.executive_summary,
                "project_context": brief.project_context,
                "confirmed_scope": brief.confirmed_scope,
                "open_questions_summary": brief.open_questions_summary,
                "risks_and_conflicts": brief.risks_and_conflicts,
                "deliverables_summary": brief.deliverables_summary,
                "timeline_and_budget": brief.timeline_and_budget,
                "next_steps": brief.next_steps,
            },
        )
        db.add(rev)
        return rev

    @classmethod
    def correct_domain_and_reanalyze(
        cls,
        db: Session,
        project: Project,
        user: User,
        payload: DomainCorrectionRequest,
    ) -> Project:
        old_domain = project.domain
        raw_dom = payload.domain.strip()
        custom_dom = (payload.custom_domain or "").strip() if payload.custom_domain else ""
        new_domain = (
            custom_dom
            if raw_dom.lower() in {"custom", "custom domain"} and custom_dom
            else raw_dom
        )
        project.domain = new_domain
        ctx_existing = dict(project.detected_context or {})
        if payload.subdomain is not None:
            ctx_existing["subdomain"] = payload.subdomain.strip()
        if payload.secondary_domains is not None:
            ctx_existing["secondary_domains"] = [d.strip() for d in payload.secondary_domains if d and d.strip()]
        if custom_dom:
            ctx_existing["custom_domain"] = custom_dom
        project.detected_context = ctx_existing

        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="domain_corrected",
            summary=f"Updated project domain classification ({old_domain} -> {new_domain}).",
            details={"previous_domain": old_domain, "new_domain": new_domain, "reanalyze": payload.reanalyze},
        )

        if payload.reanalyze and project.requests:
            answered_qs_plain = [
                {
                    "question_text": q.question_text,
                    "category": q.category,
                    "slot_name": getattr(q, "slot_name", "") or "",
                    "selected_option": q.selected_option,
                    "answer_text": q.answer_text,
                    "status": q.status,
                }
                for q in (project.clarifications or [])
                if q.status in {"answered", "approved", "not_applicable"}
            ]
            filled_slots_plain = dict(getattr(project, "slot_answers", None) or {})
            latest_req = project.requests[0]
            project_id = project.id
            project_title = project.title
            latest_raw_text = latest_req.raw_text
            latest_notes = latest_req.stakeholder_notes or ""
            latest_timeline = latest_req.target_timeline or ""
            latest_budget = latest_req.budget_range or ""
            project_summary = project.summary or ""
            latest_req_id = latest_req.id
            latest_req_ver = latest_req.version
            db.commit()  # Release pooled connection before pipeline run

            result = cls.pipeline.run(
                project_title=project_title,
                raw_text=latest_raw_text,
                explicit_domain=new_domain,
                stakeholder_notes=latest_notes,
                target_timeline=latest_timeline,
                budget_range=latest_budget,
                project_summary=project_summary,
                answered_questions=answered_qs_plain,
                filled_slots=filled_slots_plain,
            )

            project = db.query(Project).filter(Project.id == project_id).first()
            if not project:
                raise NotFoundError("Project")

            protected_req_ids = {
                r.id
                for r in project.requirements
                if r.status in {"confirmed", "client_selected"}
                or r.approval_status in {"approved", "client_selected", "implemented", "verified"}
                or r.source == "client_clarification"
            }
            del_req_ids = {r.id for r in project.requirements if r.id not in protected_req_ids}
            if del_req_ids:
                db.query(Requirement).filter(
                    Requirement.project_id == project.id,
                    Requirement.conflict_with_id.in_(del_req_ids),
                ).update({"conflict_with_id": None}, synchronize_session=False)
                db.query(ClarificationQuestion).filter(
                    ClarificationQuestion.project_id == project.id,
                    ClarificationQuestion.requirement_id.in_(del_req_ids),
                ).update({"requirement_id": None}, synchronize_session=False)
                db.query(Deliverable).filter(
                    Deliverable.project_id == project.id,
                    Deliverable.requirement_id.in_(del_req_ids),
                ).update({"requirement_id": None}, synchronize_session=False)
                db.query(Requirement).filter(Requirement.id.in_(del_req_ids)).delete(
                    synchronize_session=False
                )

            db.query(ClarificationQuestion).filter(
                ClarificationQuestion.project_id == project.id,
                ClarificationQuestion.status == "pending",
            ).delete(synchronize_session=False)
            db.query(Deliverable).filter(
                Deliverable.project_id == project.id,
                Deliverable.approval_status == "proposed",
                Deliverable.is_confirmed.is_(False),
            ).delete(synchronize_session=False)

            db.flush()
            db.expire_all()
            project = db.query(Project).filter(Project.id == project_id).first()

            merged_ctx = dict(result.detected_context or {})
            if ctx_existing.get("subdomain"):
                merged_ctx["subdomain"] = ctx_existing["subdomain"]
            if ctx_existing.get("secondary_domains"):
                sec_list = list(merged_ctx.get("secondary_domains") or [])
                for sd in ctx_existing["secondary_domains"]:
                    if sd not in sec_list and sd != new_domain:
                        sec_list.append(sd)
                merged_ctx["secondary_domains"] = sec_list
            if ctx_existing.get("custom_domain"):
                merged_ctx["custom_domain"] = ctx_existing["custom_domain"]
            project.detected_context = merged_ctx
            project.alternatives = result.alternatives
            project.prototype_concepts = result.prototype_concepts
            existing_titles_lower = {r.title.lower() for r in project.requirements}
            reqs_to_add = [ext for ext in result.requirements if ext.title.lower() not in existing_titles_lower]
            req_codes = cls._allocate_codes(db, project.id, "REQ", len(reqs_to_add))
            temp_to_db_req: dict[str, Requirement] = {}

            for ext, code in zip(reqs_to_add, req_codes):
                safe_status = "suggested" if ext.source == "system_suggested" and ext.status in {"confirmed", "client_selected"} else ext.status
                app_status = "suggested" if safe_status == "suggested" else ("extracted" if safe_status in {"confirmed", "client_selected"} else safe_status)
                client_quote = (
                    ext.source_statement
                    if ext.source in {"client_explicit", "client_clarification"} and ext.source_start >= 0
                    else ""
                )
                db_req = Requirement(
                    project_id=project.id,
                    request_id=latest_req_id,
                    code=code,
                    title=ext.title,
                    description=ext.description,
                    category=ext.category,
                    priority=ext.priority,
                    status=safe_status,
                    source=ext.source,
                    rationale=ext.rationale,
                    confidence=ext.confidence,
                    source_statement=client_quote,
                    source_location=ext.source_location or f"Request v{latest_req_ver}",
                    source_start=ext.source_start,
                    source_end=ext.source_end,
                    stakeholder_role=ext.stakeholder_role,
                    requirement_type=ext.requirement_type,
                    provenance=ext.provenance or ("suggested" if ext.source == "system_suggested" else "client_stated"),
                    approval_status=app_status,
                    priority_rationale=ext.priority_rationale,
                    dependencies=list(ext.dependencies or []),
                )
                db.add(db_req)
                temp_to_db_req[ext.temp_id] = db_req

            db.flush()
            existing_q_texts = {q.question_text.lower() for q in project.clarifications}
            for q in result.questions:
                if q.question_text.lower() in existing_q_texts:
                    continue
                linked_req = temp_to_db_req.get(q.linked_temp_id) if q.linked_temp_id else None
                db.add(
                    ClarificationQuestion(
                        project_id=project.id,
                        requirement_id=linked_req.id if linked_req else None,
                        question_text=q.question_text,
                        category=q.category,
                        priority=q.priority,
                        reason=q.reason,
                        options=q.options,
                        status="pending",
                    )
                )

            existing_deliv_titles = {d.title.lower() for d in project.deliverables}
            delivs_to_add = [d for d in result.deliverables if d["title"].lower() not in existing_deliv_titles]
            deliv_codes = cls._allocate_codes(db, project.id, "DEL", len(delivs_to_add))
            for d, deliv_code in zip(delivs_to_add, deliv_codes):
                linked_req = temp_to_db_req.get(d["linked_temp_id"]) if d.get("linked_temp_id") else None
                rel_codes = [
                    temp_to_db_req[tid].code
                    for tid in d.get("linked_temp_ids", [])
                    if tid in temp_to_db_req
                ]
                db.add(
                    Deliverable(
                        project_id=project.id,
                        requirement_id=linked_req.id if linked_req else None,
                        code=deliv_code,
                        title=d["title"],
                        description=d["description"],
                        phase=d["phase"],
                        priority=d["priority"],
                        priority_rationale=d.get("priority_rationale", ""),
                        acceptance_criteria=d["acceptance_criteria"],
                        dependencies=d.get("dependencies", ""),
                        estimated_effort=d.get("estimated_effort", "Not estimated"),
                        related_requirement_codes=rel_codes,
                        is_completed=False,
                        is_confirmed=False,
                        approval_status="proposed",
                        approval_history=cls._append_approval_history(
                            [], "proposed", user, "none", "proposed", 1, f"Generated during domain re-analysis ({new_domain})."
                        ),
                        source="proposed_checklist",
                        due_label=d["due_label"],
                    )
                )

            latest_row = db.query(ProjectRequest).filter(ProjectRequest.id == latest_req_id).first()
            if latest_row:
                latest_row.analysis_metadata = result.metadata
            db.flush()
            db.refresh(project)
            cls._recalculate_project_state(db, project)
            cls._sync_project_brief(
                db,
                project,
                user,
                create_revision=True,
                revision_summary=f"Re-analyzed project under corrected domain: {new_domain}",
            )

        db.commit()
        db.refresh(project)
        return project

    @classmethod
    def _build_resubmission_diff(
        cls,
        prior_reqs_plain: list[SimpleNamespace],
        new_reqs: list,
        replace_existing: bool,
    ) -> dict:
        added: list[dict] = []
        changed: list[dict] = []
        removed: list[dict] = []
        possible_duplicates: list[dict] = []
        protected_kept: list[dict] = []

        def _norm(s: str) -> str:
            return re.sub(r"[^a-z0-9]+", " ", (s or "").lower()).strip()

        prior_by_norm = {_norm(r.title): r for r in prior_reqs_plain}
        new_norms = {_norm(ext.title) for ext in new_reqs}

        for r in prior_reqs_plain:
            is_protected = (
                r.status in {"confirmed", "client_selected"}
                or r.approval_status in {"approved", "client_selected", "implemented", "verified"}
                or r.source == "client_clarification"
            )
            if is_protected:
                protected_kept.append(
                    {"code": r.code, "title": r.title, "status": r.status, "priority": r.priority, "reason": "Confirmed/approved requirement is preserved."}
                )
            elif replace_existing and _norm(r.title) not in new_norms:
                removed.append(
                    {"code": r.code, "title": r.title, "status": r.status, "priority": r.priority, "reason": "Unconfirmed draft absent from updated request."}
                )

        if prior_reqs_plain:
            vecs_old = cls.pipeline.embeddings.embed_texts([f"{r.title}. {r.description}" for r in prior_reqs_plain])
            vecs_new = cls.pipeline.embeddings.embed_texts([f"{e.title}. {e.description}" for e in new_reqs]) if new_reqs else []
        else:
            vecs_old, vecs_new = [], []

        for idx, ext in enumerate(new_reqs):
            k = _norm(ext.title)
            matched = prior_by_norm.get(k)
            if matched:
                if _norm(matched.description) != _norm(ext.description):
                    changed.append(
                        {
                            "code": matched.code,
                            "existing_title": matched.title,
                            "new_title": ext.title,
                            "detail": "Wording or scope detail changed in resubmitted request.",
                        }
                    )
                continue

            dup_hit = None
            if vecs_old and idx < len(vecs_new):
                best_sim = 0.0
                best_r = None
                for old_r, old_v in zip(prior_reqs_plain, vecs_old):
                    sim = cls.pipeline.embeddings.cosine_similarity(vecs_new[idx], old_v)
                    if sim > best_sim:
                        best_sim = sim
                        best_r = old_r
                if best_r and best_sim >= 0.80:
                    dup_hit = (best_r, best_sim)

            if dup_hit and dup_hit[1] < 0.94:
                possible_duplicates.append(
                    {
                        "code": dup_hit[0].code,
                        "existing_title": dup_hit[0].title,
                        "new_title": ext.title,
                        "detail": f"Possible duplicate ({round(dup_hit[1] * 100)}% similarity) with {dup_hit[0].code} — kept separate for review.",
                    }
                )
            elif not dup_hit:
                added.append(
                    {"code": None, "title": ext.title, "status": ext.status, "priority": ext.priority, "reason": "New item detected in updated request."}
                )

        return {
            "added": added,
            "changed": changed,
            "removed": removed,
            "possible_duplicates": possible_duplicates,
            "protected_kept": protected_kept,
        }

    @classmethod
    def preview_request_diff(
        cls,
        db: Session,
        project: Project,
        user: User,
        payload: ProjectRequestCreate,
    ) -> RequestPreviewResponse:
        project_title = project.title
        project_domain = project.domain
        project_summary = project.summary or ""
        prior_reqs_plain = [
            SimpleNamespace(
                id=r.id,
                code=r.code,
                title=r.title,
                description=r.description,
                status=r.status,
                approval_status=r.approval_status,
                source=r.source,
                category=r.category,
                priority=r.priority,
                rationale=r.rationale,
                confidence=r.confidence,
                source_statement=r.source_statement,
                stakeholder_role=r.stakeholder_role,
                requirement_type=r.requirement_type,
            )
            for r in (project.requirements or [])
        ]
        answered_qs_plain = [
            {
                "question_text": q.question_text,
                "category": q.category,
                "slot_name": getattr(q, "slot_name", "") or "",
                "selected_option": q.selected_option,
                "answer_text": q.answer_text,
                "status": q.status,
            }
            for q in (project.clarifications or [])
            if q.status in {"answered", "approved", "not_applicable"}
        ]
        filled_slots_plain = dict(getattr(project, "slot_answers", None) or {})
        db.commit()  # Release pooled DB connection before heavy NLP run

        result = cls.pipeline.run(
            project_title=project_title,
            raw_text=payload.raw_text,
            explicit_domain=project_domain,
            stakeholder_notes=payload.stakeholder_notes,
            target_timeline=payload.target_timeline,
            budget_range=payload.budget_range,
            project_summary=project_summary,
            answered_questions=answered_qs_plain,
            filled_slots=filled_slots_plain,
        )

        if int((result.detected_context or {}).get("meaningful_sentence_count", 1) or 0) == 0:
            raise BadRequestError(
                "Could not extract any meaningful project requirements from your input. "
                "Please describe who will use the system and what features it needs (avoiding placeholders or random text)."
            )
        diff = cls._build_resubmission_diff(prior_reqs_plain, result.requirements, payload.replace_existing)
        cov = result.metadata.get("input_coverage") or {}
        return RequestPreviewResponse(
            added=[RequestDiffItem(**i) for i in diff["added"]],
            changed=[RequestDiffChangeItem(**i) for i in diff["changed"]],
            removed=[RequestDiffItem(**i) for i in diff["removed"]],
            possible_duplicates=[RequestDiffChangeItem(**i) for i in diff["possible_duplicates"]],
            protected_kept=[RequestDiffItem(**i) for i in diff["protected_kept"]],
            answered_questions_skipped=len(answered_qs_plain),
            sentences_total=int(cov.get("total_sentences", 0)),
            sentences_processed=int(cov.get("sentences_processed", 0)),
            was_truncated=bool(cov.get("was_truncated", False)),
        )

    @classmethod
    def submit_and_analyze_request(
        cls,
        db: Session,
        project: Project,
        user: User,
        payload: ProjectRequestCreate,
    ) -> AnalysisRunResponse:
        project_id = project.id
        user_id = user.id
        my_role = getattr(project, "_my_role", "owner")
        project_title = project.title
        project_domain = project.domain
        project_summary = project.summary or ""
        prior_ctx = dict(project.detected_context or {})
        next_version = max((r.version for r in project.requests), default=0) + 1

        prior_reqs_plain = [
            SimpleNamespace(
                id=r.id,
                code=r.code,
                title=r.title,
                description=r.description,
                status=r.status,
                approval_status=r.approval_status,
                source=r.source,
                category=r.category,
                priority=r.priority,
                rationale=r.rationale,
                confidence=r.confidence,
                source_statement=r.source_statement,
                stakeholder_role=r.stakeholder_role,
                requirement_type=r.requirement_type,
            )
            for r in (project.requirements or [])
        ]
        prior_delivs_plain = [
            SimpleNamespace(
                id=d.id,
                code=d.code,
                title=d.title,
                description=d.description,
                approval_status=d.approval_status,
                is_confirmed=d.is_confirmed,
                related_requirement_codes=list(d.related_requirement_codes or []),
                phase=d.phase,
            )
            for d in (project.deliverables or [])
        ]
        answered_qs_plain = [
            {
                "question_text": q.question_text,
                "category": q.category,
                "slot_name": getattr(q, "slot_name", "") or "",
                "selected_option": q.selected_option,
                "answer_text": q.answer_text,
                "status": q.status,
            }
            for q in (project.clarifications or [])
            if q.status in {"answered", "approved", "not_applicable"}
        ]
        filled_slots_plain = dict(getattr(project, "slot_answers", None) or {})

        # Release pooled DB connection while CPU/HTTP NLP pipeline executes (Bug 5n)
        db.commit()

        result = cls.pipeline.run(
            project_title=project_title,
            raw_text=payload.raw_text,
            explicit_domain=project_domain,
            stakeholder_notes=payload.stakeholder_notes,
            target_timeline=payload.target_timeline,
            budget_range=payload.budget_range,
            project_summary=project_summary,
            answered_questions=answered_qs_plain,
            filled_slots=filled_slots_plain,
        )

        if int((result.detected_context or {}).get("meaningful_sentence_count", 1) or 0) == 0:
            raise BadRequestError(
                "Could not extract any meaningful project requirements from your input. "
                "Please describe who will use the system and what features it needs (avoiding placeholders or random text)."
            )

        diff_report = cls._build_resubmission_diff(
            prior_reqs_plain, result.requirements, payload.replace_existing
        )
        change_report: dict | None = None
        if next_version > 1 and prior_reqs_plain:
            change_report = cls.change_monitor.compare_requests(
                existing_requirements=prior_reqs_plain,
                existing_deliverables=prior_delivs_plain,
                new_requirements=result.requirements,
                new_relationships=result.relationships,
            )
            result.metadata["change_monitoring"] = change_report
            result.detected_context["change_monitoring"] = change_report
        result.metadata["diff_report"] = diff_report

        project = db.query(Project).filter(Project.id == project_id).first()
        user = db.query(User).filter(User.id == user_id).first()
        if not project or not user:
            raise NotFoundError("Project")

        if payload.replace_existing:
            db.query(ClarificationQuestion).filter(
                ClarificationQuestion.project_id == project.id,
                ClarificationQuestion.status == "pending",
            ).delete(synchronize_session=False)
            del_req_ids = [
                r.id
                for r in db.query(Requirement)
                .filter(
                    Requirement.project_id == project.id,
                    Requirement.status.notin_(["confirmed", "client_selected"]),
                    Requirement.approval_status.notin_(
                        ["approved", "client_selected", "implemented", "verified"]
                    ),
                    Requirement.source != "client_clarification",
                )
                .all()
            ]
            if del_req_ids:
                db.query(Requirement).filter(
                    Requirement.project_id == project.id,
                    Requirement.conflict_with_id.in_(del_req_ids),
                ).update({"conflict_with_id": None}, synchronize_session=False)
                db.query(ClarificationQuestion).filter(
                    ClarificationQuestion.project_id == project.id,
                    ClarificationQuestion.requirement_id.in_(del_req_ids),
                ).update({"requirement_id": None}, synchronize_session=False)
                db.query(Deliverable).filter(
                    Deliverable.project_id == project.id,
                    Deliverable.requirement_id.in_(del_req_ids),
                ).update({"requirement_id": None}, synchronize_session=False)
                db.query(Requirement).filter(Requirement.id.in_(del_req_ids)).delete(
                    synchronize_session=False
                )
            db.flush()
            db.expire_all()
            project = db.query(Project).filter(Project.id == project_id).first()
            user = db.query(User).filter(User.id == user_id).first()

        detected_tl = str((result.detected_context or {}).get("target_timeline") or "").strip()
        detected_bg = str((result.detected_context or {}).get("budget_range") or "").strip()
        resolved_tl = payload.target_timeline.strip() or ("" if detected_tl.lower() in {"", "unspecified"} else detected_tl)
        resolved_bg = payload.budget_range.strip() or ("" if detected_bg.lower() in {"", "unspecified"} else detected_bg)

        req_record = ProjectRequest(
            project_id=project.id,
            submitted_by_id=user.id,
            raw_text=payload.raw_text.strip(),
            stakeholder_notes=payload.stakeholder_notes.strip(),
            target_timeline=resolved_tl,
            budget_range=resolved_bg,
            analysis_metadata=result.metadata,
            version=next_version,
        )
        db.add(req_record)
        db.flush()

        project.domain = result.domain
        merged_req_ctx = dict(result.detected_context or {})
        if prior_ctx.get("subdomain") and not merged_req_ctx.get("subdomain"):
            merged_req_ctx["subdomain"] = prior_ctx["subdomain"]
        if prior_ctx.get("secondary_domains") and not payload.replace_existing and prior_ctx.get("primary_domain") == result.domain:
            sec_list = list(merged_req_ctx.get("secondary_domains") or [])
            for sd in prior_ctx["secondary_domains"]:
                if sd not in sec_list and sd != result.domain:
                    sec_list.append(sd)
            merged_req_ctx["secondary_domains"] = sec_list
        if prior_ctx.get("custom_domain"):
            merged_req_ctx["custom_domain"] = prior_ctx["custom_domain"]
        if prior_ctx.get("project_type"):
            merged_req_ctx["project_type"] = prior_ctx["project_type"]
        if prior_ctx.get("_expert_decisions"):
            merged_req_ctx["_expert_decisions"] = dict(prior_ctx["_expert_decisions"])
        project.detected_context = merged_req_ctx
        if getattr(result, "auto_filled_slots", None):
            existing_slots = dict(getattr(project, "slot_answers", None) or {})
            for s_name, s_payload in result.auto_filled_slots.items():
                existing_slots.setdefault(s_name, s_payload)
            project.slot_answers = existing_slots
        project.alternatives = result.alternatives
        project.prototype_concepts = result.prototype_concepts
        # Bug 5j: Never overwrite user-entered project.summary ("High-Level Goal")

        existing_sig = {
            (
                re.sub(r"[^a-z0-9]+", " ", (r.title or "").lower()).strip(),
                re.sub(r"[^a-z0-9]+", " ", (r.description or "").lower()).strip(),
            ): r
            for r in (project.requirements or [])
        }
        existing_by_title = {
            re.sub(r"[^a-z0-9]+", " ", (r.title or "").lower()).strip(): r
            for r in (project.requirements or [])
        }
        reqs_to_create = []
        temp_to_db_req: dict[str, Requirement] = {}
        for ext in result.requirements:
            title_key = re.sub(r"[^a-z0-9]+", " ", ext.title.lower()).strip()
            desc_key = re.sub(r"[^a-z0-9]+", " ", ext.description.lower()).strip()
            sig = (title_key, desc_key)
            if sig in existing_sig:
                temp_to_db_req[ext.temp_id] = existing_sig[sig]
                continue
            existing_same_title = existing_by_title.get(title_key)
            if existing_same_title is not None:
                existing_desc_key = re.sub(
                    r"[^a-z0-9]+", " ", (existing_same_title.description or "").lower()
                ).strip()
                if (
                    ext.title.lower().startswith("missing specification:")
                    or existing_same_title.status in {"confirmed", "client_selected"}
                    or (desc_key and desc_key in existing_desc_key)
                ):
                    temp_to_db_req[ext.temp_id] = existing_same_title
                    continue
            reqs_to_create.append(ext)

        req_codes = cls._allocate_codes(db, project.id, "REQ", len(reqs_to_create))
        created_reqs: list[Requirement] = []

        for ext, code in zip(reqs_to_create, req_codes):
            safe_status = ext.status
            if ext.source == "system_suggested" and safe_status in {"confirmed", "client_selected"}:
                safe_status = "suggested"

            app_status = ext.approval_status or "extracted"
            if ext.source == "system_suggested":
                app_status = "suggested"
            elif safe_status in {"conflicting", "missing", "ambiguous", "unresolved"}:
                app_status = "unresolved" if safe_status in {"missing", "ambiguous", "conflicting"} else safe_status

            client_quote = (
                ext.source_statement
                if ext.source in {"client_explicit", "client_clarification"} and ext.source_start >= 0
                else ""
            )

            db_req = Requirement(
                project_id=project.id,
                request_id=req_record.id,
                code=code,
                title=ext.title,
                description=ext.description,
                category=ext.category,
                priority=ext.priority,
                status=safe_status,
                source=ext.source,
                rationale=ext.rationale,
                confidence=ext.confidence,
                source_statement=client_quote,
                source_location=ext.source_location or f"Request v{next_version}",
                source_start=ext.source_start,
                source_end=ext.source_end,
                stakeholder_role=ext.stakeholder_role,
                requirement_type=ext.requirement_type,
                provenance=ext.provenance or ("suggested" if ext.source == "system_suggested" else "client_stated"),
                approval_status=app_status,
                priority_rationale=ext.priority_rationale,
                dependencies=list(ext.dependencies or []),
            )
            db.add(db_req)
            temp_to_db_req[ext.temp_id] = db_req
            created_reqs.append(db_req)

        db.flush()

        for ext in result.requirements:
            if ext.conflict_temp_id and ext.temp_id in temp_to_db_req and ext.conflict_temp_id in temp_to_db_req:
                temp_to_db_req[ext.temp_id].conflict_with_id = temp_to_db_req[ext.conflict_temp_id].id

        mapped_relationships: list[dict] = []
        for rel in result.relationships:
            src_req = temp_to_db_req.get(rel.source_temp_id)
            tgt_req = temp_to_db_req.get(rel.target_temp_id)
            if not src_req and not tgt_req:
                continue
            mapped_relationships.append(
                {
                    "relationship_type": rel.relationship_type,
                    "severity": rel.severity,
                    "source_id": src_req.id if src_req else None,
                    "source_code": src_req.code if src_req else None,
                    "source_title": src_req.title if src_req else None,
                    "target_id": tgt_req.id if tgt_req else None,
                    "target_code": tgt_req.code if tgt_req else None,
                    "target_title": tgt_req.title if tgt_req else None,
                    "explanation": rel.explanation,
                }
            )
        ctx_copy = dict(project.detected_context or {})
        ctx_copy["relationships"] = mapped_relationships
        project.detected_context = ctx_copy

        existing_q_norms = {
            re.sub(r"[^a-z0-9]+", " ", (q.question_text or "").lower()).strip()
            for q in (project.clarifications or [])
        }
        created_questions: list[ClarificationQuestion] = []
        for q in result.questions:
            q_norm = re.sub(r"[^a-z0-9]+", " ", q.question_text.lower()).strip()
            if q_norm in existing_q_norms:
                continue
            existing_q_norms.add(q_norm)
            linked_req = temp_to_db_req.get(q.linked_temp_id) if q.linked_temp_id else None
            ref_codes = [
                temp_to_db_req[tid].code
                for tid in getattr(q, "linked_temp_ids", [])
                if tid in temp_to_db_req
            ]
            if linked_req and linked_req.code not in ref_codes:
                ref_codes.insert(0, linked_req.code)

            reason_with_refs = (
                f"[Related: {', '.join(ref_codes)}] {q.reason}" if ref_codes else q.reason
            )
            db_q = ClarificationQuestion(
                project_id=project.id,
                requirement_id=linked_req.id if linked_req else None,
                question_text=q.question_text,
                category=q.category,
                priority=q.priority,
                slot_name=getattr(q, "slot_name", "") or "",
                reason=reason_with_refs,
                options=q.options,
                status="pending",
            )
            db.add(db_q)
            created_questions.append(db_q)

        # Upsert Findings separately while strictly keeping any rejected finding rejected
        existing_findings_by_key = {
            f.finding_key: f for f in (project.findings or [])
        }
        for f_item in getattr(result, "findings", []) or []:
            f_key = str(f_item.get("finding_key", "") or "")
            if not f_key:
                continue
            linked_f_req = temp_to_db_req.get(f_item.get("linked_temp_id", ""))
            existing_f = existing_findings_by_key.get(f_key)
            if existing_f:
                if existing_f.review_status == "rejected":
                    # Rejected findings must stay rejected across re-analyses
                    continue
                if existing_f.review_status == "pending":
                    existing_f.classification = f_item.get("classification", existing_f.classification)
                    existing_f.title = f_item.get("title", existing_f.title)[:250]
                    existing_f.description = f_item.get("description", existing_f.description)
                    existing_f.source_quote = f_item.get("source_quote", existing_f.source_quote)
                    existing_f.reason = f_item.get("reason", existing_f.reason)
                    existing_f.severity = f_item.get("severity", existing_f.severity)
                    existing_f.confidence_band = f_item.get("confidence_band", existing_f.confidence_band)
                    if linked_f_req:
                        existing_f.requirement_id = linked_f_req.id
                    existing_f.request_id = req_record.id
                continue
            db.add(
                Finding(
                    project_id=project.id,
                    requirement_id=linked_f_req.id if linked_f_req else None,
                    request_id=req_record.id,
                    finding_key=f_key,
                    classification=f_item.get("classification", "confirmed"),
                    title=str(f_item.get("title", ""))[:250],
                    description=str(f_item.get("description", "")),
                    source_quote=str(f_item.get("source_quote", "")),
                    reason=str(f_item.get("reason", "")),
                    severity=str(f_item.get("severity", "medium")),
                    confidence_band=str(f_item.get("confidence_band", "Medium")),
                    review_status="pending",
                    slot_name=str(f_item.get("slot_name", "")),
                )
            )

        existing_deliv_titles = {d.title.lower() for d in project.deliverables}
        delivs_to_create = [
            d for d in result.deliverables if d["title"].lower() not in existing_deliv_titles
        ]
        deliv_codes = cls._allocate_codes(db, project.id, "DEL", len(delivs_to_create))
        created_delivs = 0
        for d, deliv_code in zip(delivs_to_create, deliv_codes):
            created_delivs += 1
            linked_req = temp_to_db_req.get(d["linked_temp_id"]) if d.get("linked_temp_id") else None
            rel_codes = [
                temp_to_db_req[tid].code
                for tid in d.get("linked_temp_ids", [])
                if tid in temp_to_db_req
            ]
            db_d = Deliverable(
                project_id=project.id,
                requirement_id=linked_req.id if linked_req else None,
                code=deliv_code,
                title=d["title"],
                description=d["description"],
                phase=d["phase"],
                priority=d["priority"],
                priority_rationale=d.get("priority_rationale", ""),
                acceptance_criteria=d["acceptance_criteria"],
                dependencies=d.get("dependencies", ""),
                estimated_effort=d.get("estimated_effort", "Not estimated"),
                related_requirement_codes=rel_codes,
                is_completed=False,
                is_confirmed=False,
                approval_status="proposed",
                approval_history=cls._append_approval_history(
                    [],
                    "proposed",
                    user,
                    "none",
                    "proposed",
                    1,
                    f"Proposed from Request v{next_version} intelligence analysis.",
                ),
                source="proposed_checklist",
                due_label=d["due_label"],
            )
            db.add(db_d)
            existing_deliv_titles.add(d["title"].lower())

        project.deliverables_confirmed = False
        project.brief_reviewed = False
        project.workflow_stage = 3
        project.version = int(getattr(project, "version", 1) or 1) + 1

        db.flush()
        db.refresh(project)

        cls._recalculate_project_state(db, project)
        cls._sync_project_brief(
            db,
            project,
            user,
            create_revision=True,
            revision_summary=f"Analyzed Request v{next_version} ({len(created_reqs)} requirements extracted).",
        )

        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="request_analyzed",
            summary=(
                f"Analyzed request v{next_version}: extracted {len(created_reqs)} requirements, "
                f"generated {len(created_questions)} clarification questions "
                f"(Certainty: {project.certainty_score}%)."
            ),
            details={
                "request_version": next_version,
                "domain": project.domain,
                "rules_triggered": result.metadata.get("rules_triggered", []),
                "certainty_score": project.certainty_score,
                "change_monitoring": change_report,
                "diff_report": diff_report,
            },
        )

        db.flush()
        for new_req in created_reqs:
            DependencyGraphService.record_requirement_snapshot(
                db,
                project,
                new_req,
                "created",
                user,
                f"Extracted in request v{next_version} ({new_req.status}).",
            )
        DependencyGraphService.sync_structural_links(db, project, actor=user)

        db.commit()
        db.refresh(project)
        db.refresh(req_record)
        project._my_role = my_role  # type: ignore[attr-defined]

        return AnalysisRunResponse(
            project=cls.to_summary(project),
            request=ProjectRequestResponse.model_validate(req_record),
            extracted_count=len(created_reqs),
            confirmed_count=sum(1 for r in created_reqs if r.status in {"confirmed", "client_selected"}),
            inferred_count=sum(1 for r in created_reqs if r.status == "inferred"),
            suggested_count=sum(1 for r in created_reqs if r.status == "suggested"),
            missing_count=sum(1 for r in created_reqs if r.status == "missing"),
            ambiguous_count=sum(1 for r in created_reqs if r.status == "ambiguous"),
            conflicting_count=sum(1 for r in created_reqs if r.status == "conflicting"),
            questions_generated=len(created_questions),
            deliverables_generated=created_delivs,
            certainty_score=project.certainty_score,
            nlp_pipeline_mode=result.metadata.get("nlp_provider", "rule-based"),
            diff_report=diff_report,
        )

    @classmethod
    def answer_clarification(
        cls,
        db: Session,
        project: Project,
        question_id: str,
        user: User,
        payload: ClarificationAnswerRequest,
    ) -> ClarificationQuestion:
        question = (
            db.query(ClarificationQuestion)
            .filter(
                ClarificationQuestion.id == question_id,
                ClarificationQuestion.project_id == project.id,
            )
            .first()
        )
        if not question:
            raise NotFoundError("Clarification question")

        was_previously_answered = question.answered_at is not None
        updated_req: Requirement | None = None
        requested_status = payload.status
        is_defer_or_dismiss = (
            payload.defer
            or payload.dismiss
            or requested_status in {"deferred", "dismissed", "rejected", "unresolved", "not_applicable", "cancelled"}
        )

        if is_defer_or_dismiss:
            if payload.defer:
                next_q_status = "deferred"
            elif payload.dismiss:
                next_q_status = "dismissed"
            else:
                next_q_status = requested_status or "deferred"

            question.status = next_q_status
            if next_q_status == "not_applicable":
                question.answered_by_id = user.id
                question.answered_at = utcnow()
            else:
                # Deferred/dismissed/cancelled items remain unresolved — NEVER stamp answered_at!
                question.answered_by_id = user.id
                question.answered_at = None
            prefs = dict(getattr(project, "interaction_preferences", None) or {})
            prefs["skip_count"] = int(prefs.get("skip_count", 0) or 0) + 1
            project.interaction_preferences = prefs
            if payload.selected_option is not None:
                question.selected_option = payload.selected_option
            if payload.answer_text.strip():
                question.answer_text = payload.answer_text.strip()
            if question.requirement_id and next_q_status != "not_applicable":
                req = db.query(Requirement).filter(Requirement.id == question.requirement_id).first()
                if req and req.status in {"missing", "ambiguous", "conflicting", "unresolved", "client_selected"}:
                    req.status = "unresolved"
                    req.approval_status = (
                        "rejected"
                        if next_q_status == "rejected"
                        else "deferred"
                        if next_q_status == "deferred"
                        else "unresolved"
                    )
                    req.rationale = (
                        "Clarification explicitly rejected; remains unresolved pending scope revision."
                        if next_q_status == "rejected"
                        else "Clarification explicitly deferred; remains unresolved pending client decision."
                        if next_q_status == "deferred"
                        else "Clarification unresolved pending manual decision."
                    )
            cls._log_activity(
                db,
                project_id=project.id,
                actor=user,
                action_type=f"question_{next_q_status}",
                summary=f"Marked clarification as {next_q_status}: {question.question_text[:90]}",
            )
        else:
            combined_answer = " — ".join(
                part
                for part in [
                    (payload.selected_option or "").strip(),
                    payload.answer_text.strip(),
                ]
                if part
            )
            if not combined_answer:
                raise BadRequestError("Please select an option or provide an answer.")

            low_ans = combined_answer.lower().strip()
            extra_notes = payload.answer_text.strip()
            vague_placeholders = (
                "define for mvp",
                "defer to phase 2",
                "flexible target milestone",
                "flexible / to be approved",
                "adyen / braintree / square",
                "custom clinic webhook integration + embedded webrtc video",
            )
            is_vague_placeholder = (
                low_ans in {"define for mvp", "tbd", "to be confirmed", "to be decided", "flexible", "pending"}
                or (any(vp in low_ans for vp in vague_placeholders) and len(extra_notes) < 8)
            )

            question.selected_option = payload.selected_option
            if is_vague_placeholder:
                question.answer_text = f"[Needs specifics — clarify exact provider, regulation, or measurable target] {combined_answer}"
                question.status = "unresolved"
                question.answered_by_id = user.id
                question.answered_at = None
                if question.requirement_id:
                    req = db.query(Requirement).filter(Requirement.id == question.requirement_id).first()
                    if req:
                        req.status = "unresolved"
                        req.approval_status = "unresolved"
                        req.rationale = "Placeholder response lacks concrete provider, jurisdiction, or measurable decision; still requires client specifics."
                cls._log_activity(
                    db,
                    project_id=project.id,
                    actor=user,
                    action_type="question_needs_specifics",
                    summary=f"Recorded tentative answer needing specifics for '{question.question_text[:70]}'",
                )
                db.flush()
                return question

            question.answer_text = payload.answer_text.strip() or payload.selected_option
            question.status = requested_status if requested_status in {"answered", "approved"} else "answered"
            question.answered_by_id = user.id
            question.answered_at = utcnow()

            q_slot = (getattr(question, "slot_name", "") or "").strip()
            if q_slot:
                target_slot = q_slot[9:] if q_slot.startswith("conflict:") else q_slot
                slot_map = dict(getattr(project, "slot_answers", None) or {})
                slot_map[target_slot] = {
                    "answer": combined_answer,
                    "selected_option": payload.selected_option or "",
                    "question_id": question.id,
                    "updated_at": utcnow().isoformat(),
                }
                project.slot_answers = slot_map

            # Promote linked requirement based on explicit client response
            new_req_status = "client_selected" if payload.selected_option else "confirmed"
            decision_headline = re.sub(
                r"\s+", " ", (payload.selected_option or "").strip() or payload.answer_text.strip()
            ).strip()
            short_decision = decision_headline[:85].rstrip(".,;:") + (
                "..." if len(decision_headline) > 85 else ""
            )

            def _extract_topic(raw_title: str) -> str:
                t = (raw_title or "").strip()
                m_dec = re.match(
                    r"^(?:Decided|Agreed Decision|Confirmed Decision)\s*\(([^)]+)\)\s*:",
                    t,
                    flags=re.IGNORECASE,
                )
                if m_dec:
                    return m_dec.group(1).strip()
                stripped = re.sub(
                    r"^(?:Missing Specification|Unresolved Decision|Needs Clarification|Clarification Needed|Agreed Decision|Confirmed Decision|Decided)\s*:\s*",
                    "",
                    t,
                    flags=re.IGNORECASE,
                ).strip()
                return stripped or t or "Clarified Requirement"

            if question.requirement_id:
                req = db.query(Requirement).filter(Requirement.id == question.requirement_id).first()
                if req:
                    updated_req = req
                    prev_status = req.status
                    prev_title = req.title or ""
                    clean_topic = _extract_topic(prev_title)
                    is_gap_req = prev_status in {"missing", "ambiguous", "conflicting", "unresolved"} or bool(
                        re.match(
                            r"^(?:Missing Specification|Unresolved Decision|Needs Clarification|Clarification Needed|Agreed Decision|Confirmed Decision|Decided)",
                            prev_title,
                            flags=re.IGNORECASE,
                        )
                    )
                    req.status = new_req_status
                    req.approval_status = "approved" if requested_status == "approved" else new_req_status
                    req.provenance = "client_clarification"
                    req.source = "client_clarification"
                    if is_gap_req:
                        req.title = f"Decided ({clean_topic}): {short_decision}"[:240]
                        req.description = f"Client decision for {clean_topic}: {combined_answer}"
                    else:
                        base_desc = (
                            req.description.split("\n\nClarified decision:")[0]
                            .split("\n\nConfirmed decision:")[0]
                            .strip()
                        )
                        req.description = f"{base_desc}\n\nConfirmed decision: {combined_answer}"
                    req.rationale = f"Resolved via clarification by {user.full_name}."
                    req.confidence = 0.96
                    # Also resolve conflict partner if present
                    if req.conflict_with_id:
                        partner = (
                            db.query(Requirement)
                            .filter(Requirement.id == req.conflict_with_id)
                            .first()
                        )
                        if partner and partner.status == "conflicting":
                            partner.status = "unresolved"
                            partner.approval_status = "unresolved"
                            partner.rationale = (
                                f"Conflict addressed in {req.code}: verify if {partner.code} "
                                "should be updated or removed."
                            )

                    # Sync matching RequirementFindings so stale "Missing Specification:" labels never linger
                    for f_row in (project.findings or []):
                        f_title_low = (f_row.title or "").lower()
                        if (q_slot and f_row.slot_name == q_slot) or (
                            f_title_low.startswith("missing specification:")
                            and clean_topic.lower() in f_title_low
                        ):
                            f_row.title = req.title
                            f_row.description = req.description
                            f_row.classification = "confirmed"
                            f_row.review_status = "accepted"

                    # Add or update deliverable for resolved non-budget/schedule requirement
                    if req.requirement_type not in {"schedule_constraint", "budget_constraint", "objective"}:
                        deliv_title = f"Deliver {clean_topic}: {short_decision}"[:240]
                        deliv_desc = f"Implements confirmed decision for {clean_topic}: {combined_answer}"
                        deliv_ac = f"Meets clarified requirement ({req.code}): {combined_answer[:220]}"
                        existing_deliv = (
                            db.query(Deliverable)
                            .filter(
                                Deliverable.project_id == project.id,
                                Deliverable.requirement_id == req.id,
                            )
                            .first()
                        )
                        if existing_deliv:
                            existing_deliv.title = deliv_title
                            existing_deliv.description = deliv_desc
                            existing_deliv.acceptance_criteria = deliv_ac
                        else:
                            for d_row in (project.deliverables or []):
                                if (
                                    (d_row.title or "").lower().startswith("deliver missing specification:")
                                    or "missing specification:" in (d_row.title or "").lower()
                                ) and clean_topic.lower() in (d_row.title or "").lower():
                                    d_row.title = deliv_title
                                    d_row.description = deliv_desc
                                    d_row.acceptance_criteria = deliv_ac
                                    existing_deliv = d_row
                                    break
                        if not existing_deliv:
                            deliv_code = cls._allocate_codes(db, project.id, "DEL", 1)[0]
                            db.add(
                                Deliverable(
                                    project_id=project.id,
                                    requirement_id=req.id,
                                    code=deliv_code,
                                    title=deliv_title,
                                    description=deliv_desc,
                                    phase=(
                                        "Security & Access Control"
                                        if req.category == "security_compliance"
                                        else "Core Functional Delivery"
                                    ),
                                    priority=req.priority,
                                    priority_rationale=f"Derived from resolved clarification on {req.code}.",
                                    acceptance_criteria=deliv_ac,
                                    dependencies="None (added from clarification resolution)",
                                    estimated_effort="Not estimated (pending team breakdown)",
                                    related_requirement_codes=[req.code],
                                    is_confirmed=False,
                                    approval_status="proposed",
                                    approval_history=cls._append_approval_history(
                                        [], "proposed", user, "none", "proposed", 1, f"Generated from clarification on {req.code}."
                                    ),
                                    source="proposed_checklist",
                                    due_label="Unscheduled (Pending Target Date)",
                                )
                            )
            else:
                next_code = cls._allocate_codes(db, project.id, "REQ", 1)[0]
                new_req = Requirement(
                    project_id=project.id,
                    code=next_code,
                    title=f"Clarified: {question.category.replace('_', ' ').title()}",
                    description=combined_answer,
                    category="functional",
                    priority=question.priority,
                    status=new_req_status,
                    approval_status=new_req_status,
                    provenance="client_clarification",
                    source="client_clarification",
                    rationale=f"Added from clarification answer by {user.full_name}.",
                    confidence=0.95,
                )
                db.add(new_req)

            cls._log_activity(
                db,
                project_id=project.id,
                actor=user,
                action_type="question_answered",
                summary=f"Answered '{question.question_text[:70]}' -> {combined_answer[:80]}",
            )

        db.flush()
        db.refresh(project)
        if getattr(project, "delivery_status", None) == "completed":
            post_summary = cls.build_delivery_summary(project)
            if not post_summary["can_mark_completed"]:
                project.delivery_status = "in_progress"
                project.closure_completed_at = None
        cls._recalculate_project_state(db, project)
        cls._sync_project_brief(db, project, user)

        DependencyGraphService.sync_structural_links(db, project, actor=user)
        if updated_req is not None:
            DependencyGraphService.record_requirement_snapshot(
                db,
                project,
                updated_req,
                "updated",
                user,
                f"Updated via clarification: {question.question_text[:70]}",
            )
        if was_previously_answered or updated_req is not None:
            DependencyGraphService.flag_node_impacts(
                db=db,
                project=project,
                trigger_type="decision",
                trigger_id=question.id,
                trigger_code=question.slot_name or "DECISION",
                trigger_label=f"Decision: {question.question_text[:80]}",
                trigger_action="decision_updated",
                user=user,
                trigger_requirement_id=updated_req.id if updated_req is not None else None,
            )

        db.commit()
        db.refresh(question)
        return question

    @classmethod
    def set_clarification_mode(
        cls, db: Session, project: Project, user: User, payload: ClarificationModeUpdate
    ) -> Project:
        project.clarification_mode = payload.clarification_mode
        prefs = dict(getattr(project, "interaction_preferences", None) or {})
        if payload.prefer_plain_language is not None:
            prefs["prefer_plain_language"] = payload.prefer_plain_language
        if payload.detail_level is not None:
            prefs["detail_level"] = payload.detail_level
        project.interaction_preferences = prefs

        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="clarification_mode_updated",
            summary=f"Switched clarification experience to '{payload.clarification_mode}' mode.",
        )
        db.commit()
        db.refresh(project)
        return project

    @classmethod
    def batch_answer_clarifications(
        cls,
        db: Session,
        project: Project,
        user: User,
        payload: ClarificationBatchRequest,
    ) -> list[ClarificationQuestion]:
        updated: list[ClarificationQuestion] = []
        for item in payload.items:
            single_req = ClarificationAnswerRequest(
                answer_text=item.answer_text,
                selected_option=item.selected_option,
                status=item.status,
                defer=item.defer,
            )
            q = cls.answer_clarification(db, project, item.question_id, user, single_req)
            updated.append(q)
        return updated

    @classmethod
    def handle_alternative_action(
        cls,
        db: Session,
        project: Project,
        user: User,
        alternative_id: str,
        payload: AlternativeActionRequest,
    ) -> Project:
        alts = [dict(a) for a in (project.alternatives or [])]
        target = next((a for a in alts if a.get("id") == alternative_id), None)
        if not target:
            raise NotFoundError("Alternative option")

        topic = target.get("topic")
        if payload.action == "select":
            for a in alts:
                if a.get("topic") == topic:
                    a["selected"] = a.get("id") == alternative_id
                    a["status"] = "client_selected" if a["selected"] else "suggested"
            # Add or update draft client_selected requirement without touching original raw request
            alt_title = f"Selected Approach: {target.get('title', 'Alternative')}"
            existing = next(
                (r for r in project.requirements if r.title == alt_title),
                None,
            )
            if not existing:
                next_code = cls._allocate_codes(db, project.id, "REQ", 1)[0]
                db.add(
                    Requirement(
                        project_id=project.id,
                        code=next_code,
                        title=alt_title[:250],
                        description=f"{target.get('meaning', '')}\nMain capabilities: {'; '.join(target.get('main_functionality', []))}",
                        category="functional",
                        priority="high",
                        status="client_selected",
                        source="client_clarification",
                        rationale=f"Explicitly selected from AI-generated alternatives by {user.full_name}.",
                        source_statement="",
                        source_location="Alternative Interpretation Engine",
                        requirement_type="functional",
                        provenance="client_clarification",
                        approval_status="client_selected",
                        confidence=0.95,
                    )
                )
        elif payload.action == "reject":
            target["selected"] = False
            target["status"] = "rejected"
        else:
            target["selected"] = False
            target["status"] = "suggested"

        project.alternatives = alts
        db.flush()
        db.refresh(project)
        if getattr(project, "delivery_status", None) == "completed":
            post_summary = cls.build_delivery_summary(project)
            if not post_summary["can_mark_completed"]:
                project.delivery_status = "in_progress"
                project.closure_completed_at = None
        cls._recalculate_project_state(db, project)
        cls._sync_project_brief(db, project, user)
        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="alternative_updated",
            summary=f"{payload.action.title()}ed alternative '{target.get('title', alternative_id)}'.",
        )
        db.commit()
        db.refresh(project)
        return project

    @classmethod
    def handle_prototype_action(
        cls,
        db: Session,
        project: Project,
        user: User,
        concept_id: str,
        payload: PrototypeActionRequest,
    ) -> Project:
        concepts = [dict(c) for c in (project.prototype_concepts or [])]
        target = next((c for c in concepts if c.get("id") == concept_id), None)
        if not target:
            raise NotFoundError("Prototype concept")

        if payload.action == "select":
            for c in concepts:
                if c.get("id") == concept_id:
                    c["status"] = "selected"
                elif c.get("status") == "selected":
                    c["status"] = "proposed"
        elif payload.action == "reject":
            target["status"] = "rejected"
        else:
            target["status"] = "needs_changes"

        if payload.notes.strip():
            target["notes"] = payload.notes.strip()

        project.prototype_concepts = concepts
        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="prototype_concept_reviewed",
            summary=f"Marked prototype '{target.get('title', concept_id)}' as {target['status']}.",
        )
        db.commit()
        db.refresh(project)
        return project

    @classmethod
    def add_requirement(
        cls, db: Session, project: Project, user: User, payload: RequirementCreate
    ) -> Requirement:
        code = cls._allocate_codes(db, project.id, "REQ", 1)[0]
        member_role = getattr(project, "_my_role", "owner")
        source = "client_explicit" if member_role == "owner" else "team_refined"
        req = Requirement(
            project_id=project.id,
            code=code,
            title=payload.title.strip(),
            description=payload.description.strip(),
            category=payload.category,
            priority=payload.priority,
            status=payload.status,
            source=source,
            rationale=payload.rationale.strip() or f"Added manually by {user.full_name}.",
            confidence=0.95 if payload.status in {"confirmed", "client_selected"} else 0.7,
        )
        db.add(req)
        db.flush()
        db.refresh(project)
        DependencyGraphService.record_requirement_snapshot(
            db, project, req, "created", user, f"Added {req.code}: {req.title}"
        )
        DependencyGraphService.sync_structural_links(db, project, actor=user)
        cls._recalculate_project_state(db, project)
        cls._sync_project_brief(
            db,
            project,
            user,
            create_revision=True,
            revision_summary=f"Added {code}: {req.title}",
        )
        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="requirement_created",
            summary=f"Added {req.code} ({req.status}): {req.title}",
        )
        DependencyGraphService.sync_structural_links(db, project, actor=user)
        db.commit()
        db.refresh(req)
        return req

    @classmethod
    def _validate_edited_requirement(
        cls,
        db: Session,
        project: Project,
        req: Requirement,
        prev_snapshot: dict,
        requested_status: str | None,
    ) -> None:
        """
        Re-evaluates requirement text after edits so meaningless wording, vague terms,
        cross-requirement/slot contradictions, or duplicates are caught instead of staying confirmed.
        """
        title_changed = req.title != prev_snapshot["title"]
        desc_changed = req.description != prev_snapshot["description"]
        if not (title_changed or desc_changed):
            return

        combined = f"{req.title}. {req.description}".strip()
        words = [w.lower() for w in re.findall(r"[^\W\d_]+", combined, flags=re.UNICODE) if len(w) >= 2]
        noise_tokens = {"test", "testing", "asdf", "qwer", "xxx", "abc", "sample", "placeholder", "wrong", "dummy", "none", "null"}
        if (
            cls.pipeline.rule_engine._is_hint_or_meaningless(combined)
            or (words and all(w in noise_tokens for w in words))
            or len(re.sub(r"[\W_]+", "", combined, flags=re.UNICODE)) < 5
        ):
            raise BadRequestError(
                "Edited requirement looks incomplete, placeholder-like, or invalid. "
                "Please write a clear system capability or rule."
            )

        rule_engine = cls.pipeline.rule_engine
        combined_lower = combined.lower()
        finding_key = f"edit-validation-{req.id}"
        existing_finding = (
            db.query(Finding)
            .filter(Finding.project_id == project.id, Finding.finding_key == finding_key)
            .first()
        )

        # 1. Check contradictions against other requirements or confirmed decision slots
        conflict_reason: str | None = None
        conflict_partner_id: str | None = None

        slot_answers = dict(getattr(project, "slot_answers", None) or {})
        domain_slots = list_slots_for_domain(project.domain)
        for slot in domain_slots:
            prev_slot_ans = str((slot_answers.get(slot.slot_name) or {}).get("answer", "")).lower()
            slot_msg = rule_engine._detect_filled_slot_contradiction(slot, prev_slot_ans, combined_lower)
            if slot_msg:
                conflict_reason = slot_msg
                break

        if not conflict_reason:
            proxies = [
                SimpleNamespace(
                    temp_id=r.id,
                    title=r.title,
                    description=r.description,
                    category=r.category,
                    priority=r.priority,
                    status=r.status,
                    source=r.source,
                )
                for r in (project.requirements or [])
            ]
            rels = rule_engine.relationship_engine.analyze(proxies, combined_lower)
            for rel in rels:
                if rel.relationship_type in {
                    "direct_contradiction",
                    "operational_conflict",
                    "conditional_conflict",
                } and (rel.source_temp_id == req.id or rel.target_temp_id == req.id):
                    conflict_reason = rel.explanation
                    partner_tid = rel.target_temp_id if rel.source_temp_id == req.id else rel.source_temp_id
                    if partner_tid != req.id:
                        conflict_partner_id = partner_tid
                    break

        if conflict_reason:
            req.status = "conflicting"
            req.approval_status = "unresolved"
            req.confidence = 0.45
            if conflict_partner_id:
                req.conflict_with_id = conflict_partner_id
            req.rationale = f"Auto-flagged on edit: {conflict_reason}"
            cls._upsert_edit_finding(
                db, project, req, existing_finding, finding_key, "conflicting", "high", req.rationale
            )
            cls._ensure_open_edit_question(
                db,
                project,
                req,
                f"Edited requirement {req.code} conflicts with project scope: {conflict_reason} Which direction should apply?",
                "Conflict detected when editing requirement.",
                ["Keep edited direction and update conflicting item", "Revert edit to preserve existing scope"],
            )
            return

        # 2. Check vague / ambiguous wording introduced by edit
        ambiguous_hits = rule_engine._find_ambiguous_terms(combined)
        if ambiguous_hits:
            req.status = "ambiguous"
            req.approval_status = "unresolved"
            req.confidence = 0.58
            req.rationale = (
                f"Auto-flagged on edit: vague or unquantified term(s) detected ({', '.join(ambiguous_hits)}). "
                "Define measurable criteria before confirming."
            )
            cls._upsert_edit_finding(
                db, project, req, existing_finding, finding_key, "ambiguous", "medium", req.rationale
            )
            cls._ensure_open_edit_question(
                db,
                project,
                req,
                rule_engine._question_for_ambiguity(req.title, ambiguous_hits),
                req.rationale,
                rule_engine._options_for_ambiguity(ambiguous_hits[0], req.category, combined),
            )
            return

        # 3. Check near-duplicate with another existing requirement
        norm_title = re.sub(r"[^a-z0-9]+", " ", req.title.lower()).strip()
        req_tokens = set(re.findall(r"[a-z0-9]{3,}", combined_lower))
        for other in project.requirements or []:
            if other.id == req.id:
                continue
            other_norm_title = re.sub(r"[^a-z0-9]+", " ", (other.title or "").lower()).strip()
            other_tokens = set(re.findall(r"[a-z0-9]{3,}", f"{other.title} {other.description}".lower()))
            overlap = (
                len(req_tokens & other_tokens) / max(1, len(req_tokens | other_tokens))
                if req_tokens and other_tokens
                else 0.0
            )
            if (norm_title and norm_title == other_norm_title) or overlap >= 0.85:
                req.status = "unresolved"
                req.approval_status = "unresolved"
                req.rationale = f"[Possible duplicate of {other.code}] Edited wording closely overlaps with '{other.title}'."
                cls._upsert_edit_finding(
                    db, project, req, existing_finding, finding_key, "duplicate", "medium", req.rationale
                )
                return

        # Edited cleanly with no detected mistakes
        if existing_finding and existing_finding.review_status == "pending":
            existing_finding.review_status = "accepted"
        if requested_status is None and req.status in {"ambiguous", "conflicting"} and "Auto-flagged on edit" in (req.rationale or ""):
            req.rationale = f"Edited cleanly by stakeholder."

    @staticmethod
    def _upsert_edit_finding(
        db: Session,
        project: Project,
        req: Requirement,
        existing_finding: Finding | None,
        finding_key: str,
        classification: str,
        severity: str,
        reason: str,
    ) -> None:
        if existing_finding:
            existing_finding.classification = classification
            existing_finding.title = req.title[:250]
            existing_finding.description = req.description
            existing_finding.reason = reason
            existing_finding.severity = severity
            existing_finding.review_status = "pending"
            return
        db.add(
            Finding(
                project_id=project.id,
                requirement_id=req.id,
                finding_key=finding_key,
                classification=classification,
                title=req.title[:250],
                description=req.description,
                source_quote=req.description[:250],
                reason=reason,
                severity=severity,
                confidence_band="Medium",
                review_status="pending",
                slot_name="",
            )
        )

    @staticmethod
    def _ensure_open_edit_question(
        db: Session,
        project: Project,
        req: Requirement,
        question_text: str,
        reason: str,
        options: list[str],
    ) -> None:
        open_q = (
            db.query(ClarificationQuestion)
            .filter(
                ClarificationQuestion.project_id == project.id,
                ClarificationQuestion.requirement_id == req.id,
                ClarificationQuestion.status == "pending",
            )
            .first()
        )
        if open_q:
            open_q.question_text = question_text
            open_q.reason = reason
            open_q.options = options
            return
        db.add(
            ClarificationQuestion(
                project_id=project.id,
                requirement_id=req.id,
                question_text=question_text,
                category="scope",
                priority="high",
                reason=reason,
                options=options,
                status="pending",
                slot_name="",
            )
        )

    @classmethod
    def update_requirement(
        cls,
        db: Session,
        project: Project,
        requirement_id: str,
        user: User,
        payload: RequirementUpdate,
    ) -> Requirement:
        req = (
            db.query(Requirement)
            .filter(Requirement.id == requirement_id, Requirement.project_id == project.id)
            .first()
        )
        if not req:
            raise NotFoundError("Requirement")

        current_ver = int(getattr(req, "version", 1) or 1)
        if payload.expected_version is not None and payload.expected_version != current_ver:
            raise ConflictError(
                f"{req.code} was updated elsewhere (expected v{payload.expected_version}, current v{current_ver}). Refresh and retry.",
                current_version=current_ver,
            )

        member_role = getattr(project, "_my_role", "owner")
        prev_snapshot = {
            "title": req.title,
            "description": req.description,
            "category": req.category,
            "priority": req.priority,
            "status": req.status,
            "version": current_ver,
        }
        prev_status = req.status
        if payload.title is not None:
            req.title = payload.title.strip()
        if payload.description is not None:
            req.description = payload.description.strip()
        if payload.category is not None:
            req.category = payload.category
        if payload.priority is not None:
            req.priority = payload.priority
        if payload.status is not None:
            if payload.status in {"confirmed", "client_selected"} and member_role != "owner":
                raise ForbiddenError("Only the project owner can approve or confirm requirement scope.")
            req.status = payload.status
            if payload.status in {"confirmed", "client_selected"}:
                req.approval_status = "approved" if payload.status == "confirmed" else "client_selected"
            elif payload.status in {"suggested", "unresolved"}:
                req.approval_status = payload.status
            if prev_status == "suggested" and payload.status in {"confirmed", "client_selected"}:
                req.source = "client_clarification" if member_role == "owner" else "team_refined"
                req.provenance = req.source
                req.rationale = f"Approved from system suggestion by {user.full_name}."
            elif payload.status == "unresolved" and prev_status in {"confirmed", "client_selected"} and payload.rationale is None:
                req.rationale = f"Moved to Gaps by {user.full_name} for clarification."
        if payload.rationale is not None:
            req.rationale = payload.rationale.strip()

        cls._validate_edited_requirement(db, project, req, prev_snapshot, payload.status)

        req.version = current_ver + 1
        db.flush()
        db.refresh(project)
        DependencyGraphService.record_requirement_snapshot(
            db,
            project,
            req,
            "updated",
            user,
            f"Edited {req.code} ({prev_status} -> {req.status}, v{req.version}).",
        )
        impacted = DependencyGraphService.flag_downstream_impacts(db, project, req, "updated", user)
        cls._recalculate_project_state(db, project)
        cls._sync_project_brief(
            db,
            project,
            user,
            create_revision=True,
            revision_summary=f"Edited {req.code} ({prev_status} -> {req.status}, v{req.version}).",
        )
        if project.brief and project.brief.approved_at is not None:
            project.brief.approved_at = None
            project.brief_reviewed = False
        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="requirement_updated",
            summary=f"Updated {req.code} status ({prev_status} -> {req.status}, v{req.version}): {req.title}",
            details={
                "requirement_id": req.id,
                "code": req.code,
                "previous": prev_snapshot,
                "impacted_count": len(impacted),
            },
        )
        db.commit()
        db.refresh(req)
        return req

    @classmethod
    def delete_requirement(
        cls, db: Session, project: Project, requirement_id: str, user: User
    ) -> None:
        req = (
            db.query(Requirement)
            .filter(Requirement.id == requirement_id, Requirement.project_id == project.id)
            .first()
        )
        if not req:
            raise NotFoundError("Requirement")
        title = f"{req.code}: {req.title}"
        DependencyGraphService.record_requirement_snapshot(
            db, project, req, "deleted", user, f"Removed requirement {title}"
        )
        DependencyGraphService.flag_downstream_impacts(db, project, req, "deleted", user)
        db.query(RequirementLink).filter(
            RequirementLink.project_id == project.id,
            (
                ((RequirementLink.source_type == "requirement") & (RequirementLink.source_id == req.id))
                | ((RequirementLink.target_type == "requirement") & (RequirementLink.target_id == req.id))
            ),
        ).delete(synchronize_session=False)
        db.query(Requirement).filter(
            Requirement.project_id == project.id, Requirement.conflict_with_id == req.id
        ).update({"conflict_with_id": None}, synchronize_session=False)
        db.delete(req)
        db.flush()
        db.refresh(project)
        if getattr(project, "delivery_status", None) == "completed":
            post_summary = cls.build_delivery_summary(project)
            if not post_summary["can_mark_completed"]:
                project.delivery_status = "in_progress"
                project.closure_completed_at = None
        cls._recalculate_project_state(db, project)
        cls._sync_project_brief(
            db,
            project,
            user,
            create_revision=True,
            revision_summary=f"Removed requirement {title} from brief.",
        )
        if project.brief and project.brief.approved_at is not None:
            project.brief.approved_at = None
            project.brief_reviewed = False
        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="requirement_deleted",
            summary=f"Removed requirement {title}",
        )
        db.commit()

    @classmethod
    def defer_remaining_clarifications(
        cls, db: Session, project: Project, user: User
    ) -> list[ClarificationQuestion]:
        pending_qs = (
            db.query(ClarificationQuestion)
            .filter(
                ClarificationQuestion.project_id == project.id,
                ClarificationQuestion.status == "pending",
            )
            .all()
        )
        for q in pending_qs:
            q.status = "deferred"
            q.answered_by_id = user.id
            q.answered_at = None
            if q.requirement_id:
                req = db.query(Requirement).filter(Requirement.id == q.requirement_id).first()
                if req and req.status in {"missing", "ambiguous", "conflicting"}:
                    req.status = "unresolved"
                    req.approval_status = "deferred"
                    req.rationale = (
                        "Clarification explicitly deferred; remains unresolved pending client decision."
                    )

        if pending_qs:
            db.flush()
            db.refresh(project)
            cls._recalculate_project_state(db, project)
            cls._sync_project_brief(db, project, user)
            cls._log_activity(
                db,
                project_id=project.id,
                actor=user,
                action_type="questions_deferred",
                summary=f"Explicitly deferred {len(pending_qs)} open clarification question(s) as unresolved.",
            )
            db.commit()

        return project.clarifications

    @classmethod
    def add_deliverable(
        cls, db: Session, project: Project, user: User, payload: DeliverableCreate
    ) -> Deliverable:
        approval_state = payload.approval_status or ("approved" if payload.is_confirmed else "proposed")
        if approval_state in {"approved", "implemented", "verified"}:
            is_conf = True
        else:
            is_conf = bool(payload.is_confirmed)
            if is_conf:
                approval_state = "approved"

        code = cls._allocate_codes(db, project.id, "DEL", 1)[0]
        deliv = Deliverable(
            project_id=project.id,
            code=code,
            title=payload.title.strip(),
            description=payload.description.strip(),
            phase=payload.phase.strip(),
            priority=payload.priority,
            priority_rationale=payload.priority_rationale.strip(),
            acceptance_criteria=payload.acceptance_criteria.strip(),
            dependencies=payload.dependencies.strip(),
            estimated_effort=payload.estimated_effort.strip() or "Not estimated",
            related_requirement_codes=list(payload.related_requirement_codes or []),
            is_confirmed=is_conf,
            approval_status=approval_state,
            approval_history=cls._append_approval_history(
                [], "created", user, "none", approval_state, 1, f"Manually added ({approval_state})."
            ),
            due_label=payload.due_label.strip(),
            source="confirmed_scope" if is_conf else "proposed_checklist",
        )
        db.add(deliv)
        db.flush()
        db.refresh(project)
        if getattr(project, "delivery_status", None) == "completed":
            post_summary = cls.build_delivery_summary(project)
            if not post_summary["can_mark_completed"]:
                project.delivery_status = "in_progress"
                project.closure_completed_at = None
        cls._recalculate_project_state(db, project)
        cls._sync_project_brief(db, project, user)
        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="deliverable_created",
            summary=f"Added deliverable {code} '{deliv.title}' ({approval_state}).",
        )
        db.commit()
        db.refresh(deliv)
        return deliv

    @classmethod
    def update_deliverable(
        cls,
        db: Session,
        project: Project,
        deliverable_id: str,
        user: User,
        payload: DeliverableUpdate,
    ) -> Deliverable:
        deliv = (
            db.query(Deliverable)
            .filter(Deliverable.id == deliverable_id, Deliverable.project_id == project.id)
            .first()
        )
        if not deliv:
            raise NotFoundError("Deliverable")

        prev_status = deliv.approval_status or ("approved" if deliv.is_confirmed else "proposed")
        if payload.title is not None:
            deliv.title = payload.title.strip()
        if payload.description is not None:
            deliv.description = payload.description.strip()
        if payload.phase is not None:
            deliv.phase = payload.phase.strip()
        if payload.priority is not None:
            deliv.priority = payload.priority
        if payload.priority_rationale is not None:
            deliv.priority_rationale = payload.priority_rationale.strip()
        if payload.acceptance_criteria is not None:
            deliv.acceptance_criteria = payload.acceptance_criteria.strip()
        if payload.dependencies is not None:
            deliv.dependencies = payload.dependencies.strip()
        if payload.estimated_effort is not None:
            deliv.estimated_effort = payload.estimated_effort.strip()
        if payload.related_requirement_codes is not None:
            deliv.related_requirement_codes = list(payload.related_requirement_codes)
        if payload.is_completed is not None:
            deliv.is_completed = payload.is_completed
        if payload.approval_status is not None:
            deliv.approval_status = payload.approval_status
            deliv.is_confirmed = payload.approval_status in {"approved", "implemented", "verified"}
            deliv.source = "confirmed_scope" if deliv.is_confirmed else "proposed_checklist"
        elif payload.is_confirmed is not None:
            deliv.is_confirmed = payload.is_confirmed
            deliv.approval_status = "approved" if payload.is_confirmed else "proposed"
            deliv.source = "confirmed_scope" if payload.is_confirmed else "proposed_checklist"
        if payload.due_label is not None:
            deliv.due_label = payload.due_label.strip()

        new_status = deliv.approval_status or "proposed"
        if new_status != prev_status:
            deliv.approval_history = cls._append_approval_history(
                deliv.approval_history,
                "status_changed",
                user,
                prev_status,
                new_status,
                (project.brief.version if project.brief else 1),
                f"Deliverable status updated ({prev_status} -> {new_status}).",
            )

        db.flush()
        db.refresh(project)
        if getattr(project, "delivery_status", None) == "completed":
            post_summary = cls.build_delivery_summary(project)
            if not post_summary["can_mark_completed"]:
                project.delivery_status = "in_progress"
                project.closure_completed_at = None
        cls._recalculate_project_state(db, project)
        cls._sync_project_brief(db, project, user)
        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="deliverable_updated",
            summary=f"Updated deliverable '{deliv.title}' ({new_status}).",
        )
        db.commit()
        db.refresh(deliv)
        return deliv

    @classmethod
    def approve_or_update_deliverable_status(
        cls,
        db: Session,
        project: Project,
        deliverable_id: str,
        user: User,
        payload: DeliverableApprovalRequest,
    ) -> Deliverable:
        if payload.approval_status == "approved" and getattr(project, "_my_role", "owner") != "owner":
            raise ForbiddenError("Only the project owner can approve deliverables into committed scope.")
        deliv = (
            db.query(Deliverable)
            .filter(Deliverable.id == deliverable_id, Deliverable.project_id == project.id)
            .first()
        )
        if not deliv:
            raise NotFoundError("Deliverable")

        prev_status = deliv.approval_status or ("approved" if deliv.is_confirmed else "proposed")
        new_status = payload.approval_status
        deliv.approval_status = new_status
        deliv.is_confirmed = new_status in {"approved", "implemented", "verified"}
        deliv.source = "confirmed_scope" if deliv.is_confirmed else "proposed_checklist"
        deliv.approval_history = cls._append_approval_history(
            deliv.approval_history,
            "explicit_approval_decision",
            user,
            prev_status,
            new_status,
            project.brief.version if project.brief else 1,
            payload.notes or f"Transitioned from {prev_status} to {new_status}.",
        )

        db.flush()
        db.refresh(project)
        if getattr(project, "delivery_status", None) == "completed":
            post_summary = cls.build_delivery_summary(project)
            if not post_summary["can_mark_completed"]:
                project.delivery_status = "in_progress"
                project.closure_completed_at = None
        cls._recalculate_project_state(db, project)
        cls._sync_project_brief(db, project, user)
        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="deliverable_approval_updated",
            summary=f"Changed {deliv.code or deliv.title} approval status ({prev_status} -> {new_status}).",
            details={"deliverable_id": deliv.id, "previous_status": prev_status, "new_status": new_status, "notes": payload.notes},
        )
        db.commit()
        db.refresh(deliv)
        return deliv

    @classmethod
    def confirm_deliverables_review(
        cls, db: Session, project: Project, user: User
    ) -> Project:
        if getattr(project, "_my_role", "owner") != "owner":
            raise ForbiddenError("Only the project owner can finalize deliverables scope approval.")
        wf = cls.compute_workflow_state(project)
        if wf.get("critical_pending_count", 0) > 0:
            raise BadRequestError(
                "Answer or explicitly resolve all essential (critical) clarification questions before finalizing deliverables."
            )

        approved_count = sum(
            1
            for d in (project.deliverables or [])
            if getattr(d, "approval_status", None) in {"approved", "implemented", "verified"}
            or (getattr(d, "approval_status", None) is None and d.is_confirmed)
        )
        if project.deliverables and approved_count == 0:
            raise BadRequestError(
                "Approve at least one deliverable before confirming deliverables scope. Items marked 'Proposed' or 'Deferred' cannot be confirmed with 0 approved items."
            )

        # IMPORTANT: Do NOT auto-promote `proposed` deliverables to `approved`!
        project.deliverables_confirmed = True
        if (project.workflow_stage or 1) < 6:
            project.workflow_stage = 6

        cls._recalculate_project_state(db, project)
        cls._sync_project_brief(db, project, user)
        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="deliverables_reviewed",
            summary=(
                f"Completed deliverables review ({approved_count} explicitly approved, "
                f"{len(project.deliverables) - approved_count} remaining proposed/deferred/rejected)."
            ),
        )
        db.commit()
        db.refresh(project)
        return project

    @classmethod
    def bulk_requirement_action(
        cls,
        db: Session,
        project: Project,
        user: User,
        payload: RequirementBulkActionRequest,
    ) -> BulkActionResultResponse:
        if payload.action in {"confirm_explicit", "authorize_inferred"} and getattr(project, "_my_role", "owner") != "owner":
            raise ForbiddenError("Only the project owner can approve or confirm requirement scope.")
        target_ids = set(payload.requirement_ids or [])
        candidates = [
            r
            for r in (project.requirements or [])
            if (not target_ids or r.id in target_ids)
        ]
        updated_ids: list[str] = []
        skipped_reasons: list[dict] = []

        for req in candidates:
            if payload.action == "confirm_explicit":
                if (
                    req.status in {"inferred", "suggested", "conflicting", "missing", "ambiguous", "unresolved"}
                    or req.source in {"system_inferred", "system_suggested"}
                    or "[Possible duplicate" in (req.rationale or "")
                ):
                    skipped_reasons.append(
                        {
                            "id": req.id,
                            "code": req.code,
                            "reason": f"Skipped {req.code} ({req.status}): inferred, conflicting, possible duplicates, missing, or AI-suggested items require explicit review.",
                        }
                    )
                    continue
                req.status = "confirmed"
                req.approval_status = "approved"
                req.rationale = payload.notes.strip() or f"Bulk-confirmed explicit requirement by {user.full_name}."
                updated_ids.append(req.id)
            elif payload.action == "authorize_inferred":
                if req.status != "inferred":
                    skipped_reasons.append(
                        {"id": req.id, "code": req.code, "reason": f"Skipped {req.code}: status is '{req.status}', not 'inferred'."}
                    )
                    continue
                req.status = "confirmed"
                req.approval_status = "approved"
                req.provenance = "client_clarification"
                req.rationale = payload.notes.strip() or f"Inferred assumption explicitly authorized by {user.full_name}."
                updated_ids.append(req.id)
            elif payload.action == "set_priority":
                if not payload.priority:
                    raise BadRequestError("Priority is required for set_priority bulk action.")
                req.priority = payload.priority
                updated_ids.append(req.id)
            elif payload.action == "set_status":
                if not payload.status:
                    raise BadRequestError("Status is required for set_status bulk action.")
                if payload.status in {"confirmed", "client_selected"} and req.status in {"conflicting", "suggested"}:
                    skipped_reasons.append(
                        {"id": req.id, "code": req.code, "reason": f"Skipped {req.code}: conflicting or AI-suggested items cannot be bulk-confirmed directly."}
                    )
                    continue
                req.status = payload.status
                if payload.status in {"confirmed", "client_selected"}:
                    req.approval_status = "approved"
                updated_ids.append(req.id)
            elif payload.action == "delete_selected":
                if not target_ids:
                    raise BadRequestError("Select specific requirement IDs before bulk delete.")
                DependencyGraphService.record_requirement_snapshot(
                    db, project, req, "deleted", user, f"Bulk deleted {req.code}: {req.title}"
                )
                DependencyGraphService.flag_downstream_impacts(db, project, req, "deleted", user)
                db.query(RequirementLink).filter(
                    RequirementLink.project_id == project.id,
                    (
                        ((RequirementLink.source_type == "requirement") & (RequirementLink.source_id == req.id))
                        | ((RequirementLink.target_type == "requirement") & (RequirementLink.target_id == req.id))
                    ),
                ).delete(synchronize_session=False)
                db.delete(req)
                updated_ids.append(req.id)
                continue

            if req.id in updated_ids:
                req.version = int(getattr(req, "version", 1) or 1) + 1
                DependencyGraphService.record_requirement_snapshot(
                    db,
                    project,
                    req,
                    "status_changed",
                    user,
                    f"Bulk action '{payload.action}' -> {req.status} / {req.priority}",
                )
                DependencyGraphService.flag_downstream_impacts(db, project, req, payload.action, user)

        if updated_ids:
            db.flush()
            db.refresh(project)
            cls._recalculate_project_state(db, project)
            cls._sync_project_brief(db, project, user)
            cls._log_activity(
                db,
                project_id=project.id,
                actor=user,
                action_type=f"bulk_requirement_{payload.action}",
                summary=f"Bulk requirement action '{payload.action}': {len(updated_ids)} updated, {len(skipped_reasons)} skipped.",
            )
            db.commit()

        return BulkActionResultResponse(
            action=payload.action,
            updated_count=len(updated_ids),
            skipped_count=len(skipped_reasons),
            updated_ids=updated_ids,
            skipped_reasons=skipped_reasons[:20],
            message=(
                f"Updated {len(updated_ids)} requirement(s)"
                + (f" ({len(skipped_reasons)} protected/skipped)." if skipped_reasons else ".")
            ),
        )

    @classmethod
    def bulk_clarification_action(
        cls,
        db: Session,
        project: Project,
        user: User,
        payload: ClarificationBulkActionRequest,
    ) -> BulkActionResultResponse:
        target_ids = set(payload.question_ids or [])
        candidates = [
            q
            for q in (project.clarifications or [])
            if (not target_ids or q.id in target_ids) and q.status == "pending"
        ]
        updated_ids: list[str] = []
        skipped_reasons: list[dict] = []

        for q in candidates:
            if payload.action == "defer_optional":
                if q.priority == "critical":
                    skipped_reasons.append(
                        {"id": q.id, "reason": f"Skipped essential critical question: {q.question_text[:80]}"}
                    )
                    continue
                q.status = "deferred"
                q.answered_by_id = user.id
                q.answered_at = None
                if q.requirement_id:
                    req = db.query(Requirement).filter(Requirement.id == q.requirement_id).first()
                    if req and req.status in {"missing", "ambiguous", "conflicting"}:
                        req.status = "unresolved"
                        req.approval_status = "deferred"
                updated_ids.append(q.id)
            elif payload.action == "mark_not_applicable":
                q.status = "not_applicable"
                q.answered_by_id = user.id
                q.answered_at = utcnow()
                if payload.reason.strip():
                    q.answer_text = payload.reason.strip()
                updated_ids.append(q.id)
            elif payload.action == "cancel":
                q.status = "cancelled"
                q.answered_by_id = user.id
                q.answered_at = None
                if payload.reason.strip():
                    q.answer_text = payload.reason.strip()
                updated_ids.append(q.id)

        if updated_ids:
            db.flush()
            db.refresh(project)
            cls._recalculate_project_state(db, project)
            cls._sync_project_brief(db, project, user)
            cls._log_activity(
                db,
                project_id=project.id,
                actor=user,
                action_type=f"bulk_clarification_{payload.action}",
                summary=f"Bulk clarification action '{payload.action}': {len(updated_ids)} updated, {len(skipped_reasons)} skipped.",
            )
            db.commit()

        return BulkActionResultResponse(
            action=payload.action,
            updated_count=len(updated_ids),
            skipped_count=len(skipped_reasons),
            updated_ids=updated_ids,
            skipped_reasons=skipped_reasons[:20],
            message=f"Updated {len(updated_ids)} clarification question(s)" + (f" ({len(skipped_reasons)} essential skipped)." if skipped_reasons else "."),
        )

    @classmethod
    def bulk_deliverable_action(
        cls,
        db: Session,
        project: Project,
        user: User,
        payload: DeliverableBulkActionRequest,
    ) -> BulkActionResultResponse:
        if payload.action == "approve" and getattr(project, "_my_role", "owner") != "owner":
            raise ForbiddenError("Only the project owner can approve deliverables into committed scope.")
        target_ids = set(payload.deliverable_ids or [])
        phase_filter = (payload.phase or "").strip().lower()
        candidates = [
            d
            for d in (project.deliverables or [])
            if (not target_ids or d.id in target_ids)
            and (not phase_filter or (d.phase or "").strip().lower() == phase_filter)
        ]
        updated_ids: list[str] = []
        skipped_reasons: list[dict] = []
        brief_ver = project.brief.version if project.brief else 1

        for deliv in candidates:
            prev_status = deliv.approval_status or ("approved" if deliv.is_confirmed else "proposed")
            if payload.action in {"approve", "defer", "reject", "verify"}:
                next_status = (
                    "approved"
                    if payload.action == "approve"
                    else "deferred"
                    if payload.action == "defer"
                    else "rejected"
                    if payload.action == "reject"
                    else "verified"
                )
                if payload.action == "verify" and prev_status == "proposed":
                    skipped_reasons.append(
                        {"id": deliv.id, "code": deliv.code, "reason": f"Skipped {deliv.code}: must be approved before verification."}
                    )
                    continue
                deliv.approval_status = next_status
                deliv.is_confirmed = next_status in {"approved", "implemented", "verified"}
                deliv.source = "confirmed_scope" if deliv.is_confirmed else "proposed_checklist"
                deliv.approval_history = cls._append_approval_history(
                    deliv.approval_history,
                    "bulk_approval_decision",
                    user,
                    prev_status,
                    next_status,
                    brief_ver,
                    payload.notes or f"Bulk action '{payload.action}' ({prev_status} -> {next_status}).",
                )
                updated_ids.append(deliv.id)
            elif payload.action == "mark_completed":
                deliv.is_completed = True
                updated_ids.append(deliv.id)

        if updated_ids:
            db.flush()
            db.refresh(project)
            cls._recalculate_project_state(db, project)
            cls._sync_project_brief(db, project, user)
            cls._log_activity(
                db,
                project_id=project.id,
                actor=user,
                action_type=f"bulk_deliverable_{payload.action}",
                summary=f"Bulk deliverable action '{payload.action}': {len(updated_ids)} updated.",
            )
            db.commit()

        return BulkActionResultResponse(
            action=payload.action,
            updated_count=len(updated_ids),
            skipped_count=len(skipped_reasons),
            updated_ids=updated_ids,
            skipped_reasons=skipped_reasons[:20],
            message=f"Updated {len(updated_ids)} deliverable(s).",
        )

    @classmethod
    def delete_deliverable(
        cls, db: Session, project: Project, deliverable_id: str, user: User
    ) -> None:
        deliv = (
            db.query(Deliverable)
            .filter(Deliverable.id == deliverable_id, Deliverable.project_id == project.id)
            .first()
        )
        if not deliv:
            raise NotFoundError("Deliverable")
        title = deliv.title
        db.delete(deliv)
        db.flush()
        db.refresh(project)
        if getattr(project, "delivery_status", None) == "completed":
            post_summary = cls.build_delivery_summary(project)
            if not post_summary["can_mark_completed"]:
                project.delivery_status = "in_progress"
                project.closure_completed_at = None
        cls._recalculate_project_state(db, project)
        cls._sync_project_brief(
            db,
            project,
            user,
            create_revision=True,
            revision_summary=f"Removed deliverable '{title}' from brief.",
        )
        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="deliverable_deleted",
            summary=f"Removed deliverable '{title}'.",
        )
        db.commit()

    @classmethod
    def update_brief(
        cls, db: Session, project: Project, user: User, payload: ProjectBriefUpdate
    ) -> ProjectBrief:
        brief = project.brief
        if not brief:
            brief = ProjectBrief(project_id=project.id, version=1)
            db.add(brief)
            db.flush()

        current_ver = int(brief.version or 1)
        if payload.expected_version is not None and payload.expected_version != current_ver:
            raise ConflictError(
                f"Project Brief was modified elsewhere (expected v{payload.expected_version}, current v{current_ver}). Reload to merge changes.",
                current_version=current_ver,
            )
        if payload.mark_reviewed and getattr(project, "_my_role", "owner") != "owner":
            raise ForbiddenError("Only the project owner can mark the final Project Brief approved.")

        manual_sections = list(brief.manual_edited_sections or [])
        pending_sync = dict(brief.pending_sync_updates or {})
        changed_sections: list[str] = []

        for field_name in (
            "executive_summary",
            "project_context",
            "confirmed_scope",
            "open_questions_summary",
            "risks_and_conflicts",
            "deliverables_summary",
            "timeline_and_budget",
            "next_steps",
        ):
            val = getattr(payload, field_name)
            if val is not None and val != getattr(brief, field_name):
                setattr(brief, field_name, val)
                changed_sections.append(field_name)
                if field_name not in manual_sections:
                    manual_sections.append(field_name)
                # Manual edit supersedes stale pending sync alert for that section
                pending_sync.pop(field_name, None)

        if payload.manual_edited_sections is not None:
            manual_sections = list(dict.fromkeys(payload.manual_edited_sections))

        brief.manual_edited_sections = manual_sections
        brief.pending_sync_updates = pending_sync

        reviews_changed = False
        if payload.reviewed_sections is not None:
            unique_sections = list(dict.fromkeys(payload.reviewed_sections))
            if unique_sections != (brief.reviewed_sections or []):
                brief.reviewed_sections = unique_sections
                reviews_changed = True

        text_changed = len(changed_sections) > 0
        now = utcnow()
        if text_changed and brief.approved_at is not None:
            brief.approved_at = None
            project.brief_reviewed = False

        if payload.is_autosave:
            if text_changed or reviews_changed:
                brief.autosaved_at = now
                brief.last_edited_by_id = user.id
        else:
            if text_changed or payload.mark_reviewed:
                has_revs = (
                    db.query(ProjectBriefRevision)
                    .filter(ProjectBriefRevision.brief_id == brief.id)
                    .count()
                    > 0
                )
                if has_revs:
                    brief.version += 1
                brief.last_edited_by_id = user.id
                brief.autosaved_at = now
                project.last_brief_saved_at = now
                summary_msg = (payload.change_summary or "").strip() or (
                    f"Completed Brief review (v{brief.version})"
                    if payload.mark_reviewed
                    else f"Published manual edits to {', '.join(changed_sections)}"
                )
                cls._create_brief_revision(
                    db, brief, user, summary_msg, is_manual_edit=text_changed
                )
                cls._log_activity(
                    db,
                    project_id=project.id,
                    actor=user,
                    action_type="brief_updated",
                    summary=f"{summary_msg} (v{brief.version}).",
                )
            elif reviews_changed:
                brief.last_edited_by_id = user.id
                project.last_brief_saved_at = now

        if payload.mark_reviewed:
            project.brief_reviewed = True
            if (project.workflow_stage or 1) < 7:
                wf = cls.compute_workflow_state(project)
                if 5 in wf["completed_stages"]:
                    project.workflow_stage = 7

        db.commit()
        db.refresh(brief)
        return brief

    @classmethod
    def resolve_brief_sync(
        cls, db: Session, project: Project, user: User, payload: BriefSyncResolveRequest
    ) -> ProjectBrief:
        brief = project.brief
        if not brief:
            raise NotFoundError("Project brief")

        pending_sync = dict(brief.pending_sync_updates or {})
        manual_sections = list(brief.manual_edited_sections or [])
        if payload.section_key not in pending_sync:
            raise BadRequestError(f"No pending system update for section '{payload.section_key}'.")

        if payload.resolution == "accept_system":
            setattr(brief, payload.section_key, pending_sync[payload.section_key])
            if payload.section_key in manual_sections:
                manual_sections.remove(payload.section_key)
            pending_sync.pop(payload.section_key, None)
            brief.manual_edited_sections = manual_sections
            brief.pending_sync_updates = pending_sync
            brief.version += 1
            brief.last_edited_by_id = user.id
            project.last_brief_saved_at = utcnow()
            cls._create_brief_revision(
                db,
                brief,
                user,
                f"Accepted updated system sync for {payload.section_key}.",
                is_manual_edit=False,
            )
            cls._log_activity(
                db,
                project_id=project.id,
                actor=user,
                action_type="brief_sync_accepted",
                summary=f"Accepted system update for brief section '{payload.section_key}' (v{brief.version}).",
            )
        elif payload.resolution == "keep_manual":
            pending_sync.pop(payload.section_key, None)
            brief.pending_sync_updates = pending_sync
            cls._log_activity(
                db,
                project_id=project.id,
                actor=user,
                action_type="brief_manual_preserved",
                summary=f"Kept manual edits for brief section '{payload.section_key}'.",
            )
        else:
            raise BadRequestError("resolution must be 'accept_system' or 'keep_manual'.")

        db.commit()
        db.refresh(brief)
        return brief

    @staticmethod
    def list_brief_revisions(db: Session, project: Project) -> list[ProjectBriefRevision]:
        return (
            db.query(ProjectBriefRevision)
            .filter(ProjectBriefRevision.project_id == project.id)
            .order_by(ProjectBriefRevision.version.desc(), ProjectBriefRevision.created_at.desc())
            .all()
        )

    @classmethod
    def set_workflow_stage(
        cls, db: Session, project: Project, user: User, target_stage: int
    ) -> Project:
        wf = cls.compute_workflow_state(project)
        max_unlocked = wf["max_unlocked_stage"]
        if target_stage > max_unlocked:
            if max_unlocked == 4 and wf.get("critical_pending_count", 0) > 0:
                essential_titles = [
                    q.question_text[:90]
                    for q in (project.clarifications or [])
                    if q.status == "pending" and q.priority == "critical"
                ][:2]
                detail_hint = f" ({'; '.join(essential_titles)})" if essential_titles else ""
                raise BadRequestError(
                    f"Answer or mark as pending the {wf['critical_pending_count']} essential planning question(s) before proceeding{detail_hint}."
                )
            raise BadRequestError(
                f"Complete Step {max_unlocked} first before advancing to Step {target_stage}."
            )
        project.workflow_stage = target_stage
        db.commit()
        db.refresh(project)
        return project

    @classmethod
    def regenerate_brief(cls, db: Session, project: Project, user: User) -> ProjectBrief:
        brief = cls._sync_project_brief(db, project, user)
        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="brief_synced",
            summary=f"Synchronized Project Brief from latest requirements (v{brief.version}).",
        )
        db.commit()
        db.refresh(brief)
        return brief

    @classmethod
    def approve_brief_scope(
        cls,
        db: Session,
        project: Project,
        user: User,
        payload: BriefApproveRequest,
    ) -> ProjectBrief:
        if getattr(project, "_my_role", "owner") != "owner":
            raise ForbiddenError("Only the project owner may approve the project scope.")
        brief = project.brief
        if not brief:
            brief = cls._sync_project_brief(db, project, user)
            db.flush()

        now = utcnow()
        # Idempotent guard against accidental double-click approval submissions within 3 seconds
        if (
            brief.approved_at is not None
            and brief.approved_by_id == user.id
            and abs((now - brief.approved_at.replace(tzinfo=now.tzinfo if brief.approved_at.tzinfo is None else brief.approved_at.tzinfo)).total_seconds()) < 3.0
        ):
            return brief

        reqs = list(project.requirements or [])
        questions = list(project.clarifications or [])
        open_qs = [
            {"id": q.id, "question": q.question_text, "status": q.status}
            for q in questions
            if q.status in {"pending", "deferred", "dismissed", "unresolved"}
        ]
        open_conflicts = [
            {"code": r.code, "title": r.title, "status": r.status}
            for r in reqs
            if r.status in {"conflicting", "missing", "ambiguous", "unresolved"}
        ]
        if (open_qs or open_conflicts) and not payload.acknowledged_unresolved:
            raise BadRequestError(
                "Please acknowledge the remaining unresolved decisions or conflicts before approving scope."
            )

        now = utcnow()
        confirmed_count = sum(1 for r in reqs if r.status in {"confirmed", "client_selected"})
        brief.version = int(brief.version or 1) + 1
        brief.approved_at = now
        brief.approved_by_id = user.id
        brief.approved_by_name = user.full_name
        brief.approved_project_version = int(getattr(project, "version", 1) or 1)
        brief.approved_scope_snapshot = {
            "confirmed_requirements_count": confirmed_count,
            "total_requirements_count": len(reqs),
            "unresolved_questions_at_approval": open_qs,
            "open_issues_at_approval": open_conflicts,
            "approval_notes": (payload.approval_notes or "").strip(),
            "approved_by_email": user.email,
        }
        brief.last_edited_by_id = user.id
        project.brief_reviewed = True
        project.last_brief_saved_at = now
        project.workflow_stage = 7

        cls._create_brief_revision(
            db,
            brief,
            user,
            f"Customer approved Project Scope (Project v{brief.approved_project_version}, Brief v{brief.version}).",
            is_manual_edit=False,
        )
        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="scope_approved",
            summary=(
                f"Project Scope approved by {user.full_name} "
                f"(Project v{brief.approved_project_version}, Brief v{brief.version})."
            ),
            details=brief.approved_scope_snapshot,
        )
        db.commit()
        db.refresh(brief)
        return brief

    @classmethod
    def build_dashboard(cls, db: Session, user: User, role_view: str | None = None) -> DashboardResponse:
        role_filter = "developer" if role_view == "shared" else None
        projects, _ = cls.list_accessible_projects(db, user, role_filter=role_filter)
        summaries = [cls.to_summary(p) for p in projects]

        total_projects = len(projects)
        projects_requiring_clarification = sum(
            1
            for s in summaries
            if s.status == "needs_clarification" or s.pending_questions_count > 0
        )
        confirmed_requirements = sum(s.confirmed_count for s in summaries)
        pending_questions = sum(s.pending_questions_count for s in summaries)
        avg_certainty = (
            round(sum(s.certainty_score for s in summaries) / total_projects)
            if total_projects
            else 0
        )

        status_breakdown = {
            "confirmed": 0,
            "inferred": 0,
            "client_selected": 0,
            "missing": 0,
            "ambiguous": 0,
            "conflicting": 0,
            "unresolved": 0,
            "suggested": 0,
        }
        for p in projects:
            for r in p.requirements:
                if r.status in status_breakdown:
                    status_breakdown[r.status] += 1

        project_ids = [p.id for p in projects]
        recent_activity: list[ActivityLog] = []
        if project_ids:
            recent_activity = (
                db.query(ActivityLog)
                .filter(ActivityLog.project_id.in_(project_ids))
                .order_by(ActivityLog.created_at.desc())
                .limit(12)
                .all()
            )

        notifications: list[Notification] = []
        unread_notifications = 0

        return DashboardResponse(
            role=role_view or user.role,
            total_projects=total_projects,
            projects_requiring_clarification=projects_requiring_clarification,
            confirmed_requirements=confirmed_requirements,
            pending_questions=pending_questions,
            average_certainty_score=avg_certainty,
            status_breakdown=status_breakdown,
            projects=summaries,
            recent_activity=recent_activity,
            notifications=notifications,
            unread_notifications=unread_notifications,
        )

    @classmethod
    def _recalculate_project_state(cls, db: Session, project: Project) -> None:
        reqs = project.requirements or []
        questions = project.clarifications or []
        deliverables = project.deliverables or []

        metrics = cls.pipeline.compute_intelligence_metrics(
            requirements=reqs,
            questions=questions,
            detected_context=project.detected_context or {},
            deliverables=deliverables,
        )
        score = metrics["certainty_score"]
        ctx = dict(project.detected_context or {})
        ctx["intelligence_metrics"] = metrics
        project.detected_context = ctx

        pending_qs = sum(1 for q in questions if q.status == "pending")
        deferred_qs = sum(1 for q in questions if q.status in {"deferred", "dismissed"})
        critical_issues = sum(
            1 for r in reqs if r.status in {"conflicting", "missing", "ambiguous"}
        )
        unresolved_reqs = sum(1 for r in reqs if r.status == "unresolved")

        if not reqs:
            project.status = "draft"
        elif pending_qs > 0 or critical_issues > 0:
            project.status = "needs_clarification"
        elif deferred_qs > 0 or unresolved_reqs > 0:
            project.status = "in_review"
        elif score >= 85:
            project.status = "scoped"
        else:
            project.status = "in_review"

        project.certainty_score = score

    @classmethod
    def _sync_project_brief(
        cls,
        db: Session,
        project: Project,
        user: User,
        create_revision: bool = False,
        revision_summary: str = "",
    ) -> ProjectBrief:
        latest_req = project.requests[0] if project.requests else None
        sections = cls.pipeline.synthesize_brief_sections(
            project_title=project.title,
            domain=project.domain,
            detected_context=project.detected_context or {},
            requirements=project.requirements,
            questions=project.clarifications,
            deliverables=project.deliverables,
            target_timeline=latest_req.target_timeline if latest_req else "",
            budget_range=latest_req.budget_range if latest_req else "",
        )
        budget_eval = BudgetFeasibilityEngine.assess_project(db, project)
        sections["timeline_and_budget"] = (
            f"{sections['timeline_and_budget']}\n\n"
            f"Budget Feasibility Assessment: {budget_eval['feasibility_status']}\n"
            f"- Client Budget: {budget_eval['client_budget_display']}\n"
            f"- Estimated Scope Range: {budget_eval['estimated_range_display']}\n"
            f"- Variance Analysis: {budget_eval['difference_summary']}\n"
            f"- Joint Timeline Feasibility: {budget_eval['timeline_budget_explanation']}\n"
            f"- Primary Cost Drivers: {'; '.join(budget_eval['cost_drivers'][:3]) or 'Standard core setup'}\n"
            f"- Recommended Cost Controls: {'; '.join(budget_eval['cost_reduction_suggestions'][:2])}\n"
            f"- Note: {budget_eval['disclaimer']}"
        )
        brief = project.brief
        if not brief:
            brief = ProjectBrief(project_id=project.id, version=1)
            db.add(brief)
            db.flush()

        manual_sections = set(brief.manual_edited_sections or [])
        pending_sync = dict(brief.pending_sync_updates or {})
        auto_changed = False

        for key, value in sections.items():
            current_val = getattr(brief, key) or ""
            if key in manual_sections:
                # Never overwrite manual edits! Record pending update notification instead.
                if current_val != value:
                    pending_sync[key] = value
                else:
                    pending_sync.pop(key, None)
            else:
                if current_val != value:
                    setattr(brief, key, value)
                    auto_changed = True

        brief.pending_sync_updates = pending_sync
        if auto_changed:
            brief.last_edited_by_id = user.id

        rev_count = (
            db.query(ProjectBriefRevision)
            .filter(ProjectBriefRevision.brief_id == brief.id)
            .count()
        )
        if rev_count == 0 and any((sections.values())):
            brief.version = max(1, brief.version or 1)
            cls._create_brief_revision(
                db,
                brief,
                user,
                revision_summary or "Initial Project Brief synthesized from client request.",
                is_manual_edit=False,
            )
        elif create_revision and auto_changed:
            brief.version += 1
            if brief.approved_at is not None:
                brief.approved_at = None
                project.brief_reviewed = False
            cls._create_brief_revision(
                db,
                brief,
                user,
                revision_summary or "Updated Project Brief after requirements re-analysis.",
                is_manual_edit=False,
            )

        return brief

    @staticmethod
    def _log_activity(
        db: Session,
        project_id: str,
        actor: User | None,
        action_type: str,
        summary: str,
        details: dict | None = None,
    ) -> None:
        db.add(
            ActivityLog(
                project_id=project_id,
                actor_id=actor.id if actor else None,
                actor_name=actor.full_name if actor else "ClarityFlow Engine",
                action_type=action_type,
                summary=summary,
                details=details or {},
            )
        )

    @classmethod
    def update_finding(
        cls,
        db: Session,
        project: Project,
        finding_id: str,
        user: User,
        payload: FindingUpdate,
    ) -> Finding:
        finding = (
            db.query(Finding)
            .filter(Finding.id == finding_id, Finding.project_id == project.id)
            .first()
        )
        if not finding:
            raise NotFoundError("Finding")
        if payload.expected_version is not None and int(finding.version or 1) != payload.expected_version:
            raise ConflictError(
                f"Finding changed concurrently (expected v{payload.expected_version}, current v{finding.version}).",
                current_version=int(finding.version or 1),
            )
        if payload.review_status in {"accepted", "rejected"} and getattr(project, "_my_role", "owner") != "owner":
            raise ForbiddenError("Only the project owner can accept or reject findings.")

        if payload.title is not None:
            finding.title = payload.title.strip()
        if payload.description is not None:
            finding.description = payload.description.strip()
        if payload.severity is not None:
            finding.severity = payload.severity
        if payload.review_status is not None:
            finding.review_status = payload.review_status
        elif payload.title is not None or payload.description is not None:
            finding.review_status = "edited"
        finding.version = int(finding.version or 1) + 1

        # Sync linked requirement status cleanly on explicit owner review
        if finding.requirement_id and payload.review_status == "accepted":
            linked_req = db.query(Requirement).filter(Requirement.id == finding.requirement_id).first()
            if linked_req and linked_req.status not in {"conflicting"}:
                linked_req.status = "confirmed"
                linked_req.approval_status = "approved"
        elif finding.requirement_id and payload.review_status == "rejected":
            linked_req = db.query(Requirement).filter(Requirement.id == finding.requirement_id).first()
            if linked_req and linked_req.status in {"suggested", "inferred"}:
                linked_req.status = "unresolved"
                linked_req.approval_status = "rejected"

        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type=f"finding_{finding.review_status}",
            summary=f"Finding '{finding.title[:70]}' marked '{finding.review_status}'.",
        )
        db.commit()
        db.refresh(finding)
        return finding

    @classmethod
    def bulk_accept_findings(
        cls,
        db: Session,
        project: Project,
        user: User,
        payload: FindingsBulkAcceptRequest,
    ) -> FindingsBulkAcceptResponse:
        if getattr(project, "_my_role", "owner") != "owner":
            raise ForbiddenError("Only the project owner can bulk-accept findings.")
        target_ids = set(payload.finding_ids or [])
        candidates = [
            f
            for f in (project.findings or [])
            if not target_ids or f.id in target_ids
        ]
        accepted_ids: list[str] = []
        skipped_reasons: list[dict] = []

        for f in candidates:
            if f.review_status == "rejected":
                skipped_reasons.append({"id": f.id, "reason": f"Skipped rejected finding '{f.title}'."})
                continue
            if f.classification != "confirmed":
                skipped_reasons.append(
                    {
                        "id": f.id,
                        "reason": f"Skipped '{f.title}' ({f.classification}): conflicts, duplicates, inferred items, missing gaps, and incomplete specs cannot be bulk-confirmed.",
                    }
                )
                continue
            f.review_status = "accepted"
            f.version = int(f.version or 1) + 1
            if f.requirement_id:
                req = db.query(Requirement).filter(Requirement.id == f.requirement_id).first()
                if req and req.status not in {"conflicting"}:
                    req.status = "confirmed"
                    req.approval_status = "approved"
            accepted_ids.append(f.id)

        if accepted_ids:
            cls._log_activity(
                db,
                project_id=project.id,
                actor=user,
                action_type="findings_bulk_accept",
                summary=f"Bulk-accepted {len(accepted_ids)} confirmed finding(s); skipped {len(skipped_reasons)}.",
            )
            db.flush()
            db.refresh(project)
            cls._recalculate_project_state(db, project)
            cls._sync_project_brief(db, project, user)
            db.commit()

        return FindingsBulkAcceptResponse(
            accepted_count=len(accepted_ids),
            skipped_count=len(skipped_reasons),
            accepted_ids=accepted_ids,
            skipped_reasons=skipped_reasons[:20],
            message=f"Accepted {len(accepted_ids)} confirmed finding(s) ({len(skipped_reasons)} protected/skipped).",
        )

    # ── Stage 3: Dependency Links, Cycles, Impact Flags & Role History ──

    @classmethod
    def list_links(cls, db: Session, project: Project) -> list[RequirementLink]:
        return (
            db.query(RequirementLink)
            .filter(RequirementLink.project_id == project.id)
            .order_by(RequirementLink.created_at.asc())
            .all()
        )

    @classmethod
    def create_link(
        cls,
        db: Session,
        project: Project,
        user: User,
        payload: RequirementLinkCreate,
    ) -> RequirementLink:
        labels = DependencyGraphService.build_label_lookup(project)
        existing_links = cls.list_links(db, project)

        dup = next(
            (
                l
                for l in existing_links
                if l.source_type == payload.source_type
                and l.source_id == payload.source_id
                and l.target_type == payload.target_type
                and l.target_id == payload.target_id
                and l.link_type == payload.link_type
            ),
            None,
        )
        if dup:
            if dup.status == "rejected":
                dup.status = "proposed" if getattr(project, "_my_role", "owner") != "owner" else "confirmed"
                dup.reason = payload.reason.strip() or dup.reason
                db.commit()
                db.refresh(dup)
                return dup
            raise ConflictError("Dependency link already exists between these items.")

        cycle = DependencyGraphService.detect_cycle(
            existing_links,
            payload.source_type,
            payload.source_id,
            payload.target_type,
            payload.target_id,
            payload.link_type,
            label_lookup=labels,
        )
        if cycle:
            raise BadRequestError(
                f"Cannot create link: circular dependency loop detected ({' -> '.join(cycle)})."
            )

        member_role = getattr(project, "_my_role", "owner")
        link = RequirementLink(
            project_id=project.id,
            source_type=payload.source_type,
            source_id=payload.source_id,
            source_label=labels.get((payload.source_type, payload.source_id), f"{payload.source_type}:{payload.source_id}"),
            target_type=payload.target_type,
            target_id=payload.target_id,
            target_label=labels.get((payload.target_type, payload.target_id), f"{payload.target_type}:{payload.target_id}"),
            link_type=payload.link_type,
            origin=member_role,
            status="confirmed" if member_role == "owner" else "proposed",
            reason=payload.reason.strip() or "Explicit dependency recorded for change-impact tracking.",
            created_by_id=user.id,
        )
        db.add(link)
        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="dependency_link_added",
            summary=f"Linked {link.source_label} [{link.link_type}] -> {link.target_label}.",
        )
        db.commit()
        db.refresh(link)
        return link

    @classmethod
    def update_link(
        cls,
        db: Session,
        project: Project,
        link_id: str,
        user: User,
        payload: RequirementLinkUpdate,
    ) -> RequirementLink:
        link = (
            db.query(RequirementLink)
            .filter(RequirementLink.id == link_id, RequirementLink.project_id == project.id)
            .first()
        )
        if not link:
            raise NotFoundError("Dependency link")
        if payload.status is not None:
            if payload.status != "rejected":
                other_links = [l for l in cls.list_links(db, project) if l.id != link.id]
                labels = DependencyGraphService.build_label_lookup(project)
                cycle = DependencyGraphService.detect_cycle(
                    other_links,
                    link.source_type,
                    link.source_id,
                    link.target_type,
                    link.target_id,
                    link.link_type,
                    label_lookup=labels,
                )
                if cycle:
                    raise BadRequestError(
                        f"Cannot restore link: creates circular dependency ({' -> '.join(cycle)})."
                    )
            link.status = payload.status
        if payload.reason is not None:
            link.reason = payload.reason.strip()
        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="dependency_link_updated",
            summary=f"Dependency link {link.source_label} -> {link.target_label} marked {link.status}.",
        )
        db.commit()
        db.refresh(link)
        return link

    @classmethod
    def delete_link(
        cls, db: Session, project: Project, link_id: str, user: User
    ) -> None:
        link = (
            db.query(RequirementLink)
            .filter(RequirementLink.id == link_id, RequirementLink.project_id == project.id)
            .first()
        )
        if not link:
            raise NotFoundError("Dependency link")
        summary = f"Removed dependency link {link.source_label} -> {link.target_label}."
        db.delete(link)
        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="dependency_link_removed",
            summary=summary,
        )
        db.commit()

    @classmethod
    def preview_requirement_impact(
        cls, db: Session, project: Project, requirement_id: str
    ) -> ImpactPreviewResponse:
        req = (
            db.query(Requirement)
            .filter(Requirement.id == requirement_id, Requirement.project_id == project.id)
            .first()
        )
        if not req:
            raise NotFoundError("Requirement")
        links = cls.list_links(db, project)
        labels = DependencyGraphService.build_label_lookup(project)
        impacts = DependencyGraphService.traverse_downstream_impact(
            links, "requirement", req.id, label_lookup=labels, max_depth=4
        )
        return ImpactPreviewResponse(
            trigger_id=req.id,
            trigger_label=f"{req.code}: {req.title}",
            affected_count=len(impacts),
            impacts=impacts,
        )

    @classmethod
    def list_impact_flags(cls, db: Session, project: Project) -> list[ImpactFlag]:
        return (
            db.query(ImpactFlag)
            .filter(ImpactFlag.project_id == project.id)
            .order_by(ImpactFlag.created_at.desc())
            .all()
        )

    @classmethod
    def resolve_impact_flag(
        cls,
        db: Session,
        project: Project,
        flag_id: str,
        user: User,
        payload: ImpactFlagUpdate,
    ) -> ImpactFlag:
        flag = (
            db.query(ImpactFlag)
            .filter(ImpactFlag.id == flag_id, ImpactFlag.project_id == project.id)
            .first()
        )
        if not flag:
            raise NotFoundError("Impact flag")
        flag.status = payload.status
        flag.resolved_at = utcnow() if payload.status in {"resolved", "dismissed"} else None

        if flag.target_type == "brief_section" and project.brief and payload.status in {"resolved", "dismissed"}:
            remaining = (
                db.query(ImpactFlag)
                .filter(
                    ImpactFlag.project_id == project.id,
                    ImpactFlag.target_type == "brief_section",
                    ImpactFlag.target_id == flag.target_id,
                    ImpactFlag.id != flag.id,
                    ImpactFlag.status == "open",
                )
                .count()
            )
            if remaining == 0:
                pending = dict(project.brief.pending_sync_updates or {})
                notices = dict(pending.get("_impact_notices") or {})
                notices.pop(flag.target_id, None)
                pending["_impact_notices"] = notices
                project.brief.pending_sync_updates = pending

        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="impact_flag_updated",
            summary=f"Marked impact on {flag.target_label} as {payload.status}.",
        )
        db.commit()
        db.refresh(flag)
        return flag

    @classmethod
    def list_requirement_versions(
        cls, db: Session, project: Project
    ) -> list[RequirementVersion]:
        return (
            db.query(RequirementVersion)
            .filter(RequirementVersion.project_id == project.id)
            .order_by(RequirementVersion.created_at.desc())
            .all()
        )

    @classmethod
    def list_history(
        cls, project: Project, view_mode: str = "customer"
    ) -> list[ActivityLog]:
        items = list(project.activities or [])
        if view_mode == "customer":
            internal_events = {
                "clarification_mode_changed",
                "interaction_preferences_updated",
                "brief_exported_pdf",
                "dependency_link_added",
                "dependency_link_updated",
                "dependency_link_removed",
            }
            return [a for a in items if a.action_type not in internal_events]
        return items

    @classmethod
    def decide_expert_recommendation(
        cls,
        db: Session,
        project: Project,
        rec_key: str,
        decision: str,
        user: User,
    ) -> Project:
        if getattr(project, "_my_role", "owner") != "owner":
            raise ForbiddenError("Only the project owner may accept, defer, or dismiss expert recommendations.")
        ctx = dict(project.detected_context or {})
        decisions = dict(ctx.get("_expert_decisions") or {})
        decisions[rec_key] = decision
        ctx["_expert_decisions"] = decisions
        project.detected_context = ctx
        flag_modified(project, "detected_context")
        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="expert_decision_updated",
            summary=f"Marked specialist recommendation '{rec_key}' as {decision}.",
            details={"rec_key": rec_key, "decision": decision},
        )
        db.commit()
        db.refresh(project)
        return project

    @classmethod
    def create_change_request(
        cls,
        db: Session,
        project: Project,
        user: User,
        payload,
    ) -> ChangeRequest:
        from app.services.governance_engine import GovernanceEngine

        brief = project.brief
        baseline_ver = (
            int(brief.approved_project_version)
            if (brief and brief.approved_project_version)
            else int(getattr(project, "version", 1) or 1)
        )
        impact = GovernanceEngine.analyze_change_request_impact(
            db,
            project,
            title=payload.title.strip(),
            description=payload.description.strip(),
            change_type=payload.change_type,
            target_requirement_code=payload.target_requirement_code.strip(),
        )
        cr = ChangeRequest(
            project_id=project.id,
            baseline_version=baseline_ver,
            change_type=payload.change_type,
            target_requirement_code=payload.target_requirement_code.strip().upper(),
            title=payload.title.strip(),
            description=payload.description.strip(),
            justification=payload.justification.strip(),
            affected_requirement_codes=impact["affected_requirement_codes"],
            affected_deliverable_codes=impact["affected_deliverable_codes"],
            proposed_acceptance_criteria=impact["proposed_acceptance_criteria"],
            effort_impact_summary=impact["effort_impact_summary"],
            budget_impact_summary=impact["budget_impact_summary"],
            timeline_impact_summary=impact["timeline_impact_summary"],
            status="pending",
            requested_by_id=user.id,
            requested_by_name=user.full_name,
        )
        db.add(cr)
        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="change_request_created",
            summary=f"Submitted Scope Change Request ({cr.change_type}): {cr.title}",
            details={
                "change_request_id": cr.id,
                "baseline_version": baseline_ver,
                "affected_requirements": cr.affected_requirement_codes,
                "affected_deliverables": cr.affected_deliverable_codes,
            },
        )
        db.commit()
        db.refresh(cr)
        return cr

    @classmethod
    def decide_change_request(
        cls,
        db: Session,
        project: Project,
        cr_id: str,
        decision: str,
        decision_notes: str,
        user: User,
    ) -> ChangeRequest:
        if getattr(project, "_my_role", "owner") != "owner":
            raise ForbiddenError("Only the project owner may approve or reject scope change requests.")
        cr = (
            db.query(ChangeRequest)
            .filter(ChangeRequest.id == cr_id, ChangeRequest.project_id == project.id)
            .first()
        )
        if not cr:
            raise NotFoundError("Change request")
        if cr.status != "pending":
            raise BadRequestError(f"Change request is already {cr.status}.")

        now = utcnow()
        cr.reviewed_by_id = user.id
        cr.reviewed_by_name = user.full_name
        cr.decision_notes = (decision_notes or "").strip()
        cr.reviewed_at = now

        if decision == "reject":
            cr.status = "rejected"
            cls._log_activity(
                db,
                project_id=project.id,
                actor=user,
                action_type="change_request_rejected",
                summary=f"Rejected Change Request: {cr.title} (Approved v{cr.baseline_version} preserved).",
            )
            db.commit()
            db.refresh(cr)
            return cr

        cr.status = "approved"
        criteria_joined = " ".join(cr.proposed_acceptance_criteria or [])

        if cr.change_type == "add":
            req_code = cls._allocate_codes(db, project.id, "REQ", 1)[0]
            new_req = Requirement(
                project_id=project.id,
                code=req_code,
                title=cr.title,
                description=cr.description or cr.title,
                category="functional",
                priority="high",
                status="confirmed",
                source="client_explicit",
                approval_status="approved",
                confidence=1.0,
                rationale=f"Added via approved Change Request ({cr.justification or 'post-freeze update'}).",
                source_statement=cr.description or cr.title,
            )
            db.add(new_req)
            db.flush()
            DependencyGraphService.record_requirement_snapshot(
                db, project, new_req, "created", user, f"Approved via Change Request: {cr.title}"
            )
            deliv_code = cls._allocate_codes(db, project.id, "DEL", 1)[0]
            new_deliv = Deliverable(
                project_id=project.id,
                requirement_id=new_req.id,
                code=deliv_code,
                title=f"Implement {cr.title}",
                description=cr.description or cr.title,
                phase="Change Request Delivery",
                priority="high",
                acceptance_criteria=criteria_joined or f"Verify '{cr.title}' passes end-to-end tests.",
                dependencies=", ".join(cr.affected_deliverable_codes or []),
                related_requirement_codes=[req_code],
                is_confirmed=True,
                approval_status="approved",
                approval_history=[
                    {
                        "action": "approved",
                        "actor": user.full_name,
                        "actor_id": user.id,
                        "timestamp": now.isoformat(),
                        "previous_status": "proposed",
                        "new_status": "approved",
                        "notes": f"Created by approved Change Request: {cr.title}",
                    }
                ],
                source="client_added",
                due_label="Change Request Phase",
            )
            db.add(new_deliv)
            db.flush()
            try:
                db.add(
                    RequirementLink(
                        project_id=project.id,
                        source_type="requirement",
                        source_id=new_req.id,
                        source_label=f"{new_req.code}: {new_req.title}",
                        target_type="deliverable",
                        target_id=new_deliv.id,
                        target_label=f"{new_deliv.code}: {new_deliv.title}",
                        link_type="implements",
                        origin="system_detected",
                        status="confirmed",
                        reason="Direct requirement-to-deliverable traceability from approved Change Request.",
                    )
                )
            except Exception:
                pass
        elif cr.change_type == "modify" and cr.target_requirement_code:
            target_req = next(
                (r for r in (project.requirements or []) if r.code.upper() == cr.target_requirement_code.upper()),
                None,
            )
            if target_req:
                target_req.description = (
                    f"{target_req.description}\n[CR Update]: {cr.description or cr.title}"
                ).strip()
                target_req.version = int(target_req.version or 1) + 1
                DependencyGraphService.record_requirement_snapshot(
                    db, project, target_req, "updated", user, f"Modified via approved Change Request: {cr.title}"
                )
                DependencyGraphService.flag_downstream_impacts(db, project, target_req, "updated", user)
        elif cr.change_type == "remove" and cr.target_requirement_code:
            target_req = next(
                (r for r in (project.requirements or []) if r.code.upper() == cr.target_requirement_code.upper()),
                None,
            )
            if target_req:
                target_req.status = "unresolved"
                target_req.approval_status = "rejected"
                target_req.version = int(target_req.version or 1) + 1
                DependencyGraphService.record_requirement_snapshot(
                    db, project, target_req, "status_changed", user, f"De-scoped via approved Change Request: {cr.title}"
                )
                DependencyGraphService.flag_downstream_impacts(db, project, target_req, "updated", user)

        db.flush()
        db.refresh(project)
        if getattr(project, "delivery_status", None) == "completed":
            post_summary = cls.build_delivery_summary(project)
            if not post_summary["can_mark_completed"]:
                project.delivery_status = "in_progress"
                project.closure_completed_at = None
        cls._recalculate_project_state(db, project)
        project.version = int(getattr(project, "version", 1) or 1) + 1
        brief = cls._sync_project_brief(
            db,
            project,
            user,
            create_revision=True,
            revision_summary=f"Approved Scope Change Request '{cr.title}' -> Project v{project.version}.",
        )
        brief.approved_at = now
        brief.approved_by_id = user.id
        brief.approved_by_name = user.full_name
        brief.approved_project_version = project.version
        project.brief_reviewed = True
        if getattr(project, "delivery_status", None) == "completed":
            project.delivery_status = "in_progress"
            project.closure_completed_at = None

        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="change_request_approved",
            summary=f"Approved Change Request '{cr.title}' — created Project Scope v{project.version}.",
        )
        db.commit()
        db.refresh(cr)
        return cr

    @classmethod
    def build_delivery_summary(cls, project: Project) -> dict:
        reqs = list(project.requirements or [])
        deliverables = list(project.deliverables or [])
        questions = list(project.clarifications or [])
        impact_flags = list(project.impact_flags or [])
        links = list(project.links or [])
        change_reqs = list(getattr(project, "change_requests", None) or [])
        brief = project.brief

        active_deliverables = [
            d
            for d in deliverables
            if getattr(d, "approval_status", "proposed") not in {"rejected", "deferred"}
        ]
        completed_deliverables = [
            d
            for d in active_deliverables
            if bool(d.is_completed) or getattr(d, "approval_status", "") in {"implemented", "verified"}
        ]
        verified_deliverables = [
            d for d in active_deliverables if getattr(d, "approval_status", "") == "verified"
        ]
        outstanding_deliverables = [
            d for d in active_deliverables if d not in completed_deliverables
        ]
        outstanding_reqs = [
            r for r in reqs if r.status in {"conflicting", "missing", "ambiguous", "unresolved"}
        ]
        critical_conflicts = [r for r in reqs if r.status == "conflicting"]
        open_impacts = [f for f in impact_flags if f.status == "open"]
        pending_qs = [q for q in questions if q.status in {"pending", "unresolved"}]
        pending_crs = [c for c in change_reqs if c.status == "pending"]
        is_scope_approved = bool(brief and brief.approved_at)

        blocking_reasons: list[str] = []
        if not is_scope_approved:
            blocking_reasons.append("Customer scope approval in Stage 5 is required before project completion.")
        if not active_deliverables:
            blocking_reasons.append("At least one active deliverable is required.")
        elif outstanding_deliverables:
            blocking_reasons.append(
                f"{len(outstanding_deliverables)} active deliverable(s) have not been completed or implemented."
            )
        if critical_conflicts:
            blocking_reasons.append(
                f"{len(critical_conflicts)} conflicting requirement(s) remain unresolved."
            )
        if open_impacts:
            blocking_reasons.append(
                f"{len(open_impacts)} dependency change-impact flag(s) remain open."
            )
        if pending_crs:
            blocking_reasons.append(
                f"{len(pending_crs)} scope change request(s) are still pending decision."
            )

        status_val = getattr(project, "delivery_status", "not_handed_over") or "not_handed_over"
        can_mark_completed = len(blocking_reasons) == 0
        return {
            "delivery_status": status_val,
            "is_scope_approved": is_scope_approved,
            "approved_scope_version": brief.approved_project_version if is_scope_approved else None,
            "brief_approved_at": brief.approved_at.isoformat() if (brief and brief.approved_at) else None,
            "handed_over_at": (
                project.handed_over_at.isoformat()
                if getattr(project, "handed_over_at", None)
                else None
            ),
            "closure_submitted_at": (
                project.closure_submitted_at.isoformat()
                if getattr(project, "closure_submitted_at", None)
                else None
            ),
            "closure_completed_at": (
                project.closure_completed_at.isoformat()
                if getattr(project, "closure_completed_at", None)
                else None
            ),
            "closure_completed_by_name": getattr(project, "closure_completed_by_name", "") or "",
            "closure_notes": getattr(project, "closure_notes", "") or "",
            "total_requirements_count": len(reqs),
            "confirmed_requirements_count": sum(
                1 for r in reqs if r.status in {"confirmed", "client_selected"}
            ),
            "outstanding_requirements_count": len(outstanding_reqs),
            "critical_conflicts_count": len(critical_conflicts),
            "active_deliverables_count": len(active_deliverables),
            "completed_deliverables_count": len(completed_deliverables),
            "verified_deliverables_count": len(verified_deliverables),
            "outstanding_deliverables_count": len(outstanding_deliverables),
            "dependency_links_count": len(links),
            "open_impact_flags_count": len(open_impacts),
            "pending_questions_count": len(pending_qs),
            "pending_change_requests_count": len(pending_crs),
            "can_mark_completed": can_mark_completed,
            "blocking_reasons": blocking_reasons,
        }

    @classmethod
    def handover_to_development(
        cls,
        db: Session,
        project: Project,
        user: User,
    ) -> Project:
        brief = project.brief
        if not brief or not brief.approved_at:
            raise BadRequestError(
                "Approve the Project Brief scope in Stage 5 before handing over to Developer Workspace."
            )
        if not cls.is_developer_user(user, project) and getattr(project, "_my_role", "owner") != "owner":
            raise ForbiddenError("Only the project owner or an authorized developer can perform handover.")

        now = utcnow()
        if getattr(project, "handed_over_at", None) is None:
            project.handed_over_at = now
        if getattr(project, "delivery_status", "not_handed_over") in {"", "not_handed_over"}:
            project.delivery_status = "in_progress"
        project.brief_reviewed = True

        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="project_handed_over",
            summary=(
                f"Handed project scope v{brief.approved_project_version or project.version} "
                f"over to Developer Workspace."
            ),
            details={
                "approved_scope_version": brief.approved_project_version or project.version,
                "handed_over_at": project.handed_over_at.isoformat(),
            },
        )
        db.commit()
        db.refresh(project)
        return project

    @classmethod
    def update_delivery_status(
        cls,
        db: Session,
        project: Project,
        user: User,
        status_value: str,
        notes: str = "",
        expected_version: int | None = None,
    ) -> Project:
        if not cls.is_developer_user(user, project):
            raise ForbiddenError(
                "Only an authorized developer can update delivery status or complete project closure."
            )
        current_version = int(getattr(project, "version", 1) or 1)
        if expected_version is not None and expected_version != current_version:
            raise ConflictError(
                f"Project was modified by another action (expected v{expected_version}, current v{current_version}). Refresh and retry.",
                current_version=current_version,
            )
        summary = cls.build_delivery_summary(project)
        if status_value == "completed" and not summary["can_mark_completed"]:
            raise BadRequestError(
                "Cannot mark project Completed yet: " + "; ".join(summary["blocking_reasons"])
            )
        if status_value == "ready_for_review":
            if not summary["is_scope_approved"]:
                raise BadRequestError("Approve project scope before submitting for final review.")
            if summary["completed_deliverables_count"] == 0:
                raise BadRequestError(
                    "Mark at least one active deliverable as completed/implemented before submitting for final review."
                )

        now = utcnow()
        if getattr(project, "handed_over_at", None) is None and summary["is_scope_approved"]:
            project.handed_over_at = now
        project.delivery_status = status_value
        if notes is not None:
            project.closure_notes = notes.strip()

        if status_value == "ready_for_review":
            project.closure_submitted_at = now
            action_type = "project_submitted_for_review"
            msg = f"Developer {user.full_name} submitted project for Final Delivery Review."
        elif status_value == "completed":
            if getattr(project, "closure_submitted_at", None) is None:
                project.closure_submitted_at = now
            project.closure_completed_at = now
            project.closure_completed_by_name = user.full_name
            project.status = "scoped"
            action_type = "project_completed"
            msg = f"Project delivery marked Completed and closed by {user.full_name}."
        else:
            if status_value != "completed":
                project.closure_completed_at = None
            action_type = "delivery_status_updated"
            msg = f"Delivery status updated to '{status_value.replace('_', ' ')}'."

        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type=action_type,
            summary=msg,
            details={"delivery_status": status_value, "notes": project.closure_notes},
        )
        db.commit()
        db.refresh(project)
        return project
