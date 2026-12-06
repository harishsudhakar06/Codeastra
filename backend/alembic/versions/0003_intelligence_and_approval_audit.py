"""Add requirement provenance/type fields, deliverable approval audit history, and brief revision tracking

Revision ID: 0003_intelligence_and_approval_audit
Revises: 0002_workflow_and_deliverables
Create Date: 2026-12-06 08:06:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0003_intelligence_audit"
down_revision: Union[str, None] = "0002_workflow_and_deliverables"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Requirements metadata & traceability
    op.add_column(
        "requirements",
        sa.Column("source_statement", sa.Text(), nullable=False, server_default=""),
    )
    op.add_column(
        "requirements",
        sa.Column("source_location", sa.String(length=120), nullable=False, server_default=""),
    )
    op.add_column(
        "requirements",
        sa.Column("stakeholder_role", sa.String(length=100), nullable=False, server_default=""),
    )
    op.add_column(
        "requirements",
        sa.Column(
            "requirement_type",
            sa.String(length=40),
            nullable=False,
            server_default="functional",
        ),
    )
    op.add_column(
        "requirements",
        sa.Column(
            "provenance",
            sa.String(length=30),
            nullable=False,
            server_default="extracted",
        ),
    )
    op.add_column(
        "requirements",
        sa.Column(
            "approval_status",
            sa.String(length=30),
            nullable=False,
            server_default="extracted",
        ),
    )
    op.add_column(
        "requirements",
        sa.Column("priority_rationale", sa.Text(), nullable=False, server_default=""),
    )
    op.add_column(
        "requirements",
        sa.Column("dependencies", sa.JSON(), nullable=False, server_default="[]"),
    )

    # Deliverables code, linked REQ IDs, effort, approval status & history
    op.add_column(
        "deliverables",
        sa.Column("code", sa.String(length=24), nullable=False, server_default="DEL-001"),
    )
    op.add_column(
        "deliverables",
        sa.Column("priority_rationale", sa.Text(), nullable=False, server_default=""),
    )
    op.add_column(
        "deliverables",
        sa.Column(
            "related_requirement_codes",
            sa.JSON(),
            nullable=False,
            server_default="[]",
        ),
    )
    op.add_column(
        "deliverables",
        sa.Column(
            "approval_status",
            sa.String(length=30),
            nullable=False,
            server_default="proposed",
        ),
    )
    op.add_column(
        "deliverables",
        sa.Column("approval_history", sa.JSON(), nullable=False, server_default="[]"),
    )
    op.add_column(
        "deliverables",
        sa.Column("estimated_effort", sa.String(length=120), nullable=False, server_default=""),
    )

    # Preserve existing confirmed deliverables cleanly without auto-approving proposed ones
    op.execute(
        "UPDATE deliverables SET approval_status = 'approved' WHERE is_confirmed = true"
    )
    op.execute(
        "UPDATE deliverables SET approval_status = 'proposed' WHERE is_confirmed = false"
    )

    # Brief manual-edit protection & pending sync tracking
    op.add_column(
        "project_briefs",
        sa.Column("manual_edited_sections", sa.JSON(), nullable=False, server_default="[]"),
    )
    op.add_column(
        "project_briefs",
        sa.Column("pending_sync_updates", sa.JSON(), nullable=False, server_default="{}"),
    )
    op.add_column(
        "project_briefs",
        sa.Column("autosaved_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "project_brief_revisions",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("brief_id", sa.String(length=36), nullable=False),
        sa.Column("project_id", sa.String(length=36), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("change_type", sa.String(length=40), nullable=False),
        sa.Column("change_summary", sa.Text(), nullable=False),
        sa.Column("changed_by_id", sa.String(length=36), nullable=True),
        sa.Column("changed_by_name", sa.String(length=120), nullable=False),
        sa.Column("sections_snapshot", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["brief_id"], ["project_briefs.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["changed_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_project_brief_revisions_brief_id"),
        "project_brief_revisions",
        ["brief_id"],
    )
    op.create_index(
        op.f("ix_project_brief_revisions_project_id"),
        "project_brief_revisions",
        ["project_id"],
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_project_brief_revisions_project_id"), table_name="project_brief_revisions")
    op.drop_index(op.f("ix_project_brief_revisions_brief_id"), table_name="project_brief_revisions")
    op.drop_table("project_brief_revisions")

    op.drop_column("project_briefs", "autosaved_at")
    op.drop_column("project_briefs", "pending_sync_updates")
    op.drop_column("project_briefs", "manual_edited_sections")

    op.drop_column("deliverables", "estimated_effort")
    op.drop_column("deliverables", "approval_history")
    op.drop_column("deliverables", "approval_status")
    op.drop_column("deliverables", "related_requirement_codes")
    op.drop_column("deliverables", "priority_rationale")
    op.drop_column("deliverables", "code")

    op.drop_column("requirements", "dependencies")
    op.drop_column("requirements", "priority_rationale")
    op.drop_column("requirements", "approval_status")
    op.drop_column("requirements", "provenance")
    op.drop_column("requirements", "requirement_type")
    op.drop_column("requirements", "stakeholder_role")
    op.drop_column("requirements", "source_location")
    op.drop_column("requirements", "source_statement")
