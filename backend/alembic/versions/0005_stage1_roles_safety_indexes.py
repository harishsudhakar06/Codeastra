"""Stage 1: Add project_members, invites, soft delete/optimistic version/code sequences, renumber duplicate codes, and add indexes.

Revision ID: 0005_stage1_roles_safety
Revises: 0004_round2_adaptive
Create Date: 2026-12-11
"""

from collections import defaultdict
import re
import uuid

from alembic import op
import sqlalchemy as sa

revision = "0005_stage1_roles_safety"
down_revision = "0004_round2_adaptive"
branch_labels = None
depends_on = None


def _parse_code_num(code: str, prefix: str) -> int:
    m = re.match(rf"^{re.escape(prefix)}-(\d+)$", (code or "").strip(), flags=re.IGNORECASE)
    return int(m.group(1)) if m else 0


def _deduplicate_codes(
    conn,
    table_name: str,
    prefix: str,
    seq_col: str,
) -> None:
    rows = conn.execute(
        sa.text(
            f"SELECT id, project_id, code FROM {table_name} ORDER BY project_id ASC, created_at ASC, id ASC"
        )
    ).fetchall()

    by_project: dict[str, list[tuple[str, str]]] = defaultdict(list)
    for row_id, project_id, code in rows:
        by_project[project_id].append((row_id, code or ""))

    for project_id, items in by_project.items():
        max_num = max((_parse_code_num(code, prefix) for _, code in items), default=0)
        next_num = max_num + 1
        seen: set[str] = set()

        for row_id, raw_code in items:
            code = raw_code.strip()
            needs_renumber = not code or code.upper() in seen
            if not needs_renumber:
                seen.add(code.upper())
                parsed = _parse_code_num(code, prefix)
                if parsed >= next_num:
                    next_num = parsed + 1
                continue

            candidate = f"{prefix}-{next_num:03d}"
            while candidate.upper() in seen:
                next_num += 1
                candidate = f"{prefix}-{next_num:03d}"
            seen.add(candidate.upper())
            next_num += 1
            conn.execute(
                sa.text(f"UPDATE {table_name} SET code = :code WHERE id = :id"),
                {"code": candidate, "id": row_id},
            )

        conn.execute(
            sa.text(f"UPDATE projects SET {seq_col} = :seq WHERE id = :pid"),
            {"seq": next_num, "pid": project_id},
        )


def upgrade() -> None:
    # 1. Membership and invites tables (server-enforced per-project roles)
    op.create_table(
        "project_members",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("project_id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("role", sa.String(length=24), nullable=False, server_default="owner"),
        sa.Column("invited_by_id", sa.String(length=36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["invited_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_project_members_project_id", "project_members", ["project_id"])
    op.create_index("ix_project_members_user_id", "project_members", ["user_id"])
    op.create_index(
        "uq_project_members_project_user",
        "project_members",
        ["project_id", "user_id"],
        unique=True,
    )

    op.create_table(
        "invites",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("project_id", sa.String(length=36), nullable=False),
        sa.Column("token_hash", sa.String(length=128), nullable=False),
        sa.Column("role", sa.String(length=24), nullable=False, server_default="developer"),
        sa.Column("invited_by_id", sa.String(length=36), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("used_by_id", sa.String(length=36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["invited_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["used_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_invites_project_id", "invites", ["project_id"])
    op.create_index("ix_invites_token_hash", "invites", ["token_hash"], unique=True)

    # 2. Versioning, soft delete, and atomic code sequence counters
    op.add_column("projects", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("projects", sa.Column("version", sa.Integer(), nullable=False, server_default="1"))
    op.add_column("projects", sa.Column("next_req_seq", sa.Integer(), nullable=False, server_default="1"))
    op.add_column("projects", sa.Column("next_deliv_seq", sa.Integer(), nullable=False, server_default="1"))

    op.add_column("requirements", sa.Column("version", sa.Integer(), nullable=False, server_default="1"))
    op.add_column("deliverables", sa.Column("version", sa.Integer(), nullable=False, server_default="1"))

    conn = op.get_bind()

    # 3. Backfill project_members strictly for project owners (legacy team users receive NO global membership)
    projects_rows = conn.execute(sa.text("SELECT id, owner_id, created_at FROM projects")).fetchall()
    for pid, owner_id, created_at in projects_rows:
        exists = conn.execute(
            sa.text("SELECT 1 FROM project_members WHERE project_id = :pid AND user_id = :uid"),
            {"pid": pid, "uid": owner_id},
        ).first()
        if not exists:
            conn.execute(
                sa.text(
                    "INSERT INTO project_members (id, project_id, user_id, role, invited_by_id, created_at) "
                    "VALUES (:id, :pid, :uid, 'owner', :uid, :created_at)"
                ),
                {"id": str(uuid.uuid4()), "pid": pid, "uid": owner_id, "created_at": created_at},
            )

    # 4. Safely renumber any pre-existing duplicate codes BEFORE creating unique constraints
    _deduplicate_codes(conn, "requirements", "REQ", "next_req_seq")
    _deduplicate_codes(conn, "deliverables", "DEL", "next_deliv_seq")

    # 5. Unique constraints (via unique indexes for Postgres + SQLite compatibility) and query indexes
    op.create_index("uq_requirements_project_code", "requirements", ["project_id", "code"], unique=True)
    op.create_index("uq_deliverables_project_code", "deliverables", ["project_id", "code"], unique=True)
    op.create_index("ix_projects_owner_deleted", "projects", ["owner_id", "deleted_at"])
    op.create_index("ix_requirements_project_status", "requirements", ["project_id", "status"])
    op.create_index("ix_clarifications_project_status", "clarification_questions", ["project_id", "status"])
    op.create_index("ix_deliverables_project_approval", "deliverables", ["project_id", "approval_status"])
    op.create_index("ix_activity_logs_project_created", "activity_logs", ["project_id", "created_at"])


def downgrade() -> None:
    op.drop_index("ix_activity_logs_project_created", table_name="activity_logs")
    op.drop_index("ix_deliverables_project_approval", table_name="deliverables")
    op.drop_index("ix_clarifications_project_status", table_name="clarification_questions")
    op.drop_index("ix_requirements_project_status", table_name="requirements")
    op.drop_index("ix_projects_owner_deleted", table_name="projects")
    op.drop_index("uq_deliverables_project_code", table_name="deliverables")
    op.drop_index("uq_requirements_project_code", table_name="requirements")

    op.drop_column("deliverables", "version")
    op.drop_column("requirements", "version")
    op.drop_column("projects", "next_deliv_seq")
    op.drop_column("projects", "next_req_seq")
    op.drop_column("projects", "version")
    op.drop_column("projects", "deleted_at")

    op.drop_index("ix_invites_token_hash", table_name="invites")
    op.drop_index("ix_invites_project_id", table_name="invites")
    op.drop_table("invites")

    op.drop_index("uq_project_members_project_user", table_name="project_members")
    op.drop_index("ix_project_members_user_id", table_name="project_members")
    op.drop_index("ix_project_members_project_id", table_name="project_members")
    op.drop_table("project_members")
