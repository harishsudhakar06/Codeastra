from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.user import new_uuid, utcnow


class Project(Base):
    __tablename__ = "projects"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    client_name: Mapped[str] = mapped_column(String(150), nullable=False, default="")
    domain: Mapped[str] = mapped_column(String(120), nullable=False, default="General Software")
    summary: Mapped[str] = mapped_column(Text, nullable=False, default="")
    status: Mapped[str] = mapped_column(
        String(40), nullable=False, default="draft"
    )  # draft | needs_clarification | in_review | scoped
    certainty_score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    workflow_stage: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    deliverables_confirmed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    brief_reviewed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    last_brief_saved_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    clarification_mode: Mapped[str] = mapped_column(String(24), nullable=False, default="guided")
    interaction_preferences: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    alternatives: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    prototype_concepts: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    detected_context: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    owner_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    assigned_team_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    next_req_seq: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    next_deliv_seq: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    slot_answers: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    delivery_status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="not_handed_over"
    )  # not_handed_over | in_progress | ready_for_review | completed | on_hold
    handed_over_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    closure_submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    closure_completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    closure_completed_by_name: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    closure_notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    __table_args__ = (
        Index("ix_projects_owner_deleted", "owner_id", "deleted_at"),
    )

    members: Mapped[list["ProjectMember"]] = relationship(
        back_populates="project", cascade="all, delete-orphan", order_by="ProjectMember.created_at.asc()"
    )
    invites: Mapped[list["Invite"]] = relationship(
        back_populates="project", cascade="all, delete-orphan", order_by="Invite.created_at.desc()"
    )

    requests: Mapped[list["ProjectRequest"]] = relationship(
        back_populates="project", cascade="all, delete-orphan", order_by="ProjectRequest.version.desc()"
    )
    requirements: Mapped[list["Requirement"]] = relationship(
        back_populates="project", cascade="all, delete-orphan", order_by="Requirement.created_at.asc()"
    )
    findings: Mapped[list["Finding"]] = relationship(
        back_populates="project", cascade="all, delete-orphan", order_by="Finding.created_at.asc()"
    )
    clarifications: Mapped[list["ClarificationQuestion"]] = relationship(
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="ClarificationQuestion.created_at.asc()",
    )
    deliverables: Mapped[list["Deliverable"]] = relationship(
        back_populates="project", cascade="all, delete-orphan", order_by="Deliverable.created_at.asc()"
    )
    brief: Mapped["ProjectBrief | None"] = relationship(
        back_populates="project", uselist=False, cascade="all, delete-orphan"
    )
    activities: Mapped[list["ActivityLog"]] = relationship(
        back_populates="project", cascade="all, delete-orphan", order_by="ActivityLog.created_at.desc()"
    )
    links: Mapped[list["RequirementLink"]] = relationship(
        back_populates="project", cascade="all, delete-orphan", order_by="RequirementLink.created_at.asc()"
    )
    requirement_versions: Mapped[list["RequirementVersion"]] = relationship(
        back_populates="project", cascade="all, delete-orphan", order_by="RequirementVersion.created_at.desc()"
    )
    impact_flags: Mapped[list["ImpactFlag"]] = relationship(
        back_populates="project", cascade="all, delete-orphan", order_by="ImpactFlag.created_at.desc()"
    )
    change_requests: Mapped[list["ChangeRequest"]] = relationship(
        back_populates="project", cascade="all, delete-orphan", order_by="ChangeRequest.created_at.desc()"
    )


class ProjectRequest(Base):
    __tablename__ = "project_requests"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    submitted_by_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    raw_text: Mapped[str] = mapped_column(Text, nullable=False)
    stakeholder_notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    target_timeline: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    budget_range: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    analysis_metadata: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    project: Mapped["Project"] = relationship(back_populates="requests")


