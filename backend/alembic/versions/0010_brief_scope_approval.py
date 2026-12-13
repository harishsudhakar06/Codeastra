"""Add scope approval tracking columns to project_briefs.

Revision ID: 0010_brief_scope_approval
Revises: 0009_budget_estimation_profiles
Create Date: 2026-12-13 18:35:00
"""

from alembic import op
import sqlalchemy as sa

revision = "0010_brief_scope_approval"
down_revision = "0009_budget_estimation_profiles"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    op.add_column(
        "project_briefs",
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "project_briefs",
        sa.Column("approved_by_id", sa.String(length=36), nullable=True),
    )
    op.add_column(
        "project_briefs",
        sa.Column("approved_by_name", sa.String(length=120), nullable=False, server_default=""),
    )
    op.add_column(
        "project_briefs",
        sa.Column("approved_project_version", sa.Integer(), nullable=True),
    )
    op.add_column(
        "project_briefs",
        sa.Column("approved_scope_snapshot", sa.JSON(), nullable=False, server_default="{}"),
    )
    if bind.dialect.name != "sqlite":
        op.create_foreign_key(
            "fk_project_briefs_approved_by",
            "project_briefs",
            "users",
            ["approved_by_id"],
            ["id"],
            ondelete="SET NULL",
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name != "sqlite":
        op.drop_constraint("fk_project_briefs_approved_by", "project_briefs", type_="foreignkey")
    op.drop_column("project_briefs", "approved_scope_snapshot")
    op.drop_column("project_briefs", "approved_project_version")
    op.drop_column("project_briefs", "approved_by_name")
    op.drop_column("project_briefs", "approved_by_id")
    op.drop_column("project_briefs", "approved_at")
