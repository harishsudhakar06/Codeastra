"""Stage 3: Add requirement_links, requirement_versions, and impact_flags tables.

Revision ID: 0007_stage3_graph
Revises: 0006_stage2_findings_slots
Create Date: 2026-12-11 20:05:00
"""

from alembic import op
import sqlalchemy as sa

revision = "0007_stage3_graph"
down_revision = "0006_stage2_findings_slots"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "requirement_links",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("project_id", sa.String(length=36), nullable=False),
        sa.Column("source_type", sa.String(length=32), nullable=False, server_default="requirement"),
        sa.Column("source_id", sa.String(length=80), nullable=False),
        sa.Column("source_label", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("target_type", sa.String(length=32), nullable=False, server_default="requirement"),
        sa.Column("target_id", sa.String(length=80), nullable=False),
        sa.Column("target_label", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("link_type", sa.String(length=32), nullable=False, server_default="depends_on"),
        sa.Column("origin", sa.String(length=24), nullable=False, server_default="auto"),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="proposed"),
        sa.Column("reason", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_by_id", sa.String(length=36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_requirement_links_project_id", "requirement_links", ["project_id"])
    op.create_index("ix_req_links_project_source", "requirement_links", ["project_id", "source_type", "source_id"])
    op.create_index("ix_req_links_project_target", "requirement_links", ["project_id", "target_type", "target_id"])
    op.create_index(
        "uq_req_links_edge",
        "requirement_links",
        ["project_id", "source_type", "source_id", "target_type", "target_id", "link_type"],
        unique=True,
    )

    op.create_table(
        "requirement_versions",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("project_id", sa.String(length=36), nullable=False),
        sa.Column("requirement_id", sa.String(length=36), nullable=False),
        sa.Column("requirement_code", sa.String(length=24), nullable=False, server_default=""),
        sa.Column("version_number", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("action", sa.String(length=30), nullable=False, server_default="updated"),
        sa.Column("title", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("status", sa.String(length=30), nullable=False, server_default="confirmed"),
        sa.Column("priority", sa.String(length=20), nullable=False, server_default="medium"),
        sa.Column("changed_by_id", sa.String(length=36), nullable=True),
        sa.Column("changed_by_name", sa.String(length=120), nullable=False, server_default="System"),
        sa.Column("change_summary", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["changed_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_requirement_versions_project_id", "requirement_versions", ["project_id"])
    op.create_index("ix_requirement_versions_requirement_id", "requirement_versions", ["requirement_id"])
    op.create_index(
        "ix_req_versions_proj_req",
        "requirement_versions",
        ["project_id", "requirement_id", "version_number"],
    )

    op.create_table(
        "impact_flags",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("project_id", sa.String(length=36), nullable=False),
        sa.Column("trigger_requirement_id", sa.String(length=36), nullable=True),
        sa.Column("trigger_code", sa.String(length=40), nullable=False, server_default=""),
        sa.Column("target_type", sa.String(length=32), nullable=False, server_default="requirement"),
        sa.Column("target_id", sa.String(length=80), nullable=False),
        sa.Column("target_label", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("severity_flag", sa.String(length=32), nullable=False, server_default="possibly_affected"),
        sa.Column("path_json", sa.JSON(), nullable=False),
        sa.Column("path_explanation", sa.Text(), nullable=False, server_default=""),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="open"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_impact_flags_project_id", "impact_flags", ["project_id"])
    op.create_index("ix_impact_flags_trigger_req_id", "impact_flags", ["trigger_requirement_id"])
    op.create_index("ix_impact_flags_proj_status", "impact_flags", ["project_id", "status"])


def downgrade() -> None:
    op.drop_index("ix_impact_flags_proj_status", table_name="impact_flags")
    op.drop_index("ix_impact_flags_trigger_req_id", table_name="impact_flags")
    op.drop_index("ix_impact_flags_project_id", table_name="impact_flags")
    op.drop_table("impact_flags")

    op.drop_index("ix_req_versions_proj_req", table_name="requirement_versions")
    op.drop_index("ix_requirement_versions_requirement_id", table_name="requirement_versions")
    op.drop_index("ix_requirement_versions_project_id", table_name="requirement_versions")
    op.drop_table("requirement_versions")

    op.drop_index("uq_req_links_edge", table_name="requirement_links")
    op.drop_index("ix_req_links_project_target", table_name="requirement_links")
    op.drop_index("ix_req_links_project_source", table_name="requirement_links")
    op.drop_index("ix_requirement_links_project_id", table_name="requirement_links")
    op.drop_table("requirement_links")
