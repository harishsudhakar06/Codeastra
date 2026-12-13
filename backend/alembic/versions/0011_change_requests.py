"""Add change_requests table for scope freeze and controlled post-approval changes.

Revision ID: 0011_change_requests
Revises: 0010_brief_scope_approval
Create Date: 2026-12-13 19:22:00
"""

from alembic import op
import sqlalchemy as sa

revision = "0011_change_requests"
down_revision = "0010_brief_scope_approval"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "change_requests",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "project_id",
            sa.String(length=36),
            sa.ForeignKey("projects.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("baseline_version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("change_type", sa.String(length=24), nullable=False, server_default="add"),
        sa.Column("target_requirement_code", sa.String(length=24), nullable=False, server_default=""),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("justification", sa.Text(), nullable=False, server_default=""),
        sa.Column("affected_requirement_codes", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("affected_deliverable_codes", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("proposed_acceptance_criteria", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("effort_impact_summary", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("budget_impact_summary", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("timeline_impact_summary", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="pending"),
        sa.Column(
            "requested_by_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("requested_by_name", sa.String(length=120), nullable=False, server_default=""),
        sa.Column(
            "reviewed_by_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("reviewed_by_name", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("decision_notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_change_requests_project_id", "change_requests", ["project_id"])
    op.create_index("ix_change_requests_proj_status", "change_requests", ["project_id", "status"])


def downgrade() -> None:
    op.drop_index("ix_change_requests_proj_status", table_name="change_requests")
    op.drop_index("ix_change_requests_project_id", table_name="change_requests")
    op.drop_table("change_requests")
