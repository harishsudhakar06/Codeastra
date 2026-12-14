"""Add project delivery completion and closure tracking columns.

Revision ID: 0012_project_delivery_completion
Revises: 0011_change_requests
Create Date: 2026-12-14 20:10:00
"""

from alembic import op
import sqlalchemy as sa

revision = "0012_project_delivery_completion"
down_revision = "0011_change_requests"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "projects",
        sa.Column("delivery_status", sa.String(length=32), nullable=False, server_default="not_handed_over"),
    )
    op.add_column(
        "projects",
        sa.Column("handed_over_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "projects",
        sa.Column("closure_submitted_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "projects",
        sa.Column("closure_completed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "projects",
        sa.Column("closure_completed_by_name", sa.String(length=120), nullable=False, server_default=""),
    )
    op.add_column(
        "projects",
        sa.Column("closure_notes", sa.Text(), nullable=False, server_default=""),
    )


def downgrade() -> None:
    op.drop_column("projects", "closure_notes")
    op.drop_column("projects", "closure_completed_by_name")
    op.drop_column("projects", "closure_completed_at")
    op.drop_column("projects", "closure_submitted_at")
    op.drop_column("projects", "handed_over_at")
    op.drop_column("projects", "delivery_status")
