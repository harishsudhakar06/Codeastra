"""Add Round 2 adaptive clarification mode, alternatives, prototype concepts, and exact source offsets.

Revision ID: 0004_round2_adaptive
Revises: 0003_intelligence_audit
Create Date: 2026-12-07
"""

from alembic import op
import sqlalchemy as sa

revision = "0004_round2_adaptive"
down_revision = "0003_intelligence_audit"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "projects",
        sa.Column("clarification_mode", sa.String(length=24), nullable=False, server_default="guided"),
    )
    op.add_column(
        "projects",
        sa.Column("interaction_preferences", sa.JSON(), nullable=False, server_default="{}"),
    )
    op.add_column(
        "projects",
        sa.Column("alternatives", sa.JSON(), nullable=False, server_default="[]"),
    )
    op.add_column(
        "projects",
        sa.Column("prototype_concepts", sa.JSON(), nullable=False, server_default="[]"),
    )
    op.add_column(
        "requirements",
        sa.Column("source_start", sa.Integer(), nullable=False, server_default="-1"),
    )
    op.add_column(
        "requirements",
        sa.Column("source_end", sa.Integer(), nullable=False, server_default="-1"),
    )


def downgrade() -> None:
    op.drop_column("requirements", "source_end")
    op.drop_column("requirements", "source_start")
    op.drop_column("projects", "prototype_concepts")
    op.drop_column("projects", "alternatives")
    op.drop_column("projects", "interaction_preferences")
    op.drop_column("projects", "clarification_mode")
