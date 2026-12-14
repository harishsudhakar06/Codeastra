from __future__ import annotations

import re
from collections import defaultdict
from typing import Any

from sqlalchemy.orm import Session

from app.models.project import Project
from app.services.assistant.expert_matcher import ExpertMatcher
from app.services.budget_engine import BudgetFeasibilityEngine

_MODULE_PATTERNS: list[tuple[str, tuple[str, ...]]] = [
    ("Patient Management", ("patient", "patients", "intake", "triage", "admission", "admissions", "demographics")),
    ("Appointment Management", ("appointment", "appointments", "booking", "bookings", "schedule", "calendar", "slot", "slots", "consultation", "telehealth")),
    ("Doctor & Staff Management", ("doctor", "doctors", "physician", "physicians", "nurse", "nurses", "clinician", "clinicians", "clinical staff")),
    ("Electronic Medical Records", ("emr", "ehr", "medical record", "medical records", "health record", "health records", "diagnosis", "diagnoses", "vital", "vitals", "clinical note", "prescription", "prescriptions")),
    ("Laboratory & Diagnostics", ("lab", "labs", "laboratory", "pathology", "radiology", "diagnostic", "diagnostics", "specimen", "test result", "test results")),
    ("Pharmacy & Medication", ("pharmacy", "medication", "medications", "dispense", "dispensing", "dosage", "drug", "drugs", "formulary")),
    ("Fleet & Vehicle Tracking", ("fleet", "vehicle", "vehicles", "truck", "trucks", "driver", "drivers", "gps", "telematics", "mileage", "dispatch")),
    ("Route & Delivery Operations", ("route", "routes", "shipment", "shipments", "waypoint", "courier", "pod", "proof of delivery")),
    ("Warehouse & Inventory", ("warehouse", "inventory", "stock", "sku", "skus", "bin", "barcode", "reorder", "wholesale", "b2b")),
    ("Product Catalogue & Orders", ("catalogue", "catalog", "product", "products", "cart", "wishlist", "checkout", "order", "orders", "storefront", "promo", "discount", "discounts", "delivery", "deliveries", "return", "returns", "cancellation", "cancellations", "address", "addresses", "shipping")),
    ("Store Staff & Administration", ("store staff", "staff", "admin", "admins", "administrator", "administrators", "merchant")),
    ("Course & Learning Management", ("course", "courses", "lesson", "lessons", "curriculum", "lms", "classroom", "assignment", "assignments", "enrollment")),
    ("Student & Attendance Records", ("student", "students", "attendance", "learner", "learners", "parent", "parents", "sis", "transcript")),
    ("Examinations & Grading", ("exam", "exams", "examination", "examinations", "quiz", "quizzes", "assessment", "assessments", "grade", "grades", "grading", "proctor", "certificate")),
    ("Production & Machinery Monitoring", ("production", "machine", "machines", "machinery", "sensor", "sensors", "telemetry", "plc", "scada", "oee", "downtime")),
    ("Quality & Maintenance Control", ("quality", "defect", "defects", "inspection", "calibration", "maintenance", "iso", "scrap")),
    ("Billing & Payments", ("billing", "payment", "payments", "invoice", "invoices", "refund", "refunds", "stripe", "razorpay", "upi", "insurance", "claim", "claims", "escrow", "pricing", "price", "prices", "cash on delivery")),
    ("Security & Privacy", ("security", "privacy", "hipaa", "gdpr", "pci", "encrypt", "encryption", "consent", "audit", "rbac", "access control", "auth", "authentication", "login", "sign up", "2fa", "emergency access")),
    ("Integrations & Notifications", ("integrate", "integration", "integrations", "api", "apis", "webhook", "webhooks", "sms", "whatsapp", "email", "alert", "alerts", "notification", "notifications", "sync", "status update", "status updates")),
    ("Reports & Administration", ("report", "reports", "sales report", "sales reports", "analytics", "dashboard", "export", "pdf", "settings", "timeline", "budget")),
]

_MODULE_DOMAIN_ALLOWLIST: dict[str, tuple[str, ...]] = {
    "Patient Management": ("health", "hospital", "clinic", "medical", "telehealth"),
    "Doctor & Staff Management": ("health", "hospital", "clinic", "medical", "telehealth"),
    "Electronic Medical Records": ("health", "hospital", "clinic", "medical", "telehealth"),
    "Laboratory & Diagnostics": ("health", "hospital", "clinic", "medical", "telehealth"),
    "Pharmacy & Medication": ("health", "hospital", "clinic", "medical", "pharma"),
    "Fleet & Vehicle Tracking": ("logistics", "supply", "fleet", "transport", "freight", "courier"),
    "Route & Delivery Operations": ("logistics", "supply", "fleet", "transport", "freight", "courier"),
    "Course & Learning Management": ("educat", "edtech", "school", "college", "university", "learning"),
    "Student & Attendance Records": ("educat", "edtech", "school", "college", "university", "learning"),
    "Examinations & Grading": ("educat", "edtech", "school", "college", "university", "learning"),
    "Production & Machinery Monitoring": ("manufactur", "industrial", "factory", "plant"),
    "Quality & Maintenance Control": ("manufactur", "industrial", "factory", "plant"),
    "Store Staff & Administration": ("retail", "commerce", "shop", "store", "marketplace"),
}


