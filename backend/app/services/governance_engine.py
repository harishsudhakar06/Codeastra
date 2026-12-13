from __future__ import annotations

import re
from typing import Any

from sqlalchemy.orm import Session

from app.models.project import Project
from app.services.budget_engine import BudgetFeasibilityEngine
from app.services.graph_service import DependencyGraphService

_VAGUE_PATTERNS = (
    "should be secure",
    "must be secure",
    "fast",
    "seamless",
    "user friendly",
    "user-friendly",
    "scalable",
    "modern",
    "robust",
    "reliable",
    "easy to use",
    "high performance",
    "efficient",
)


class GovernanceEngine:
    """
    Provides Scope Freeze / Change Request Impact Analysis, Requirement-to-Deliverable
    Traceability, Measurable Proposed Acceptance Criteria, Decision/Assumption Register,
    and Unified Project Handover Packaging.
    """

    @staticmethod
    def propose_acceptance_criteria(title: str, description: str = "", category: str = "functional") -> dict[str, Any]:
        blob = f"{title} {description}".lower()
        is_vague = any(vp in blob for vp in _VAGUE_PATTERNS) or len((description or "").strip()) < 24
        proposed: list[str] = []

        if "security" in blob or "secure" in blob or "hipaa" in blob or "privacy" in blob or category == "security_compliance":
            proposed = [
                "Enforce role-based access control (RBAC) restricting endpoints by user role (HTTP 403 on unauthorized calls).",
                "Protect passwords with strong hashing and enforce session expiry / token invalidation on logout.",
                "Record immutable audit log entries for sensitive data reads, modifications, and scope changes.",
            ]
        elif any(k in blob for k in ("fast", "performance", "latency", "speed", "scalable")):
            proposed = [
                "Maintain API 95th-percentile response latency <= 400ms under normal expected concurrency.",
                "Render primary pages within <= 2 seconds with indexed queries and server-side pagination.",
            ]
        elif any(k in blob for k in ("patient", "registration", "intake", "enroll")):
            proposed = [
                "User/patient can complete registration with validated mandatory fields and receive a unique record ID.",
                "Duplicate registrations are prevented cleanly with clear validation feedback.",
            ]
        elif any(k in blob for k in ("appointment", "booking", "schedule", "slot")):
            proposed = [
                "System prevents double-booking of overlapping doctor/resource time slots.",
                "Booking confirmations and cancellations update real-time availability immediately.",
            ]
        elif any(k in blob for k in ("prescription", "medical record", "emr", "ehr", "lab report")):
            proposed = [
                "Only authorized clinicians/staff with explicit permissions can create or view protected clinical records.",
                "Each clinical entry stores timestamp, author identity, and patient association in the database.",
            ]
        elif any(k in blob for k in ("payment", "billing", "invoice", "checkout", "refund")):
            proposed = [
                "Payment/refund transactions execute idempotently without duplicate charges and emit an auditable receipt.",
            ]
        elif any(k in blob for k in ("inventory", "stock", "warehouse", "order")):
            proposed = [
                "Order submission updates stock counts atomically and rejects negative inventory under concurrent checkout.",
            ]
        else:
            clean_title = (title or "Feature").strip().rstrip(".")
            proposed = [
                f"Authorised user can execute '{clean_title}' end-to-end with validated inputs persisted to PostgreSQL.",
                f"Automated regression test verifies success and invalid-input error paths for '{clean_title}'.",
            ]

        return {
            "is_vague": is_vague,
            "proposed_criteria": proposed,
        }

    @classmethod
    def build_traceability_matrix(cls, project: Project) -> list[dict[str, Any]]:
        reqs = list(project.requirements or [])
        deliverables = list(project.deliverables or [])
        links = list(project.links or [])
        if not reqs:
            return []

        deliv_by_id = {d.id: d for d in deliverables}
        deliv_by_code = {getattr(d, "code", ""): d for d in deliverables if getattr(d, "code", "")}

        # Map linked deliverables via RequirementLink edges too
        req_to_deliv_ids: dict[str, list[str]] = {}
        for lnk in links:
            if lnk.source_type == "requirement" and lnk.target_type == "deliverable":
                req_to_deliv_ids.setdefault(lnk.source_id, []).append(lnk.target_id)
            elif lnk.target_type == "requirement" and lnk.source_type == "deliverable":
                req_to_deliv_ids.setdefault(lnk.target_id, []).append(lnk.source_id)

        matrix: list[dict[str, Any]] = []
        for req in reqs:
            if req.status == "suggested":
                continue

            matched_delivs: list[Any] = []
            seen_d_ids: set[str] = set()
            for d in deliverables:
                if d.requirement_id == req.id or req.code in (d.related_requirement_codes or []):
                    matched_delivs.append(d)
                    seen_d_ids.add(d.id)
            for did in req_to_deliv_ids.get(req.id, []):
                if did not in seen_d_ids and did in deliv_by_id:
                    matched_delivs.append(deliv_by_id[did])
                    seen_d_ids.add(did)

            # Lightweight title token fallback ONLY when explicit links weren't attached manually
            if not matched_delivs:
                req_tokens = set(re.findall(r"[a-z0-9]{4,}", f"{req.title} {req.description}".lower()))
                for d in deliverables:
                    d_tokens = set(re.findall(r"[a-z0-9]{4,}", f"{d.title} {d.description}".lower()))
                    if len(req_tokens & d_tokens) >= 2:
                        matched_delivs.append(d)
                        break

            confirmed_criteria = ""
            deliverable_titles: list[str] = []
            deliverable_codes: list[str] = []
            for d in matched_delivs:
                deliverable_titles.append(d.title)
                if getattr(d, "code", None):
                    deliverable_codes.append(d.code)
                if (d.acceptance_criteria or "").strip() and not confirmed_criteria:
                    confirmed_criteria = d.acceptance_criteria.strip()

            suggestion = cls.propose_acceptance_criteria(req.title, req.description, req.category)
            criteria_confirmed = bool(
                confirmed_criteria and any(d.is_confirmed or d.approval_status == "approved" for d in matched_delivs)
            )
            criteria_text = confirmed_criteria or " · ".join(suggestion["proposed_criteria"][:2])

            matrix.append(
                {
                    "requirement_id": req.id,
                    "requirement_code": req.code,
                    "requirement_title": req.title,
                    "requirement_status": req.status,
                    "deliverable_codes": deliverable_codes,
                    "deliverable_titles": deliverable_titles,
                    "acceptance_criteria": criteria_text,
                    "criteria_status": "confirmed" if criteria_confirmed else ("attached_pending_approval" if confirmed_criteria else "proposed"),
                    "proposed_criteria": suggestion["proposed_criteria"],
                    "is_vague_spec": suggestion["is_vague"],
                    "is_mapped": len(matched_delivs) > 0,
                }
            )
        return matrix

    @staticmethod
    def build_decision_assumption_register(project: Project) -> dict[str, Any]:
        entries: list[dict[str, Any]] = []
        confirmed_count = 0
        rejected_count = 0
        undecided_count = 0
        assumptions_count = 0

        for req in list(project.requirements or []):
            if req.status in {"confirmed", "client_selected"}:
                confirmed_count += 1
                entries.append(
                    {
                        "category": "confirmed_decision",
                        "item": f"{req.code}: {req.title}",
                        "rationale": req.rationale or "Confirmed requirement in project scope.",
                        "actor": project.client_name or "Customer",
                        "timestamp": req.updated_at.isoformat() if req.updated_at else "",
                        "status": req.status,
                    }
                )
            elif req.status == "inferred":
                assumptions_count += 1
                entries.append(
                    {
                        "category": "assumption",
                        "item": f"{req.code}: {req.title}",
                        "rationale": req.rationale or "System-inferred assumption awaiting confirmation.",
                        "actor": "ClarityFlow Intelligence",
                        "timestamp": req.created_at.isoformat() if req.created_at else "",
                        "status": "inferred",
                    }
                )
            elif req.status in {"missing", "ambiguous", "conflicting", "unresolved"}:
                undecided_count += 1
                entries.append(
                    {
                        "category": "undecided",
                        "item": f"{req.code}: {req.title}",
                        "rationale": req.rationale or "Needs explicit customer clarification.",
                        "actor": "Pending Review",
                        "timestamp": req.updated_at.isoformat() if req.updated_at else "",
                        "status": req.status,
                    }
                )

        for q in list(project.clarifications or []):
            if q.status in {"answered", "approved"}:
                confirmed_count += 1
                entries.append(
                    {
                        "category": "confirmed_decision",
                        "item": f"Decision ({q.slot_name or 'clarification'}): {q.question_text}",
                        "rationale": q.selected_option or q.answer_text or q.reason or "",
                        "actor": project.client_name or "Customer",
                        "timestamp": q.answered_at.isoformat() if q.answered_at else (q.created_at.isoformat() if q.created_at else ""),
                        "status": q.status,
                    }
                )
            else:
                undecided_count += 1
                entries.append(
                    {
                        "category": "undecided",
                        "item": f"Open Question: {q.question_text}",
                        "rationale": q.reason or "Awaiting decision or marked Not sure yet.",
                        "actor": "Open",
                        "timestamp": q.created_at.isoformat() if q.created_at else "",
                        "status": q.status,
                    }
                )

        for f in list(project.findings or []):
            if f.review_status == "rejected":
                rejected_count += 1
                entries.append(
                    {
                        "category": "rejected",
                        "item": f"Rejected Finding: {f.title}",
                        "rationale": f.reason or "Rejected during bulk scope validation.",
                        "actor": project.client_name or "Customer",
                        "timestamp": f.updated_at.isoformat() if f.updated_at else "",
                        "status": "rejected",
                    }
                )

        for cr in list(getattr(project, "change_requests", None) or []):
            if cr.status == "rejected":
                rejected_count += 1
                entries.append(
                    {
                        "category": "rejected",
                        "item": f"Rejected Scope Change: {cr.title}",
                        "rationale": cr.decision_notes or "Rejected to preserve approved baseline.",
                        "actor": cr.reviewed_by_name or "Owner",
                        "timestamp": cr.reviewed_at.isoformat() if cr.reviewed_at else cr.created_at.isoformat(),
                        "status": "rejected",
                    }
                )
            elif cr.status == "approved":
                confirmed_count += 1
                entries.append(
                    {
                        "category": "confirmed_decision",
                        "item": f"Approved Scope Change: {cr.title}",
                        "rationale": cr.decision_notes or cr.justification or "Approved post-freeze scope change.",
                        "actor": cr.reviewed_by_name or "Owner",
                        "timestamp": cr.reviewed_at.isoformat() if cr.reviewed_at else cr.created_at.isoformat(),
                        "status": "approved",
                    }
                )
            else:
                undecided_count += 1
                entries.append(
                    {
                        "category": "undecided",
                        "item": f"Pending Change Request: {cr.title}",
                        "rationale": cr.effort_impact_summary or "Awaiting customer scope approval.",
                        "actor": cr.requested_by_name or "Requester",
                        "timestamp": cr.created_at.isoformat() if cr.created_at else "",
                        "status": "pending",
                    }
                )

        if project.brief and project.brief.approved_at:
            entries.insert(
                0,
                {
                    "category": "confirmed_decision",
                    "item": f"Formal Scope Approval (Project v{project.brief.approved_project_version or project.version}, Brief v{project.brief.version})",
                    "rationale": (project.brief.approved_scope_snapshot or {}).get("approval_notes") or "Explicit owner approval recorded.",
                    "actor": project.brief.approved_by_name or project.client_name or "Owner",
                    "timestamp": project.brief.approved_at.isoformat(),
                    "status": "approved",
                },
            )

        return {
            "confirmed_count": confirmed_count,
            "rejected_count": rejected_count,
            "undecided_count": undecided_count,
            "assumptions_count": assumptions_count,
            "entries": entries,
        }

    @classmethod
    def analyze_change_request_impact(
        cls,
        db: Session,
        project: Project,
        title: str,
        description: str,
        change_type: str = "add",
        target_requirement_code: str = "",
    ) -> dict[str, Any]:
        reqs = list(project.requirements or [])
        deliverables = list(project.deliverables or [])

        affected_req_codes: list[str] = []
        affected_deliv_codes: list[str] = []

        if target_requirement_code:
            target_req = next(
                (r for r in reqs if r.code.upper() == target_requirement_code.strip().upper()),
                None,
            )
            if target_req:
                affected_req_codes.append(target_req.code)
                downstream = DependencyGraphService.traverse_downstream(
                    db, project, "requirement", target_req.id
                )
                for node in downstream:
                    lbl = str(node.get("target_label") or "")
                    if node.get("target_type") == "requirement":
                        code_m = re.match(r"^(REQ-\d+)", lbl)
                        if code_m and code_m.group(1) not in affected_req_codes:
                            affected_req_codes.append(code_m.group(1))
                    elif node.get("target_type") == "deliverable":
                        code_m = re.match(r"^(DEL-\d+)", lbl)
                        if code_m and code_m.group(1) not in affected_deliv_codes:
                            affected_deliv_codes.append(code_m.group(1))

        # Match direct domain/concept overlap across existing reqs and deliverables
        tokens = set(re.findall(r"[a-z0-9]{4,}", f"{title} {description}".lower()))
        for r in reqs:
            r_tokens = set(re.findall(r"[a-z0-9]{4,}", f"{r.title} {r.description}".lower()))
            if len(tokens & r_tokens) >= 2 and r.code not in affected_req_codes:
                affected_req_codes.append(r.code)
        for d in deliverables:
            d_tokens = set(re.findall(r"[a-z0-9]{4,}", f"{d.title} {d.description}".lower()))
            if (len(tokens & d_tokens) >= 2 or any(c in (d.related_requirement_codes or []) for c in affected_req_codes)) and getattr(d, "code", ""):
                if d.code not in affected_deliv_codes:
                    affected_deliv_codes.append(d.code)

        budget_eval = BudgetFeasibilityEngine.assess_project(db, project)
        currency = str(budget_eval.get("currency") or "USD")
        base_min = budget_eval.get("estimated_min")
        if change_type == "remove":
            effort_summary = f"Scope reduction across {len(affected_req_codes)} requirement(s) and {len(affected_deliv_codes)} deliverable(s); regression check required."
            budget_summary = f"Potential net cost decrease (~1 module in {currency}); subject to rework if dependencies break."
            timeline_summary = "No schedule extension expected unless removal decouples active dependencies."
        elif change_type == "modify":
            effort_summary = f"Moderate rework impacting {len(affected_req_codes)} linked requirement(s) and {len(affected_deliv_codes)} deliverable(s)."
            delta_str = f"~8–15% ({currency})" if base_min else f"Estimated incremental change in {currency}"
            budget_summary = f"Indicative scope delta: +{delta_str} depending on integration complexity."
            timeline_summary = "Indicative timeline delta: +3 to 7 days including updated testing & sign-off."
        else:
            is_complex = any(k in f"{title} {description}".lower() for k in ("integrat", "payment", "analytics", "multi", "compliance", "hipaa", "hl7", "ai"))
            effort_summary = (
                f"New scope addition touching {len(affected_req_codes)} related requirement(s) and {len(affected_deliv_codes)} deliverable(s)."
            )
            delta_pct = "15–25%" if is_complex else "8–15%"
            budget_summary = f"Indicative cost impact: +{delta_pct} ({currency}) beyond the approved baseline."
            timeline_summary = "Indicative timeline impact: +1 to 2 weeks for design, build, and QA." if is_complex else "Indicative timeline impact: +3 to 6 days for build and QA."

        criteria_res = cls.propose_acceptance_criteria(title, description)
        return {
            "affected_requirement_codes": affected_req_codes[:10],
            "affected_deliverable_codes": affected_deliv_codes[:10],
            "proposed_acceptance_criteria": criteria_res["proposed_criteria"],
            "effort_impact_summary": effort_summary,
            "budget_impact_summary": budget_summary,
            "timeline_impact_summary": timeline_summary,
        }

    @classmethod
    def validate_brief_quality(
        cls,
        project: Project,
        budget_assessment: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Validates domain purity, grammar completeness, deliverable quality, and timeline/budget consistency."""
        warnings: list[str] = []
        ctx = dict(getattr(project, "detected_context", None) or {})
        domain_low = (project.domain or "").lower()
        is_medical = any(k in domain_low for k in ("health", "hospital", "clinic"))
        sec_domains = [str(d).lower() for d in (ctx.get("secondary_domains") or [])]

        if is_medical and any(
            any(k in sd for k in ("education", "school", "college", "edtech", "learning", "event"))
            for sd in sec_domains
        ):
            warnings.append("Cross-domain leakage: Education/College domain appeared alongside Healthcare.")

        req_blob = " ".join(
            f"{r.title} {r.description}".lower()
            for r in (project.requirements or [])
            if r.status != "rejected"
        )
        if is_medical and any(k in req_blob for k in ("ferpa", "faculty advisor", "club moderator", "learning materials & curriculum", "grading workflow")):
            warnings.append("Cross-domain leakage: Education compliance or curriculum items detected in Healthcare brief.")

        bad_fragments = ("should while ", "should cash ", "should staff.", "should online.")
        reqs = [r for r in (project.requirements or []) if r.status != "rejected"]
        fragment_reqs = [
            r.code for r in reqs if any(bf in f"{r.title} {r.description}".lower() for bf in bad_fragments)
        ]
        if fragment_reqs:
            warnings.append(f"Malformed grammatical requirement split detected ({', '.join(fragment_reqs[:4])}).")

        delivs = [d for d in (project.deliverables or []) if d.approval_status != "rejected"]
        bad_delivs = [
            getattr(d, "code", d.title)
            for d in delivs
            if any(
                bad in (d.title or "").lower()
                for bad in (
                    "deliver receptionists:",
                    "while administrators",
                    "support online",
                    "some decisions are not yet",
                    "analyse requirements",
                    "analyze requirements",
                )
            )
        ]
        if bad_delivs:
            warnings.append(f"Malformed or non-actionable deliverables detected ({', '.join(bad_delivs[:4])}).")

        open_questions = [
            q for q in (project.clarifications or []) if q.status in {"pending", "unresolved", "deferred"}
        ]
        brief = getattr(project, "brief", None)
        timeline_status = (budget_assessment or {}).get("timeline_budget_joint_assessment", "")
        has_timeline_conflict = timeline_status == "not_jointly_achievable"

        return {
            "passed": len(warnings) == 0,
            "warnings": warnings,
            "checks": {
                "domain_consistency": not any("Cross-domain leakage" in w for w in warnings),
                "requirement_grammar_clean": len(fragment_reqs) == 0,
                "deliverable_quality_clean": len(bad_delivs) == 0,
                "open_clarifications_count": len(open_questions),
                "timeline_conflict_flagged": has_timeline_conflict,
                "scope_approved": bool(brief and brief.approved_at),
            },
        }

    @classmethod
    def build_handover_package(
        cls,
        db: Session,
        project: Project,
        is_dev: bool,
        budget_assessment: dict[str, Any],
        readiness: dict[str, Any],
        dev_plan: dict[str, Any],
        expert_recs: list[dict[str, Any]],
    ) -> dict[str, Any]:
        brief = project.brief
        traceability = cls.build_traceability_matrix(project)
        register = cls.build_decision_assumption_register(project)
        brief_validation = cls.validate_brief_quality(project, budget_assessment=budget_assessment)
        reqs = list(project.requirements or [])
        deliverables = list(project.deliverables or [])
        links = list(project.links or [])
        change_reqs = list(getattr(project, "change_requests", None) or [])

        return {
            "package_version": "1.0",
            "project_id": project.id,
            "project_title": project.title,
            "domain": project.domain,
            "brief_validation": brief_validation,
            "is_scope_frozen": bool(brief and brief.approved_at),
            "approved_scope_version": brief.approved_project_version if (brief and brief.approved_at) else None,
            "approved_at": brief.approved_at.isoformat() if (brief and brief.approved_at) else None,
            "approved_by_name": brief.approved_by_name if (brief and brief.approved_at) else "",
            "brief_sections": {
                "executive_summary": brief.executive_summary if brief else project.summary,
                "project_context": brief.project_context if brief else "",
                "confirmed_scope": brief.confirmed_scope if brief else "",
                "open_questions_summary": brief.open_questions_summary if brief else "",
                "risks_and_conflicts": brief.risks_and_conflicts if brief else "",
                "deliverables_summary": brief.deliverables_summary if brief else "",
                "timeline_and_budget": brief.timeline_and_budget if brief else "",
                "next_steps": brief.next_steps if brief else "",
            },
            "requirements": [
                {
                    "code": r.code,
                    "title": r.title,
                    "description": r.description,
                    "category": r.category,
                    "priority": r.priority,
                    "status": r.status,
                    "source_statement": r.source_statement if is_dev else "",
                }
                for r in reqs
            ],
            "traceability_matrix": traceability,
            "deliverables": [
                {
                    "code": getattr(d, "code", ""),
                    "title": d.title,
                    "phase": d.phase,
                    "approval_status": d.approval_status,
                    "acceptance_criteria": d.acceptance_criteria,
                }
                for d in deliverables
            ],
            "dependency_summary": [
                {
                    "source": l.source_label,
                    "relationship": l.link_type,
                    "target": l.target_label,
                    "status": l.status,
                    "reason": l.reason,
                }
                for l in links
            ],
            "risk_and_conflict_register": [
                {"code": r.code, "title": r.title, "status": r.status, "rationale": r.rationale}
                for r in reqs
                if r.status in {"conflicting", "missing", "ambiguous", "unresolved"}
            ],
            "decision_assumption_register": register,
            "budget_and_timeline_assessment": budget_assessment,
            "readiness_and_health": readiness,
            "expert_recommendations": [
                {k: v for k, v in rec.items() if k != "verified_contacts" or rec["decision_status"] != "dismissed"}
                for rec in expert_recs
            ],
            "technical_recommendations": dev_plan if is_dev else {
                "complexity_level": dev_plan.get("complexity_level"),
                "recommended_roles": dev_plan.get("recommended_roles"),
                "indicative_note": dev_plan.get("indicative_note"),
            },
            "change_requests": [
                {
                    "id": cr.id,
                    "title": cr.title,
                    "change_type": cr.change_type,
                    "status": cr.status,
                    "baseline_version": cr.baseline_version,
                    "effort_impact_summary": cr.effort_impact_summary,
                    "budget_impact_summary": cr.budget_impact_summary,
                    "timeline_impact_summary": cr.timeline_impact_summary,
                    "created_at": cr.created_at.isoformat() if cr.created_at else "",
                }
                for cr in change_reqs
            ],
        }