class Requirement(Base):
    __tablename__ = "requirements"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    request_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("project_requests.id", ondelete="SET NULL"), nullable=True
    )
    code: Mapped[str] = mapped_column(String(24), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(
        String(40), nullable=False, default="functional"
    )  # functional | non_functional | security_compliance | integration | constraint | user_role
    priority: Mapped[str] = mapped_column(
        String(20), nullable=False, default="medium"
    )  # critical | high | medium | low
    status: Mapped[str] = mapped_column(
        String(30), nullable=False, default="unresolved"
    )  # confirmed | client_selected | missing | ambiguous | conflicting | unresolved | suggested
    source: Mapped[str] = mapped_column(
        String(40), nullable=False, default="client_explicit"
    )  # client_explicit | client_clarification | system_suggested | team_refined
    rationale: Mapped[str] = mapped_column(Text, nullable=False, default="")
    source_statement: Mapped[str] = mapped_column(Text, nullable=False, default="")
    source_location: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    source_start: Mapped[int] = mapped_column(Integer, nullable=False, default=-1)
    source_end: Mapped[int] = mapped_column(Integer, nullable=False, default=-1)
    stakeholder_role: Mapped[str] = mapped_column(String(100), nullable=False, default="")
    requirement_type: Mapped[str] = mapped_column(String(40), nullable=False, default="functional")
    provenance: Mapped[str] = mapped_column(String(30), nullable=False, default="extracted")
    approval_status: Mapped[str] = mapped_column(String(30), nullable=False, default="extracted")
    priority_rationale: Mapped[str] = mapped_column(Text, nullable=False, default="")
    dependencies: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    conflict_with_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    confidence: Mapped[float] = mapped_column(Float, nullable=False, default=0.75)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    __table_args__ = (
        Index("uq_requirements_project_code", "project_id", "code", unique=True),
        Index("ix_requirements_project_status", "project_id", "status"),
    )

    project: Mapped["Project"] = relationship(back_populates="requirements")


class ClarificationQuestion(Base):
    __tablename__ = "clarification_questions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    requirement_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("requirements.id", ondelete="SET NULL"), nullable=True
    )
    question_text: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(50), nullable=False, default="scope")
    priority: Mapped[str] = mapped_column(String(20), nullable=False, default="high")
    slot_name: Mapped[str] = mapped_column(String(80), nullable=False, default="")
    reason: Mapped[str] = mapped_column(Text, nullable=False, default="")
    options: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="pending"
    )  # pending | answered | dismissed
    answer_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    selected_option: Mapped[str | None] = mapped_column(String(255), nullable=True)
    answered_by_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    answered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    __table_args__ = (
        Index("ix_clarifications_project_status", "project_id", "status"),
        Index("ix_clarifications_project_slot", "project_id", "slot_name"),
    )

    project: Mapped["Project"] = relationship(back_populates="clarifications")


class Finding(Base):
    __tablename__ = "findings"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    requirement_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("requirements.id", ondelete="SET NULL"), nullable=True
    )
    request_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("project_requests.id", ondelete="SET NULL"), nullable=True
    )
    finding_key: Mapped[str] = mapped_column(String(140), nullable=False)
    classification: Mapped[str] = mapped_column(
        String(40), nullable=False, default="confirmed"
    )  # confirmed | ambiguous | missing | conflicting | duplicate | inferred | incomplete_spec
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    source_quote: Mapped[str] = mapped_column(Text, nullable=False, default="")
    reason: Mapped[str] = mapped_column(Text, nullable=False, default="")
    severity: Mapped[str] = mapped_column(String(20), nullable=False, default="medium")
    confidence_band: Mapped[str] = mapped_column(
        String(16), nullable=False, default="Medium"
    )  # High | Medium | Low
    review_status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="pending"
    )  # pending | accepted | rejected | edited
    slot_name: Mapped[str] = mapped_column(String(80), nullable=False, default="")
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    __table_args__ = (
        Index("ix_findings_project_status", "project_id", "review_status"),
        Index("ix_findings_project_key", "project_id", "finding_key"),
    )

    project: Mapped["Project"] = relationship(back_populates="findings")