def _contains_term(text: str, term: str) -> bool:
    t = (term or "").strip().lower()
    if not t:
        return False
    return bool(re.search(rf"(?<![a-z0-9]){re.escape(t)}(?![a-z0-9])", text))


def _is_module_allowed_for_domain(module_name: str, domain: str) -> bool:
    allowed_tokens = _MODULE_DOMAIN_ALLOWLIST.get(module_name)
    if not allowed_tokens:
        return True
    dom = (domain or "").lower()
    return any(tok in dom for tok in allowed_tokens)

_FALLBACK_CATEGORY_MODULE = {
    "user_role": "Users & Access Management",
    "security_compliance": "Security & Privacy",
    "integration": "Integrations & Notifications",
    "non_functional": "Reliability, Performance & Hosting",
    "constraint": "Budget, Timeline & Constraints",
    "functional": "Core Business Workflows",
}

_SENSITIVE_PRIVACY_DOMAINS = {
    "Healthcare and Hospitals",
    "Financial Services and Banking",
    "Education and EdTech",
}


def _classify_module_name(req: Any, domain: str = "") -> str:
    txt = f"{getattr(req, 'title', '')} {getattr(req, 'description', '')} {getattr(req, 'stakeholder_role', '')}".lower()
    best_name = ""
    best_hits = 0
    for module_name, keywords in _MODULE_PATTERNS:
        if not _is_module_allowed_for_domain(module_name, domain):
            continue
        hits = sum(1 for kw in keywords if _contains_term(txt, kw))
        if hits > best_hits:
            best_hits = hits
            best_name = module_name
    if best_name:
        return best_name
    category = str(getattr(req, "category", "functional") or "functional")
    return _FALLBACK_CATEGORY_MODULE.get(category, "Core Business Workflows")


