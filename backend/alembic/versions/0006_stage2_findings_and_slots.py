"""Stage 2: Add findings table, slot_name on clarifications, and slot_answers on projects.

Revision ID: 0006_stage2_findings_slots
Revises: 0005_stage1_roles_safety
Create Date: 2026-12-11
"""

from alembic import op
import sqlalchemy as sa

revision = "0006_stage2_findings_slots"
down_revision = "0005_stage1_roles_safety"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "projects",
        sa.Column("slot_answers", sa.JSON(), nullable=False, server_default="{}"),
    )
    op.add_column(
        "clarification_questions",
        sa.Column("slot_name", sa.String(length=80), nullable=False, server_default=""),
    )
    op.create_index(
        "ix_clarifications_project_slot",
        "clarification_questions",
        ["project_id", "slot_name"],
        unique=False,
    )

    op.create_table(
        "findings",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("project_id", sa.String(length=36), nullable=False),
        sa.Column("requirement_id", sa.String(length=36), nullable=True),
        sa.Column("request_id", sa.String(length=36), nullable=True),
        sa.Column("finding_key", sa.String(length=140), nullable=False),
        sa.Column("classification", sa.String(length=40), nullable=False, server_default="confirmed"),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("source_quote", sa.Text(), nullable=False, server_default=""),
        sa.Column("reason", sa.Text(), nullable=False, server_default=""),
        sa.Column("severity", sa.String(length=20), nullable=False, server_default="medium"),
        sa.Column("confidence_band", sa.String(length=16), nullable=False, server_default="Medium"),
        sa.Column("review_status", sa.String(length=24), nullable=False, server_default="pending"),
        sa.Column("slot_name", sa.String(length=80), nullable=False, server_default=""),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["requirement_id"], ["requirements.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["request_id"], ["project_requests.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_findings_project_id", "findings", ["project_id"], unique=False)
    op.create_index("ix_findings_project_status", "findings", ["project_id", "review_status"], unique=False)
    op.create_index("ix_findings_project_key", "findings", ["project_id", "finding_key"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_findings_project_key", table_name="findings")
    op.drop_index("ix_findings_project_status", table_name="findings")
    op.drop_index("ix_findings_project_id", table_name="findings")
    op.drop_table("findings")
    op.drop_index("ix_clarifications_project_slot", table_name="clarification_questions")
    op.drop_column("clarification_questions", "slot_name")
    op.drop_column("projects", "slot_answers")
