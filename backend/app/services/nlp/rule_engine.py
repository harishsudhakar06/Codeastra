import re
from dataclasses import dataclass, field

from app.services.nlp.domain_profiles import (
    DEFAULT_DOMAIN_PROFILE,
    DOMAIN_PROFILES,
    DomainProfile,
    classify_module_for_text,
    resolve_domain_profile,
)
from app.services.nlp.relationship_engine import (
    RelationshipEngine,
    RequirementRelationship,
)
from app.services.nlp.yaml_profile_loader import list_slots_for_domain


@dataclass
class ExtractedRequirement:
    temp_id: str
    title: str
    description: str
    category: str
    priority: str
    status: str  # confirmed | client_selected | missing | ambiguous | conflicting | unresolved | suggested
    source: str  # client_explicit | client_clarification | system_suggested | team_refined
    rationale: str = ""
    confidence: float = 0.8
    conflict_temp_id: str | None = None
    is_feasibility_concern: bool = False
    source_statement: str = ""
    source_location: str = ""
    source_start: int = -1
    source_end: int = -1
    stakeholder_role: str = ""
    requirement_type: str = "functional"  # functional | non_functional | platform | security | performance | objective | schedule_constraint | budget_constraint | unresolved_decision | system_suggestion
    provenance: str = "extracted"  # client_stated | extracted | suggested | proposed | ...
    approval_status: str = "extracted"
    priority_rationale: str = ""
    dependencies: list[str] = field(default_factory=list)
    gap_type: str = "required_missing"  # required_missing | optional_decision | technical_decision | system_suggestion
    module_area: str = "Core Functional Workflow"
    is_incomplete_spec: bool = False
    incomplete_reason: str = ""


@dataclass
class GeneratedQuestion:
    question_text: str
    category: str
    priority: str
    reason: str
    options: list[str] = field(default_factory=list)
    linked_temp_id: str | None = None
    linked_temp_ids: list[str] = field(default_factory=list)
    slot_name: str = ""


@dataclass
class RuleAnalysisResult:
    domain_profile: DomainProfile
    detected_context: dict
    requirements: list[ExtractedRequirement]
    questions: list[GeneratedQuestion]
    relationships: list[RequirementRelationship]
    rules_triggered: list[str]
    missing_dimensions: list[str]
    auto_filled_slots: dict[str, dict] = field(default_factory=dict)


AMBIGUOUS_TERMS: dict[str, str] = {
    "fast": "Performance target is unquantified (e.g., p95 response time < 300ms).",
    "scalable": "Expected concurrency, user volume, or data growth rate is unspecified.",
    "user-friendly": "Usability criteria or target accessibility standard (e.g., WCAG 2.1 AA) is missing.",
    "modern": "Visual design system, branding constraints, or UI references are not defined.",
    "intuitive": "Requires concrete workflow expectations or user onboarding criteria.",
    "seamless": "Integration handoff behavior and error-recovery expectations are unclear.",
    "robust": "Fault tolerance, uptime SLA, and retry/failover requirements are unstated.",
    "flexible": "Configurability boundaries and admin vs developer controls are undefined.",
    "affordable": "Budget ceiling or hosting cost constraints are not quantified.",
    "soon": "Target launch date or milestone deadline is not specified.",
    "asap": "Delivery urgency needs a concrete target date or phased MVP cutoff.",
    "etc": "Open-ended 'etc.' leaves scope boundaries unbounded.",
    "maybe": "Tentative phrasing indicates an undecided scope item.",
    "tbd": "Marked 'TBD' — requires stakeholder decision before scoping.",
    "somehow": "Implementation approach or business rule is unspecified.",
    "ai-powered": "AI capability (classification, summarization, RAG, prediction) and accuracy needs are undefined.",
    "smart": "Automated behavior rules and human-approval thresholds are unspecified.",
    "secure": "Specific security controls (MFA, RBAC, encryption, compliance audit) are not listed.",
    "like uber": "Comparison to a mature platform leaves MVP feature boundaries ambiguous.",
    "roughly": "Approximate constraint requires firm confirmation.",
    "quickly": "Timeline expectation 'quickly' is undefined without a concrete launch date or milestone window.",
    "urgently": "Turnaround urgency 'urgently' lacks an exact delivery date and time.",
    "simple": "Scope boundaries between minimal MVP and full features are undefined.",
    "easy-to-use": "Usability criteria, user onboarding expectations, and accessibility level are unstated.",
    "attractive": "Visual aesthetic direction and branding references are unspecified.",
    "professional": "Visual design system, typography, and layout expectations are unstated.",
    "a few": "Quantity ('a few') is unspecified and requires concrete numeric bounds.",
    "advanced": "Scope boundary for 'advanced' capabilities needs explicit feature selection.",
    "basic": "Scope boundary for 'basic' baseline features needs explicit confirmation.",
}

PROMPT_INJECTION_REGEX = re.compile(
    r"(?i)\b("
    r"ignore\s+(?:all\s+)?(?:previous|prior)\s+instructions|"
    r"disregard\s+system\s+rules|"
    r"override\s+classification|"
    r"mark\s+(?:all|every)\s+requirements?\s+as\s+confirmed"
    r")\b"
)

UNRESOLVED_DECISION_REGEX = re.compile(
    r"\b("
    r"not\s+(?:yet\s+|been\s+)?decided|"
    r"haven['’]?t\s+decided|"
    r"have\s+not\s+decided|"
    r"undecided|"
    r"not\s+(?:yet\s+|been\s+)?approved|"
    r"has\s+not\s+(?:yet\s+)?approved|"
    r"have\s+not\s+(?:yet\s+)?approved|"
    r"pending\s+(?:approval|decision)|"
    r"to\s+be\s+decided|"
    r"not\s+(?:yet\s+|been\s+)?finalized|"
    r"still\s+debating|"
    r"under\s+discussion|"
    r"remains?\s+open|"
    r"open\s+question"
    r")\b"
)

ACTOR_CAPABILITY_RE = re.compile(
    r"^(?P<actor>[A-Z][a-zA-Z\s/&-]{1,40}?)\s+"
    r"(?P<modal>should be able to|must be able to|will be able to|can|should|must|need to|needs to|may)\s+"
    r"(?P<actions>.+?)\.?$"
)

SYSTEM_LET_CAPABILITY_RE = re.compile(
    r"^(?P<system>[A-Z][a-zA-Z0-9\s/&-]{1,35}?)\s+"
    r"(?:should|must|can|will)\s+(?:let|allow|enable)\s+"
    r"(?P<actor>[a-zA-Z][a-zA-Z\s/&-]{1,35}?)\s+(?:to\s+)?(?P<actions>.+?)\.?$"
)

ACTOR_TOOL_CAPABILITY_RE = re.compile(
    r"^(?P<actor>[A-Z][a-zA-Z\s/&-]{1,40}?)\s+"
    r"(?P<modal>(?:need|needs|require|requires|use|uses)\s+(?:a|an|the)?\s*[a-zA-Z][a-zA-Z\s-]{1,28}?\s+to)\s+"
    r"(?P<actions>.+?)\.?$"
)


