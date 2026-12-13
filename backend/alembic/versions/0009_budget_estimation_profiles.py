"""Add budget_estimation_profiles table for configurable budget feasibility rules.

Revision ID: 0009_budget_estimation_profiles
Revises: 0008_assistant_experts
Create Date: 2026-12-13 17:40:00
"""

from alembic import op
import sqlalchemy as sa

revision = "0009_budget_estimation_profiles"
down_revision = "0008_assistant_experts"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "budget_estimation_profiles",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("domain", sa.String(length=120), nullable=False),
        sa.Column("base_setup_cost_usd", sa.Float(), nullable=False, server_default="1200"),
        sa.Column("per_module_cost_usd", sa.Float(), nullable=False, server_default="340"),
        sa.Column("per_role_cost_usd", sa.Float(), nullable=False, server_default="220"),
        sa.Column("per_integration_cost_usd", sa.Float(), nullable=False, server_default="400"),
        sa.Column("security_compliance_multiplier", sa.Float(), nullable=False, server_default="1.1"),
        sa.Column("testing_overhead_pct", sa.Float(), nullable=False, server_default="0.15"),
        sa.Column("deployment_buffer_pct", sa.Float(), nullable=False, server_default="0.1"),
        sa.Column("multi_branch_multiplier", sa.Float(), nullable=False, server_default="1.15"),
        sa.Column("rush_timeline_multiplier", sa.Float(), nullable=False, server_default="1.2"),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("updated_by_id", sa.String(length=36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["updated_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("domain"),
    )
    op.create_index("ix_budget_estimation_profiles_domain", "budget_estimation_profiles", ["domain"])


def downgrade() -> None:
    op.drop_index("ix_budget_estimation_profiles_domain", table_name="budget_estimation_profiles")
    op.drop_table("budget_estimation_profiles")
