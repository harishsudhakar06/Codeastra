from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.exceptions import BadRequestError, ForbiddenError, NotFoundError
from app.core.security import utcnow
from app.models.project import (
    ActivityLog,
    ClarificationQuestion,
    Deliverable,
    Notification,
    Project,
    ProjectBrief,
    ProjectRequest,
    Requirement,
)
from app.models.user import User
from app.schemas.project import (
    AnalysisRunResponse,
    ClarificationAnswerRequest,
    DashboardResponse,
    DeliverableCreate,
    DeliverableUpdate,
    ProjectBriefUpdate,
    ProjectCreate,
    ProjectRequestCreate,
    ProjectRequestResponse,
    ProjectSummaryResponse,
    ProjectUpdate,
    RequirementCreate,
    RequirementUpdate,
)
from app.services.nlp.intelligence_pipeline import IntelligencePipeline


class ProjectService:
    pipeline = IntelligencePipeline()

    @staticmethod
    def get_project_with_access(db: Session, project_id: str, user: User) -> Project:
        project = db.query(Project).filter(Project.id == project_id).first()
        if not project:
            raise NotFoundError("Project")
        if user.role != "team" and project.owner_id != user.id:
            raise ForbiddenError("You do not have access to this project.")
        return project

    @staticmethod
    def list_accessible_projects(db: Session, user: User) -> list[Project]:
        query = db.query(Project)
        if user.role != "team":
            query = query.filter(Project.owner_id == user.id)
        return query.order_by(Project.updated_at.desc()).all()

    @staticmethod
    def to_summary(project: Project) -> ProjectSummaryResponse:
        reqs = project.requirements or []
        questions = project.clarifications or []
        deliverables = project.deliverables or []

        confirmed_count = sum(1 for r in reqs if r.status in {"confirmed", "client_selected"})
        open_issues_count = sum(
            1 for r in reqs if r.status in {"missing", "ambiguous", "conflicting", "unresolved"}
        )
        pending_q_count = sum(1 for q in questions if q.status == "pending")
        deliv_done = sum(1 for d in deliverables if d.is_completed)

        return ProjectSummaryResponse(
            id=project.id,
            title=project.title,
            client_name=project.client_name,
            domain=project.domain,
            summary=project.summary,
            status=project.status,
            certainty_score=project.certainty_score,
            detected_context=project.detected_context or {},
            owner_id=project.owner_id,
            assigned_team_id=project.assigned_team_id,
            created_at=project.created_at,
            updated_at=project.updated_at,
            confirmed_count=confirmed_count,
            pending_questions_count=pending_q_count,
            open_issues_count=open_issues_count,
            deliverables_completed=deliv_done,
            deliverables_total=len(deliverables),
        )

    @staticmethod
    def create_project(db: Session, user: User, payload: ProjectCreate) -> Project:
        team_user = db.query(User).filter(User.role == "team").first()
        project = Project(
            title=payload.title.strip(),
            client_name=payload.client_name.strip() or user.organization or user.full_name,
            domain=payload.domain.strip() or "Auto-detect",
            summary=payload.summary.strip(),
            status="draft",
            certainty_score=0,
            detected_context={},
            owner_id=user.id,
            assigned_team_id=team_user.id if team_user else None,
        )
        db.add(project)
        db.flush()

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
        return project

    @staticmethod
    def update_project(db: Session, project: Project, user: User, payload: ProjectUpdate) -> Project:
        if payload.title is not None:
            project.title = payload.title.strip()
        if payload.client_name is not None:
            project.client_name = payload.client_name.strip()
        if payload.domain is not None:
            project.domain = payload.domain.strip()
        if payload.summary is not None:
            project.summary = payload.summary.strip()
        if payload.status is not None:
            project.status = payload.status

        ProjectService._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="project_updated",
            summary=f"Updated project metadata/status ({project.status}).",
        )
        db.commit()
        db.refresh(project)
        return project

    @classmethod
    def submit_and_analyze_request(
        cls,
        db: Session,
        project: Project,
        user: User,
        payload: ProjectRequestCreate,
    ) -> AnalysisRunResponse:
        next_version = (max((r.version for r in project.requests), default=0) + 1)

        if payload.replace_existing:
            db.query(ClarificationQuestion).filter(
                ClarificationQuestion.project_id == project.id,
                ClarificationQuestion.status == "pending",
            ).delete(synchronize_session=False)
            db.query(Requirement).filter(
                Requirement.project_id == project.id,
                Requirement.status.notin_(["confirmed", "client_selected"]),
            ).delete(synchronize_session=False)
            db.flush()

        result = cls.pipeline.run(
            project_title=project.title,
            raw_text=payload.raw_text,
            explicit_domain=project.domain,
            stakeholder_notes=payload.stakeholder_notes,
            target_timeline=payload.target_timeline,
            budget_range=payload.budget_range,
        )

        req_record = ProjectRequest(
            project_id=project.id,
            submitted_by_id=user.id,
            raw_text=payload.raw_text.strip(),
            stakeholder_notes=payload.stakeholder_notes.strip(),
            target_timeline=payload.target_timeline.strip(),
            budget_range=payload.budget_range.strip(),
            analysis_metadata=result.metadata,
            version=next_version,
        )
        db.add(req_record)
        db.flush()

        project.domain = result.domain
        project.detected_context = result.detected_context
        if not project.summary:
            project.summary = result.brief_sections["executive_summary"]

        existing_count = len(project.requirements)
        temp_to_db_req: dict[str, Requirement] = {}
        created_reqs: list[Requirement] = []

        for idx, ext in enumerate(result.requirements, start=1):
            code = f"REQ-{existing_count + idx:03d}"
            # Safety guard: system_suggested items can NEVER enter as confirmed
            safe_status = ext.status
            if ext.source == "system_suggested" and safe_status in {"confirmed", "client_selected"}:
                safe_status = "suggested"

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
            )
            db.add(db_req)
            temp_to_db_req[ext.temp_id] = db_req
            created_reqs.append(db_req)

        db.flush()

        # Link conflicting requirement IDs
        for ext in result.requirements:
            if ext.conflict_temp_id and ext.temp_id in temp_to_db_req and ext.conflict_temp_id in temp_to_db_req:
                temp_to_db_req[ext.temp_id].conflict_with_id = temp_to_db_req[ext.conflict_temp_id].id

        # Create adaptive clarification questions
        created_questions: list[ClarificationQuestion] = []
        for q in result.questions:
            linked_req = temp_to_db_req.get(q.linked_temp_id) if q.linked_temp_id else None
            db_q = ClarificationQuestion(
                project_id=project.id,
                requirement_id=linked_req.id if linked_req else None,
                question_text=q.question_text,
                category=q.category,
                priority=q.priority,
                reason=q.reason,
                options=q.options,
                status="pending",
            )
            db.add(db_q)
            created_questions.append(db_q)

        # Create initial deliverables (avoid duplicating existing titles)
        existing_deliv_titles = {d.title.lower() for d in project.deliverables}
        created_delivs = 0
        for d in result.deliverables:
            if d["title"].lower() in existing_deliv_titles:
                continue
            linked_req = temp_to_db_req.get(d["linked_temp_id"]) if d.get("linked_temp_id") else None
            db_d = Deliverable(
                project_id=project.id,
                requirement_id=linked_req.id if linked_req else None,
                title=d["title"],
                description=d["description"],
                phase=d["phase"],
                priority=d["priority"],
                acceptance_criteria=d["acceptance_criteria"],
                is_completed=False,
                source=d["source"],
                due_label=d["due_label"],
            )
            db.add(db_d)
            existing_deliv_titles.add(d["title"].lower())
            created_delivs += 1

        db.flush()
        db.refresh(project)

        cls._recalculate_project_state(db, project)
        cls._sync_project_brief(db, project, user)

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
                "certainty_score": project.certainty_score,
            },
        )

        # Notify owner and assigned team member
        recipient_ids = {project.owner_id}
        if project.assigned_team_id:
            recipient_ids.add(project.assigned_team_id)
        for uid in recipient_ids:
            db.add(
                Notification(
                    user_id=uid,
                    project_id=project.id,
                    title=f"Analysis Ready: {project.title}",
                    message=(
                        f"Detected {project.domain} context with {len(created_questions)} "
                        f"clarification questions. Current certainty: {project.certainty_score}%."
                    ),
                    level="action_required" if created_questions else "success",
                    link_path=f"/app/projects/{project.id}/clarifications",
                )
            )

        db.commit()
        db.refresh(project)
        db.refresh(req_record)

        return AnalysisRunResponse(
            project=cls.to_summary(project),
            request=ProjectRequestResponse.model_validate(req_record),
            extracted_count=len(created_reqs),
            confirmed_count=sum(1 for r in created_reqs if r.status in {"confirmed", "client_selected"}),
            suggested_count=sum(1 for r in created_reqs if r.status == "suggested"),
            missing_count=sum(1 for r in created_reqs if r.status == "missing"),
            ambiguous_count=sum(1 for r in created_reqs if r.status == "ambiguous"),
            conflicting_count=sum(1 for r in created_reqs if r.status == "conflicting"),
            questions_generated=len(created_questions),
            deliverables_generated=created_delivs,
            certainty_score=project.certainty_score,
            nlp_pipeline_mode=result.metadata.get("nlp_provider", "rule-based"),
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

        if payload.dismiss:
            question.status = "dismissed"
            question.answered_by_id = user.id
            question.answered_at = utcnow()
            if question.requirement_id:
                req = db.query(Requirement).filter(Requirement.id == question.requirement_id).first()
                if req and req.status in {"missing", "ambiguous", "conflicting"}:
                    req.status = "unresolved"
                    req.rationale = "Clarification dismissed; remains unresolved pending manual decision."
            cls._log_activity(
                db,
                project_id=project.id,
                actor=user,
                action_type="question_dismissed",
                summary=f"Dismissed clarification question: {question.question_text[:90]}",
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

            question.selected_option = payload.selected_option
            question.answer_text = payload.answer_text.strip() or payload.selected_option
            question.status = "answered"
            question.answered_by_id = user.id
            question.answered_at = utcnow()

            # Promote linked requirement based on explicit client response
            new_req_status = "client_selected" if payload.selected_option else "confirmed"
            if question.requirement_id:
                req = db.query(Requirement).filter(Requirement.id == question.requirement_id).first()
                if req:
                    req.status = new_req_status
                    req.source = "client_clarification"
                    req.description = f"{req.description}\n\nClarified decision: {combined_answer}"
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
                            partner.rationale = (
                                f"Conflict addressed in {req.code}: verify if {partner.code} "
                                "should be updated or removed."
                            )

                    # Add deliverable for newly confirmed requirement if not already present
                    existing_deliv = (
                        db.query(Deliverable)
                        .filter(
                            Deliverable.project_id == project.id,
                            Deliverable.requirement_id == req.id,
                        )
                        .first()
                    )
                    if not existing_deliv:
                        db.add(
                            Deliverable(
                                project_id=project.id,
                                requirement_id=req.id,
                                title=f"Implement: {req.title.replace('Missing Specification: ', '')}",
                                description=combined_answer,
                                phase=(
                                    "Security & QA"
                                    if req.category == "security_compliance"
                                    else "Core Implementation"
                                ),
                                priority=req.priority,
                                acceptance_criteria=f"Meets clarified requirement: {combined_answer[:240]}",
                                source="confirmed_scope",
                                due_label="Sprint 1",
                            )
                        )
            else:
                next_code = f"REQ-{len(project.requirements) + 1:03d}"
                new_req = Requirement(
                    project_id=project.id,
                    code=next_code,
                    title=f"Clarified: {question.category.replace('_', ' ').title()}",
                    description=combined_answer,
                    category="functional",
                    priority=question.priority,
                    status=new_req_status,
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
        cls._recalculate_project_state(db, project)
        cls._sync_project_brief(db, project, user)

        # Notify counterpart
        target_uid = project.assigned_team_id if user.id == project.owner_id else project.owner_id
        if target_uid and target_uid != user.id:
            db.add(
                Notification(
                    user_id=target_uid,
                    project_id=project.id,
                    title=f"Clarification Updated: {project.title}",
                    message=f"{user.full_name} updated a clarification item. Certainty is now {project.certainty_score}%.",
                    level="info",
                    link_path=f"/app/projects/{project.id}/analysis",
                )
            )

        db.commit()
        db.refresh(question)
        return question

    @classmethod
    def add_requirement(
        cls, db: Session, project: Project, user: User, payload: RequirementCreate
    ) -> Requirement:
        code = f"REQ-{len(project.requirements) + 1:03d}"
        source = "client_explicit" if user.role == "client" else "team_refined"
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
        cls._recalculate_project_state(db, project)
        cls._sync_project_brief(db, project, user)
        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="requirement_created",
            summary=f"Added {req.code} ({req.status}): {req.title}",
        )
        db.commit()
        db.refresh(req)
        return req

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
            req.status = payload.status
            if prev_status == "suggested" and payload.status in {"confirmed", "client_selected"}:
                req.source = "client_clarification" if user.role == "client" else "team_refined"
                req.rationale = f"Approved from system suggestion by {user.full_name}."
        if payload.rationale is not None:
            req.rationale = payload.rationale.strip()

        db.flush()
        db.refresh(project)
        cls._recalculate_project_state(db, project)
        cls._sync_project_brief(db, project, user)
        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="requirement_updated",
            summary=f"Updated {req.code} status ({prev_status} -> {req.status}): {req.title}",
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
        db.delete(req)
        db.flush()
        db.refresh(project)
        cls._recalculate_project_state(db, project)
        cls._sync_project_brief(db, project, user)
        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="requirement_deleted",
            summary=f"Removed requirement {title}",
        )
        db.commit()

    @classmethod
    def add_deliverable(
        cls, db: Session, project: Project, user: User, payload: DeliverableCreate
    ) -> Deliverable:
        deliv = Deliverable(
            project_id=project.id,
            title=payload.title.strip(),
            description=payload.description.strip(),
            phase=payload.phase.strip(),
            priority=payload.priority,
            acceptance_criteria=payload.acceptance_criteria.strip(),
            due_label=payload.due_label.strip(),
            source="confirmed_scope",
        )
        db.add(deliv)
        db.flush()
        db.refresh(project)
        cls._sync_project_brief(db, project, user)
        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="deliverable_created",
            summary=f"Added deliverable '{deliv.title}' ({deliv.phase}).",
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

        if payload.title is not None:
            deliv.title = payload.title.strip()
        if payload.description is not None:
            deliv.description = payload.description.strip()
        if payload.phase is not None:
            deliv.phase = payload.phase.strip()
        if payload.priority is not None:
            deliv.priority = payload.priority
        if payload.acceptance_criteria is not None:
            deliv.acceptance_criteria = payload.acceptance_criteria.strip()
        if payload.is_completed is not None:
            deliv.is_completed = payload.is_completed
        if payload.due_label is not None:
            deliv.due_label = payload.due_label.strip()

        db.flush()
        db.refresh(project)
        cls._sync_project_brief(db, project, user)
        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="deliverable_updated",
            summary=f"{'Completed' if deliv.is_completed else 'Updated'} deliverable '{deliv.title}'.",
        )
        db.commit()
        db.refresh(deliv)
        return deliv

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
            brief = ProjectBrief(project_id=project.id)
            db.add(brief)
            db.flush()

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
            if val is not None:
                setattr(brief, field_name, val)

        brief.version += 1
        brief.last_edited_by_id = user.id

        cls._log_activity(
            db,
            project_id=project.id,
            actor=user,
            action_type="brief_updated",
            summary=f"Edited Project Brief (v{brief.version}).",
        )
        db.commit()
        db.refresh(brief)
        return brief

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
    def build_dashboard(cls, db: Session, user: User, role_view: str | None = None) -> DashboardResponse:
        if role_view == "team" and user.role != "team":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Project Team dashboard is restricted to project-team accounts.",
            )

        projects = cls.list_accessible_projects(db, user)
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

        notifications = (
            db.query(Notification)
            .filter(Notification.user_id == user.id)
            .order_by(Notification.created_at.desc())
            .limit(12)
            .all()
        )
        unread_notifications = (
            db.query(Notification)
            .filter(Notification.user_id == user.id, Notification.is_read.is_(False))
            .count()
        )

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

        req_dicts = [{"status": r.status} for r in reqs]
        score = cls.pipeline.compute_certainty_score(req_dicts)
        pending_qs = sum(1 for q in questions if q.status == "pending")
        critical_issues = sum(
            1 for r in reqs if r.status in {"conflicting", "missing", "ambiguous"}
        )

        if not reqs:
            project.status = "draft"
        elif pending_qs > 0 or critical_issues > 0:
            project.status = "needs_clarification"
        elif score >= 85:
            project.status = "scoped"
        else:
            project.status = "in_review"

        project.certainty_score = score

    @classmethod
    def _sync_project_brief(cls, db: Session, project: Project, user: User) -> ProjectBrief:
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
        brief = project.brief
        if not brief:
            brief = ProjectBrief(project_id=project.id, version=1)
            db.add(brief)
        else:
            brief.version += 1

        for key, value in sections.items():
            setattr(brief, key, value)
        brief.last_edited_by_id = user.id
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
