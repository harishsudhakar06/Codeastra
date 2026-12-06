"""Add workflow stage tracking, deliverable confirmation/dependencies, and brief review metadata

Revision ID: 0002_workflow_and_deliverables
Revises: 0001_initial_schema
Create Date: 2026-12-05 21:43:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0002_workflow_and_deliverables"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "projects",
        sa.Column("workflow_stage", sa.Integer(), nullable=False, server_default="1"),
    )
    op.add_column(
        "projects",
        sa.Column(
            "deliverables_confirmed",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
    )
    op.add_column(
        "projects",
        sa.Column(
            "brief_reviewed",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
    )
    op.add_column(
        "projects",
        sa.Column("last_brief_saved_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.add_column(
        "deliverables",
        sa.Column("dependencies", sa.Text(), nullable=False, server_default=""),
    )
    op.add_column(
        "deliverables",
        sa.Column(
            "is_confirmed",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
    )

    op.add_column(
        "project_briefs",
        sa.Column("reviewed_sections", sa.JSON(), nullable=False, server_default="[]"),
    )


def downgrade() -> None:
    op.drop_column("project_briefs", "reviewed_sections")
    op.drop_column("deliverables", "is_confirmed")
    op.drop_column("deliverables", "dependencies")
    op.drop_column("projects", "last_brief_saved_at")
    op.drop_column("projects", "brief_reviewed")
    op.drop_column("projects", "deliverables_confirmed")
    op.drop_column("projects", "workflow_stage")