class Deliverable(Base):
    __tablename__ = "deliverables"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    requirement_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("requirements.id", ondelete="SET NULL"), nullable=True
    )
    code: Mapped[str] = mapped_column(String(24), nullable=False, default="DEL-001")
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    phase: Mapped[str] = mapped_column(String(80), nullable=False, default="Core Implementation")
    priority: Mapped[str] = mapped_column(String(20), nullable=False, default="medium")
    priority_rationale: Mapped[str] = mapped_column(Text, nullable=False, default="")
    acceptance_criteria: Mapped[str] = mapped_column(Text, nullable=False, default="")
    dependencies: Mapped[str] = mapped_column(Text, nullable=False, default="")
    related_requirement_codes: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    is_completed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_confirmed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    approval_status: Mapped[str] = mapped_column(String(30), nullable=False, default="proposed")
    approval_history: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    estimated_effort: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    source: Mapped[str] = mapped_column(String(40), nullable=False, default="proposed_checklist")
    due_label: Mapped[str] = mapped_column(String(60), nullable=False, default="Unscheduled")
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    __table_args__ = (
        Index("uq_deliverables_project_code", "project_id", "code", unique=True),
        Index("ix_deliverables_project_approval", "project_id", "approval_status"),
    )

    project: Mapped["Project"] = relationship(back_populates="deliverables")


class ProjectBrief(Base):
    __tablename__ = "project_briefs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    executive_summary: Mapped[str] = mapped_column(Text, nullable=False, default="")
    project_context: Mapped[str] = mapped_column(Text, nullable=False, default="")
    confirmed_scope: Mapped[str] = mapped_column(Text, nullable=False, default="")
    open_questions_summary: Mapped[str] = mapped_column(Text, nullable=False, default="")
    risks_and_conflicts: Mapped[str] = mapped_column(Text, nullable=False, default="")
    deliverables_summary: Mapped[str] = mapped_column(Text, nullable=False, default="")
    timeline_and_budget: Mapped[str] = mapped_column(Text, nullable=False, default="")
    next_steps: Mapped[str] = mapped_column(Text, nullable=False, default="")
    reviewed_sections: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    manual_edited_sections: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    pending_sync_updates: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    autosaved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    approved_by_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    approved_by_name: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    approved_project_version: Mapped[int | None] = mapped_column(Integer, nullable=True)
    approved_scope_snapshot: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    last_edited_by_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    project: Mapped["Project"] = relationship(back_populates="brief")
    revisions: Mapped[list["ProjectBriefRevision"]] = relationship(
        back_populates="brief",
        cascade="all, delete-orphan",
        order_by="ProjectBriefRevision.version.desc()",
    )


class ProjectBriefRevision(Base):
    __tablename__ = "project_brief_revisions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    brief_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("project_briefs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    change_type: Mapped[str] = mapped_column(String(40), nullable=False, default="manual_save")
    change_summary: Mapped[str] = mapped_column(Text, nullable=False, default="")
    changed_by_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    changed_by_name: Mapped[str] = mapped_column(String(120), nullable=False, default="System")
    sections_snapshot: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    brief: Mapped["ProjectBrief"] = relationship(back_populates="revisions")


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    project_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=True
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    level: Mapped[str] = mapped_column(
        String(30), nullable=False, default="info"
    )  # info | warning | success | action_required
    link_path: Mapped[str] = mapped_column(String(255), nullable=False, default="/app/notifications")
    is_read: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ActivityLog(Base):
    __tablename__ = "activity_logs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    actor_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    actor_name: Mapped[str] = mapped_column(String(120), nullable=False, default="ClarityFlow Engine")
    action_type: Mapped[str] = mapped_column(String(60), nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    details: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    __table_args__ = (
        Index("ix_activity_logs_project_created", "project_id", "created_at"),
    )

    project: Mapped["Project"] = relationship(back_populates="activities")


class ProjectMember(Base):
    __tablename__ = "project_members"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    role: Mapped[str] = mapped_column(String(24), nullable=False, default="owner")  # owner | developer
    invited_by_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    __table_args__ = (
        Index("uq_project_members_project_user", "project_id", "user_id", unique=True),
    )

    project: Mapped["Project"] = relationship(back_populates="members")


class Invite(Base):
    __tablename__ = "invites"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    token_hash: Mapped[str] = mapped_column(String(128), unique=True, index=True, nullable=False)
    role: Mapped[str] = mapped_column(String(24), nullable=False, default="developer")
    invited_by_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    used_by_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    project: Mapped["Project"] = relationship(back_populates="invites")


class RequirementLink(Base):
    __tablename__ = "requirement_links"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    source_type: Mapped[str] = mapped_column(
        String(32), nullable=False, default="requirement"
    )  # requirement | decision | deliverable | brief_section
    source_id: Mapped[str] = mapped_column(String(80), nullable=False)
    source_label: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    target_type: Mapped[str] = mapped_column(
        String(32), nullable=False, default="requirement"
    )  # requirement | decision | deliverable | brief_section
    target_id: Mapped[str] = mapped_column(String(80), nullable=False)
    target_label: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    link_type: Mapped[str] = mapped_column(
        String(32), nullable=False, default="depends_on"
    )  # depends_on | requires | implements | informs | blocks
    origin: Mapped[str] = mapped_column(String(24), nullable=False, default="auto")  # auto | developer | owner
    status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="proposed"
    )  # proposed | confirmed | rejected
    reason: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_by_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    __table_args__ = (
        Index("ix_req_links_project_source", "project_id", "source_type", "source_id"),
        Index("ix_req_links_project_target", "project_id", "target_type", "target_id"),
        Index(
            "uq_req_links_edge",
            "project_id",
            "source_type",
            "source_id",
            "target_type",
            "target_id",
            "link_type",
            unique=True,
        ),
    )

    project: Mapped["Project"] = relationship(back_populates="links")


