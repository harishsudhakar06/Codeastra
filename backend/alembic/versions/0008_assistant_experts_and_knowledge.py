"""Add expert_profiles and domain_knowledge_entries tables for Help Assistant.

Revision ID: 0008_assistant_experts
Revises: 0007_stage3_graph
Create Date: 2026-12-13 17:02:00
"""

from alembic import op
import sqlalchemy as sa

revision = "0008_assistant_experts"
down_revision = "0007_stage3_graph"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "expert_profiles",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("full_name", sa.String(length=120), nullable=False),
        sa.Column("phone_number", sa.String(length=40), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("domain", sa.String(length=120), nullable=False),
        sa.Column("specialization", sa.String(length=180), nullable=False, server_default=""),
        sa.Column("location", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("experience_years", sa.Integer(), nullable=False, server_default="3"),
        sa.Column("availability", sa.String(length=120), nullable=False, server_default="Weekdays"),
        sa.Column("bio_note", sa.Text(), nullable=False, server_default=""),
        sa.Column("is_verified", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("consent_to_list", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_by_id", sa.String(length=36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_expert_profiles_domain", "expert_profiles", ["domain"])
    op.create_index(
        "ix_expert_profiles_verified_consent",
        "expert_profiles",
        ["is_verified", "consent_to_list"],
    )

    op.create_table(
        "domain_knowledge_entries",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("domain", sa.String(length=120), nullable=False),
        sa.Column("topic", sa.String(length=160), nullable=False),
        sa.Column("keywords", sa.JSON(), nullable=False),
        sa.Column("question_patterns", sa.JSON(), nullable=False),
        sa.Column("answer_summary", sa.Text(), nullable=False),
        sa.Column("example_text", sa.Text(), nullable=False, server_default=""),
        sa.Column("recommended_roles", sa.JSON(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_by_id", sa.String(length=36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_domain_knowledge_entries_domain", "domain_knowledge_entries", ["domain"])


def downgrade() -> None:
    op.drop_index("ix_domain_knowledge_entries_domain", table_name="domain_knowledge_entries")
    op.drop_table("domain_knowledge_entries")

    op.drop_index("ix_expert_profiles_verified_consent", table_name="expert_profiles")
    op.drop_index("ix_expert_profiles_domain", table_name="expert_profiles")
    op.drop_table("expert_profiles")
