from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.user import new_uuid, utcnow
from app.database import Base


class ExpertProfile(Base):
    """
    Administrator-managed directory of verified, consenting domain experts.
    Never fabricated; contact info is exposed only when is_verified=True and consent_to_list=True.
    """

    __tablename__ = "expert_profiles"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    phone_number: Mapped[str] = mapped_column(String(40), nullable=False)
    email: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    domain: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    specialization: Mapped[str] = mapped_column(String(180), nullable=False, default="")
    location: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    experience_years: Mapped[int] = mapped_column(Integer, nullable=False, default=3)
    availability: Mapped[str] = mapped_column(String(120), nullable=False, default="Weekdays")
    bio_note: Mapped[str] = mapped_column(Text, nullable=False, default="")
    is_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    consent_to_list: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_by_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    __table_args__ = (
        Index("ix_expert_profiles_verified_consent", "is_verified", "consent_to_list"),
    )


class DomainKnowledgeEntry(Base):
    """
    Dynamic database-backed FAQ & domain guidance entry so administrators can extend
    domains and Q&A pairs without rewriting assistant code.
    """

    __tablename__ = "domain_knowledge_entries"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    domain: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    topic: Mapped[str] = mapped_column(String(160), nullable=False)
    keywords: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    question_patterns: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    answer_summary: Mapped[str] = mapped_column(Text, nullable=False)
    example_text: Mapped[str] = mapped_column(Text, nullable=False, default="")
    recommended_roles: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_by_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )


class BudgetEstimationProfile(Base):
    """
    Administrator-configurable domain estimation parameters used by BudgetFeasibilityEngine.
    Canonical costs stored in USD equivalent and scaled to client currency transparently.
    """

    __tablename__ = "budget_estimation_profiles"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    domain: Mapped[str] = mapped_column(String(120), nullable=False, unique=True, index=True)
    base_setup_cost_usd: Mapped[float] = mapped_column(Float, nullable=False, default=1200.0)
    per_module_cost_usd: Mapped[float] = mapped_column(Float, nullable=False, default=340.0)
    per_role_cost_usd: Mapped[float] = mapped_column(Float, nullable=False, default=220.0)
    per_integration_cost_usd: Mapped[float] = mapped_column(Float, nullable=False, default=400.0)
    security_compliance_multiplier: Mapped[float] = mapped_column(Float, nullable=False, default=1.10)
    testing_overhead_pct: Mapped[float] = mapped_column(Float, nullable=False, default=0.15)
    deployment_buffer_pct: Mapped[float] = mapped_column(Float, nullable=False, default=0.10)
    multi_branch_multiplier: Mapped[float] = mapped_column(Float, nullable=False, default=1.15)
    rush_timeline_multiplier: Mapped[float] = mapped_column(Float, nullable=False, default=1.20)
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    updated_by_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )
