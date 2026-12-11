from __future__ import annotations

from collections import deque
from typing import Iterable

from sqlalchemy.orm import Session

from app.core.security import utcnow
from app.models.project import (
    ClarificationQuestion,
    Deliverable,
    ImpactFlag,
    Notification,
    Project,
    ProjectBrief,
    Requirement,
    RequirementLink,
    RequirementVersion,
)
from app.models.user import User

NodeKey = tuple[str, str]

REVERSE_IMPACT_LINK_TYPES = {"depends_on", "requires"}


class DependencyGraphService:
    """Directed dependency graph with DFS cycle rejection and path-explained impact traversal.

    Canonical impact-flow edge direction:
    - ``depends_on`` / ``requires``: ``source`` depends on ``target``, so changing ``target`` impacts ``source`` (``target -> source``).
    - ``implements`` / ``informs`` / ``blocks``: ``source`` feeds/drives ``target``, so changing ``source`` impacts ``target`` (``source -> target``).
    """

    @staticmethod
    def canonical_impact_edge(
        source_type: str,
        source_id: str,
        target_type: str,
        target_id: str,
        link_type: str,
    ) -> tuple[NodeKey, NodeKey]:
        src = (source_type, source_id)
        tgt = (target_type, target_id)
        if link_type in REVERSE_IMPACT_LINK_TYPES:
            return tgt, src
        return src, tgt

    @staticmethod
    def build_label_lookup(project: Project) -> dict[NodeKey, str]:
        lookup: dict[NodeKey, str] = {
            ("brief_section", "executive_summary"): "Brief: Executive Summary",
            ("brief_section", "project_context"): "Brief: Project Context & Objectives",
            ("brief_section", "confirmed_scope"): "Brief: Confirmed Scope",
            ("brief_section", "open_questions_summary"): "Brief: Open Clarification Questions",
            ("brief_section", "risks_and_conflicts"): "Brief: Risks & Conflicts",
            ("brief_section", "deliverables_summary"): "Brief: Deliverables & Acceptance Criteria",
            ("brief_section", "timeline_and_budget"): "Brief: Timeline & Budget",
            ("brief_section", "next_steps"): "Brief: Recommended Next Steps",
        }
        for req in getattr(project, "requirements", []) or []:
            lookup[("requirement", req.id)] = f"{req.code}: {req.title}"
        for deliv in getattr(project, "deliverables", []) or []:
            lookup[("deliverable", deliv.id)] = f"{deliv.code}: {deliv.title}"
        for q in getattr(project, "clarifications", []) or []:
            slot = f"[{q.slot_name}] " if getattr(q, "slot_name", "") else ""
            lookup[("decision", q.id)] = f"{slot}{q.question_text[:80]}"
        for slot_name in (getattr(project, "slot_answers", None) or {}).keys():
            lookup[("decision", slot_name)] = f"Decision Slot: {slot_name}"
        return lookup

    @classmethod
    def detect_cycle(
        cls,
        links: Iterable[RequirementLink],
        source_type: str,
        source_id: str,
        target_type: str,
        target_id: str,
        link_type: str,
        label_lookup: dict[NodeKey, str] | None = None,
    ) -> list[str] | None:
        """Return a human-readable cycle path if adding this link creates a cycle, else None."""
        u_new, v_new = cls.canonical_impact_edge(
            source_type, source_id, target_type, target_id, link_type
        )
        labels = label_lookup or {}

        def _fmt(node: NodeKey) -> str:
            return labels.get(node, f"{node[0]}:{node[1]}")

        if u_new == v_new:
            lbl = _fmt(u_new)
            return [lbl, lbl]

        adj: dict[NodeKey, list[NodeKey]] = {}
        for link in links:
            if link.status == "rejected":
                continue
            u, v = cls.canonical_impact_edge(
                link.source_type,
                link.source_id,
                link.target_type,
                link.target_id,
                link.link_type,
            )
            adj.setdefault(u, []).append(v)

        # Adding u_new -> v_new forms a cycle iff u_new is reachable from v_new via DFS.
        visited: set[NodeKey] = set()

        def _dfs(curr: NodeKey, path: list[NodeKey]) -> list[NodeKey] | None:
            if curr == u_new:
                return path
            visited.add(curr)
            for nxt in adj.get(curr, []):
                if nxt not in visited:
                    found = _dfs(nxt, path + [nxt])
                    if found:
                        return found
            return None

        loop_nodes = _dfs(v_new, [v_new])
        if loop_nodes:
            full_cycle = [u_new] + loop_nodes
            return [_fmt(node) for node in full_cycle]
        return None

    @classmethod
    def traverse_downstream_impact(
        cls,
        links: Iterable[RequirementLink],
        root_type: str,
        root_id: str,
        label_lookup: dict[NodeKey, str] | None = None,
        max_depth: int = 4,
    ) -> list[dict]:
        """Breadth-first traversal across explicit non-rejected dependency edges only."""
        labels = label_lookup or {}
        root_node: NodeKey = (root_type, root_id)

        adj: dict[NodeKey, list[RequirementLink]] = {}
        for link in links:
            if link.status == "rejected":
                continue
            u, _v = cls.canonical_impact_edge(
                link.source_type,
                link.source_id,
                link.target_type,
                link.target_id,
                link.link_type,
            )
            adj.setdefault(u, []).append(link)

        visited_depths: dict[NodeKey, int] = {root_node: 0}
        queue: deque[tuple[NodeKey, int, list[dict], bool]] = deque(
            [(root_node, 0, [], True)]
        )
        impacts: list[dict] = []

        while queue:
            curr, depth, path_steps, all_confirmed = queue.popleft()
            if depth >= max_depth:
                continue
            for link in adj.get(curr, []):
                _u, nxt = cls.canonical_impact_edge(
                    link.source_type,
                    link.source_id,
                    link.target_type,
                    link.target_id,
                    link.link_type,
                )
                if nxt == root_node:
                    continue
                next_depth = depth + 1
                if nxt in visited_depths and visited_depths[nxt] <= next_depth:
                    continue
                visited_depths[nxt] = next_depth
                edge_confirmed = link.status == "confirmed"
                next_all_confirmed = all_confirmed and edge_confirmed

                nxt_label = (
                    labels.get(nxt)
                    or (link.source_label if nxt == (link.source_type, link.source_id) else link.target_label)
                    or f"{nxt[0]}:{nxt[1]}"
                )
                step = {
                    "from_type": curr[0],
                    "from_id": curr[1],
                    "from_label": labels.get(curr, f"{curr[0]}:{curr[1]}"),
                    "to_type": nxt[0],
                    "to_id": nxt[1],
                    "to_label": nxt_label,
                    "link_id": link.id,
                    "link_type": link.link_type,
                    "link_status": link.status,
                    "reason": link.reason,
                }
                next_path = path_steps + [step]
                path_explanation = " -> ".join(
                    [f"{s['from_label']} [{s['link_type']}, {s['link_status']}]" for s in next_path]
                    + [nxt_label]
                )
                if next_path[-1].get("reason"):
                    path_explanation = f"{path_explanation} ({next_path[-1]['reason']})"

                impacts.append(
                    {
                        "target_type": nxt[0],
                        "target_id": nxt[1],
                        "target_label": nxt_label,
                        "severity_flag": "review_needed" if next_all_confirmed else "possibly_affected",
                        "depth": next_depth,
                        "path_json": next_path,
                        "path_explanation": path_explanation,
                    }
                )
                queue.append((nxt, next_depth, next_path, next_all_confirmed))

        return impacts

    @classmethod
    def sync_structural_links(cls, db: Session, project: Project, actor: User | None = None) -> int:
        """Create/refresh explicit structural dependency links without using shared words alone."""
        existing_links = (
            db.query(RequirementLink)
            .filter(RequirementLink.project_id == project.id)
            .all()
        )
        by_edge: dict[tuple[str, str, str, str, str], RequirementLink] = {
            (l.source_type, l.source_id, l.target_type, l.target_id, l.link_type): l
            for l in existing_links
        }
        labels = cls.build_label_lookup(project)
        reqs_by_id = {r.id: r for r in (project.requirements or [])}
        reqs_by_code = {r.code: r for r in (project.requirements or [])}

        candidate_edges: list[tuple[str, str, str, str, str, str]] = []

        # 1. Explicit requirement relationships emitted by the intelligence pipeline
        relationships = (project.detected_context or {}).get("relationships") or []
        for rel in relationships:
            if not isinstance(rel, dict):
                continue
            r_type = rel.get("relationship_type", "")
            if r_type not in {"dependency", "missing_prerequisite", "operational_conflict", "direct_contradiction"}:
                continue
            src_id = rel.get("source_id") or (reqs_by_code.get(rel.get("source_code", "")) and reqs_by_code[rel["source_code"]].id)
            tgt_id = rel.get("target_id") or (reqs_by_code.get(rel.get("target_code", "")) and reqs_by_code[rel["target_code"]].id)
            if not src_id or not tgt_id or src_id == tgt_id:
                continue
            if src_id not in reqs_by_id or tgt_id not in reqs_by_id:
                continue
            link_type = "requires" if r_type == "missing_prerequisite" else "depends_on"
            candidate_edges.append(
                (
                    "requirement",
                    src_id,
                    "requirement",
                    tgt_id,
                    link_type,
                    str(rel.get("explanation") or "Detected explicit requirement dependency."),
                )
            )

        # 2. Clarification questions directly linked to a requirement
        for q in (project.clarifications or []):
            if q.requirement_id and q.requirement_id in reqs_by_id:
                candidate_edges.append(
                    (
                        "decision",
                        q.id,
                        "requirement",
                        q.requirement_id,
                        "depends_on",
                        "Clarification decision governs how this requirement is implemented.",
                    )
                )

        # 3. Deliverables linked directly via requirement_id + deliverable -> brief_section
        for deliv in (project.deliverables or []):
            if deliv.requirement_id and deliv.requirement_id in reqs_by_id:
                candidate_edges.append(
                    (
                        "deliverable",
                        deliv.id,
                        "requirement",
                        deliv.requirement_id,
                        "depends_on",
                        f"{deliv.code} implements {reqs_by_id[deliv.requirement_id].code}.",
                    )
                )
            candidate_edges.append(
                (
                    "deliverable",
                    deliv.id,
                    "brief_section",
                    "deliverables_summary",
                    "informs",
                    f"{deliv.code} contributes directly to Project Brief Deliverables.",
                )
            )

        # 4. Confirmed / active requirements inform Project Brief Confirmed Scope
        for req in (project.requirements or []):
            if req.status in {"confirmed", "client_selected"}:
                candidate_edges.append(
                    (
                        "requirement",
                        req.id,
                        "brief_section",
                        "confirmed_scope",
                        "informs",
                        f"{req.code} is part of Confirmed Scope in the Project Brief.",
                    )
                )

        created = 0
        for s_type, s_id, t_type, t_id, l_type, reason in candidate_edges:
            edge_key = (s_type, s_id, t_type, t_id, l_type)
            if edge_key in by_edge:
                continue
            cycle = cls.detect_cycle(
                existing_links, s_type, s_id, t_type, t_id, l_type, label_lookup=labels
            )
            if cycle:
                continue
            new_link = RequirementLink(
                project_id=project.id,
                source_type=s_type,
                source_id=s_id,
                source_label=labels.get((s_type, s_id), f"{s_type}:{s_id}"),
                target_type=t_type,
                target_id=t_id,
                target_label=labels.get((t_type, t_id), f"{t_type}:{t_id}"),
                link_type=l_type,
                origin="auto",
                status="proposed",
                reason=reason,
                created_by_id=actor.id if actor else None,
            )
            db.add(new_link)
            existing_links.append(new_link)
            by_edge[edge_key] = new_link
            created += 1

        if created:
            db.flush()
        return created

    @staticmethod
    def record_requirement_snapshot(
        db: Session,
        project: Project,
        req: Requirement,
        action: str,
        user: User | None,
        summary: str = "",
    ) -> RequirementVersion:
        existing_max = (
            db.query(RequirementVersion)
            .filter(
                RequirementVersion.project_id == project.id,
                RequirementVersion.requirement_id == req.id,
            )
            .count()
        )
        snap = RequirementVersion(
            project_id=project.id,
            requirement_id=req.id,
            requirement_code=req.code,
            version_number=max(int(getattr(req, "version", 1) or 1), existing_max + 1),
            action=action,
            title=req.title,
            description=req.description,
            status=req.status,
            priority=req.priority,
            changed_by_id=user.id if user else None,
            changed_by_name=user.full_name if user else "ClarityFlow Engine",
            change_summary=summary or f"{action} {req.code}: {req.title}",
        )
        db.add(snap)
        db.flush()
        return snap

    @classmethod
    def flag_downstream_impacts(
        cls,
        db: Session,
        project: Project,
        trigger_req: Requirement,
        trigger_action: str,
        user: User | None,
    ) -> list[ImpactFlag]:
        links = (
            db.query(RequirementLink)
            .filter(RequirementLink.project_id == project.id)
            .all()
        )
        labels = cls.build_label_lookup(project)
        labels[("requirement", trigger_req.id)] = f"{trigger_req.code}: {trigger_req.title}"

        raw_impacts = cls.traverse_downstream_impact(
            links, "requirement", trigger_req.id, label_lookup=labels, max_depth=4
        )
        if not raw_impacts:
            return []

        created_flags: list[ImpactFlag] = []
        affected_brief_sections: dict[str, dict] = {}
        for item in raw_impacts:
            # Close previous open duplicate flag on same target if still open
            existing = (
                db.query(ImpactFlag)
                .filter(
                    ImpactFlag.project_id == project.id,
                    ImpactFlag.target_type == item["target_type"],
                    ImpactFlag.target_id == item["target_id"],
                    ImpactFlag.status == "open",
                )
                .first()
            )
            if existing:
                existing.severity_flag = item["severity_flag"]
                existing.path_json = item["path_json"]
                existing.path_explanation = item["path_explanation"]
                existing.trigger_requirement_id = trigger_req.id
                existing.trigger_code = trigger_req.code
                created_flags.append(existing)
            else:
                flag = ImpactFlag(
                    project_id=project.id,
                    trigger_requirement_id=trigger_req.id,
                    trigger_code=trigger_req.code,
                    target_type=item["target_type"],
                    target_id=item["target_id"],
                    target_label=item["target_label"],
                    severity_flag=item["severity_flag"],
                    path_json=item["path_json"],
                    path_explanation=item["path_explanation"],
                    status="open",
                )
                db.add(flag)
                created_flags.append(flag)

            if item["target_type"] == "brief_section":
                affected_brief_sections[item["target_id"]] = {
                    "severity": item["severity_flag"],
                    "reason": item["path_explanation"],
                    "trigger": f"{trigger_req.code} ({trigger_action})",
                    "flagged_at": utcnow().isoformat(),
                }

        # Mark affected ProjectBrief sections for review notice
        if affected_brief_sections and project.brief:
            pending = dict(project.brief.pending_sync_updates or {})
            notices = dict(pending.get("_impact_notices") or {})
            notices.update(affected_brief_sections)
            pending["_impact_notices"] = notices
            project.brief.pending_sync_updates = pending
            # Un-mark affected sections from reviewed_sections so "Review needed" surfaces cleanly
            reviewed = [
                s for s in (project.brief.reviewed_sections or []) if s not in affected_brief_sections
            ]
            project.brief.reviewed_sections = reviewed

        # Notify project owner (deep-linked to exact requirement impact panel)
        owner_id = project.owner_id
        if owner_id:
            db.add(
                Notification(
                    user_id=owner_id,
                    project_id=project.id,
                    title=f"Change Impact: {trigger_req.code} updated",
                    message=(
                        f"{trigger_req.code} ({trigger_action}) affects {len(created_flags)} linked "
                        f"item(s). Review flagged dependencies and brief sections."
                    ),
                    level="action_required",
                    link_path=f"/app/projects/{project.id}/analysis?impact={trigger_req.id}",
                )
            )
        db.flush()
        return created_flags