class ReadinessIntelligenceEngine:
    """
    Combines project requirements, clarified decisions, dependency links, budget/timeline feasibility,
    contextual human expert triggers, and dynamic module grouping into actionable intelligence.
    """

    @staticmethod
    def group_requirements_by_module(project: Project) -> dict[str, Any]:
        reqs = list(project.requirements or [])
        links = list(project.links or [])

        link_counts: dict[str, int] = defaultdict(int)
        for lnk in links:
            if getattr(lnk, "source_type", "") == "requirement":
                link_counts[str(lnk.source_id)] += 1
            if getattr(lnk, "target_type", "") == "requirement":
                link_counts[str(lnk.target_id)] += 1

        modules_map: dict[str, list[Any]] = defaultdict(list)
        level_1_critical: list[str] = []
        level_2_needs_confirmation: list[str] = []
        level_3_clear: list[str] = []

        counts = {
            "total": len(reqs),
            "confirmed": 0,
            "ambiguous": 0,
            "missing": 0,
            "conflicting": 0,
            "inferred": 0,
            "suggested": 0,
            "unresolved": 0,
        }

        for r in reqs:
            st = str(getattr(r, "status", "confirmed") or "confirmed")
            if st in {"confirmed", "client_selected"}:
                counts["confirmed"] += 1
            elif st in counts:
                counts[st] += 1
            else:
                counts["unresolved"] += 1

            mod = _classify_module_name(r, project.domain or "")
            modules_map[mod].append(r)

            is_critical_item = (
                st in {"conflicting", "missing"}
                or (st in {"ambiguous", "unresolved"} and getattr(r, "priority", "") in {"critical", "high"})
                or (
                    getattr(r, "category", "") == "security_compliance"
                    and st not in {"confirmed", "client_selected"}
                )
                or (link_counts.get(r.id, 0) >= 2 and st not in {"confirmed", "client_selected"})
            )
            if is_critical_item:
                level_1_critical.append(r.id)
            elif st in {"ambiguous", "inferred", "unresolved", "suggested"}:
                level_2_needs_confirmation.append(r.id)
            else:
                level_3_clear.append(r.id)

        groups_out: list[dict[str, Any]] = []
        for mod_name, mod_reqs in modules_map.items():
            conf_cnt = sum(1 for r in mod_reqs if r.status in {"confirmed", "client_selected"})
            conf_conflict = sum(1 for r in mod_reqs if r.status == "conflicting")
            conf_missing = sum(1 for r in mod_reqs if r.status == "missing")
            conf_ambig = sum(1 for r in mod_reqs if r.status in {"ambiguous", "unresolved"})
            conf_inf = sum(1 for r in mod_reqs if r.status == "inferred")
            conf_sug = sum(1 for r in mod_reqs if r.status == "suggested")
            needs_attn = conf_conflict + conf_missing + conf_ambig + conf_inf
            dep_cnt = sum(link_counts.get(r.id, 0) for r in mod_reqs)

            unresolved_issues = []
            for r in mod_reqs:
                if r.status in {"conflicting", "missing", "ambiguous", "unresolved"}:
                    unresolved_issues.append(f"{r.code}: {r.title}")

            if conf_cnt == len(mod_reqs):
                mod_summary = "All requirements confirmed"
            elif needs_attn > 0:
                mod_summary = f"{conf_cnt} confirmed · {needs_attn} need review"
            else:
                mod_summary = f"{conf_cnt} confirmed · {conf_sug} optional suggestion(s)"

            groups_out.append(
                {
                    "module_name": mod_name,
                    "requirement_ids": [r.id for r in mod_reqs],
                    "requirement_count": len(mod_reqs),
                    "confirmed_count": conf_cnt,
                    "needs_attention_count": needs_attn,
                    "conflicting_count": conf_conflict,
                    "missing_count": conf_missing,
                    "ambiguous_count": conf_ambig,
                    "inferred_count": conf_inf,
                    "suggested_count": conf_sug,
                    "dependency_count": dep_cnt,
                    "review_summary": mod_summary,
                    "unresolved_issues": unresolved_issues[:5],
                }
            )

        # Sort groups with unresolved attention first, then largest count
        groups_out.sort(key=lambda g: (g["needs_attention_count"], g["requirement_count"]), reverse=True)

        attn_total = len(level_1_critical) + len(level_2_needs_confirmation)
        if not reqs:
            summary_text = f"No requirements have been analyzed yet for {project.title}."
        else:
            attn_groups = [g["module_name"] for g in groups_out if g["needs_attention_count"] > 0][:3]
            pct_clear = round((counts["confirmed"] / max(1, len(reqs))) * 100)
            posture = (
                "Most requirements look clear."
                if pct_clear >= 60
                else "Several specifications still need your decision before development."
            )
            focus_clause = (
                f" Focus on: {', '.join(attn_groups)}."
                if attn_groups
                else " All functional areas currently appear consistent."
            )
            summary_text = (
                f"Your {project.domain} project has been organised into {len(groups_out)} functional area(s) "
                f"covering {len(reqs)} requirement(s). {posture}{focus_clause}"
            )

        return {
            "total_requirements": counts["total"],
            "confirmed_count": counts["confirmed"],
            "ambiguous_count": counts["ambiguous"],
            "missing_count": counts["missing"],
            "conflicting_count": counts["conflicting"],
            "inferred_count": counts["inferred"],
            "suggested_count": counts["suggested"],
            "unresolved_count": counts["unresolved"],
            "functional_group_count": len(groups_out),
            "critical_attention_count": len(level_1_critical),
            "needs_confirmation_count": len(level_2_needs_confirmation),
            "clearly_understood_count": len(level_3_clear),
            "attention_items_count": attn_total,
            "review_summary_text": summary_text,
            "level_1_critical_ids": level_1_critical,
            "level_2_needs_confirmation_ids": level_2_needs_confirmation,
            "level_3_clear_ids": level_3_clear,
            "groups": groups_out,
        }

    @classmethod
    def build_expert_recommendations(cls, db: Session, project: Project) -> list[dict[str, Any]]:
        reqs = list(project.requirements or [])
        questions = list(project.clarifications or [])
        if not reqs:
            return []

        ctx = dict(project.detected_context or {})
        saved_decisions: dict[str, str] = dict(ctx.get("_expert_decisions") or {})
        domain = project.domain or "Custom Domain"
        domain_low = domain.lower()
        is_healthcare_domain = any(
            k in domain_low for k in ("health", "hospital", "clinic", "medical", "pharma", "telehealth")
        )
        is_logistics_domain = any(
            k in domain_low for k in ("logistics", "supply", "fleet", "transport", "freight", "courier")
        ) and not any(k in domain_low for k in ("retail", "commerce", "shop", "store", "marketplace"))
        is_mfg_domain = any(k in domain_low for k in ("manufactur", "industrial", "factory", "plant"))
        is_edu_domain = any(
            k in domain_low for k in ("educat", "edtech", "school", "college", "university", "academy", "learning")
        )
        is_finance_domain = any(k in domain_low for k in ("bank", "financ", "fintech", "insurance"))

        candidates: list[dict[str, Any]] = []

        def _match_reqs(*keywords: str) -> list[Any]:
            hits = []
            for r in reqs:
                blob = f"{r.title} {r.description} {r.source_statement or ''}".lower()
                if any(_contains_term(blob, kw) for kw in keywords):
                    hits.append(r)
            return hits

        def _match_questions(*keywords: str) -> list[str]:
            ids = []
            for q in questions:
                if q.status in {"answered", "approved"}:
                    continue
                blob = f"{q.question_text} {q.reason} {q.slot_name or ''}".lower()
                if any(_contains_term(blob, kw) for kw in keywords):
                    ids.append(q.id)
            return ids

        # 1. Healthcare Data Security & Clinical Workflow Specialists (only for healthcare-domain projects)
        med_reqs = (
            _match_reqs(
                "medical record", "medical records", "emr", "ehr", "hipaa", "patient privacy", "emergency access", "consent", "prescription", "prescriptions"
            )
            if is_healthcare_domain
            else []
        )
        if is_healthcare_domain and med_reqs:
            has_open_sec = any(r.status != "confirmed" for r in med_reqs) or bool(
                _match_questions("hipaa", "privacy", "consent", "emergency", "emr", "ehr", "access")
            )
            areas = [
                "Patient data protection & medical-record encryption",
                "Role-based clinical access permissions & consent controls",
                "Emergency override / break-glass access procedures",
                "Audit trails for prescription & diagnostic access",
            ]
            candidates.append(
                {
                    "key": "healthcare_data_security",
                    "expertise": "Healthcare Data Security Specialist",
                    "reason": (
                        "Your project handles electronic medical records, clinical privacy, or emergency patient access "
                        "where regulatory non-compliance carries high legal and safety risk."
                    ),
                    "areas_for_review": areas,
                    "related_requirement_codes": [r.code for r in med_reqs[:6]],
                    "related_question_ids": _match_questions("hipaa", "privacy", "consent", "emergency", "emr", "role"),
                    "importance": "important" if has_open_sec else "optional",
                    "suggested_next_action": "Review medical record access and emergency override rules before development begins.",
                    "match_query": "healthcare hipaa medical record privacy security",
                }
            )

        lab_ins_reqs = (
            _match_reqs("lab", "labs", "laboratory", "hl7", "fhir", "insurance", "claim", "claims", "pharmacy", "emr", "ehr")
            if is_healthcare_domain
            else []
        )
        if is_healthcare_domain and len(lab_ins_reqs) >= 2:
            candidates.append(
                {
                    "key": "healthcare_interoperability",
                    "expertise": "Healthcare Interoperability & Integration Specialist",
                    "reason": "Multiple clinical integrations (EMR/EHR, laboratory reporting, pharmacy, or insurance claims) were requested.",
                    "areas_for_review": [
                        "HL7 / FHIR data exchange formats & laboratory result validation",
                        "Insurance claim submission & billing reconciliation rules",
                    ],
                    "related_requirement_codes": [r.code for r in lab_ins_reqs[:6]],
                    "related_question_ids": _match_questions("emr", "ehr", "lab", "insurance", "pharmacy"),
                    "importance": "optional",
                    "suggested_next_action": "Confirm external lab/insurance integration endpoints and data exchange formats.",
                    "match_query": "healthcare interoperability integration hl7 fhir insurance",
                }
            )

        # 2. Logistics Specialists (strictly gated by logistics domain + whole-word matching)
        fleet_reqs = (
            _match_reqs("fleet", "route", "routes", "dispatch", "gps", "telematics", "cold chain", "delivery", "deliveries", "hazmat", "shipment")
            if is_logistics_domain
            else []
        )
        if is_logistics_domain and fleet_reqs:
            candidates.append(
                {
                    "key": "logistics_route_operations",
                    "expertise": "Logistics & Route Optimisation Specialist",
                    "reason": "Your scope involves active fleet dispatch, routing rules, or real-time delivery tracking constraints.",
                    "areas_for_review": [
                        "Dispatch routing constraints & offline driver connectivity handling",
                        "Proof-of-delivery handoff & SLA exception escalation",
                    ],
                    "related_requirement_codes": [r.code for r in fleet_reqs[:6]],
                    "related_question_ids": _match_questions("route", "fleet", "driver", "tracking", "delivery", "warehouse"),
                    "importance": "important" if any(r.status != "confirmed" for r in fleet_reqs) else "optional",
                    "suggested_next_action": "Validate routing rules and offline warehouse/driver fallback flows.",
                    "match_query": "logistics fleet dispatch route supply chain",
                }
            )

        # 3. Manufacturing Specialists
        mfg_reqs = (
            _match_reqs("plc", "scada", "sensor", "sensors", "telemetry", "machinery", "plant floor", "iso", "quality control")
            if is_mfg_domain
            else []
        )
        if is_mfg_domain and mfg_reqs:
            candidates.append(
                {
                    "key": "industrial_automation_qa",
                    "expertise": "Industrial Automation & Quality Systems Specialist",
                    "reason": "Your requirements connect live plant machinery, telemetry sensors, or production quality tracking.",
                    "areas_for_review": [
                        "PLC/sensor telemetry protocols & on-premise plant network reliability",
                        "Defect traceability & shift escalation thresholds",
                    ],
                    "related_requirement_codes": [r.code for r in mfg_reqs[:6]],
                    "related_question_ids": _match_questions("sensor", "machine", "plant", "shift", "telemetry", "quality"),
                    "importance": "important",
                    "suggested_next_action": "Confirm machine protocol support (OPC-UA/Modbus/REST) with plant engineers.",
                    "match_query": "manufacturing industrial automation scada plc quality",
                }
            )

        # 4. Education Specialists
        edu_reqs = (
            _match_reqs("proctor", "student record", "student records", "ferpa", "coppa", "grading", "exam", "exams", "lms", "attendance")
            if is_edu_domain
            else []
        )
        if is_edu_domain and edu_reqs:
            candidates.append(
                {
                    "key": "edtech_student_privacy",
                    "expertise": "EdTech & Student Privacy Specialist",
                    "reason": "Your platform handles student assessments, minors/parent consent, or academic records.",
                    "areas_for_review": [
                        "Student data privacy, parental consent & role-based grading permissions",
                        "Exam integrity & accessibility compliance (WCAG)",
                    ],
                    "related_requirement_codes": [r.code for r in edu_reqs[:6]],
                    "related_question_ids": _match_questions("student", "exam", "grade", "privacy", "lms", "parent"),
                    "importance": "optional",
                    "suggested_next_action": "Confirm grading audit rules and guardian consent policies.",
                    "match_query": "education edtech lms student information system privacy",
                }
            )

        # 5. Payments / Financial Compliance Specialist (when banking/fintech or strict financial/PCI controls appear)
        pay_reqs = _match_reqs("pci", "escrow", "kyc", "aml", "chargeback", "online payment", "payment gateway", "banking", "ledger")
        if pay_reqs and (
            is_finance_domain
            or any(
                _contains_term(f"{r.title} {r.description}".lower(), kw)
                for r in pay_reqs
                for kw in ("kyc", "aml", "escrow", "pci", "ledger", "banking")
            )
        ):
            candidates.append(
                {
                    "key": "financial_payment_security",
                    "expertise": "Payment & Financial Compliance Specialist",
                    "reason": "Your requirements include financial ledgers, KYC/compliance, escrow, or regulated payment workflows.",
                    "areas_for_review": [
                        "PCI-DSS scope minimisation & tokenised checkout integration",
                        "Idempotent ledger entries, refunds, and reconciliation audits",
                    ],
                    "related_requirement_codes": [r.code for r in pay_reqs[:6]],
                    "related_question_ids": _match_questions("payment", "refund", "pci", "kyc", "billing", "invoice"),
                    "importance": "important" if is_finance_domain else "optional",
                    "suggested_next_action": "Confirm payment gateway settlement & compliance policy before implementation.",
                    "match_query": "banking finance payment compliance security pci",
                }
            )

        # 6. Application Security Specialist for genuine conflicts / unresolved RBAC or security gaps across any domain
        sec_gaps = [
            r for r in reqs
            if (
                r.status == "conflicting"
                and any(_contains_term(r.title.lower(), kw) for kw in ("access", "login", "payment"))
            )
            or (r.category == "security_compliance" and r.status in {"missing", "ambiguous", "unresolved"})
        ]
        if sec_gaps and not any(c["key"] in {"healthcare_data_security", "financial_payment_security"} for c in candidates):
            candidates.append(
                {
                    "key": "application_security_review",
                    "expertise": "Application Security & Access Control Specialist",
                    "reason": "ClarityFlow identified conflicting access rules or unresolved security/compliance requirements.",
                    "areas_for_review": [
                        "Authentication boundaries & role-based access control (RBAC)",
                        "Sensitive data encryption, backups, and security audit logging",
                    ],
                    "related_requirement_codes": [r.code for r in sec_gaps[:6]],
                    "related_question_ids": _match_questions("security", "auth", "login", "role", "access", "backup"),
                    "importance": "important",
                    "suggested_next_action": "Resolve conflicting access rules and lock down authentication assumptions.",
                    "match_query": "cybersecurity application security authentication access control",
                }
            )

        # Avoid clutter: keep up to top 3 genuinely triggered recommendations
        out: list[dict[str, Any]] = []
        for cand in candidates[:3]:
            matches = ExpertMatcher.find_matching_experts(
                db, domain=domain, query=cand["match_query"], limit=2
            )
            verified_contacts = [
                {
                    "id": exp.id,
                    "full_name": exp.full_name,
                    "domain": exp.domain,
                    "specialization": exp.specialization,
                    "location": exp.location,
                    "experience_years": exp.experience_years,
                    "availability": exp.availability,
                    "phone_number": exp.phone_number,
                    "is_verified": bool(exp.is_verified),
                }
                for exp in matches
            ]
            no_contact_note = (
                ""
                if verified_contacts
                else (
                    f"No verified specialist contact is currently listed in the ClarityFlow directory for "
                    f"{cand['expertise']}. Required expertise is shown above without inventing contact details."
                )
            )
            out.append(
                {
                    "key": cand["key"],
                    "expertise": cand["expertise"],
                    "reason": cand["reason"],
                    "areas_for_review": cand["areas_for_review"],
                    "related_requirement_codes": cand["related_requirement_codes"],
                    "related_question_ids": cand["related_question_ids"],
                    "importance": cand["importance"],
                    "suggested_next_action": cand["suggested_next_action"],
                    "decision_status": saved_decisions.get(cand["key"], "active"),
                    "disclaimer": "Recommendation is based on identified project requirements. It is not a certification or compliance assessment.",
                    "verified_contacts": verified_contacts,
                    "no_verified_contact_note": no_contact_note,
                }
            )
        return out

    @classmethod
    def assess_project_readiness(
        cls,
        db: Session,
        project: Project,
        budget_assessment: dict[str, Any] | None = None,
        expert_recommendations: list[dict[str, Any]] | None = None,
    ) -> tuple[dict[str, Any], dict[str, Any]]:
        reqs = list(project.requirements or [])
        questions = list(project.clarifications or [])
        deliverables = list(project.deliverables or [])
        links = list(project.links or [])
        impact_flags = list(project.impact_flags or [])
        change_reqs = list(getattr(project, "change_requests", None) or [])
        pending_crs = [cr for cr in change_reqs if cr.status == "pending"]
        unmapped_or_uncriteria_reqs = [
            r for r in reqs
            if r.status in {"confirmed", "client_selected"}
            and not any(
                (d.requirement_id == r.id or r.code in (d.related_requirement_codes or []))
                and bool((d.acceptance_criteria or "").strip())
                for d in deliverables
            )
        ]

        if budget_assessment is None:
            budget_assessment = BudgetFeasibilityEngine.assess_project(db, project)
        if expert_recommendations is None:
            expert_recommendations = cls.build_expert_recommendations(db, project)

        confirmed_reqs = [r for r in reqs if r.status in {"confirmed", "client_selected"}]
        conflicting_reqs = [r for r in reqs if r.status == "conflicting"]
        missing_or_ambig_reqs = [r for r in reqs if r.status in {"missing", "ambiguous", "unresolved"}]
        inferred_reqs = [r for r in reqs if r.status == "inferred"]
        nfr_security_reqs = [r for r in reqs if r.category in {"non_functional", "security_compliance"}]

        critical_pending_qs = [q for q in questions if q.status == "pending" and q.priority == "critical"]
        other_pending_qs = [q for q in questions if q.status == "pending" and q.priority != "critical"]
        deferred_qs = [q for q in questions if q.status in {"deferred", "dismissed"}]
        open_impacts = [f for f in impact_flags if f.status == "open"]
        approved_deliverables = [d for d in deliverables if d.is_confirmed or d.approval_status == "approved"]

        budget_status = str(budget_assessment.get("feasibility_status") or "Insufficient Information")
        timeline_status = str(budget_assessment.get("timeline_budget_joint_assessment") or "insufficient_information")

        blocking_reasons: list[str] = []
        warnings: list[str] = []
        recommended_actions: list[str] = []

        if not reqs or len(confirmed_reqs) == 0:
            blocking_reasons.append("No confirmed project requirements exist yet.")
            recommended_actions.append("Submit a project request and confirm core requirements in Step 3.")
        if conflicting_reqs:
            blocking_reasons.append(f"{len(conflicting_reqs)} conflicting requirement statement(s) must be resolved.")
            recommended_actions.append("Resolve conflicting requirements in Review Analysis or Clarify Questions.")
        if critical_pending_qs:
            blocking_reasons.append(f"{len(critical_pending_qs)} essential planning question(s) remain unanswered.")
            recommended_actions.append("Answer essential security/scope/privacy questions in Step 4.")
        if pending_crs:
            blocking_reasons.append(
                f"{len(pending_crs)} scope change request(s) await owner approval after brief freeze."
            )
            recommended_actions.append("Review and approve/reject pending scope change requests in Step 5.")
        if budget_status == "Unrealistic":
            blocking_reasons.append(
                f"Proposed budget ({budget_assessment.get('client_budget_display')}) is substantially below the estimated scope ({budget_assessment.get('estimated_range_display')})."
            )
            recommended_actions.append("Reduce Phase 1 scope or adjust the target budget before development planning.")

        if project.domain in _SENSITIVE_PRIVACY_DOMAINS:
            sec_pending = [
                q for q in critical_pending_qs + other_pending_qs
                if any(k in f"{q.question_text} {q.slot_name or ''}".lower() for k in ("privacy", "hipaa", "consent", "emergency", "security", "access"))
            ]
            if sec_pending or not nfr_security_reqs:
                warnings.append(
                    f"{project.domain} project still lacks explicit decisions on data privacy, consent, or access controls."
                )
                recommended_actions.append("Confirm privacy, consent, and emergency access policies with stakeholders.")

        if other_pending_qs:
            warnings.append(f"{len(other_pending_qs)} clarification question(s) are still pending.")
        if deferred_qs:
            warnings.append(f"{len(deferred_qs)} question(s) were deferred / marked 'Not sure yet'.")
        if missing_or_ambig_reqs:
            warnings.append(f"{len(missing_or_ambig_reqs)} requirement(s) still need specification clarity.")
        if inferred_reqs:
            warnings.append(f"{len(inferred_reqs)} system-inferred assumption(s) remain unconfirmed.")
        if open_impacts:
            warnings.append(f"{len(open_impacts)} downstream change-impact flag(s) have not been reviewed.")
        if deliverables and len(approved_deliverables) < len(deliverables):
            warnings.append(
                f"Only {len(approved_deliverables)} of {len(deliverables)} deliverables are confirmed."
            )
        if budget_status in {"Underestimated", "Tight"}:
            warnings.append(
                f"Budget feasibility is {budget_status} against estimated {budget_assessment.get('estimated_range_display')}."
            )
        if timeline_status == "not_jointly_achievable":
            warnings.append("Requested deadline and scope/budget are misaligned without Phase 1 prioritisation.")
        if unmapped_or_uncriteria_reqs:
            warnings.append(
                f"{len(unmapped_or_uncriteria_reqs)} confirmed requirement(s) still lack mapped deliverables with confirmed acceptance criteria."
            )
            recommended_actions.append("Confirm proposed acceptance criteria & deliverables in Deliverables & Criteria.")

        active_important_experts = [
            e for e in expert_recommendations if e.get("importance") == "important" and e.get("decision_status") == "active"
        ]
        if active_important_experts:
            warnings.append(
                f"Specialist review recommended: {', '.join(e['expertise'] for e in active_important_experts)}."
            )

        if blocking_reasons:
            readiness_state = "Not ready due to critical unresolved issues"
            summary = "ClarityFlow found critical unresolved conflicts, missing essential decisions, or major feasibility blockers."
        elif other_pending_qs or len(missing_or_ambig_reqs) >= 2 or budget_status == "Underestimated":
            readiness_state = "Needs further clarification"
            summary = "Core ideas are captured, but unanswered questions or scope/budget gaps should be settled before final handoff."
        elif warnings:
            readiness_state = "Ready with outstanding decisions"
            summary = "Main workflows are confirmed, though deferred choices, unapproved deliverables, or advisory checks remain documented."
        else:
            readiness_state = "Ready for development planning"
            summary = "Requirements, essential security/domain decisions, deliverables, and feasibility checks are aligned for build planning."

        if not recommended_actions and warnings:
            recommended_actions.append("Review open assumptions and confirm deliverables before signing off the Project Brief.")
        elif not recommended_actions:
            recommended_actions.append("Review the final Project Brief in Step 5 and explicitly approve scope for handoff.")

        checks = [
            {
                "dimension": "Requirements & Conflicts",
                "status": "fail" if (conflicting_reqs or not confirmed_reqs) else ("warn" if missing_or_ambig_reqs else "pass"),
                "detail": f"{len(confirmed_reqs)} confirmed, {len(conflicting_reqs)} conflicts, {len(missing_or_ambig_reqs)} need clarity",
            },
            {
                "dimension": "Critical & Open Questions",
                "status": "fail" if critical_pending_qs else ("warn" if (other_pending_qs or deferred_qs) else "pass"),
                "detail": f"{len(critical_pending_qs)} essential pending, {len(other_pending_qs)} pending, {len(deferred_qs)} deferred",
            },
            {
                "dimension": "Security & Privacy",
                "status": "warn" if (project.domain in _SENSITIVE_PRIVACY_DOMAINS and not any(r.status in {"confirmed", "client_selected"} for r in nfr_security_reqs)) else ("pass" if nfr_security_reqs else "warn"),
                "detail": f"{len(nfr_security_reqs)} security/NFR rule(s) captured",
            },
            {
                "dimension": "Dependencies & Change Impact",
                "status": "warn" if open_impacts else "pass",
                "detail": f"{len(links)} dependency link(s), {len(open_impacts)} open impact flag(s)",
            },
            {
                "dimension": "Deliverables Clarity",
                "status": "warn" if (not deliverables or len(approved_deliverables) < len(deliverables)) else "pass",
                "detail": f"{len(approved_deliverables)}/{len(deliverables)} deliverables confirmed",
            },
            {
                "dimension": "Budget & Timeline Feasibility",
                "status": "fail" if budget_status == "Unrealistic" else ("warn" if budget_status in {"Underestimated", "Tight", "Insufficient Information"} or timeline_status == "not_jointly_achievable" else "pass"),
                "detail": f"Budget: {budget_status} · Timeline alignment: {timeline_status.replace('_', ' ')}",
            },
            {
                "dimension": "Scope Freeze & Change Control",
                "status": "fail" if pending_crs else "pass",
                "detail": (
                    f"{len(pending_crs)} change request(s) pending approval"
                    if pending_crs
                    else f"{len(change_reqs)} processed change request(s)"
                ),
            },
            {
                "dimension": "Acceptance Criteria Traceability",
                "status": "warn" if unmapped_or_uncriteria_reqs else "pass",
                "detail": (
                    f"{len(unmapped_or_uncriteria_reqs)} requirement(s) missing mapped criteria"
                    if unmapped_or_uncriteria_reqs
                    else "Confirmed requirements mapped to testable criteria"
                ),
            },
        ]

        if blocking_reasons:
            health_status = "At Risk"
        elif warnings or unmapped_or_uncriteria_reqs or active_important_experts:
            health_status = "Attention Needed"
        else:
            health_status = "Healthy"

        readiness_out = {
            "readiness_state": readiness_state,
            "health_status": health_status,
            "summary": summary,
            "blocking_reasons": blocking_reasons,
            "warnings": warnings,
            "recommended_actions": recommended_actions[:5],
            "checks": checks,
        }

        # Build honest, requirement-grounded Developer & Resource Plan (indicative, never mandatory)
        ctx = dict(project.detected_context or {})
        params = dict(budget_assessment.get("parameters_used") or {})
        mod_count = int(params.get("modules_count") or max(1, len(confirmed_reqs) // 3))
        integ_count = int(params.get("integrations_count") or sum(1 for r in reqs if r.category == "integration"))
        has_security = len(nfr_security_reqs) > 0 or project.domain in _SENSITIVE_PRIVACY_DOMAINS

        complexity = "Low"
        if len(reqs) >= 25 or mod_count >= 5 or integ_count >= 3:
            complexity = "High"
        elif len(reqs) >= 10 or mod_count >= 3 or integ_count >= 1:
            complexity = "Medium"

        roles = [
            {"role": "Frontend Developer (React / TypeScript)", "count": 2 if complexity == "High" else 1, "skills": ["React", "TypeScript", "Accessible responsive UI"], "why": "Builds customer and staff workflows."},
            {"role": "Backend API Developer (FastAPI / PostgreSQL)", "count": 2 if complexity == "High" else 1, "skills": ["Python / FastAPI", "PostgreSQL", "Transactional APIs"], "why": "Implements core business logic, audit trails, and role access."},
            {"role": "QA Engineer", "count": 1, "skills": ["End-to-end testing", "Regression validation"], "why": "Verifies workflows, permissions, and edge cases before launch."},
        ]
        if len(reqs) >= 8:
            roles.append({"role": "UI/UX Designer", "count": 1, "skills": ["Workflow wireframing", "Usability testing"], "why": "Simplifies multi-role journeys and forms."})
        if has_security or integ_count >= 2:
            roles.append({"role": "Security & Integration Engineer (Part-time / Review)", "count": 1, "skills": ["RBAC", "Encryption", "Webhook / API integrations"], "why": "Validates data protection, compliance controls, and third-party APIs."})

        integrations = [r.title for r in reqs if r.category == "integration"][:6]
        arch_options = [
            "Modular Monolith (React SPA + REST API + Relational PostgreSQL) — recommended starting baseline for fast, reliable delivery.",
        ]
        if integ_count >= 2:
            arch_options.append("Asynchronous Background Worker Queue for notifications, external API retries, and heavy exports.")
        if complexity == "High":
            arch_options.append("Staged Multi-Phase Release (Phase 1 MVP core workflows, Phase 2 analytics & secondary integrations).")

        dev_plan_out = {
            "complexity_level": complexity,
            "recommended_roles": roles,
            "architecture_options": arch_options,
            "technical_dependencies_count": len(links),
            "key_integrations": integrations,
            "security_considerations": [r.title for r in nfr_security_reqs[:5]] or (
                [f"Role-based access control, encryption at rest/in transit, and audit logging recommended for {project.domain}."]
            ),
            "indicative_note": "Indicative planning guidance derived from your extracted scope — not a binding quotation or mandatory architecture.",
        }

        return readiness_out, dev_plan_out