class RequirementVersion(Base):
    __tablename__ = "requirement_versions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    requirement_id: Mapped[str] = mapped_column(String(36), nullable=False, index=True)
    requirement_code: Mapped[str] = mapped_column(String(24), nullable=False, default="")
    version_number: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    action: Mapped[str] = mapped_column(
        String(30), nullable=False, default="updated"
    )  # created | updated | status_changed | deleted
    title: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="confirmed")
    priority: Mapped[str] = mapped_column(String(20), nullable=False, default="medium")
    changed_by_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    changed_by_name: Mapped[str] = mapped_column(String(120), nullable=False, default="System")
    change_summary: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    __table_args__ = (
        Index("ix_req_versions_proj_req", "project_id", "requirement_id", "version_number"),
    )

    project: Mapped["Project"] = relationship(back_populates="requirement_versions")


class ImpactFlag(Base):
    __tablename__ = "impact_flags"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    trigger_requirement_id: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)
    trigger_code: Mapped[str] = mapped_column(String(40), nullable=False, default="")
    target_type: Mapped[str] = mapped_column(String(32), nullable=False, default="requirement")
    target_id: Mapped[str] = mapped_column(String(80), nullable=False)
    target_label: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    severity_flag: Mapped[str] = mapped_column(
        String(32), nullable=False, default="possibly_affected"
    )  # review_needed | possibly_affected
    path_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    path_explanation: Mapped[str] = mapped_column(Text, nullable=False, default="")
    status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="open"
    )  # open | resolved | dismissed
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        Index("ix_impact_flags_proj_status", "project_id", "status"),
    )

    project: Mapped["Project"] = relationship(back_populates="impact_flags")


class ChangeRequest(Base):
    __tablename__ = "change_requests"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    baseline_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    change_type: Mapped[str] = mapped_column(
        String(24), nullable=False, default="add"
    )  # add | modify | remove
    target_requirement_code: Mapped[str] = mapped_column(String(24), nullable=False, default="")
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    justification: Mapped[str] = mapped_column(Text, nullable=False, default="")
    affected_requirement_codes: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    affected_deliverable_codes: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    proposed_acceptance_criteria: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    effort_impact_summary: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    budget_impact_summary: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    timeline_impact_summary: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="pending"
    )  # pending | approved | rejected
    requested_by_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    requested_by_name: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    reviewed_by_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_by_name: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    decision_notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    __table_args__ = (
        Index("ix_change_requests_proj_status", "project_id", "status"),
    )

    project: Mapped["Project"] = relationship(back_populates="change_requests")