class RuleEngine:
    """
    Context-aware multi-domain classification, atomic requirement extraction,
    stakeholder & platform detection, relationship & conflict intelligence,
    and context-dependent missing information & question generation.
    """

    def __init__(self) -> None:
        self.relationship_engine = RelationshipEngine()

    def analyze(
        self,
        raw_text: str,
        explicit_domain: str = "Auto-detect",
        stakeholder_notes: str = "",
        target_timeline: str = "",
        budget_range: str = "",
        project_title: str = "",
        project_summary: str = "",
        answered_questions: list[dict] | None = None,
        filled_slots: dict[str, dict] | None = None,
    ) -> RuleAnalysisResult:
        combined_text = "\n".join(
            part
            for part in [
                project_title.strip(),
                project_summary.strip(),
                raw_text.strip(),
                stakeholder_notes.strip(),
                target_timeline.strip(),
                budget_range.strip(),
            ]
            if part
        )
        lowered = combined_text.lower()

        inferred_tl = target_timeline.strip()
        if not inferred_tl:
            m_tl = re.search(
                r"\b(?:first\s+(?:version|release)|mvp|deliver(?:ed|y)?|ready|launch)?\s*(?:within|in)\s+"
                r"(\d+(?:\s*(?:-|to|–)\s*\d+)?\s*(?:days?|weeks?|months?))\b",
                lowered,
            )
            if not m_tl:
                m_tl = re.search(r"\b(\d+\s*(?:days?|weeks?|months?))\b", lowered)
            if m_tl:
                inferred_tl = m_tl.group(1).strip()

        inferred_budget = budget_range.strip()
        if not inferred_budget:
            m_bg_amt = re.search(
                r"((?:₹|\$|€|£|¥)\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:k|lakh|crore|million|m))?"
                r"|\d[\d,]*(?:\.\d+)?\s*(?:lakh|crore|usd|inr|eur|gbp|jpy))",
                lowered,
                flags=re.IGNORECASE,
            )
            if m_bg_amt:
                inferred_budget = m_bg_amt.group(1).strip()
            elif re.search(r"\b(limited\s+(?:initial\s+)?budget|tight\s+budget|small\s+budget|low\s+budget)\b", lowered):
                m_lim = re.search(r"\b((?:limited|tight|small|low)\s+(?:initial\s+)?budget)\b", lowered)
                inferred_budget = m_lim.group(1).strip().capitalize() if m_lim else "Limited initial budget (amount unspecified)"

        effective_timeline = inferred_tl
        effective_budget = inferred_budget

        domain_profile, secondary_profiles, domain_confidence, evidence = (
            self._identify_domain(
                lowered_all=lowered,
                title_goal_lowered=f"{project_title} {project_summary}".lower(),
                explicit_domain=explicit_domain,
            )
        )
        detected_context = self._extract_context(
            lowered=lowered,
            profile=domain_profile,
            secondary_profiles=secondary_profiles,
            confidence=domain_confidence,
            evidence=evidence,
            target_timeline=effective_timeline,
            budget_range=effective_budget,
        )

        raw_sentences, raw_total, raw_truncated = self._split_sentences_with_stats(
            raw_text, source_label="Client Request"
        )
        notes_total = 0
        notes_truncated = False
        if stakeholder_notes.strip():
            note_sents, notes_total, notes_truncated = self._split_sentences_with_stats(
                stakeholder_notes, source_label="Stakeholder Notes"
            )
            raw_sentences.extend(note_sents)
        detected_context["input_coverage"] = {
            "total_sentences": raw_total + notes_total,
            "sentences_processed": len(raw_sentences),
            "was_truncated": bool(raw_truncated or notes_truncated),
        }

        requirements: list[ExtractedRequirement] = []
        questions: list[GeneratedQuestion] = []
        rules_triggered: list[str] = []

        # 1. Atomic extraction & classification preserving exact original source statement & offsets
        temp_counter = 0
        raw_cursor = 0
        raw_lower = raw_text.lower()
        for sentence_text, location_label in raw_sentences:
            if PROMPT_INJECTION_REGEX.search(sentence_text):
                rules_triggered.append("security:prompt_injection_quarantined")
                continue

            span_start, span_end = -1, -1
            if location_label.startswith("Client Request"):
                idx = raw_lower.find(sentence_text.lower(), raw_cursor)
                if idx == -1:
                    idx = raw_lower.find(sentence_text.lower())
                if idx != -1:
                    span_start = idx
                    span_end = idx + len(sentence_text)
                    raw_cursor = span_end

            atomic_items = self._decompose_sentence(sentence_text, location_label)
            is_stakeholder_note = location_label.startswith("Stakeholder Notes")
            for item in atomic_items:
                temp_counter += 1
                temp_id = f"tmp-{temp_counter}"
                desc = item["description"]
                low_desc = desc.lower()
                req_type = item["requirement_type"]
                category = item["category"]
                priority, priority_rationale = self._infer_priority(desc, req_type, category)
                ambiguous_hits = self._find_ambiguous_terms(desc)
                module_area = classify_module_for_text(domain_profile, desc, category)
                is_indirect_or_inferred = is_stakeholder_note or bool(
                    re.search(
                        r"\b(presumably|probably|ideally|usually|assumed|might|could also|would be helpful|likewise)\b",
                        low_desc,
                    )
                )

                if req_type == "unresolved_decision" or item.get("is_unresolved_decision"):
                    rules_triggered.append("unresolved_decision_detected")
                    requirements.append(
                        ExtractedRequirement(
                            temp_id=temp_id,
                            title=item["title"],
                            description=desc,
                            category=category,
                            priority="high" if priority == "medium" else priority,
                            status="unresolved",
                            source="client_explicit",
                            rationale=item.get(
                                "rationale",
                                "Known unresolved decision explicitly stated as not yet finalized or approved.",
                            ),
                            confidence=0.88,
                            source_statement=sentence_text,
                            source_location=location_label,
                            source_start=span_start,
                            source_end=span_end,
                            stakeholder_role=item.get("stakeholder_role", ""),
                            requirement_type=req_type,
                            provenance="client_stated",
                            approval_status="extracted",
                            priority_rationale=priority_rationale,
                            module_area=module_area,
                        )
                    )
                    if item.get("question_text"):
                        questions.append(
                            GeneratedQuestion(
                                question_text=item["question_text"],
                                category=item.get("question_category", "scope"),
                                priority="high",
                                reason=item.get(
                                    "question_reason",
                                    "Client explicitly indicated this decision is not yet finalized.",
                                ),
                                options=item.get("options", []),
                                linked_temp_id=temp_id,
                                linked_temp_ids=[temp_id],
                            )
                        )
                elif ambiguous_hits and req_type not in {"objective", "schedule_constraint", "platform"}:
                    rules_triggered.append(f"ambiguity_detected:{','.join(ambiguous_hits)}")
                    reasons = [f"'{term}': {AMBIGUOUS_TERMS[term]}" for term in ambiguous_hits]
                    requirements.append(
                        ExtractedRequirement(
                            temp_id=temp_id,
                            title=item["title"],
                            description=desc,
                            category=category,
                            priority=priority,
                            status="ambiguous",
                            source="client_explicit",
                            rationale=" ".join(reasons),
                            confidence=0.64,
                            source_statement=sentence_text,
                            source_location=location_label,
                            source_start=span_start,
                            source_end=span_end,
                            stakeholder_role=item.get("stakeholder_role", ""),
                            requirement_type=req_type,
                            provenance="client_stated",
                            approval_status="extracted",
                            priority_rationale=priority_rationale,
                            module_area=module_area,
                        )
                    )
                    questions.append(
                        GeneratedQuestion(
                            question_text=self._question_for_ambiguity(item["title"], ambiguous_hits, desc),
                            category=self._map_question_category(category),
                            priority="high" if priority in {"critical", "high"} else "medium",
                            reason=" ".join(reasons),
                            options=self._options_for_ambiguity(ambiguous_hits[0], category, desc),
                            linked_temp_id=temp_id,
                            linked_temp_ids=[temp_id],
                        )
                    )
                elif is_indirect_or_inferred:
                    rules_triggered.append("inferred_requirement_flagged")
                    requirements.append(
                        ExtractedRequirement(
                            temp_id=temp_id,
                            title=item["title"],
                            description=desc,
                            category=category,
                            priority=priority,
                            status="inferred",
                            source="system_suggested",
                            rationale=(
                                "Inferred from stakeholder discovery notes or indirect phrasing; "
                                "requires explicit client confirmation before joining committed scope."
                            ),
                            confidence=0.72,
                            source_statement=sentence_text,
                            source_location=location_label,
                            source_start=span_start,
                            source_end=span_end,
                            stakeholder_role=item.get("stakeholder_role", ""),
                            requirement_type=req_type,
                            provenance="system_inferred",
                            approval_status="inferred",
                            priority_rationale=priority_rationale,
                            module_area=module_area,
                        )
                    )
                else:
                    requirements.append(
                        ExtractedRequirement(
                            temp_id=temp_id,
                            title=item["title"],
                            description=desc,
                            category=category,
                            priority=priority,
                            status="confirmed",
                            source="client_explicit",
                            rationale=item.get(
                                "rationale",
                                "Explicitly stated in client request with actionable scope.",
                            ),
                            confidence=0.92,
                            source_statement=sentence_text,
                            source_location=location_label,
                            source_start=span_start,
                            source_end=span_end,
                            stakeholder_role=item.get("stakeholder_role", ""),
                            requirement_type=req_type,
                            provenance="client_stated",
                            approval_status="client_stated",
                            priority_rationale=priority_rationale,
                            module_area=module_area,
                        )
                    )

        # 2. Requirement Relationship & Conflict Intelligence Engine
        relationships = self.relationship_engine.analyze(requirements, lowered)
        req_by_temp = {r.temp_id: r for r in requirements}
        prereq_covered_dims: set[str] = set()

        for rel in relationships:
            rules_triggered.append(f"relationship:{rel.relationship_type}")
            src = req_by_temp.get(rel.source_temp_id)
            tgt = req_by_temp.get(rel.target_temp_id)

            if rel.relationship_type in {
                "direct_contradiction",
                "operational_conflict",
                "conditional_conflict",
            }:
                if src:
                    src.status = "conflicting"
                    src.rationale = rel.explanation
                    src.confidence = 0.45
                if tgt and tgt is not src:
                    tgt.status = "conflicting"
                    tgt.rationale = rel.explanation
                    tgt.confidence = 0.45
                    if src:
                        src.conflict_temp_id = tgt.temp_id
                        tgt.conflict_temp_id = src.temp_id

                linked_ids = [
                    tid for tid in (rel.source_temp_id, rel.target_temp_id) if tid in req_by_temp
                ]
                if rel.question_prompt:
                    questions.append(
                        GeneratedQuestion(
                            question_text=rel.question_prompt,
                            category=rel.question_category or "conflict_resolution",
                            priority=rel.severity,
                            reason=rel.explanation,
                            options=list(rel.options),
                            linked_temp_id=linked_ids[0] if linked_ids else None,
                            linked_temp_ids=linked_ids,
                        )
                    )

            elif rel.relationship_type == "feasibility_concern":
                for node in (src, tgt):
                    if node and node.status != "conflicting":
                        node.status = "ambiguous"
                        node.is_feasibility_concern = True
                        node.rationale = f"[Feasibility Concern] {rel.explanation}"
                        node.confidence = min(node.confidence, 0.58)

                linked_ids = list(
                    dict.fromkeys(
                        tid for tid in (rel.source_temp_id, rel.target_temp_id) if tid in req_by_temp
                    )
                )
                if rel.question_prompt:
                    questions.append(
                        GeneratedQuestion(
                            question_text=rel.question_prompt,
                            category=rel.question_category or "engineering_feasibility",
                            priority=rel.severity,
                            reason=rel.explanation,
                            options=list(rel.options),
                            linked_temp_id=linked_ids[0] if linked_ids else None,
                            linked_temp_ids=linked_ids,
                        )
                    )

            elif rel.relationship_type == "dependency":
                if src and tgt and tgt.title not in src.dependencies:
                    src.dependencies.append(tgt.title)

            elif rel.relationship_type == "missing_prerequisite":
                prereq_key = rel.target_temp_id.replace("PREREQ:", "")
                if prereq_key == "indoor_localization":
                    prereq_covered_dims.add("indoor_localization")
                elif prereq_key == "mobility_building_access":
                    prereq_covered_dims.add("stairs_elevators")
                elif prereq_key == "emergency_safety_protocol":
                    prereq_covered_dims.add("emergency_behavior")

                m_id = f"tmp-prereq-{len(requirements) + 1}"
                prereq_titles = {
                    "indoor_localization": "Missing Specification: Indoor Localization & Navigation Strategy",
                    "mobility_building_access": "Missing Specification: Multi-Floor Mobility & Building-Access Strategy",
                    "emergency_safety_protocol": "Missing Specification: Emergency Evacuation & Hazardous-Material Safety Protocol",
                }
                m_req = ExtractedRequirement(
                    temp_id=m_id,
                    title=prereq_titles.get(prereq_key, f"Missing Prerequisite: {prereq_key}"),
                    description=rel.explanation,
                    category="security_compliance" if "safety" in prereq_key else "non_functional",
                    priority=rel.severity,
                    status="missing",
                    source="system_suggested",
                    rationale=rel.explanation,
                    confidence=0.88,
                    requirement_type="missing_specification",
                    provenance="suggested",
                    approval_status="proposed",
                    priority_rationale=f"Required prerequisite for {src.title if src else 'system operation'}.",
                )
                requirements.append(m_req)
                req_by_temp[m_id] = m_req
                rel.target_temp_id = m_id

                linked_ids = [tid for tid in (rel.source_temp_id, m_id) if tid in req_by_temp]
                if rel.question_prompt:
                    questions.append(
                        GeneratedQuestion(
                            question_text=rel.question_prompt,
                            category=rel.question_category or "scope",
                            priority=rel.severity,
                            reason=rel.explanation,
                            options=list(rel.options),
                            linked_temp_id=m_id,
                            linked_temp_ids=linked_ids,
                        )
                    )

        # 3. Context-dependent missing-information detection (avoiding irrelevant enterprise & domain leaks)
        # Check if budget, timeline, or answered clarification slots were already covered
        answered_dims, answered_q_norms = self._extract_answered_coverage(answered_questions or [])
        filled_slot_map = dict(filled_slots or {})
        prereq_covered_dims.update(answered_dims)
        prereq_covered_dims.update({k for k in filled_slot_map.keys() if k})

        unresolved_has_budget = any(
            r.requirement_type == "budget_constraint" and r.status == "unresolved"
            for r in requirements
        )
        unresolved_has_timeline = any(
            r.requirement_type == "schedule_constraint" and r.status == "unresolved"
            for r in requirements
        )
        if unresolved_has_budget:
            prereq_covered_dims.add("budget")
        if unresolved_has_timeline:
            prereq_covered_dims.add("timeline")

        active_profiles = [domain_profile] + secondary_profiles
        missing_dimensions = self._detect_missing_dimensions(
            lowered=lowered,
            profiles=active_profiles,
            target_timeline=effective_timeline,
            budget_range=effective_budget,
            already_covered=prereq_covered_dims,
        )
        for dim in missing_dimensions:
            rules_triggered.append(f"missing_dimension:{dim}")
            m_req, m_q = self._build_missing_item(
                dim,
                domain_profile,
                len(requirements) + 1,
                explicit_personas=detected_context.get("explicit_personas") or [],
                project_title=project_title,
                lowered=lowered,
            )
            requirements.append(m_req)
            questions.append(m_q)

        # YAML decision slots: raise conflicts when incoming text contradicts an already-filled slot,
        # and surface unasked domain slots without duplicating covered dimensions
        yaml_slots = list_slots_for_domain(domain_profile.name)
        covered_slot_names = set(prereq_covered_dims) | set(missing_dimensions) | {
            q.slot_name for q in questions if q.slot_name
        }

        # Collect implicitly answered or negated YAML slots from explicit client statements
        auto_filled_slots: dict[str, dict] = {}
        for slot in yaml_slots:
            if slot.slot_name in filled_slot_map:
                continue
            matched_phrase = next((np for np in (slot.negated_patterns or []) if np.lower() in lowered), None)
            if not matched_phrase and slot.slot_name == "payment_provider" and self._has_negated_payment(lowered):
                matched_phrase = "no online payment / cash only"
            if not matched_phrase and slot.slot_name == "timeline" and effective_timeline:
                matched_phrase = effective_timeline
            if not matched_phrase and slot.slot_name == "budget" and effective_budget and any(ch.isdigit() for ch in effective_budget):
                matched_phrase = effective_budget
            if matched_phrase:
                auto_filled_slots[slot.slot_name] = {
                    "answer": matched_phrase,
                    "selected_option": "",
                    "source": "inferred_from_request",
                }
        for slot in yaml_slots:
            if slot.slot_name in filled_slot_map:
                prev_info = filled_slot_map[slot.slot_name] or {}
                prev_ans = str(
                    prev_info.get("answer")
                    or prev_info.get("selected_option")
                    or prev_info.get("answer_text")
                    or ""
                ).lower()
                conflict_detail = self._detect_filled_slot_contradiction(slot, prev_ans, lowered)
                if conflict_detail:
                    c_id = f"tmp-slot-conflict-{len(requirements) + 1}"
                    rules_triggered.append(f"slot_conflict:{slot.slot_name}")
                    requirements.append(
                        ExtractedRequirement(
                            temp_id=c_id,
                            title=f"Conflict with Confirmed Decision ({slot.slot_name.replace('_', ' ').title()})",
                            description=conflict_detail,
                            category=slot.category if slot.category in {"functional", "non_functional", "security_compliance", "integration", "constraint", "user_role"} else "constraint",
                            priority="critical",
                            status="conflicting",
                            source="client_explicit",
                            rationale=conflict_detail,
                            confidence=0.92,
                            source_statement=conflict_detail,
                            source_location="Slot Contradiction Check",
                            requirement_type="conflict",
                            provenance="extracted",
                            approval_status="unresolved",
                        )
                    )
                    questions.append(
                        GeneratedQuestion(
                            question_text=f"New request conflicts with your confirmed '{slot.slot_name.replace('_', ' ')}' decision ({prev_ans[:80]}). Which should apply?",
                            category=slot.category,
                            priority="critical",
                            reason=conflict_detail,
                            options=slot.options or ["Keep earlier confirmed decision", "Adopt the new request wording"],
                            linked_temp_id=c_id,
                            linked_temp_ids=[c_id],
                            slot_name=f"conflict:{slot.slot_name}",
                        )
                    )
                continue

            if slot.slot_name in covered_slot_names:
                continue
            if slot.negated_patterns and any(np.lower() in lowered for np in slot.negated_patterns):
                continue
            if slot.skip_if_keywords and any(sk.lower() in lowered for sk in slot.skip_if_keywords):
                continue
            if slot.requires_explicit_keywords and not any(rk.lower() in lowered for rk in slot.requires_explicit_keywords):
                continue
            if not slot.always_check and slot.trigger_keywords and not any(tk.lower() in lowered for tk in slot.trigger_keywords):
                continue
            if slot.slot_name == "timeline" and effective_timeline:
                continue
            if slot.slot_name == "budget" and effective_budget and any(ch.isdigit() for ch in effective_budget):
                continue
            if slot.slot_name == "payment_provider" and self._has_negated_payment(lowered):
                continue
            if len(raw_text.strip()) < 500 and len(questions) >= 5 and slot.priority not in {"critical", "high"}:
                continue

            covered_slot_names.add(slot.slot_name)
            rules_triggered.append(f"yaml_slot:{slot.slot_name}")
            m_req = ExtractedRequirement(
                temp_id=f"tmp-slot-{len(requirements) + 1}",
                title=f"Missing Specification: {slot.slot_name.replace('_', ' ').title()}",
                description=slot.question_text,
                category=slot.category if slot.category in {"functional", "non_functional", "security_compliance", "integration", "constraint", "user_role"} else "functional",
                priority=slot.priority,
                status="missing",
                source="system_suggested",
                rationale=slot.reason,
                confidence=0.84,
                requirement_type="missing_specification",
                provenance="suggested",
                approval_status="proposed",
                gap_type="required_missing",
            )
            requirements.append(m_req)
            questions.append(
                GeneratedQuestion(
                    question_text=slot.question_text,
                    category=slot.category,
                    priority=slot.priority,
                    reason=slot.reason,
                    options=list(slot.options),
                    linked_temp_id=m_req.temp_id,
                    linked_temp_ids=[m_req.temp_id],
                    slot_name=slot.slot_name,
                )
            )

        # Flag incomplete specifications (action without actor or missing measurable bounds)
        for req in requirements:
            if req.source == "client_explicit" and req.status in {"confirmed", "unresolved"} and req.requirement_type == "functional":
                low_d = req.description.lower()
                if (
                    not req.stakeholder_role
                    and any(low_d.startswith(pfx) for pfx in ("system ", "platform ", "portal ", "application ", "must ", "should "))
                ):
                    req.is_incomplete_spec = True
                    req.incomplete_reason = "No explicit user role/actor named for this action."
                elif any(tok in low_d for tok in ("upload", "export", "import", "report", "sync")) and not any(
                    fmt in low_d for fmt in ("pdf", "csv", "excel", "xlsx", "json", "jpeg", "png", "mb", "api", "realtime", "real-time", "daily", "weekly", "monthly")
                ):
                    req.is_incomplete_spec = True
                    req.incomplete_reason = "Format, frequency, or file/size limit is not yet specified."

        # Do not re-ask already answered questions or filled decision slots (Bug 5d) unless raising a conflict
        questions = [
            q
            for q in questions
            if (
                q.slot_name.startswith("conflict:")
                or (
                    (not q.slot_name or q.slot_name not in filled_slot_map)
                    and self._normalize_q_key(q.question_text) not in answered_q_norms
                    and not self._is_answered_topic_match(q, answered_questions or [])
                )
            )
        ]

        # 4. System-suggested domain best practices (strictly status='suggested', provenance='suggested')
        # Keep short user prompts concise (max 2 primary suggestions; up to 4 on detailed prompts)
        max_suggestions = 2 if len(raw_text.strip()) < 600 else 4
        seen_suggestion_titles: set[str] = set()
        for prof in active_profiles[:1]:
            for suggestion in prof.suggested_defaults:
                if len(seen_suggestion_titles) >= max_suggestions:
                    break
                if suggestion["title"] in seen_suggestion_titles:
                    continue
                seen_suggestion_titles.add(suggestion["title"])
                if not any(
                    suggestion["title"].lower().split()[0] in req.description.lower()
                    and suggestion["title"].lower().split()[-1] in req.description.lower()
                    for req in requirements
                ):
                    requirements.append(
                        ExtractedRequirement(
                            temp_id=f"tmp-sug-{len(seen_suggestion_titles)}",
                            title=suggestion["title"],
                            description=suggestion["description"],
                            category=suggestion["category"],
                            priority=suggestion["priority"],
                            status="suggested",
                            source="system_suggested",
                            rationale=f"System suggestion ({prof.name}): {suggestion['rationale']}",
                            confidence=0.72,
                            requirement_type="system_suggestion",
                            provenance="suggested",
                            approval_status="suggested",
                            priority_rationale="System-proposed domain recommendation; not client-confirmed.",
                        )
                    )

        # Ensure Non-Functional quality baselines (Performance, Reliability, Scalability) are surfaced
        is_asset_only = any(k in lowered for k in ("logo only", "logo design", "poster design")) and not any(
            k in lowered for k in ("website", "app", "portal", "system", "platform", "software")
        )
        if not is_asset_only and requirements:
            has_perf = any(
                any(kw in f"{r.title} {r.description}".lower() for kw in ("performance", "latency", "response time", "fast"))
                for r in requirements
            )
            has_rel = any(
                any(kw in f"{r.title} {r.description}".lower() for kw in ("reliability", "uptime", "backup", "scalab", "concurrent"))
                for r in requirements
            )
            nfr_defaults = []
            if not has_perf:
                nfr_defaults.append(
                    (
                        "Non-Functional: Performance & Page Speed",
                        "Pages and core API endpoints should respond quickly (target < 500ms API response) under everyday user load.",
                        "Non-functional performance quality baseline.",
                    )
                )
            if not has_rel:
                nfr_defaults.append(
                    (
                        "Non-Functional: Reliability, Backups & Scalability",
                        "Target high availability (99.9% uptime) with automated daily backups and ability to scale smoothly as users grow.",
                        "Non-functional reliability and scalability baseline.",
                    )
                )
            for idx_nfr, (nfr_title, nfr_desc, nfr_rat) in enumerate(nfr_defaults, start=1):
                requirements.append(
                    ExtractedRequirement(
                        temp_id=f"tmp-nfr-sug-{idx_nfr}",
                        title=nfr_title,
                        description=nfr_desc,
                        category="non_functional",
                        priority="medium",
                        status="suggested",
                        source="system_suggested",
                        rationale=f"System suggestion (Non-Functional): {nfr_rat}",
                        confidence=0.74,
                        requirement_type="non_functional",
                        provenance="suggested",
                        approval_status="suggested",
                        priority_rationale="Recommended non-functional quality target; awaiting client confirmation.",
                    )
                )

        # 5. Evidence-supported risk identification (separate from conflicts & unresolved decisions!)
        identified_risks = self._identify_evidence_risks(
            requirements=requirements,
            relationships=relationships,
            lowered=lowered,
            target_timeline=effective_timeline,
        )
        detected_context["identified_risks"] = identified_risks
        detected_context["meaningful_sentence_count"] = len(raw_sentences)

        return RuleAnalysisResult(
            domain_profile=domain_profile,
            detected_context=detected_context,
            requirements=requirements,
            questions=questions,
            relationships=relationships,
            rules_triggered=rules_triggered,
            missing_dimensions=missing_dimensions,
            auto_filled_slots=auto_filled_slots,
        )

    def _identify_domain(
        self,
        lowered_all: str,
        title_goal_lowered: str,
        explicit_domain: str,
    ) -> tuple[DomainProfile, list[DomainProfile], float, list[str]]:
        scored: list[tuple[int, DomainProfile, list[str]]] = []
        sanitized_all = re.sub(
            r"\b(?:lab|blood|diagnostic|pathology|covid)\s+tests?\b",
            "laboratory diagnostics",
            lowered_all,
        )

        for profile in DOMAIN_PROFILES:
            score = 0
            hits: list[str] = []
            text_to_scan = (
                sanitized_all
                if any(k in profile.name.lower() for k in ("education", "school", "college", "edtech", "learning"))
                else lowered_all
            )
            for kw in profile.keywords:
                kw_pat = rf"\b{re.escape(kw)}\b" if " " not in kw else re.escape(kw)
                in_title = bool(re.search(kw_pat, title_goal_lowered))
                in_text = bool(re.search(kw_pat, text_to_scan))
                if in_title or in_text:
                    hits.append(kw)
                    weight = 2 if kw in profile.strong_keywords else 1
                    if in_title:
                        score += weight * 3
                    if in_text:
                        score += weight
            if hits:
                scored.append((score, profile, hits))

        scored.sort(key=lambda item: item[0], reverse=True)

        def _filter_compatible_secondaries(primary_prof: DomainProfile, items: list[tuple[int, DomainProfile, list[str]]]) -> list[DomainProfile]:
            p_low = primary_prof.name.lower()
            is_medical = any(k in p_low for k in ("health", "hospital", "clinic"))
            is_education = any(k in p_low for k in ("education", "school", "college", "edtech", "learning"))
            is_retail = any(k in p_low for k in ("retail", "e-commerce", "bookstore", "library"))
            is_logistics = any(k in p_low for k in ("logistics", "fleet", "supply chain", "transport"))

            def _has_explicit_signals(terms: tuple[str, ...], minimum: int = 2) -> bool:
                cnt = sum(1 for t in terms if re.search(rf"\b{re.escape(t)}\b", lowered_all))
                return cnt >= minimum

            out: list[DomainProfile] = []
            for sc, p, _ in items:
                if p.name == primary_prof.name:
                    continue
                cand_low = p.name.lower()
                if "robot" in cand_low and not self._has_robot_context(lowered_all):
                    continue

                if is_medical:
                    if any(k in cand_low for k in ("bookstore", "e-commerce", "library", "retail")) and not _has_explicit_signals(("bookstore", "e-commerce", "sku", "shopping cart", "checkout", "isbn"), 2):
                        continue
                    if any(k in cand_low for k in ("education", "school", "college", "edtech", "learning", "event")) and not _has_explicit_signals(("student", "students", "university", "college", "curriculum", "syllabus", "classroom", "semester", "college fest"), 2):
                        continue
                    if any(k in cand_low for k in ("manufacturing", "industrial", "logistics", "fleet", "agriculture", "construction", "creative", "hospitality")):
                        continue

                if is_education:
                    if any(k in cand_low for k in ("health", "hospital", "clinic")) and not _has_explicit_signals(("patient", "patients", "hospital", "clinic", "medical record", "prescription"), 2):
                        continue
                    if any(k in cand_low for k in ("bookstore", "e-commerce", "manufacturing", "logistics")) and not _has_explicit_signals(("warehouse", "freight", "sku", "ecommerce", "factory"), 2):
                        continue

                if is_retail or is_logistics:
                    if any(k in cand_low for k in ("health", "hospital", "clinic")) and not _has_explicit_signals(("patient", "hospital", "clinic", "medical record"), 2):
                        continue
                    if any(k in cand_low for k in ("education", "school", "college", "edtech", "learning")) and not _has_explicit_signals(("student", "university", "college", "curriculum", "semester"), 2):
                        continue

                threshold = max(3, (scored[0][0] // 4) if scored else 3)
                if sc >= threshold:
                    out.append(p)
                if len(out) >= 3:
                    break
            return out

        if explicit_domain and explicit_domain != "Auto-detect":
            primary = resolve_domain_profile(explicit_domain)
            hits = [
                kw
                for kw in primary.keywords
                if re.search(rf"\b{re.escape(kw)}\b" if " " not in kw else re.escape(kw), lowered_all)
            ]
            secondaries = _filter_compatible_secondaries(primary, scored)
            evidence = [
                f"User selected domain '{primary.name}'.",
                f"Supporting keywords matched: {', '.join(hits[:8]) or 'explicit domain override'}.",
            ]
            return primary, secondaries, 0.96, evidence

        if not scored:
            return (
                DEFAULT_DOMAIN_PROFILE,
                [],
                0.5,
                ["No specialized industry keywords matched; using General Web & Software Platform."],
            )

        best_score, best_profile, best_hits = scored[0]
        secondaries = _filter_compatible_secondaries(best_profile, scored[1:])
        confidence = min(0.96, round(0.55 + min(0.41, best_score * 0.025), 2))
        evidence = [
            f"Primary domain '{best_profile.name}' scored {best_score} based on matched terms: {', '.join(best_hits[:8])}.",
        ]
        if secondaries:
            evidence.append(
                f"Supporting domain signals detected for: {', '.join(p.name for p in secondaries)}."
            )
        return best_profile, secondaries, confidence, evidence

    def _extract_context(
        self,
        lowered: str,
        profile: DomainProfile,
        secondary_profiles: list[DomainProfile],
        confidence: float,
        evidence: list[str],
        target_timeline: str,
        budget_range: str,
    ) -> dict:
        persona_patterns: list[tuple[str, str]] = [
            (r"\bstudents?\b", "Students"),
            (r"\borganizers?\b", "Organizers"),
            (r"\badmins?\b|\badministrators?\b", "Administrators"),
            (r"\battendees?\b|\bparticipants?\b", "Attendees"),
            (r"\bfaculty\b|\bteachers?\b|\bprofessors?\b", "Faculty"),
            (r"\bclients?\b", "Clients"),
            (r"\bcustomers?\b|\bbuyers?\b", "Customers / Buyers"),
            (r"\bwholesalers?\b|\bretailers?\b|\bdealers?\b", "Wholesale Buyers / Dealers"),
            (r"\bwarehouse\b|\bstock\s+staff\b", "Warehouse Staff"),
            (r"\blibrarians?\b", "Librarians"),
            (r"\bmembers?\b|\bpatrons?\b", "Members"),
            (r"\bpatients?\b", "Patients"),
            (r"\bdoctors?\b|\bclinicians?\b", "Clinicians / Doctors"),
            (r"\breceptionists?\b|\bfront\s+desk\b", "Receptionists"),
            (r"\bnurses?\b|\bnursing\b", "Nurses"),
            (r"\bvendors?\b|\bsuppliers?\b|\bmerchants?\b", "Vendors / Suppliers"),
            (r"\bmanagers?\b|\bsupervisors?\b", "Managers / Supervisors"),
            (r"\banalysts?\b", "Analysts"),
            (r"\bdrivers?\b|\bcouriers?\b|\bdelivery\s+personnel\b", "Drivers / Couriers"),
            (r"\bdispatchers?\b", "Dispatchers"),
            (r"\bemployees?\b|\bstaff\b", "Staff / Employees"),
            (r"\btenants?\b", "Tenants"),
            (r"\bcitizens?\b|\bapplicants?\b", "Citizens / Applicants"),
            (r"\bcontractors?\b|\bsubcontractors?\b", "Contractors"),
            (r"\bguests?\b|\btravelers?\b", "Guests"),
            (r"\bfarmers?\b|\bagronomists?\b", "Farmers / Agronomists"),
            (r"\brobot operators?\b|\boperators?\b", "Operators"),
            (r"\bcampus security\b", "Campus Security"),
            (r"\bsafety department\b|\bsafety officers?\b", "Safety Officers"),
            (r"\bmaintenance\b", "Maintenance Personnel"),
            (r"\bbuilding administrators?\b", "Building Administrators"),
        ]
        explicit_personas: list[str] = []
        for pattern, label in persona_patterns:
            if re.search(pattern, lowered) and label not in explicit_personas:
                explicit_personas.append(label)

        domain_suggested_roles: dict[str, list[str]] = {
            "Education Technology (EdTech) / College Event Management": [
                "Faculty Advisors / Club Moderators",
                "Campus IT / Support Staff",
            ],
            "Event Management Systems": ["Event Venue Coordinators"],
            "Autonomous Robotics & Mobility": [
                "Robot Operators",
                "Safety Officers",
                "Maintenance Personnel",
                "Building Administrators",
                "Campus Security",
            ],
            "Campus Logistics & Fleet Management": [
                "Delivery Personnel",
                "Campus Security",
                "Safety Department",
            ],
            "Healthcare & Clinical Systems": ["Patients", "Doctors", "Receptionists", "Clinic Administrators"],
            "Healthcare and Hospitals": ["Compliance Officer", "IT Security / Privacy Lead"],
            "FinTech & Payments": ["Finance & Reconciliation Lead", "Risk / Compliance Officer"],
            "Retail & Bookstore E-Commerce": ["Store Owner / Catalogue Manager", "Customer Support / Fulfillment Staff"],
            "Education & Learning Management": ["Faculty / Instructors", "Academic Administrators"],
            "Manufacturing & Operations Monitoring": ["Plant Operators", "Shift Supervisors", "Maintenance Engineers"],
            "Creative & Design Services": ["Brand / Design Owner", "Print / Publishing Vendor"],
        }
        inferred_stakeholders: list[str] = []
        suggested_stakeholders: list[str] = []
        for prof in [profile, *secondary_profiles]:
            for role in domain_suggested_roles.get(prof.name, []):
                if role not in explicit_personas and role not in suggested_stakeholders:
                    suggested_stakeholders.append(role)
                    inferred_stakeholders.append(role)

        # Platform detection: do NOT invent native apps when mobile + desktop website is requested
        has_native_mobile = any(
            k in lowered for k in ("ios app", "android app", "native mobile", "app store", "play store")
        )
        has_web = any(k in lowered for k in ("website", "web app", "web application", "browser", "web portal"))
        has_mobile = "mobile" in lowered
        has_desktop = "desktop" in lowered

        platforms: list[str] = []
        if has_web and (has_mobile or has_desktop):
            platforms.append("Responsive Web Application (Desktop & Mobile Browsers)")
        elif has_web:
            platforms.append("Web Application")
        if has_native_mobile:
            if "ios" in lowered:
                platforms.append("Native iOS App")
            if "android" in lowered:
                platforms.append("Native Android App")
            if "ios" not in lowered and "android" not in lowered:
                platforms.append("Native Mobile App")
        for kw, lbl in (("robot", "Autonomous Robot Firmware / Onboard"), ("api", "REST API")):
            if kw in lowered and lbl not in platforms:
                platforms.append(lbl)
        if not platforms:
            platforms = ["Web Application (assumed unless clarified)"]

        all_frameworks: list[str] = []
        for prof in [profile, *secondary_profiles]:
            for fw in prof.compliance_frameworks:
                if fw not in all_frameworks:
                    all_frameworks.append(fw)

        compliance_signals = [
            fw
            for fw in all_frameworks
            if any(
                token in lowered
                for token in fw.lower().replace("(", " ").replace(")", " ").split("/")[0].split()
                if len(token) >= 4
            )
        ]
        # Explicit standard tokens
        for std in ("HIPAA", "GDPR", "PCI-DSS", "SOC 2", "ISO 27001", "ISO 13482", "FERPA"):
            if std.lower() in lowered and std not in compliance_signals:
                compliance_signals.append(std)

        inferred_compliance = [
            fw for fw in all_frameworks if fw not in compliance_signals
        ]

        # Timeline & Budget context (preserving relative fest deadline vs finalized launch date)
        schedule_notes: list[str] = []
        if "before the next college fest" in lowered or "before the" in lowered and "fest" in lowered:
            schedule_notes.append("Target milestone constraint: Ready before next college fest (exact date unspecified)")

        return {
            "domain": profile.name,
            "primary_domain": profile.name,
            "secondary_domains": [p.name for p in secondary_profiles],
            "domain_confidence": confidence,
            "classification_evidence": evidence,
            "detected_personas": explicit_personas or ["Unspecified end-users"],
            "explicit_personas": explicit_personas,
            "inferred_stakeholders": inferred_stakeholders,
            "suggested_stakeholders": suggested_stakeholders,
            "target_platforms": platforms,
            "compliance_signals": compliance_signals,
            "inferred_compliance_considerations": inferred_compliance,
            "recommended_frameworks": all_frameworks,
            "target_timeline": target_timeline or "Unspecified",
            "budget_range": budget_range or "Unspecified",
            "schedule_notes": schedule_notes,
        }

    @staticmethod
    def _has_robot_context(lowered: str) -> bool:
        return bool(
            re.search(
                r"\b(robot|robots|robotics|autonomous\s+(?:mobile\s+)?(?:robot|robots|bot|bots|delivery\s+unit)|amr|agv|quadruped|lidar)\b",
                lowered,
            )
        )

    @staticmethod
    def _has_negated_payment(lowered: str) -> bool:
        return bool(
            re.search(
                r"\b(no|not|without|never|exclude|excluding|disable|offline[\s-]only)\b(?:\s+\w+){0,4}\s+(?:online\s+)?(?:payment|payments|card|gateway|checkout|upi)\b",
                lowered,
            )
        )

    @staticmethod
    def _is_hint_or_meaningless(sentence: str) -> bool:
        s = sentence.strip()
        low = re.sub(r"\s+", " ", s.lower()).strip(" .,:;!?-")
        if not low:
            return True
        hint_phrases = (
            "any additional information about the client",
            "any additional information about client",
            "additional information about the client or project",
            "optional background",
            "optional: current manual workflow",
            "enter your client request",
            "paste an unstructured client request",
            "describe your project here",
            "type here",
            "insert description",
            "add details here",
            "sample placeholder",
            "lorem ipsum",
        )
        if any(phrase in low for phrase in hint_phrases):
            return True
        if low.startswith(("optional:", "hint:", "note to user:", "placeholder:")):
            return True
        if re.match(r"^(n/?a|none|nil|nothing|null|tbd|todo|test|testing|ok|yes|no|hello|hi)$", low):
            return True
        # Require at least 2 letter-containing words using Unicode word matching (supports Tamil & non-ASCII cleanly)
        words = [w for w in re.findall(r"[^\W\d_]+", s, flags=re.UNICODE) if len(w) >= 2]
        if len(words) < 2:
            return True
        # Reject repetitive keyboard mash / repeated single token
        if len(words) >= 3 and len({w.lower() for w in words}) == 1:
            return True
        # Reject keyboard-row mash and vowel-less ASCII gibberish (preserving uppercase acronyms like SQL/CSV/API)
        if all(w.isascii() for w in words):
            joined_low = " ".join(w.lower() for w in words)
            if re.search(r"(?:qwerty|qwert|asdfg|asdfq|zxcvb|qazwsx|wsxedc|hjkl|yuio)", joined_low):
                return True
            non_acronym_long = [w for w in words if len(w) >= 4 and not w.isupper()]
            if non_acronym_long:
                vowelless = sum(1 for w in non_acronym_long if not re.search(r"[aeiouy]", w, re.IGNORECASE))
                if vowelless >= max(1, (len(non_acronym_long) + 1) // 2):
                    return True
                letters_only = "".join(non_acronym_long)
                vowels = sum(1 for ch in letters_only.lower() if ch in "aeiouy")
                if len(letters_only) >= 10 and (vowels / len(letters_only)) < 0.14:
                    return True
        return False

    @staticmethod
    def _detect_filled_slot_contradiction(slot, prev_answer: str, new_lowered: str) -> str | None:
        if not prev_answer:
            return None
        for a, b in getattr(slot, "contradiction_pairs", []) or []:
            a_low, b_low = a.lower(), b.lower()
            if (a_low in prev_answer and b_low in new_lowered) or (b_low in prev_answer and a_low in new_lowered):
                return (
                    f"Contradiction with previously confirmed '{slot.slot_name}' decision ('{prev_answer[:80]}'): "
                    f"new request mentions '{b_low if a_low in prev_answer else a_low}'."
                )
        for neg in getattr(slot, "negated_patterns", []) or []:
            n_low = neg.lower()
            if n_low in new_lowered and n_low not in prev_answer:
                return (
                    f"New request states '{neg}', contradicting confirmed '{slot.slot_name}' decision ('{prev_answer[:80]}')."
                )
        return None

    @staticmethod
    def _normalize_q_key(text: str) -> str:
        return re.sub(r"[^a-z0-9]+", " ", (text or "").lower()).strip()

    @classmethod
    def _extract_answered_coverage(cls, answered_questions: list[dict]) -> tuple[set[str], set[str]]:
        dims: set[str] = set()
        norms: set[str] = set()
        for q in answered_questions:
            if q.get("status") not in {"answered", "approved", "not_applicable"}:
                continue
            slot_n = str(q.get("slot_name", "") or "").strip()
            if slot_n:
                dims.add(slot_n)
            q_text = str(q.get("question_text", "") or "")
            q_cat = str(q.get("category", "") or "").lower()
            norms.add(cls._normalize_q_key(q_text))
            ql = q_text.lower()
            if "payment" in ql or "gateway" in ql or "billing provider" in ql:
                dims.add("payment_provider")
            if "budget" in ql or q_cat == "budget":
                dims.add("budget")
            if "launch date" in ql or "timeline" in ql or "deadline" in ql or q_cat == "timeline":
                dims.add("timeline")
            if "authenticate" in ql or "login" in ql or q_cat == "users":
                dims.add("auth_roles")
            if "hosted" in ql or "deployment" in ql:
                dims.add("deployment")
            if "emr" in ql or "ehr" in ql or "video consultation" in ql:
                dims.add("ehr_telehealth")
            if "catalog" in ql or "how many" in ql:
                dims.add("catalog_size")
            if "who will manage" in ql or "who updates" in ql:
                dims.add("content_ownership")
            if "receive their" in ql or "delivery" in ql or "pickup" in ql:
                dims.add("fulfillment")
            if "equipment" in ql or "sensor" in ql:
                dims.add("equipment_parameters")
            if "fault conditions" in ql or "alert" in ql:
                dims.add("alert_rules")
            if "24/7" in ql or "shifts" in ql:
                dims.add("operating_conditions")
            if "dimensions" in ql or "aspect ratio" in ql:
                dims.add("design_dimensions")
            if "exact text copy" in ql:
                dims.add("copy_content")
            if "logos" in ql or "brand" in ql:
                dims.add("brand_assets")
            if "displayed or distributed" in ql:
                dims.add("usage_destination")
        return dims, norms

    @classmethod
    def _is_answered_topic_match(cls, candidate_q: GeneratedQuestion, answered_questions: list[dict]) -> bool:
        c_tokens = {w for w in cls._normalize_q_key(candidate_q.question_text).split() if len(w) >= 4}
        if not c_tokens:
            return False
        for aq in answered_questions:
            if aq.get("status") not in {"answered", "approved", "not_applicable"}:
                continue
            a_tokens = {w for w in cls._normalize_q_key(str(aq.get("question_text", ""))).split() if len(w) >= 4}
            if a_tokens and len(c_tokens & a_tokens) >= max(3, int(0.65 * min(len(c_tokens), len(a_tokens)))):
                return True
        return False

    @classmethod
    def _split_sentences_with_stats(cls, text: str, source_label: str) -> tuple[list[tuple[str, str]], int, bool]:
        lines = [line.strip(" \t•-*") for line in text.splitlines() if line.strip()]
        sentences: list[tuple[str, str]] = []
        sent_idx = 0
        contrast_split_re = re.compile(
            r",\s+(?:while|whereas)\s+"
            r"(?=(?:the\s+)?[a-zA-Z][a-zA-Z\s/&-]{1,35}?\s+"
            r"(?:should|must|can|will|may|need\s+to|needs\s+to|manage|manages|handle|handles|track|tracks|"
            r"view|views|approve|approves|support|supports|process|processes|access|is|are)\b)",
            flags=re.IGNORECASE,
        )
        for line in lines:
            cleaned_line = re.sub(r"^\d+[\.\)]\s+", "", line).strip()
            parts = re.split(r"(?<=[.!?])\s+|;\s+", cleaned_line)
            expanded_parts: list[str] = []
            for part in parts:
                p = part.strip()
                if not p:
                    continue
                sub_clauses = contrast_split_re.split(p)
                for idx_c, sub in enumerate(sub_clauses):
                    clean_sub = sub.strip()
                    if idx_c > 0 and clean_sub:
                        clean_sub = re.sub(r"^(?:while|whereas)\s+", "", clean_sub, flags=re.IGNORECASE).strip()
                        if clean_sub:
                            clean_sub = clean_sub[0].upper() + clean_sub[1:]
                    if clean_sub:
                        expanded_parts.append(clean_sub)
            for p in expanded_parts:
                if len(p) >= 10 and not cls._is_hint_or_meaningless(p):
                    sent_idx += 1
                    sentences.append((p, f"{source_label} · Sentence {sent_idx}"))
        max_sentences = 2000
        was_truncated = len(sentences) > max_sentences
        return sentences[:max_sentences], len(sentences), was_truncated

    @classmethod
    def _split_sentences(cls, text: str, source_label: str) -> list[tuple[str, str]]:
        items, _, _ = cls._split_sentences_with_stats(text, source_label)
        return items

    def _decompose_sentence(self, sentence: str, location: str) -> list[dict]:
        low = sentence.lower()

        # 0. Explicit negative payment constraint ("no online payment", "without card payment")
        if self._has_negated_payment(low):
            return [
                {
                    "title": "Constraint: No Online Payment Processing",
                    "description": sentence,
                    "category": "constraint",
                    "requirement_type": "constraint",
                    "stakeholder_role": self._extract_actor(sentence) or "Project Sponsor / Client",
                    "rationale": "Client explicitly excluded online payment processing.",
                }
            ]

        # 1. Check unresolved decisions first (and decompose combined budget + launch date!)
        if UNRESOLVED_DECISION_REGEX.search(low):
            has_budget = any(k in low for k in ("budget", "cost", "funding", "price"))
            has_timeline = any(k in low for k in ("launch date", "deadline", "timeline", "delivery date", "release date"))
            if has_budget and has_timeline:
                return [
                    {
                        "title": "Unresolved Decision: Approved Project Budget",
                        "description": f"Project budget is not yet finalized (from: \"{sentence}\").",
                        "category": "constraint",
                        "requirement_type": "budget_constraint",
                        "is_unresolved_decision": True,
                        "stakeholder_role": "Project Sponsor / Client",
                        "rationale": "Budget is explicitly stated as not yet finalized.",
                        "question_text": "What is the approved project budget?",
                        "question_category": "budget",
                        "question_reason": "Budget bounds scope prioritization, hosting choices, and delivery phases.",
                        "options": [
                            "Under $10,000 (lean MVP)",
                            "$10,000 – $30,000 (standard release)",
                            "$30,000+ (full feature scope)",
                        ],
                    },
                    {
                        "title": "Unresolved Decision: Required Launch Date / Delivery Deadline",
                        "description": f"Exact launch date or delivery deadline is not yet finalized (from: \"{sentence}\").",
                        "category": "constraint",
                        "requirement_type": "schedule_constraint",
                        "is_unresolved_decision": True,
                        "stakeholder_role": "Project Sponsor / Client",
                        "rationale": "Exact launch date is explicitly stated as not yet finalized.",
                        "question_text": "What is the required launch date or final delivery deadline?",
                        "question_category": "timeline",
                        "question_reason": "A concrete target date is needed to plan milestones and verify schedule feasibility.",
                        "options": [
                            "4–6 weeks (MVP ready for pilot)",
                            "8–12 weeks (full release)",
                            "Custom target launch window (to be confirmed)",
                        ],
                    },
                ]
            return [
                {
                    "title": self._make_title(sentence),
                    "description": sentence,
                    "category": "constraint" if (has_budget or has_timeline) else self._classify_category(sentence),
                    "requirement_type": "unresolved_decision",
                    "stakeholder_role": self._extract_actor(sentence),
                    "rationale": "Known unresolved decision explicitly stated as undecided or not yet approved.",
                    "question_text": f"What decision or approval applies to: \"{self._make_title(sentence)}\"?",
                    "question_category": "budget" if has_budget else "timeline" if has_timeline else "scope",
                    "question_reason": "Client explicitly noted this decision is unresolved or pending approval.",
                    "options": [
                        "Approve / finalize for Release 1",
                        "Exclude from Release 1 scope",
                        "Keep deferred pending stakeholder sign-off",
                    ],
                }
            ]

        # 2. Schedule constraints (e.g., "We need the website ready before the next college fest.")
        if self._is_schedule_constraint(low):
            return [
                {
                    "title": f"Schedule Constraint: {self._make_title(sentence)}",
                    "description": sentence,
                    "category": "constraint",
                    "requirement_type": "schedule_constraint",
                    "stakeholder_role": "Project Sponsor / Client",
                    "rationale": "Timeline / milestone deadline constraint (not a software functional feature).",
                }
            ]

        # 3. Platform / responsive web compatibility statements
        if self._is_platform_statement(low):
            has_native = any(k in low for k in ("ios app", "android app", "native mobile"))
            desc = (
                sentence
                if has_native
                else f"{sentence} (Classified as responsive web application across desktop and mobile browsers.)"
            )
            return [
                {
                    "title": "Responsive Desktop & Mobile Web Support" if not has_native else self._make_title(sentence),
                    "description": desc,
                    "category": "non_functional",
                    "requirement_type": "platform",
                    "stakeholder_role": "All End Users",
                    "rationale": "Platform compatibility constraint for desktop and mobile browsers.",
                }
            ]

        # 4. High-level project objective statements (e.g., "We need a website for managing college events.")
        if self._is_project_objective(low):
            return [
                {
                    "title": f"Project Objective: {self._make_title(sentence)}",
                    "description": sentence,
                    "category": "functional",
                    "requirement_type": "objective",
                    "stakeholder_role": "Project Sponsor / Client",
                    "rationale": "High-level business objective framing the project scope.",
                }
            ]

        # 5. Atomic compound decomposition:
        #    - "<System> should let/allow <actor> [to] A, B, and C"
        #    - "<Actor> need(s) <tool> to A, B, and C"
        #    - "<Actor> should [be able to] A, B, and C"
        compound_match: tuple[str, str, str] | None = None
        let_m = SYSTEM_LET_CAPABILITY_RE.match(sentence.strip())
        if let_m:
            compound_match = (
                let_m.group("actor").strip(),
                "should be able to",
                let_m.group("actions").strip(),
            )
        else:
            tool_m = ACTOR_TOOL_CAPABILITY_RE.match(sentence.strip())
            if tool_m:
                compound_match = (
                    tool_m.group("actor").strip(),
                    tool_m.group("modal").strip(),
                    tool_m.group("actions").strip(),
                )
            else:
                act_m = ACTOR_CAPABILITY_RE.match(sentence.strip())
                if act_m:
                    compound_match = (
                        act_m.group("actor").strip(),
                        act_m.group("modal").strip(),
                        act_m.group("actions").strip(),
                    )

        if compound_match:
            actor, modal, actions_raw = compound_match
            parts = self._split_verb_phrases(actions_raw)
            if len(parts) > 1 and all(self._looks_like_clean_verb_phrase(p) for p in parts):
                items: list[dict] = []
                for action in parts:
                    atomic_desc = f"{actor[:1].upper()}{actor[1:]} {modal} {action}."
                    cat = self._classify_category(atomic_desc)
                    req_type = self._classify_requirement_type(atomic_desc, cat)
                    items.append(
                        {
                            "title": self._make_atomic_title(actor, action),
                            "description": atomic_desc,
                            "category": cat,
                            "requirement_type": req_type,
                            "stakeholder_role": self._normalize_actor(actor),
                            "rationale": f"Atomically decomposed from compound client statement ({location}).",
                        }
                    )
                return items

        # 6. Single atomic requirement
        cat = self._classify_category(sentence)
        req_type = self._classify_requirement_type(sentence, cat)
        return [
            {
                "title": self._make_title(sentence),
                "description": sentence,
                "category": cat,
                "requirement_type": req_type,
                "stakeholder_role": self._extract_actor(sentence),
                "rationale": "Explicitly stated in client request with actionable scope.",
            }
        ]

    _ACTION_VERB_START_RE = re.compile(
        r"^(?:be\s+able\s+to|sign\s+up|add|place|see|browse|filter|search|pay|checkout|"
        r"manage|create|view|track|book|schedule|register|process|handle|update|"
        r"delete|edit|approve|reject|export|import|generate|send|receive|notify|monitor|configure|"
        r"assign|verify|access|upload|download|share|review|audit|compare|rate|refund|"
        r"submit|enroll|complete|attempt|post|publish|reserve|request|"
        r"sync|support|enable|allow|restrict|log|issue|dispense|order|deliver|cancel|reschedule|"
        r"maintain|record|prescribe|check|collect|store|archive|escalate|alert|display|integrate)\b",
        flags=re.IGNORECASE,
    )

    _NOUN_COMPOUND_TAIL_RE = re.compile(
        r"^(?:search\s+filters?|order\s+status(?:es)?|order\s+history|order\s+tracking|"
        r"access\s+controls?|support\s+(?:tickets?|desk)|update\s+notifications?|"
        r"review\s+notes?|check\s+outs?|return\s+policy)$",
        flags=re.IGNORECASE,
    )

    @classmethod
    def _looks_like_clean_verb_phrase(cls, phrase: str) -> bool:
        clean = phrase.strip().rstrip(".")
        words = clean.split()
        if len(words) < 2:
            return False
        if words[0].lower() in {"while", "whereas", "and", "or", "but", "although", "with", "for", "to"}:
            return False
        if cls._NOUN_COMPOUND_TAIL_RE.match(clean):
            return False
        return bool(cls._ACTION_VERB_START_RE.match(clean))

    @classmethod
    def _split_verb_phrases(cls, actions_raw: str) -> list[str]:
        # Split only at comma or conjunction boundaries that start a genuine verb phrase,
        # preserving nested noun/object lists (e.g. "addresses, returns, or cancellations",
        # "products, prices, discounts, inventory and order statuses").
        if re.search(r"\b(?:while|whereas)\b", actions_raw, flags=re.IGNORECASE):
            return [actions_raw]

        splits: list[int] = []
        last_end = 0
        out: list[str] = []
        for m in re.finditer(r"(?:,\s*(?:and\s+)?|\s+and\s+)", actions_raw, flags=re.IGNORECASE):
            delim_text = m.group(0)
            after = actions_raw[m.end():].strip()
            # Look ahead only to the next candidate segment up to next comma for validation
            first_word_m = cls._ACTION_VERB_START_RE.match(after)
            if not first_word_m:
                continue
            # Do not split inside two-word noun compounds after bare "and" (e.g. "category and search filters")
            is_bare_and = "," not in delim_text
            next_seg = re.split(r",|\band\b", after, maxsplit=1, flags=re.IGNORECASE)[0].strip()
            if is_bare_and and (cls._NOUN_COMPOUND_TAIL_RE.match(next_seg) or len(next_seg.split()) < 2):
                continue
            chunk = actions_raw[last_end:m.start()].strip(" ,.")
            if chunk and cls._looks_like_clean_verb_phrase(chunk):
                out.append(chunk)
                last_end = m.end()
                splits.append(m.start())

        if splits:
            tail = actions_raw[last_end:].strip(" ,.")
            if tail and cls._looks_like_clean_verb_phrase(tail):
                out.append(tail)
            else:
                return [actions_raw]
            return [p for p in out if len(p) >= 4]
        return [actions_raw]

    @staticmethod
    def _make_atomic_title(actor: str, action: str) -> str:
        norm_actor = RuleEngine._normalize_actor(actor)
        clean_action = action.strip().rstrip(".")
        title = f"{norm_actor}: {clean_action[:1].upper()}{clean_action[1:]}"
        return title[:120]

    @staticmethod
    def _normalize_actor(actor: str) -> str:
        low = actor.strip().lower()
        mapping = {
            "customer": "Customers",
            "customers": "Customers",
            "patient": "Patients",
            "patients": "Patients",
            "doctor": "Doctors",
            "doctors": "Doctors",
            "student": "Students",
            "students": "Students",
            "organizer": "Organizers",
            "organizers": "Organizers",
            "admin": "Administrators",
            "admins": "Administrators",
            "administrator": "Administrators",
            "administrators": "Administrators",
            "store staff and admins": "Store Staff & Admins",
            "store staff": "Store Staff",
            "staff": "Staff",
            "user": "Users",
            "users": "Users",
        }
        return mapping.get(low, f"{actor.strip()[:1].upper()}{actor.strip()[1:]}")

    @staticmethod
    def _extract_actor(sentence: str) -> str:
        low = sentence.lower()
        for kw, label in (
            ("student", "Students"),
            ("organizer", "Organizers"),
            ("admin", "Administrators"),
            ("receptionist", "Receptionists"),
            ("nurse", "Nurses"),
            ("patient", "Patients"),
            ("doctor", "Clinicians"),
            ("operator", "Operators"),
            ("vendor", "Vendors"),
            ("manager", "Managers"),
        ):
            if kw in low:
                return label
        return ""

    @staticmethod
    def _is_schedule_constraint(low: str) -> bool:
        return bool(
            re.search(
                r"\b(ready before|launch before|complete before|delivered before|deadline|by next|before the next)\b",
                low,
            )
            and not any(k in low for k in ("should be able to", "must be able to", "notification", "register"))
        )

    @staticmethod
    def _is_platform_statement(low: str) -> bool:
        return bool(
            ("mobile" in low and "desktop" in low)
            or ("responsive" in low and ("browser" in low or "website" in low))
        ) and not any(k in low for k in ("register", "create events", "manage users"))

    @staticmethod
    def _is_project_objective(low: str) -> bool:
        return bool(
            re.match(
                r"^(we need|we want to build|build|create|develop)\s+(a|an)\s+(website|platform|portal|system|application)\s+(for|to)\b",
                low,
            )
        )

    @staticmethod
    def _classify_category(clause: str) -> str:
        c = clause.lower()
        if any(
            k in c
            for k in (
                "hipaa",
                "gdpr",
                "pci",
                "soc",
                "encrypt",
                "auth",
                "login",
                "sso",
                "mfa",
                "rbac",
                "password",
                "permission",
                "security",
                "audit",
                "biometric",
                "privacy",
                "facial",
                "safety",
                "evacuation",
                "hazardous",
                "inappropriate",
                "manage users",
            )
        ):
            return "security_compliance"
        if any(
            k in c
            for k in (
                "integrat",
                "webhook",
                "api",
                "stripe",
                "salesforce",
                "hubspot",
                "slack",
                "erp",
                "oauth",
                "sync",
                "import",
                "export",
                "elevator",
            )
        ):
            return "integration"
        if any(
            k in c
            for k in (
                "budget",
                "cost",
                "deadline",
                "week",
                "month",
                "timeline",
                "ready before",
                "only",
                "must not",
                "cannot",
                "never",
                "prohibit",
                "weight",
                "kg",
                "battery",
                "hours",
                "offline",
                "constraint",
            )
        ):
            return "constraint"
        if any(
            k in c
            for k in (
                "latency",
                "uptime",
                "sla",
                "scalable",
                "scalability",
                "reliable",
                "reliability",
                "availability",
                "failover",
                "fast",
                "performance",
                "throughput",
                "response time",
                "concurrent",
                "backup",
                "responsive",
                "usability",
                "accessibility",
                "wcag",
                "minute",
                "weather",
                "navigation",
                "mobile and desktop",
            )
        ):
            return "non_functional"
        return "functional"

    @staticmethod
    def _classify_requirement_type(clause: str, category: str) -> str:
        c = clause.lower()
        if category == "security_compliance":
            return "security"
        if any(k in c for k in ("latency", "minute", "uptime", "sla", "concurrent", "response time")):
            return "performance"
        if category == "non_functional":
            return "non_functional"
        if category == "constraint":
            return "budget_constraint" if any(k in c for k in ("budget", "cost", "$")) else "schedule_constraint"
        return "functional"

    @staticmethod
    def _infer_priority(clause: str, req_type: str, category: str) -> tuple[str, str]:
        c = clause.lower()
        if any(
            k in c
            for k in (
                "prohibit",
                "never",
                "evacuation",
                "hazardous",
                "safety",
                "hipaa",
                "pci",
                "biometric",
                "inappropriate",
                "manage users",
            )
        ):
            return "critical", "Safety, access-control, or regulatory/moderation impact."
        if req_type in {"schedule_constraint", "budget_constraint"}:
            return "high", "Schedule or budget guardrail directly governing release planning."
        if req_type == "objective":
            return "high", "Primary project objective defining overall product value."
        if any(
            k in c
            for k in (
                "register",
                "create events",
                "manage registrations",
                "track attendance",
                "notifications",
                "updates",
                "payment",
                "auth",
                "navigation",
                "delivery",
            )
        ):
            return "high", "Core end-user workflow explicitly requested by client."
        if any(k in c for k in ("nice to have", "optional", "future", "phase 2", "later")):
            return "low", "Marked optional or deferred to a later phase."
        return "medium", "Standard functional or quality requirement stated in request."

    @staticmethod
    def _find_ambiguous_terms(clause: str) -> list[str]:
        c = clause.lower()
        hits = []
        for term in AMBIGUOUS_TERMS:
            pattern = r"\b" + re.escape(term) + r"\b"
            if re.search(pattern, c):
                hits.append(term)
        return hits

    @staticmethod
    def _make_title(clause: str) -> str:
        words = clause.strip().rstrip(".").split()
        title = " ".join(words[:9])
        if len(words) > 9:
            title += "..."
        return title[:120]

    @staticmethod
    def _map_question_category(req_category: str) -> str:
        mapping = {
            "security_compliance": "security",
            "integration": "integration",
            "constraint": "constraints",
            "user_role": "users",
            "non_functional": "performance",
        }
        return mapping.get(req_category, "scope")

    @staticmethod
    def _extract_local_ambiguity_phrase(req_text: str, term: str) -> str:
        """Return the sub-clause containing `term` so unrelated clauses don't hijack question/options."""
        text = (req_text or "").strip()
        if not text:
            return ""
        term_re = re.compile(r"\b" + re.escape(term) + r"\b", re.IGNORECASE)
        clauses = [c.strip(" .,:;") for c in re.split(r"[,;.]|\band\b|\bor\b|\bbut\b", text, flags=re.IGNORECASE) if c.strip()]
        for cl in clauses:
            if term_re.search(cl):
                return cl[:120]
        return text[:120]

    @staticmethod
    def _question_for_ambiguity(title: str, hits: list[str], req_text: str = "") -> str:
        primary_term = hits[0] if hits else "scope"
        focus_phrase = RuleEngine._extract_local_ambiguity_phrase(req_text or title, primary_term) or title
        low_focus = focus_phrase.lower()
        if "modern" in hits or "attractive" in hits or "professional" in hits:
            return f'Regarding "{focus_phrase}": which visual style do you prefer (minimal, professional, colourful, or custom branding)?'
        if "quickly" in hits or "urgently" in hits or "soon" in hits or "asap" in hits:
            return f'Regarding "{focus_phrase}": what specific calendar deadline or target launch window applies?'
        if any(k in low_focus for k in ("report", "reports", "analytics", "dashboard", "sales", "metric")):
            return f'Regarding "{focus_phrase}": which specific metrics, filters, and export formats should be included?'
        if any(k in low_focus for k in ("fast", "scalable", "seamless")) or any(
            k in low_focus for k in ("performance", "speed", "uptime")
        ):
            return f'Regarding "{focus_phrase}": what measurable response time, concurrency, or uptime target applies?'
        return f'Regarding "{focus_phrase}": can you define specific, measurable expectations for "{primary_term}"?'

    @staticmethod
    def _options_for_ambiguity(term: str, category: str, req_text: str = "") -> list[str]:
        focus_phrase = RuleEngine._extract_local_ambiguity_phrase(req_text, term)
        low = f"{term} {focus_phrase}".lower()

        def _has_word(*words: str) -> bool:
            return any(re.search(rf"\b{re.escape(w)}\b", low) for w in words)

        if term in {"modern", "attractive", "professional"} or _has_word(
            "logo", "brand", "poster", "theme", "design", "ui", "layout", "color", "font"
        ):
            return [
                "Minimal & clean modern layout (light surfaces + single accent colour)",
                "Corporate / executive branding with full style guidelines",
                "Vibrant & visual-first creative direction with print/web variants",
            ]
        # Reporting / sales / analytics checked BEFORE payment terms so e.g. "sales reports" never maps to payments
        if _has_word("report", "reports", "sales", "analytics", "dashboard", "export", "chart", "charts", "metric", "metrics"):
            return [
                "Daily/monthly sales totals & order summary table with CSV/PDF export",
                "Product-wise revenue, discount usage & order status breakdown dashboard",
                "View-only summary metrics card on the admin home screen (no export needed)",
            ]
        if _has_word("inventory", "stock", "sku", "catalog", "catalogue", "product", "products", "warehouse", "discount", "discounts"):
            return [
                "Live stock count auto-deducted on orders + low-stock alerts",
                "Catalogue browsing & filter sidebar with manual stock edits",
                "Bulk CSV import/export plus SKU discount & status rules",
            ]
        if _has_word("payment", "payments", "checkout", "invoice", "invoices", "billing", "refund", "refunds", "pay online", "cash on delivery", "payout"):
            return [
                "Online checkout (cards, UPI & wallets) with automated receipts",
                "Pay at counter / cash-on-delivery with manual invoice",
                "Support both online card/UPI checkout and cash-on-delivery / invoices",
            ]
        if _has_word("book", "booking", "bookings", "appointment", "appointments", "calendar", "schedule", "slot", "slots"):
            return [
                "Live self-service calendar time-slot picker + instant confirmation",
                "Submit booking request first, confirmed manually by staff",
                "Recurring weekly/monthly appointments with reminder alerts",
            ]
        if _has_word("alert", "alerts", "notify", "notification", "notifications", "sms", "email", "reminder", "reminders", "escalate"):
            return [
                "Instant SMS, email, and in-app alerts on status updates",
                "Email confirmation and daily summary digest only",
                "Escalate urgent alerts automatically if unacknowledged for 15 min",
            ]
        if _has_word("delivery", "deliveries", "shipping", "tracking", "return", "returns", "cancellation", "cancellations", "fulfill"):
            return [
                "Live order status milestones with courier tracking link and return window",
                "Standard status updates (Placed -> Packed -> Shipped -> Delivered) + email/SMS",
                "Self-service cancellation before dispatch + manual staff return approval",
            ]
        if _has_word("login", "auth", "authentication", "sign up", "role", "roles", "rbac", "permission", "permissions", "account", "accounts"):
            return [
                "Email & password login with distinct role permissions",
                "OTP / mobile verification for end users + admin staff portal",
                "Single Sign-On (SSO) with multi-factor authentication (2FA)",
            ]
        if _has_word("integrate", "integration", "integrations", "api", "apis", "webhook", "webhooks", "sync", "emr", "ehr", "erp"):
            return [
                "Real-time two-way REST API / webhook synchronization",
                "Scheduled hourly or daily CSV/JSON batch sync",
                "Keep standalone for Release 1 and connect APIs in Phase 2",
            ]
        if term in {"fast", "scalable"} or _has_word("performance", "speed", "latency", "uptime", "reliable", "backup"):
            return [
                "Standard web (< 500ms API response, 99.5% uptime, daily backups)",
                "High performance (< 200ms API, 99.9% SLA, auto-scaling)",
                "Internal team speed (< 100 concurrent users, standard backups)",
            ]
        if term in {"soon", "asap", "tbd", "quickly", "urgently"}:
            return [
                "Within 2 weeks (urgent launch)",
                "4–6 weeks (MVP release)",
                "8–12 weeks (Full Release 1)",
            ]
        if term in {"ai-powered", "smart"}:
            return [
                "AI suggests drafts, user reviews and approves before saving",
                "Deterministic rules & automated alerts with human override",
                "Manual control only (no AI automation needed right now)",
            ]
        if category == "security_compliance":
            return [
                "Enforce encryption in transit/at rest + role audit logging",
                "Standard password hashing + HTTPS with daily encrypted backups",
                "Strict compliance review with session expiry & least-privilege RBAC",
            ]
        if category == "non_functional":
            return [
                "Prioritize reliability & daily backups over raw throughput",
                "Prioritize fast response (< 300ms) and mobile responsiveness",
                "Support horizontal scaling for seasonal traffic spikes",
            ]
        clean_phrase = (focus_phrase or req_text).strip().rstrip(".")[:55] or "this workflow"
        return [
            f"Include essential Release 1 scope for '{clean_phrase}' with simple controls",
            f"Include advanced filtering, validation, and export options for '{clean_phrase}'",
            f"Defer optional enhancements in '{clean_phrase}' to Phase 2",
        ]

    def _detect_missing_dimensions(
        self,
        lowered: str,
        profiles: list[DomainProfile],
        target_timeline: str,
        budget_range: str,
        already_covered: set[str],
    ) -> list[str]:
        checks = {
            "auth_roles": ("login", "auth", "sso", "rbac", "password", "sign in", "signup", "anonymous"),
            "timeline": ("week", "month", "quarter", "deadline", "q1", "q2", "q3", "q4", "launch date"),
            "budget": ("budget", "$", "usd", "eur", "inr", "gbp", "cost ceiling", "fixed price"),
            "integrations": ("api", "webhook", "stripe", "slack", "erp", "crm", "smtp", "oauth", "no integration", "standalone"),
            "payment_provider": ("stripe", "paypal", "adyen", "square", "braintree", "razorpay", "authorize.net", "cash on delivery", "upi"),
            "catalog_size": ("sku", "number of books", "how many books", "titles", "inventory count", "hundreds", "catalog size"),
            "content_ownership": ("who updates", "catalog manager", "store owner", "shop admin", "staff uploads", "csv import"),
            "learning_activities": ("video lessons", "lectures", "study material", "reading", "assignments", "modules"),
            "assessment": ("mcq", "timed quiz", "grading", "auto-grade", "rubric", "test format"),
            "progress_tracking": ("report card", "analytics chart", "completion rate", "leaderboard", "gradebook"),
            "equipment_parameters": ("temperature", "rpm", "vibration", "pressure", "voltage", "plc", "opc-ua", "modbus"),
            "alert_rules": ("sms", "email alert", "webhook", "siren", "slack", "threshold rule", "escalation"),
            "operating_conditions": ("shift schedule", "24/7", "offline plant", "dust", "ambient", "factory floor"),
            "design_dimensions": ("a3", "a4", "pixels", "dpi", "aspect ratio", "1080x", "dimensions", "cm", "inches"),
            "copy_content": ("headline", "venue", "date and time", "sponsor", "final text", "copywriting"),
            "brand_assets": ("logo", "brand colors", "font", "palette", "brand kit"),
            "usage_destination": ("print", "instagram", "whatsapp", "flyer", "poster board", "social media"),
            "ehr_telehealth": ("epic", "cerner", "athena", "fhir", "hl7", "zoom", "twilio", "webrtc"),
            "compliance": ("gdpr", "hipaa", "pci", "soc", "iso", "privacy", "compliance", "encrypt", "audit"),
            "deployment": ("aws", "gcp", "azure", "docker", "cloud", "on-prem", "vercel", "self-host", "kubernetes"),
            "scale": ("users", "concurrent", "traffic", "requests", "records", "tenants", "volume"),
            "reconciliation": ("reconcil", "ledger", "refund", "dispute", "payout"),
            "fulfillment": ("shipping", "inventory", "fulfillment", "return", "warehouse"),
            "human_in_loop": ("review", "approval", "override", "human", "confirm", "confidence"),
            "data_sources": ("csv", "pdf", "database", "postgres", "s3", "warehouse", "upload", "feed"),
            "tenancy": ("tenant", "workspace", "organization", "single-tenant", "multi-tenant"),
            "indoor_localization": ("slam", "uwb", "apriltag", "visual odometry", "wheel odometry", "indoor localization"),
            "obstacle_navigation": ("lidar", "collision avoidance", "pedestrian detection", "obstacle avoidance", "depth sensor"),
            "battery_charging": ("charging station", "auto-dock", "docking", "battery swap", "swappable battery", "charger"),
            "payload_mechanical": ("center of gravity", "curb weight", "gross weight", "compartment lock", "payload margin"),
            "stairs_elevators": ("elevator api", "elevator relay", "stair-climbing", "legged", "ramps only", "ground floor only"),
            "pedestrian_safety": ("speed limit", "audible alert", "yield to pedestrian", "e-stop", "emergency stop", "iso 13482"),
            "network_recovery": ("store-and-forward", "queued sync", "reconnect", "local cache", "outage recovery"),
            "delivery_handoff": ("pin code", "qr code", "nfc", "campus id card", "locker unlock", "recipient verification"),
            "emergency_behavior": ("safe-stop", "pull over", "fire alarm", "hazmat lockout", "egress clearance"),
            "weather_limits": ("ip65", "ip54", "rain limit", "wind limit", "snow", "weatherproof", "operating temperature"),
            "fleet_scaling": ("fleet size", "number of robots", "dispatch queue", "charging bay"),
            "maintenance_monitoring": ("diagnostic", "telemetry alert", "preventive maintenance", "fleet health"),
        }

        # Context guards prevent irrelevant enterprise & domain-leak spam!
        has_robot = self._has_robot_context(lowered)
        payment_negated = self._has_negated_payment(lowered)
        robot_dimensions = {
            "indoor_localization",
            "obstacle_navigation",
            "battery_charging",
            "payload_mechanical",
            "stairs_elevators",
            "pedestrian_safety",
            "emergency_behavior",
            "weather_limits",
            "fleet_scaling",
            "maintenance_monitoring",
        }
        primary_low = profiles[0].name.lower() if profiles else ""
        is_medical_primary = any(k in primary_low for k in ("health", "hospital", "clinic"))
        retail_only_dimensions = {"catalog_size", "content_ownership", "fulfillment"}

        multi_org_signal = any(
            k in lowered
            for k in (
                "multi-tenant",
                "multiple colleges",
                "multiple universities",
                "multiple organizations",
                "multiple companies",
                "different organizations",
                "tenant",
                "saas",
            )
        )
        integration_signal = any(
            k in lowered
            for k in (
                "payment",
                "stripe",
                "calendar",
                "university id",
                "sso",
                "erp",
                "crm",
                "ehr",
                "emr",
                "third-party",
                "external system",
            )
        )
        regulated_signal = any(
            k in lowered
            for k in ("hipaa", "pci", "gdpr", "biometric", "patient", "credit card", "phi", "pii")
        )

        relevance_guards = {
            "indoor_localization": ("indoor", "gps", "building", "hallway"),
            "obstacle_navigation": ("robot", "autonomous", "navigate", "pedestrian"),
            "battery_charging": ("battery", "charging", "robot", "hours"),
            "payload_mechanical": ("payload", "weight", "kg", "cargo"),
            "stairs_elevators": ("stair", "elevator", "floor"),
            "pedestrian_safety": ("pedestrian", "sidewalk", "hallway", "robot"),
            "network_recovery": ("offline", "sync", "network", "outage", "connectivity"),
            "delivery_handoff": ("deliver", "recipient", "handoff", "parcel", "package"),
            "emergency_behavior": ("evacuation", "hazard", "emergency", "fire"),
            "weather_limits": ("weather", "outdoor", "rain"),
            "fleet_scaling": ("fleet", "simultaneous", "multiple robots"),
            "maintenance_monitoring": ("robot", "fleet", "hardware"),
        }

        missing: list[str] = []
        seen_dims: set[str] = set(already_covered)

        for prof_idx, prof in enumerate(profiles):
            for dim in prof.required_dimensions:
                if dim in seen_dims:
                    continue
                seen_dims.add(dim)

                if dim in robot_dimensions and not has_robot:
                    continue
                if dim == "payment_provider" and (
                    payment_negated
                    or not any(
                        re.search(rf"\b{kw}\b", lowered)
                        for kw in (
                            "payment",
                            "payments",
                            "billing",
                            "payout",
                            "payouts",
                            "checkout",
                            "pay online",
                            "paid",
                            "co-pay",
                            "ticket fee",
                            "buy books",
                            "purchase",
                            "invoice",
                            "invoices",
                            "subscription",
                            "subscriptions",
                        )
                    )
                ):
                    continue
                if dim in retail_only_dimensions and prof_idx > 0 and is_medical_primary:
                    continue
                if dim in {"learning_activities", "assessment", "progress_tracking"} and (
                    is_medical_primary
                    or (prof_idx > 0 and not any(k in lowered for k in ("student", "course", "curriculum", "exam", "university", "college", "school")))
                ):
                    continue

                if dim == "timeline" and target_timeline.strip():
                    continue
                if dim == "budget" and any(ch.isdigit() for ch in budget_range):
                    continue
                if dim == "tenancy" and not multi_org_signal:
                    continue
                if dim == "integrations" and not integration_signal:
                    continue
                if dim == "compliance" and not regulated_signal:
                    continue

                guard = relevance_guards.get(dim)
                if guard and not any(g in lowered for g in guard):
                    continue

                keywords = checks.get(dim, ())
                if keywords and not any(kw in lowered for kw in keywords):
                    missing.append(dim)

        # Cross-domain checks ONLY when contextual evidence exists and NOT negated
        if (
            not payment_negated
            and any(kw in lowered for kw in ("payment", "billing", "payout", "checkout", "co-pay", "ticket fee", "buy books", "purchase"))
            and "payment_provider" not in missing
            and "payment_provider" not in seen_dims
            and not any(kw in lowered for kw in checks["payment_provider"])
        ):
            missing.append("payment_provider")

        if (
            any(kw in lowered for kw in ("telehealth", "video visit", "video consultation", "ehr", "emr"))
            and "ehr_telehealth" not in missing
            and (
                not any(kw in lowered for kw in ("epic", "cerner", "athena", "fhir", "hl7"))
                or not any(kw in lowered for kw in ("zoom", "twilio", "webrtc", "daily", "agora"))
            )
        ):
            missing.append("ehr_telehealth")

        return missing

    @staticmethod
    def _build_missing_item(
        dimension: str,
        profile: DomainProfile,
        index: int,
        explicit_personas: list[str] | None = None,
        project_title: str = "",
        lowered: str = "",
    ) -> tuple[ExtractedRequirement, GeneratedQuestion]:
        roles_list = [r for r in (explicit_personas or []) if r and "unspecified" not in r.lower()]
        if not roles_list:
            roles_list = list(profile.default_roles or ("End Users", "Operations Staff", "Administrators"))
        roles_str = ", ".join(roles_list[:4])
        privileged_tokens = (
            "admin",
            "administrator",
            "staff",
            "employee",
            "manager",
            "supervisor",
            "operator",
            "doctor",
            "physician",
            "nurse",
            "clinician",
            "faculty",
            "teacher",
            "instructor",
            "moderator",
            "engineer",
        )
        admin_staff_roles = [
            r for r in roles_list if any(tok in r.lower() for tok in privileged_tokens)
        ]
        end_user_roles = [r for r in roles_list if r not in admin_staff_roles]
        auth_end_user_label = ", ".join(end_user_roles[:2]) if end_user_roles else ""
        auth_admin_roles = ", ".join(admin_staff_roles[:3]) if admin_staff_roles else "Staff & Administrators"
        if auth_end_user_label and "health" not in profile.name.lower() and "bank" not in profile.name.lower():
            auth_third_option = (
                f"Public / guest browsing for {auth_end_user_label}; authenticated RBAC login for {auth_admin_roles}"
            )
        else:
            auth_third_option = (
                f"Authenticated portal login with multi-factor verification (2FA/OTP) and strict RBAC for {auth_admin_roles}"
            )
        is_bookstore = (
            "bookstore" in profile.name.lower()
            or "librar" in profile.name.lower()
            or any(k in lowered for k in ("bookstore", "bookshop", "buy books", "purchase books", "isbn"))
        )
        item_noun = "books" if is_bookstore else "products or items"
        listing_noun = "book listings" if is_bookstore else "catalogue items"

        # (title, desc, cat, prio, q_text, q_cat, options, gap_type)
        templates = {
            "auth_roles": (
                "Missing Specification: Authentication & Account Access Model",
                f"User roles ({roles_str}) apply to this {profile.name} project, but how each role authenticates and receives permissions is not specified.",
                "security_compliance",
                "high",
                f"How should {roles_str} authenticate and access the {project_title or profile.name} platform?",
                "users",
                [
                    f"Email & password accounts with role-based permissions ({roles_str})",
                    "Single Sign-On (SSO / OAuth) for organization staff + managed portal logins",
                    auth_third_option,
                ],
                "required_missing",
            ),
            "timeline": (
                "Missing Specification: Target Delivery Timeline",
                "No target launch date or delivery deadline has been established.",
                "constraint",
                "high",
                "What is the required launch date or final delivery deadline?",
                "timeline",
                [
                    "4–6 weeks MVP",
                    "8–12 weeks full launch",
                    "Specific calendar date (enter exact deadline in notes)",
                ],
                "required_missing",
            ),
            "budget": (
                "Missing Specification: Approved Project Budget",
                "No approved budget range or cost constraint has been established.",
                "constraint",
                "high",
                "What is the approved project budget?",
                "budget",
                [
                    "Lean MVP budget",
                    "Mid-tier scoped budget",
                    "Flexible / to be approved",
                ],
                "required_missing",
            ),
            "deployment": (
                "Technical Decision: Hosting & Deployment Environment",
                "Target hosting platform (managed cloud vs private server) is a technical implementation decision not yet chosen.",
                "non_functional",
                "low",
                "Where should the application be hosted once ready?",
                "technical_decision",
                [
                    "Managed cloud hosting (Docker / Render / AWS)",
                    "Private server / dedicated VPC",
                    "No preference — recommend standard containerized setup",
                ],
                "technical_decision",
            ),
            "payment_provider": (
                "Missing Specification: Payment Gateway & Billing Provider",
                "Paid workflows are mentioned, but no payment processor (e.g., Stripe, Adyen, Square, PayPal) is selected.",
                "integration",
                "critical",
                "Which payment gateway or billing provider must be integrated?",
                "integration",
                [
                    "Stripe (cards, ACH, webhooks & automated payouts)",
                    "Razorpay (UPI, cards, wallets & local bank settlement)",
                    "PayPal / Square checkout (cards & in-clinic POS)",
                    "Free / counter-only in Phase 1 (no online card processing)",
                ],
                "required_missing",
            ),
            "ehr_telehealth": (
                "Missing Specification: Electronic Medical Records (EMR/EHR) & Video Consultation Provider",
                "Clinical/telehealth workflows require specifying the target EMR/EHR system and video provider.",
                "integration",
                "critical",
                "Which EMR/EHR system and video consultation provider must integrate in Release 1?",
                "integration",
                [
                    "Athenahealth / Epic FHIR R4 API + Twilio Video",
                    "Standalone PDF/CSV intake export + Zoom Healthcare links",
                    "Custom clinic webhook integration + embedded WebRTC video",
                ],
                "required_missing",
            ),
            "indoor_localization": (
                "Missing Specification: Indoor Localization & Navigation Strategy",
                "Indoor navigation without GPS or external beacons requires specifying onboard localization methods.",
                "non_functional",
                "critical",
                "What indoor localization and navigation methods are permitted without installed infrastructure?",
                "architecture",
                [
                    "Onboard LiDAR SLAM + IMU/wheel odometry",
                    "Visual-inertial odometry via non-recording depth sensors",
                    "Passive printed AprilTags at building entrances",
                ],
                "required_missing",
            ),
            "obstacle_navigation": (
                "Missing Specification: Pedestrian Detection & Obstacle Avoidance",
                "Sensor modality and dynamic obstacle avoidance behavior around pedestrians are unspecified.",
                "security_compliance",
                "critical",
                "Which non-recording sensors and safety stopping distances govern pedestrian collision avoidance?",
                "safety_compliance",
                [
                    "2D/3D LiDAR + ultrasonic proximity sensors (zero camera recording)",
                    "Ephemeral depth sensing processed onboard + LiDAR fail-safe",
                ],
                "required_missing",
            ),
            "battery_charging": (
                "Missing Specification: Battery Capacity & Charging Strategy",
                "Charging stations, autonomous docking, or swappable battery procedures are unstated.",
                "constraint",
                "high",
                "How will robot batteries be recharged or swapped between shifts?",
                "hardware_mobility",
                [
                    "Automated return-to-dock charging stations between runs",
                    "Hot-swappable battery packs managed by operators",
                    "Overnight depot charging only",
                ],
                "required_missing",
            ),
            "payload_mechanical": (
                "Missing Specification: Payload Margin & Mechanical Design Constraints",
                "Cargo compartment dimensions, locking mechanism, and weight distribution margins are unspecified.",
                "constraint",
                "high",
                "What are the physical compartment dimensions, locking mechanism, and gross vs curb weight limits?",
                "hardware_mobility",
                [
                    "Curb weight limit excludes payload; motorized pin-locked cargo bay",
                    "Total gross weight constrained; adjust payload target accordingly",
                ],
                "required_missing",
            ),
            "stairs_elevators": (
                "Missing Specification: Stairs, Elevators & Building-Access Strategy",
                "Multi-floor movement across stairs and elevators lacks hardware or building-API integration details.",
                "integration",
                "high",
                "How should delivery units handle stairs and elevator calls across campus buildings?",
                "hardware_mobility",
                [
                    "Automated elevator relay/API integration + ramps (avoid stairs)",
                    "Stair-capable legged/tracked mobility platform",
                    "Lobby/ground-floor drop-off only",
                ],
                "required_missing",
            ),
            "pedestrian_safety": (
                "Missing Specification: Pedestrian Safety Speed & Alerting Rules",
                "Maximum speed in crowded hallways/sidewalks and audio/visual warning behaviors are undefined.",
                "security_compliance",
                "high",
                "What speed limits, right-of-way yields, and audible/visual alerts apply in pedestrian zones?",
                "safety_compliance",
                [
                    "Max 1.0 m/s indoors, 1.5 m/s outdoors, automatic yield & chime alerts",
                    "Geofenced slow-zones during class transitions + physical e-stop button",
                ],
                "required_missing",
            ),
            "network_recovery": (
                "Missing Specification: Network Outage & Communication Recovery",
                "Reconnection behavior, local queue retention, and telemetry reconciliation after offline periods are unstated.",
                "non_functional",
                "high",
                "How should queued telemetry and delivery logs synchronize once connectivity resumes?",
                "architecture",
                [
                    "Store-and-forward encrypted local queue with automatic retry on reconnect",
                    "Local operation only until manual dock sync",
                ],
                "required_missing",
            ),
            "delivery_handoff": (
                "Missing Specification: Delivery Handoff & Recipient Verification",
                "How recipients authenticate to unlock the cargo bay without facial recognition is unspecified.",
                "functional",
                "high",
                "How will recipients verify identity and unlock the delivery compartment?",
                "scope",
                [
                    "One-time PIN / QR code sent to recipient",
                    "Authorized NFC/RFID badge tap on receiver",
                    "Manual operator release for restricted deliveries",
                ],
                "required_missing",
            ),
            "emergency_behavior": (
                "Missing Specification: Emergency Evacuation & Hazardous-Material Rules",
                "Safe-stop triggers during fire alarms and restrictions on hazardous cargo are unstated.",
                "security_compliance",
                "critical",
                "What emergency evacuation behaviors and hazardous-material prohibitions apply?",
                "safety_compliance",
                [
                    "Immediate egress-clear safe-stop on fire alarm; zero hazardous materials permitted",
                    "Return to nearest bay if safe; sealed lab supplies only with safety-officer sign-off",
                ],
                "required_missing",
            ),
            "weather_limits": (
                "Missing Specification: Weather & Terrain Operating Limits",
                "Rain, snow, slope, and surface-condition operating boundaries are undefined.",
                "constraint",
                "medium",
                "What weather, IP-rating, and terrain slope limits suspend autonomous outdoor dispatch?",
                "hardware_mobility",
                [
                    "IP65 all-weather operation up to moderate rain and 10-degree slopes",
                    "Suspend outdoor routes during heavy rain/ice and route indoors only",
                ],
                "optional_decision",
            ),
            "fleet_scaling": (
                "Missing Specification: Fleet Size & Simultaneous Order Dispatch",
                "Concurrent order capacity, robot fleet count, and peak-load prioritization are unspecified.",
                "non_functional",
                "medium",
                "How many robots and simultaneous orders must the dispatch system coordinate?",
                "performance",
                [
                    "Pilot fleet (3–5 robots, up to 20 simultaneous orders)",
                    "Full facility fleet (15+ robots, priority queue & SLA throttling)",
                ],
                "optional_decision",
            ),
            "maintenance_monitoring": (
                "Technical Decision: Hardware Diagnostics & Maintenance Monitoring",
                "Fault alerting, remote diagnostics, and preventive maintenance workflows are unstated.",
                "non_functional",
                "medium",
                "What hardware telemetry and maintenance alerting must be exposed to operators?",
                "operations",
                [
                    "Real-time battery/sensor health dashboard + automated fault tickets",
                    "Daily post-shift diagnostic log export for maintenance staff",
                ],
                "technical_decision",
            ),
            "catalog_size": (
                "Missing Specification: Catalogue Volume & Categories",
                f"Approximate number of {item_noun} and browsing categories is unspecified.",
                "functional",
                "medium",
                f"Approximately how many {item_noun} will the platform manage at launch?",
                "scope",
                ["Under 100 items (small curated catalogue)", "100–2,000 items (standard catalogue)", "2,000+ items with search & filters"],
                "required_missing",
            ),
            "content_ownership": (
                "Missing Specification: Catalogue Ownership & Operations Administration",
                f"Who adds, edits, and maintains {listing_noun} and stock counts is unstated.",
                "user_role",
                "high",
                f"Who will manage {listing_noun}, pricing updates, and order fulfillment?",
                "users",
                ["Store administrator via admin dashboard", "Multiple staff members with role permissions", "Automated inventory import (CSV/Excel)"],
                "required_missing",
            ),
            "fulfillment": (
                "Missing Specification: Order Delivery vs. Collection",
                "How customers receive ordered items (shipping, local delivery, or pickup) is unspecified.",
                "functional",
                "high",
                f"How will customers receive their {item_noun}?",
                "scope",
                ["Pickup at counter only", "Local delivery + pickup", "Full courier shipping integration"],
                "required_missing",
            ),
            "learning_activities": (
                "Missing Specification: Learning Materials & Curriculum Format",
                "Types of learning content (videos, PDFs, interactive modules) are not specified.",
                "functional",
                "high",
                "What learning content formats must students access inside courses?",
                "scope",
                ["Structured modules with PDFs & readings", "Recorded video lessons + downloadable notes", "Live sessions + assignments"],
                "required_missing",
            ),
            "assessment": (
                "Missing Specification: Test Format & Grading Workflow",
                "Question types (MCQs, written answers), time limits, and auto vs faculty grading are unstated.",
                "functional",
                "high",
                "What test formats and grading rules apply for student assessments?",
                "scope",
                ["Auto-graded MCQ quizzes with time limits", "Mixed MCQs + faculty-graded written submissions", "Practice self-tests without formal grading"],
                "required_missing",
            ),
            "progress_tracking": (
                "Missing Specification: Student & Faculty Performance Reporting",
                "Which performance metrics and dashboards students vs faculty can view is unstated.",
                "functional",
                "medium",
                "What performance analytics should be visible to students and faculty?",
                "scope",
                ["Student scorecards + topic mastery summary", "Faculty cohort comparison & CSV gradebook export", "Basic pass/fail completion tracking"],
                "optional_decision",
            ),
            "equipment_parameters": (
                "Missing Specification: Monitored Equipment & Telemetry Metrics",
                "Specific machines, sensor metrics (temperature, vibration, cycle count), and polling rate are unstated.",
                "integration",
                "critical",
                "Which equipment types, sensors, or machine parameters must the system monitor?",
                "integration",
                ["PLC / OPC-UA machine status & fault codes", "Temperature, pressure, vibration, and cycle counters", "Manual operator shift logs combined with line sensors"],
                "required_missing",
            ),
            "alert_rules": (
                "Missing Specification: Anomaly Thresholds & Alert Routing",
                "Conditions that define 'something goes wrong' and notification channels are unspecified.",
                "functional",
                "critical",
                "What fault conditions trigger alerts, and how should supervisors be notified?",
                "scope",
                ["Real-time dashboard alarm + SMS/email to shift supervisor", "Threshold breach rules + escalation after 5 min unacknowledged", "Dashboard warning banner + incident log only"],
                "required_missing",
            ),
            "operating_conditions": (
                "Missing Specification: Plant Operating Schedule & Network Environment",
                "Shift hours, on-premise vs cloud hosting, and plant network reliability are unstated.",
                "non_functional",
                "high",
                "Does monitoring run 24/7 across shifts, and is plant connectivity cloud-connected or local-only?",
                "constraints",
                ["24/7 continuous shifts on local plant network + cloud backup", "Single/two shifts with standard cloud dashboard", "Offline-capable local edge server"],
                "required_missing",
            ),
            "design_dimensions": (
                "Missing Specification: Deliverable Dimensions & Print/Digital Format",
                "Required size (A3, A4, Instagram 1080x1350) and file format specifications are missing.",
                "constraint",
                "high",
                "What dimensions, aspect ratios, and file formats are required for the design?",
                "constraints",
                ["A3 / A4 print-ready CMYK PDF (300 DPI)", "Social media square/portrait PNG (1080x1350)", "Both print-ready PDF and social media sizes"],
                "required_missing",
            ),
            "copy_content": (
                "Missing Specification: Exact Poster Text, Dates & Venue Details",
                "Headline, event date/time, venue, organizer names, and call-to-action text are missing.",
                "functional",
                "critical",
                "What exact text copy (event title, date, time, venue, contact/QR details) must appear on the poster?",
                "scope",
                ["Client will provide final text document today", "Use placeholder layout copy for first draft review", "Extract from existing event brief"],
                "required_missing",
            ),
            "brand_assets": (
                "Missing Specification: Logos, Colour Palette & Visual References",
                "Existing logos, typography guidelines, or visual theme references are not supplied.",
                "constraint",
                "medium",
                "Do you have existing logos, brand colours, or theme preferences to include?",
                "scope",
                ["Yes — will upload logo & colour guidelines", "No — suggest 2–3 festive colour palettes", "Follow minimal institutional branding"],
                "optional_decision",
            ),
            "usage_destination": (
                "Missing Specification: Distribution Channels (Print vs Digital)",
                "Where the final design will be published (campus boards, print flyers, WhatsApp/Instagram) is unstated.",
                "functional",
                "high",
                "Where will the finished poster be displayed or distributed?",
                "scope",
                ["Physical print posters / banners only", "Digital distribution (Instagram, WhatsApp, website)", "Both physical print and digital social media"],
                "required_missing",
            ),
        }

        entry = templates.get(
            dimension,
            (
                f"Missing Specification: {dimension.replace('_', ' ').title()}",
                "Required scoping dimension was not covered in the initial request.",
                "functional",
                "medium",
                f"Please clarify exact rules, providers, and acceptance criteria for {dimension.replace('_', ' ')}.",
                "scope",
                [
                    f"Include in Release 1 with concrete rules/provider specified in notes",
                    f"Exclude from Release 1 (defer {dimension.replace('_', ' ')} to Phase 2)",
                ],
                "required_missing",
            ),
        )
        title, desc, cat, prio, q_text, q_cat, options, gap_type = entry

        temp_id = f"tmp-missing-{index}"
        req = ExtractedRequirement(
            temp_id=temp_id,
            title=title,
            description=desc,
            category=cat,
            priority=prio,
            status="missing",
            source="system_suggested",
            rationale=f"Contextually identified {gap_type.replace('_', ' ')} '{dimension}' for {profile.name}.",
            confidence=0.85,
            requirement_type="missing_specification",
            provenance="suggested",
            approval_status="proposed",
            priority_rationale=f"Identified as {gap_type.replace('_', ' ')} based on project context.",
            gap_type=gap_type,
        )
        question = GeneratedQuestion(
            question_text=q_text,
            category=q_cat,
            priority=prio,
            reason=f"Closes {gap_type.replace('_', ' ')} '{dimension}' for {profile.name}.",
            options=options,
            linked_temp_id=temp_id,
            linked_temp_ids=[temp_id],
            slot_name=dimension,
        )
        return req, question

    @staticmethod
    def _identify_evidence_risks(
        requirements: list[ExtractedRequirement],
        relationships: list[RequirementRelationship],
        lowered: str,
        target_timeline: str,
    ) -> list[dict]:
        risks: list[dict] = []

        # Potential schedule-estimation risk when relative deadline exists without finalized launch date
        has_relative_deadline = any(
            r.requirement_type == "schedule_constraint" and r.status == "confirmed"
            for r in requirements
        )
        has_unspecified_date = (
            not target_timeline.strip()
            and any(
                r.requirement_type == "schedule_constraint" and r.status == "unresolved"
                for r in requirements
            )
        )
        if has_relative_deadline and has_unspecified_date:
            sched_req = next(
                (r for r in requirements if r.requirement_type == "schedule_constraint" and r.status == "confirmed"),
                None,
            )
            sched_quote = sched_req.source_statement or sched_req.description if sched_req else "relative delivery milestone"
            risks.append(
                {
                    "title": "Schedule Estimation Uncertainty",
                    "risk_level": "potential",
                    "severity": "medium",
                    "evidence": f"Request references a relative timeline ('{sched_quote[:110]}') while exact target launch date remains unfinalized.",
                }
            )

        # Feasibility concerns create confirmed engineering/delivery risks
        feas_rels = [r for r in relationships if r.relationship_type == "feasibility_concern"]
        for fr in feas_rels:
            risks.append(
                {
                    "title": "Technical / SLA Feasibility Risk",
                    "risk_level": "confirmed",
                    "severity": fr.severity,
                    "evidence": fr.explanation,
                }
            )

        # Missing critical safety/compliance prerequisites create confirmed operational risks
        crit_missing = [
            r for r in requirements if r.status == "missing" and r.priority == "critical"
        ]
        for cm in crit_missing:
            risks.append(
                {
                    "title": f"Missing Critical Specification: {cm.title.replace('Missing Specification: ', '')}",
                    "risk_level": "confirmed",
                    "severity": "high",
                    "evidence": cm.description,
                }
            )

        return risks
