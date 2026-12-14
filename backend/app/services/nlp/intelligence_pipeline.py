from dataclasses import dataclass, field
import re

from app.services.nlp.embeddings_service import EmbeddingsService
from app.services.nlp.llm_service import LLMService
from app.services.nlp.rule_engine import (
    ExtractedRequirement,
    GeneratedQuestion,
    RuleEngine,
)


@dataclass
class PipelineOutput:
    domain: str
    detected_context: dict
    requirements: list[ExtractedRequirement]
    questions: list[GeneratedQuestion]
    relationships: list
    deliverables: list[dict]
    brief_sections: dict[str, str]
    certainty_score: int
    metadata: dict
    alternatives: list[dict] = field(default_factory=list)
    prototype_concepts: list[dict] = field(default_factory=list)
    findings: list[dict] = field(default_factory=list)
    auto_filled_slots: dict[str, dict] = field(default_factory=dict)


class IntelligencePipeline:
    """
    Domain-Adaptive Requirements Intelligence Pipeline:
    1. Multi-domain context identification, atomic clause extraction, ambiguity/conflict/gap/risk detection.
    2. Sentence embeddings semantic deduplication (preserving roles, conflicts, and distinct gaps).
    3. Optional LLM enhancement (strictly tagged `suggested`, never `confirmed`/`approved`).
    4. Context-aware Deliverables Checklist (all `proposed`) & canonical 8-section Project Brief synthesis.
    """

    def __init__(self) -> None:
        self.rule_engine = RuleEngine()
        self.embeddings = EmbeddingsService()
        self.llm = LLMService()
        self.alternative_engine = AlternativeEngine()
        self.prototype_engine = PrototypeEngine()

    def run(
        self,
        project_title: str,
        raw_text: str,
        explicit_domain: str = "Auto-detect",
        stakeholder_notes: str = "",
        target_timeline: str = "",
        budget_range: str = "",
        project_summary: str = "",
        answered_questions: list[dict] | None = None,
        filled_slots: dict[str, dict] | None = None,
    ) -> PipelineOutput:
        rule_result = self.rule_engine.analyze(
            raw_text=raw_text,
            explicit_domain=explicit_domain,
            stakeholder_notes=stakeholder_notes,
            target_timeline=target_timeline,
            budget_range=budget_range,
            project_title=project_title,
            project_summary=project_summary,
            answered_questions=answered_questions,
            filled_slots=filled_slots,
        )

        requirements = list(rule_result.requirements)
        questions = list(rule_result.questions)

        # Optional LLM API supplement (all LLM-generated items remain `suggested`!)
        llm_summary = ""
        llm_data = self.llm.analyze_request_supplement(
            raw_text=raw_text,
            detected_domain=rule_result.domain_profile.name,
            stakeholder_notes=stakeholder_notes,
        )
        if llm_data:
            llm_summary = str(llm_data.get("executive_summary", "")).strip()
            for idx, item in enumerate(llm_data.get("suggested_requirements", [])[:4], start=1):
                title = str(item.get("title", "")).strip()
                desc = str(item.get("description", "")).strip()
                if title and desc:
                    requirements.append(
                        ExtractedRequirement(
                            temp_id=f"tmp-llm-{idx}",
                            title=title[:250],
                            description=desc,
                            category=self._safe_category(str(item.get("category", "functional"))),
                            priority=self._safe_priority(str(item.get("priority", "medium"))),
                            status="suggested",
                            source="system_suggested",
                            rationale=str(
                                item.get("rationale", "System-generated LLM suggestion requiring client review.")
                            ),
                            confidence=0.72,
                            source_statement="",
                            source_location="System suggestion",
                            stakeholder_role="",
                            requirement_type="system_suggestion",
                            provenance="suggested",
                            approval_status="suggested",
                            priority_rationale="Provisional priority; requires stakeholder acceptance before entering committed scope.",
                            gap_type="system_suggestion",
                        )
                    )
            for q in llm_data.get("adaptive_questions", [])[:3]:
                q_text = str(q.get("question_text", "")).strip()
                if q_text:
                    questions.append(
                        GeneratedQuestion(
                            question_text=q_text,
                            category=str(q.get("category", "scope"))[:50],
                            priority=self._safe_priority(str(q.get("priority", "medium"))),
                            reason=str(q.get("reason", "AI-identified scoping ambiguity.")),
                            options=[str(opt) for opt in q.get("options", [])[:4]],
                            linked_temp_id=None,
                        )
                    )

        # Semantic deduplication via sentence embeddings
        requirements = self._deduplicate_requirements(requirements)
        questions = self._deduplicate_questions(questions)
        findings = self._build_findings(requirements, questions)

        deliverables = self._build_initial_deliverables(
            requirements=requirements,
            domain=rule_result.domain_profile.name,
            detected_context=rule_result.detected_context,
        )

        metrics = self.compute_intelligence_metrics(
            requirements=requirements,
            questions=questions,
            detected_context=rule_result.detected_context,
            deliverables=deliverables,
        )
        certainty_score = metrics["certainty_score"]
        rule_result.detected_context["intelligence_metrics"] = metrics

        brief_sections = self.synthesize_brief_sections(
            project_title=project_title,
            domain=rule_result.domain_profile.name,
            detected_context=rule_result.detected_context,
            requirements=requirements,
            questions=questions,
            deliverables=deliverables,
            target_timeline=target_timeline,
            budget_range=budget_range,
            llm_summary=llm_summary,
        )

        alternatives = self.alternative_engine.generate(
            domain=rule_result.domain_profile.name,
            requirements=requirements,
            detected_context=rule_result.detected_context,
            raw_text=raw_text,
        )
        prototype_concepts = self.prototype_engine.generate(
            domain=rule_result.domain_profile.name,
            project_title=project_title,
            requirements=requirements,
            alternatives=alternatives,
            detected_context=rule_result.detected_context,
        )

        metadata = {
            "nlp_provider": self.llm.active_provider,
            "embedding_provider": self.embeddings.active_provider,
            "rules_triggered": rule_result.rules_triggered,
            "missing_dimensions": rule_result.missing_dimensions,
            "input_coverage": rule_result.detected_context.get("input_coverage", {}),
            "intelligence_metrics": metrics,
            "relationships_count": len(rule_result.relationships),
            "alternatives_count": len(alternatives),
            "prototype_concepts_count": len(prototype_concepts),
        }

        return PipelineOutput(
            domain=rule_result.domain_profile.name,
            detected_context=rule_result.detected_context,
            requirements=requirements,
            questions=questions,
            relationships=rule_result.relationships,
            deliverables=deliverables,
            brief_sections=brief_sections,
            certainty_score=certainty_score,
            metadata=metadata,
            alternatives=alternatives,
            prototype_concepts=prototype_concepts,
            findings=findings,
            auto_filled_slots=dict(rule_result.auto_filled_slots),
        )

    @staticmethod
    def _confidence_band(conf: float) -> str:
        if conf >= 0.80:
            return "High"
        if conf >= 0.55:
            return "Medium"
        return "Low"

    @classmethod
    def _build_findings(
        cls,
        requirements: list[ExtractedRequirement],
        questions: list[GeneratedQuestion],
    ) -> list[dict]:
        slot_by_temp: dict[str, str] = {}
        for q in questions:
            if q.slot_name and q.linked_temp_id:
                slot_by_temp[q.linked_temp_id] = q.slot_name

        findings: list[dict] = []
        seen_keys: set[str] = set()
        for r in requirements:
            title_slug = re.sub(r"[^a-z0-9]+", "-", r.title.lower()).strip("-")[:80]
            slot_name = slot_by_temp.get(r.temp_id, "")
            if "[Possible duplicate" in (r.rationale or ""):
                cls_type = "duplicate"
            elif r.status in {"confirmed", "client_selected"}:
                cls_type = "confirmed"
            elif r.status == "ambiguous":
                cls_type = "ambiguous"
            elif r.status == "missing":
                cls_type = "missing"
            elif r.status == "conflicting":
                cls_type = "conflicting"
            elif r.status in {"inferred", "suggested"}:
                cls_type = "inferred"
            else:
                cls_type = "ambiguous"

            key = f"{cls_type}:{slot_name or title_slug}"[:135]
            if key not in seen_keys:
                seen_keys.add(key)
                findings.append(
                    {
                        "finding_key": key,
                        "classification": cls_type,
                        "title": r.title,
                        "description": r.description,
                        "source_quote": (r.source_statement or "") if r.source != "system_suggested" else "",
                        "reason": r.rationale or f"Classified as {cls_type}.",
                        "severity": r.priority or "medium",
                        "confidence_band": cls._confidence_band(float(r.confidence or 0.7)),
                        "slot_name": slot_name,
                        "linked_temp_id": r.temp_id,
                    }
                )

            if getattr(r, "is_incomplete_spec", False):
                inc_key = f"incomplete:{title_slug}"[:135]
                if inc_key not in seen_keys:
                    seen_keys.add(inc_key)
                    findings.append(
                        {
                            "finding_key": inc_key,
                            "classification": "incomplete_spec",
                            "title": f"Incomplete Spec: {r.title}"[:250],
                            "description": r.description,
                            "source_quote": r.source_statement or "",
                            "reason": getattr(r, "incomplete_reason", "") or "Specification is missing actor, threshold, or failure handling.",
                            "severity": "medium",
                            "confidence_band": "Medium",
                            "slot_name": slot_name,
                            "linked_temp_id": r.temp_id,
                        }
                    )
        return findings

    @staticmethod
    def _extract_aao_parts(req: ExtractedRequirement) -> tuple[str, set[str], set[str]]:
        """Extract normalized actor, action verbs, and target object tokens for duplicate checks."""
        actor = (req.stakeholder_role or "").strip().lower()
        text = f"{req.title} {req.description}".lower()
        tokens = re.findall(r"[a-z]{3,}", text)
        action_vocab = {
            "create", "add", "edit", "update", "delete", "remove", "view", "list",
            "search", "filter", "browse", "book", "schedule", "cancel", "order",
            "pay", "checkout", "track", "manage", "approve", "reject", "export",
            "import", "upload", "download", "notify", "alert", "send", "login",
            "register", "verify", "assign", "sync", "generate", "monitor", "report",
            "audit", "scan", "refund", "invoice", "prescribe", "enroll", "grade",
        }
        stop_words = {
            "the", "and", "for", "with", "that", "this", "from", "into", "must",
            "should", "will", "can", "able", "system", "platform", "application",
            "portal", "users", "user", "allow", "enable", "support", "provide",
            "req", "confirmed", "specification",
        }
        if not actor:
            for cand in ("admin", "administrator", "customer", "client", "patient", "doctor", "student", "teacher", "driver", "staff", "manager"):
                if re.search(rf"\b{cand}s?\b", text):
                    actor = cand
                    break
        actions = {tok.rstrip("s") for tok in tokens if tok.rstrip("s") in action_vocab}
        objects = {tok for tok in tokens if tok not in stop_words and tok.rstrip("s") not in action_vocab and tok != actor}
        return actor, actions, objects

    def _deduplicate_requirements(
        self, requirements: list[ExtractedRequirement]
    ) -> list[ExtractedRequirement]:
        if len(requirements) <= 1:
            return requirements
        texts = [f"{r.title}. {r.description}" for r in requirements]
        vectors = self.embeddings.embed_texts(texts)

        kept: list[ExtractedRequirement] = []
        kept_vecs: list[list[float]] = []

        for req, vec in zip(requirements, vectors):
            req_actor, req_actions, req_objects = self._extract_aao_parts(req)
            is_dup = False
            for k_req, k_vec in zip(kept, kept_vecs):
                # Never drop conflicting pairs, distinct missing items, or unresolved decisions
                if req.status in {"conflicting", "missing", "unresolved"} or k_req.status in {"conflicting", "missing", "unresolved"}:
                    continue
                # Preserve distinct stakeholder capabilities unless virtually identical text
                if req.stakeholder_role and k_req.stakeholder_role and req.stakeholder_role != k_req.stakeholder_role:
                    sim = self.embeddings.cosine_similarity(vec, k_vec)
                    if sim < 0.96:
                        continue
                # Preserve distinct requirement types (e.g. schedule constraint vs functional)
                if req.requirement_type != k_req.requirement_type:
                    continue
                sim = self.embeddings.cosine_similarity(vec, k_vec)
                same_polarity = (
                    ("no " in req.description.lower() or "without " in req.description.lower())
                    == ("no " in k_req.description.lower() or "without " in k_req.description.lower())
                )
                exact_title_match = req.title.strip().lower() == k_req.title.strip().lower()
                if (sim >= 0.96 or (exact_title_match and sim >= 0.85)) and same_polarity:
                    # Auto-merge ONLY near-identical statements with matching polarity
                    if req.source_statement and req.source_statement not in k_req.source_statement:
                        k_req.source_statement = (
                            f"{k_req.source_statement} | {req.source_statement}"
                            if k_req.source_statement
                            else req.source_statement
                        )
                    if req.source_location and req.source_location not in k_req.source_location:
                        k_req.source_location = (
                            f"{k_req.source_location}; {req.source_location}"
                            if k_req.source_location
                            else req.source_location
                        )
                    if req.source_location and req.source_location not in k_req.rationale:
                        k_req.rationale = (
                            f"{k_req.rationale} [Consolidated exact duplicate from {req.source_location}]"
                        )
                    is_dup = True
                    break
                elif sim >= 0.82:
                    nums_a = re.findall(r"\b\d+\b", req.description)
                    nums_b = re.findall(r"\b\d+\b", k_req.description)
                    if nums_a and nums_b and nums_a != nums_b:
                        continue
                    # Enforce actor + action + object compatibility so distinct capabilities are not falsely flagged
                    k_actor, k_actions, k_objects = self._extract_aao_parts(k_req)
                    if sim < 0.93:
                        if req_actor and k_actor and req_actor != k_actor:
                            continue
                        if req_actions and k_actions and not (req_actions & k_actions):
                            continue
                        if req_objects and k_objects and len(req_objects & k_objects) == 0:
                            continue
                    # Uncertain duplicate: NEVER auto-merge! Flag as Possible duplicate for review.
                    note = f"[Possible duplicate ({round(sim * 100)}%) of '{k_req.title}' — review manually]"
                    if note not in req.rationale:
                        req.rationale = f"{req.rationale} {note}".strip()
            if not is_dup:
                kept.append(req)
                kept_vecs.append(vec)
        return kept

    def _deduplicate_questions(self, questions: list[GeneratedQuestion]) -> list[GeneratedQuestion]:
        if len(questions) <= 1:
            return questions
        vectors = self.embeddings.embed_texts([q.question_text for q in questions])
        kept: list[GeneratedQuestion] = []
        kept_vecs: list[list[float]] = []
        for q, vec in zip(questions, vectors):
            if any(self.embeddings.cosine_similarity(vec, kv) >= 0.87 for kv in kept_vecs):
                continue
            kept.append(q)
            kept_vecs.append(vec)
        return kept

    @classmethod
    def compute_intelligence_metrics(
        cls,
        requirements: list,
        questions: list | None = None,
        detected_context: dict | None = None,
        deliverables: list | None = None,
    ) -> dict:
        """
        Computes all 7 transparent intelligence metrics:
        1. extraction_confidence: parser fidelity on client-stated extracted statements.
        2. requirement_completeness: confirmed/approved scope vs missing, ambiguous, conflicting, and unresolved decisions.
        3. clarification_progress: answered clarifications / active clarification questions (deferred/unresolved remain 0% credit).
        4. certainty_score: overall scope certainty after completeness, clarification, and conflict/risk penalties.
        5. conflict_count & conflict_severity: conflicting items + conflict severity rating.
        6. risk_count & risk_severity: identified risks (potential + confirmed) + severity rating.
        7. deliverable_approval_progress: explicitly approved deliverables / total deliverables.
        Includes `metrics_breakdown` with `"Not enough information"` when a metric denominator is 0.
        """
        def _get(obj, key, default=None):
            return obj.get(key, default) if isinstance(obj, dict) else getattr(obj, key, default)

        if not requirements:
            empty_breakdown = {
                "extraction_confidence": {"value": None, "display": "Not enough information", "formula": "No client requirements analyzed yet."},
                "requirement_completeness": {"value": None, "display": "Not enough information", "formula": "No requirements analyzed yet."},
                "clarification_resolution": {"value": None, "display": "Not enough information", "formula": "No clarification questions generated yet."},
                "scope_certainty": {"value": None, "display": "Not enough information", "formula": "Insufficient requirement data."},
                "conflict_severity": {"count": 0, "score": 0, "severity": "None", "display": "0 conflicts"},
                "risk_severity": {"count": 0, "severity": "None", "display": "0 risks"},
                "deliverable_approval_progress": {"value": None, "display": "Not enough information", "formula": "No deliverables defined yet."},
            }
            return {
                "extraction_confidence": 0,
                "requirement_completeness": 0,
                "conflict_severity": 0,
                "conflict_count": 0,
                "risk_count": 0,
                "risk_severity": "None",
                "clarification_progress": 0,
                "deliverable_approval_progress": 0,
                "certainty_score": 0,
                "certainty_explanation": "Not enough information: submit a client request to begin requirements analysis.",
                "metrics_breakdown": empty_breakdown,
            }

        counts = {
            "confirmed": 0,
            "client_selected": 0,
            "inferred": 0,
            "missing": 0,
            "ambiguous": 0,
            "conflicting": 0,
            "unresolved": 0,
            "suggested": 0,
            "rejected": 0,
        }
        client_confidences: list[float] = []
        feasibility_count = 0

        for item in requirements:
            st = _get(item, "status", "unresolved")
            app_st = _get(item, "approval_status", "")
            src = _get(item, "source", "client_explicit")
            conf = float(_get(item, "confidence", 0.75) or 0.75)
            rationale = str(_get(item, "rationale", "") or "")
            is_feas = bool(_get(item, "is_feasibility_concern", False)) or "[Feasibility Concern]" in rationale

            if app_st == "rejected":
                counts["rejected"] += 1
                continue
            if st in counts:
                counts[st] += 1
            if is_feas:
                feasibility_count += 1
            if src != "system_suggested" and st != "missing":
                client_confidences.append(conf)

        if client_confidences:
            extraction_confidence = max(
                10, min(99, round(100 * (sum(client_confidences) / len(client_confidences))))
            )
            ext_display = f"{extraction_confidence}%"
        else:
            extraction_confidence = 0
            ext_display = "Not enough information"

        verified = counts["confirmed"] + counts["client_selected"]

        q_list = list(questions or [])
        applicable_qs = [q for q in q_list if _get(q, "status", "pending") != "not_applicable"]
        answered_qs = sum(
            1 for q in applicable_qs if _get(q, "status", "pending") in {"answered", "approved"}
        )
        pending_qs = sum(
            1 for q in applicable_qs if _get(q, "status", "pending") in {"pending", "unresolved"}
        )
        deferred_qs = sum(
            1 for q in applicable_qs if _get(q, "status", "pending") in {"deferred", "dismissed"}
        )

        # Deferred questions keep unresolved penalties intact! Only answered questions close gaps.
        unresolved_penalties = (
            2.2 * counts["conflicting"]
            + 1.6 * counts["missing"]
            + 1.2 * counts["ambiguous"]
            + 1.3 * counts["unresolved"]
            + 0.8 * counts["inferred"]
            + 0.4 * counts["suggested"]
            + 0.5 * deferred_qs
        )

        ctx = detected_context or {}
        if str(ctx.get("target_timeline", "Unspecified")).lower() in {"", "unspecified", "pending"}:
            unresolved_penalties += 0.75
        if str(ctx.get("budget_range", "Unspecified")).lower() in {"", "unspecified", "pending"}:
            unresolved_penalties += 0.75

        if verified == 0 and (counts["missing"] + counts["conflicting"] + counts["unresolved"]) == 0:
            requirement_completeness = 0
            comp_display = "Not enough information"
        elif verified == 0:
            requirement_completeness = 5
            comp_display = "5%"
        else:
            requirement_completeness = round(
                100 * verified / max(verified + unresolved_penalties, 1.0)
            )
            requirement_completeness = max(5, min(100, requirement_completeness))
            comp_display = f"{requirement_completeness}%"

        conflict_count = counts["conflicting"]
        conflict_severity_score = min(
            100,
            counts["conflicting"] * 18 + feasibility_count * 10 + counts["unresolved"] * 4,
        )
        if conflict_count == 0 and feasibility_count == 0:
            conflict_severity_label = "None"
        elif conflict_severity_score >= 60 or conflict_count >= 3:
            conflict_severity_label = "Critical"
        elif conflict_severity_score >= 30 or conflict_count >= 2:
            conflict_severity_label = "High"
        else:
            conflict_severity_label = "Moderate"

        # Risk tracking (distinct from conflicts)
        explicit_risks = ctx.get("identified_risks") or []
        risk_count = len(explicit_risks)
        if risk_count == 0:
            # Count inherent schedule/ambiguity/feasibility risk indicators
            risk_count = feasibility_count + (1 if counts["ambiguous"] > 0 else 0)
        high_risk_count = sum(
            1 for r in explicit_risks if str(r.get("severity", "")).lower() in {"high", "critical"}
        )
        if risk_count == 0:
            risk_severity = "None"
        elif high_risk_count >= 2 or any(str(r.get("severity", "")).lower() == "critical" for r in explicit_risks):
            risk_severity = "High"
        elif high_risk_count == 1 or risk_count >= 3:
            risk_severity = "Moderate"
        else:
            risk_severity = "Low"

        if not applicable_qs:
            clarification_progress = 0
            clar_display = "Not enough information"
        else:
            clarification_progress = round(100 * answered_qs / len(applicable_qs))
            clar_display = f"{clarification_progress}%"

        # Deliverable approval progress
        deliv_list = [d for d in (deliverables or []) if _get(d, "approval_status", "proposed") != "rejected"]
        if not deliv_list:
            deliverable_approval_progress = 0
            deliv_display = "Not enough information"
            approved_delivs = 0
        else:
            approved_delivs = sum(
                1
                for d in deliv_list
                if (_get(d, "approval_status", None) in {"approved", "implemented", "verified"})
                or (_get(d, "approval_status", None) is None and bool(_get(d, "is_confirmed", False)))
            )
            deliverable_approval_progress = round(100 * approved_delivs / len(deliv_list))
            deliv_display = f"{deliverable_approval_progress}%"

        # Overall Scope Certainty: 60% requirement completeness + 40% clarification resolution minus conflict penalty
        clar_for_certainty = clarification_progress if applicable_qs else (
            100 if (counts["missing"] + counts["ambiguous"] + counts["conflicting"] + counts["unresolved"]) == 0 else 35
        )
        certainty = round(
            0.6 * requirement_completeness
            + 0.4 * clar_for_certainty
            - 0.15 * conflict_severity_score
        )

        has_pending_or_deferred_qs = (pending_qs + deferred_qs) > 0
        has_open_issues = (
            counts["conflicting"] + counts["missing"] + counts["ambiguous"] + counts["unresolved"]
        ) > 0
        has_unapproved_suggestions = counts["suggested"] > 0

        if counts["conflicting"] > 0:
            certainty = min(certainty, 68)
        elif has_open_issues or has_pending_or_deferred_qs:
            certainty = min(certainty, 82)
        elif has_unapproved_suggestions:
            certainty = min(certainty, 94)

        certainty = max(5, min(100, certainty))

        explanation = (
            f"Scope certainty ({certainty}%) combines {comp_display} requirement completeness and "
            f"{clar_display} clarification resolution ({answered_qs} answered, {pending_qs} pending, "
            f"{deferred_qs} deferred/unresolved), adjusted for {conflict_count} conflict(s) "
            f"({conflict_severity_label}), {risk_count} identified risk(s) ({risk_severity}), "
            f"and {counts['missing']} missing spec(s). Extraction confidence ({ext_display}) measures "
            "statement parsing fidelity separately and deferred items never count as resolved."
        )

        metrics_breakdown = {
            "extraction_confidence": {
                "value": extraction_confidence if client_confidences else None,
                "display": ext_display,
                "formula": "Average parser confidence across client-stated requirements (excludes system suggestions).",
                "components": {"client_statements_parsed": len(client_confidences)},
            },
            "requirement_completeness": {
                "value": requirement_completeness if (verified or counts["missing"] or counts["conflicting"] or counts["unresolved"]) else None,
                "display": comp_display,
                "formula": "Confirmed / (Confirmed + weighted penalties for missing, conflicting, ambiguous, unresolved, and deferred items).",
                "components": counts,
            },
            "clarification_resolution": {
                "value": clarification_progress if applicable_qs else None,
                "display": clar_display,
                "formula": "Answered / Total applicable clarification questions (deferred & unresolved do not count as answered).",
                "components": {"answered": answered_qs, "pending": pending_qs, "deferred": deferred_qs, "total": len(applicable_qs)},
            },
            "scope_certainty": {
                "value": certainty,
                "display": f"{certainty}%",
                "formula": "Weighted completeness + clarification resolution minus conflict penalty, capped when unresolved/conflicting items remain.",
                "components": {"certainty_score": certainty, "conflict_penalty": round(0.15 * conflict_severity_score, 1)},
            },
            "conflict_severity": {
                "count": conflict_count,
                "score": conflict_severity_score,
                "severity": conflict_severity_label,
                "display": f"{conflict_count} ({conflict_severity_label})",
                "formula": "Weighted score from direct/connectivity/scope conflicts and feasibility concerns.",
            },
            "risk_severity": {
                "count": risk_count,
                "severity": risk_severity,
                "display": f"{risk_count} ({risk_severity})",
                "formula": "Count and peak severity of evidence-supported technical, operational, schedule, and privacy risks.",
            },
            "deliverable_approval_progress": {
                "value": deliverable_approval_progress if deliv_list else None,
                "display": deliv_display,
                "formula": "Explicitly approved deliverables / Total active deliverables (proposed items excluded until approved).",
                "components": {"approved": approved_delivs, "total": len(deliv_list)},
            },
        }

        return {
            "extraction_confidence": extraction_confidence,
            "requirement_completeness": requirement_completeness,
            "conflict_severity": conflict_severity_score,
            "conflict_count": conflict_count,
            "risk_count": risk_count,
            "risk_severity": risk_severity,
            "clarification_progress": clarification_progress,
            "deliverable_approval_progress": deliverable_approval_progress,
            "certainty_score": certainty,
            "certainty_explanation": explanation,
            "metrics_breakdown": metrics_breakdown,
        }

    @classmethod
    def compute_certainty_score(cls, requirements: list[dict | ExtractedRequirement]) -> int:
        return cls.compute_intelligence_metrics(requirements)["certainty_score"]

    @staticmethod
    def _build_initial_deliverables(
        requirements: list[ExtractedRequirement],
        domain: str,
        detected_context: dict | None = None,
    ) -> list[dict]:
        """
        Generates relevant, non-duplicate, measurable deliverables strictly from confirmed/client-selected
        functional, platform, security, and non-functional requirements — skipping objectives, schedule/budget
        constraints, missing specs, and unresolved decisions, avoiding invented sprint labels or forced
        universal dependencies. Every generated deliverable starts `approval_status="proposed"`, `is_confirmed=False`.
        """
        ctx = detected_context or {}
        target_tl = str(ctx.get("target_timeline", "Unspecified") or "Unspecified").strip()
        schedule_notes = [str(s) for s in (ctx.get("schedule_notes") or ctx.get("schedule_constraints") or [])]

        if target_tl.lower() not in {"", "unspecified", "pending"}:
            default_due = f"Target: {target_tl}"
            effort_note = f"Requires team breakdown against stated window ({target_tl})"
        elif schedule_notes:
            default_due = "Unscheduled (Relative Constraint: Before Next Event/Fest)"
            effort_note = "Not estimated (target calendar date & team capacity unspecified)"
        else:
            default_due = "Unscheduled (Pending Target Date)"
            effort_note = "Not estimated (target schedule & budget guardrails unspecified)"

        deliverables: list[dict] = []

        def _is_malformed_fragment(req: ExtractedRequirement) -> bool:
            txt = f"{req.title} {req.description}".lower().strip()
            if len((req.description or "").strip()) < 14:
                return True
            bad_phrases = (
                "some decisions are not yet finalised",
                "some decisions are not yet finalized",
                "learning materials and curriculum format",
                "test format and grading workflow",
                "analyse requirements",
                "analyze requirements",
                "should while ",
                "should cash ",
                "should staff.",
                "should online.",
            )
            if any(bp in txt for bp in bad_phrases):
                return True
            if re.match(r"^(?:while|whereas|and|or|but|it|they)\b", (req.title or "").lower()):
                return True
            return False

        eligible_reqs = [
            req
            for req in requirements
            if req.status in {"confirmed", "client_selected"}
            and req.source != "system_suggested"
            and req.requirement_type not in {
                "objective",
                "schedule_constraint",
                "budget_constraint",
                "unresolved_decision",
                "system_suggestion",
                "missing_specification",
                "conflict",
            }
            and not _is_malformed_fragment(req)
        ]

        if not eligible_reqs:
            return []

        def _tailored_acceptance(req_list: list[ExtractedRequirement], group_title: str) -> str:
            low = " ".join(f"{r.title} {r.description}" for r in req_list).lower()
            roles_used = ", ".join(dict.fromkeys(r.stakeholder_role for r in req_list if r.stakeholder_role)) or "authorized users"
            if "auth" in low or "login" in low or "access" in low or "role" in low:
                return f"Role-based access controls enforce strict boundaries for {roles_used}; unauthorized endpoints return HTTP 403 and pass automated integration tests."
            if "patient" in low and ("registr" in low or "intake" in low):
                return "Patients receive a unique Clinic Patient ID upon intake with phone/DOB duplicate prevention persisted in PostgreSQL."
            if "appointment" in low or "booking" in low:
                return "Appointment scheduling prevents overlapping double-bookings across doctors and updates availability in real time."
            if "registr" in low or "signup" in low or "enroll" in low:
                return f"Eligible {roles_used} complete registration cleanly with duplicate/capacity validation persisted in PostgreSQL."
            if "inventory" in low or "stock" in low or "warehouse" in low:
                return "Inventory counts update atomically across transactions with low-stock threshold tracking and audit trail."
            if "payment" in low or "fee" in low or "invoice" in low or "billing" in low or "cash" in low:
                return "Billing supports all confirmed payment modes idempotently with itemized receipts and daily ledger reconciliation."
            if "doctor" in low or "staff" in low or "department" in low or "admin" in low:
                return f"Authorized {roles_used} manage clinic schedules, departments, and operational records with validated permissions and integration test coverage."
            if "schedule" in low or "calendar" in low or "timetable" in low or "slot" in low:
                return "Schedules render accurately with overlap/availability validation and persist updates immediately."
            if "responsive" in low or "mobile" in low or "desktop" in low or any(r.requirement_type == "platform" for r in req_list):
                return "Core workflows render cleanly across desktop (>=1280px) and mobile (~375px) viewports without horizontal overflow."
            return f"All capabilities covered under '{group_title}' execute end-to-end with validated inputs, persistence, and automated regression tests."

        def _phase_for(req: ExtractedRequirement) -> str:
            if req.requirement_type == "security" or req.category == "security_compliance":
                return "Security & Access Control"
            if req.requirement_type == "platform" or req.category == "non_functional":
                return "Platform & Responsive UX"
            if getattr(req, "module_area", "") and req.module_area != "Core Functional Workflow":
                return req.module_area[:75]
            return "Core Functional Delivery"

        def _clean_group_key(req: ExtractedRequirement) -> tuple[str, str]:
            phase = _phase_for(req)
            low = f"{req.title} {req.description}".lower()
            if req.requirement_type == "platform" or req.category == "non_functional" and ("responsive" in low or "mobile" in low):
                return phase, "Responsive Web & Cross-Device Support"
            if getattr(req, "module_area", "") and req.module_area != "Core Functional Workflow":
                mod = req.module_area.strip()
                if not mod.lower().endswith(("module", "workflow", "portal", "support", "management", "operations", "control")):
                    mod = f"{mod} Module"
                return phase, mod
            clean_t = req.title.strip().rstrip(".")
            if clean_t.lower().startswith("implement:"):
                clean_t = clean_t[10:].strip()
            # Keep crisp noun-phrase module titles without awkward "Deliver Receptionists: While..." prefixes
            if ":" in clean_t:
                left, right = clean_t.split(":", 1)
                right_clean = right.strip()
                if len(right_clean.split()) >= 2:
                    clean_t = f"{left.strip()} — {right_clean[:1].upper()}{right_clean[1:]}"
            return phase, clean_t[:120]

        grouped_reqs: dict[tuple[str, str], list[ExtractedRequirement]] = {}
        for req in eligible_reqs:
            g_key = _clean_group_key(req)
            grouped_reqs.setdefault(g_key, []).append(req)

        created_by_role_or_topic: list[tuple[str, str]] = []
        prio_rank = {"critical": 4, "high": 3, "medium": 2, "low": 1}

        for idx, ((phase, group_title), req_group) in enumerate(grouped_reqs.items(), start=1):
            code = f"DEL-{idx:03d}"
            combined_low = " ".join(f"{r.title} {r.description}" for r in req_group).lower()
            deps: list[str] = []
            for prev_code, prev_kw in created_by_role_or_topic:
                if ("registr" in combined_low or "schedule" in combined_low or "dashboard" in combined_low or "appointment" in combined_low) and any(
                    k in prev_kw for k in ["patient", "event", "create"]
                ) and prev_code not in deps:
                    deps.append(prev_code)
                elif ("organizer" in combined_low or "admin" in combined_low) and "auth" in prev_kw and "auth" not in combined_low and prev_code not in deps:
                    deps.append(prev_code)

            dep_str = ", ".join(dict.fromkeys(deps)) if deps else "None (can be developed independently)"
            highest_req = max(req_group, key=lambda r: prio_rank.get(r.priority, 2))
            desc_parts = list(dict.fromkeys(r.description.strip() for r in req_group if r.description and r.description.strip()))
            deliv_desc = " ".join(desc_parts)[:900]
            prio_rationale = highest_req.priority_rationale or f"Derived from {highest_req.priority}-priority client-stated requirements."

            deliverables.append(
                {
                    "code": code,
                    "title": group_title[:250],
                    "description": deliv_desc,
                    "phase": phase,
                    "priority": highest_req.priority,
                    "priority_rationale": prio_rationale,
                    "acceptance_criteria": _tailored_acceptance(req_group, group_title),
                    "dependencies": dep_str,
                    "estimated_effort": effort_note,
                    "is_confirmed": False,
                    "approval_status": "proposed",
                    "source": "proposed_checklist",
                    "due_label": default_due,
                    "linked_temp_id": req_group[0].temp_id,
                    "linked_temp_ids": [r.temp_id for r in req_group],
                    "related_requirement_codes": [],
                }
            )
            created_by_role_or_topic.append((code, combined_low))

        # Verification gate deliverable tied only to generated deliverables
        if deliverables:
            qa_code = f"DEL-{len(deliverables) + 1:03d}"
            core_codes = [d["code"] for d in deliverables]
            deliverables.append(
                {
                    "code": qa_code,
                    "title": f"{domain.split('/')[0].strip()} End-to-End Verification & Launch Readiness",
                    "description": "Validate all approved functional workflows, cross-device web responsiveness, security checks, and stakeholder acceptance testing.",
                    "phase": "Verification & Launch",
                    "priority": "high",
                    "priority_rationale": "Ensures zero regressions and verifiable acceptance across all committed deliverables before release.",
                    "acceptance_criteria": "All approved deliverables pass end-to-end test suite, responsive viewport audit, and explicit stakeholder sign-off.",
                    "dependencies": ", ".join(core_codes),
                    "estimated_effort": effort_note,
                    "is_confirmed": False,
                    "approval_status": "proposed",
                    "source": "proposed_checklist",
                    "due_label": default_due,
                    "linked_temp_id": None,
                    "linked_temp_ids": [],
                    "related_requirement_codes": [],
                }
            )

        return deliverables

    @staticmethod
    def synthesize_brief_sections(
        project_title: str,
        domain: str,
        detected_context: dict,
        requirements: list,
        questions: list,
        deliverables: list,
        target_timeline: str = "",
        budget_range: str = "",
        llm_summary: str = "",
    ) -> dict[str, str]:
        def get_attr(obj, key, default=""):
            return obj[key] if isinstance(obj, dict) else getattr(obj, key, default)

        def dedup_reqs(items: list) -> list:
            seen_keys: set[str] = set()
            unique_items = []
            for r in items:
                norm_t = re.sub(r"[^a-z0-9\u0900-\u0d7f]+", " ", str(get_attr(r, "title", "")).lower()).strip()
                norm_d = re.sub(r"[^a-z0-9\u0900-\u0d7f]+", " ", str(get_attr(r, "description", "")).lower()).strip()
                sig = f"{norm_t}::{norm_d[:90]}" if norm_t != norm_d[:len(norm_t)] else norm_t
                if not sig:
                    sig = str(id(r))
                if sig in seen_keys:
                    continue
                seen_keys.add(sig)
                unique_items.append(r)
            return unique_items

        confirmed_items = dedup_reqs([
            r
            for r in requirements
            if get_attr(r, "status") in {"confirmed", "client_selected"}
            and get_attr(r, "approval_status", "extracted") != "rejected"
        ])
        inferred_items = dedup_reqs([r for r in requirements if get_attr(r, "status") == "inferred"])
        conflict_items = dedup_reqs([r for r in requirements if get_attr(r, "status") == "conflicting"])
        missing_items = dedup_reqs([r for r in requirements if get_attr(r, "status") == "missing"])
        ambiguous_items = dedup_reqs([r for r in requirements if get_attr(r, "status") == "ambiguous"])
        unresolved_items = dedup_reqs([r for r in requirements if get_attr(r, "status") == "unresolved"])
        suggested_items = dedup_reqs([r for r in requirements if get_attr(r, "status") == "suggested"])

        pending_qs = [
            q for q in questions if get_attr(q, "status", "pending") in {"pending", "unresolved"}
        ]
        deferred_qs = [
            q for q in questions if get_attr(q, "status", "pending") in {"deferred", "dismissed"}
        ]
        answered_qs = [
            q for q in questions if get_attr(q, "status", "pending") in {"answered", "approved"}
        ]

        raw_conf = detected_context.get("domain_confidence", 0) or 0
        domain_conf = round(raw_conf * 100) if isinstance(raw_conf, float) and raw_conf <= 1.0 else round(raw_conf)
        ev_list = detected_context.get("classification_evidence") or detected_context.get("domain_evidence") or []
        domain_evidence = ", ".join(str(x) for x in ev_list[:5]) or "Client prompt context"
        subdomain_label = str(detected_context.get("subdomain") or "").strip()
        exec_summary = llm_summary or (
            f"{project_title} is classified under {domain}"
            f"{f' ({subdomain_label})' if subdomain_label else ''} ({domain_conf}% confidence based on: {domain_evidence}). "
            f"Analysis captured {len(confirmed_items)} client-confirmed requirement(s), {len(inferred_items)} inferred/assumption item(s) awaiting confirmation, "
            f"{len(conflict_items)} conflict(s), {len(missing_items)} missing specification(s), {len(ambiguous_items)} ambiguous statement(s), "
            f"{len(unresolved_items)} unresolved decision(s), and {len(suggested_items)} unapproved system suggestion(s)."
        )

        secondary_domains = ", ".join(detected_context.get("secondary_domains", [])) or "None"
        explicit_personas = ", ".join(detected_context.get("explicit_personas", [])) or "None explicitly stated"
        suggested_roles = ", ".join(
            detected_context.get("suggested_stakeholders")
            or detected_context.get("inferred_stakeholders")
            or []
        ) or "None"
        platforms = ", ".join(detected_context.get("target_platforms", [])) or "Web Application"
        explicit_comp = ", ".join(detected_context.get("compliance_signals", [])) or "None explicitly requested"
        inferred_comp = (
            ", ".join(detected_context.get("inferred_compliance_considerations", []))
            or "None"
        )
        context_text = (
            f"Primary Domain: {domain} ({domain_conf}% confidence)\n"
            f"Subdomain / Specialization: {subdomain_label or 'General'}\n"
            f"Classification Evidence: {domain_evidence}\n"
            f"Supporting Domains: {secondary_domains}\n"
            f"Client-Stated Roles / Personas: {explicit_personas}\n"
            f"System-Suggested Roles (Requires Confirmation): {suggested_roles}\n"
            f"Target Platforms: {platforms}\n"
            f"Client-Requested Compliance: {explicit_comp}\n"
            f"System-Suggested Compliance Considerations (Not Mandatory Unless Confirmed): {inferred_comp}"
        )

        functional_lines: list[str] = []
        non_functional_lines: list[str] = []
        constraint_lines: list[str] = []
        for r in confirmed_items:
            code = get_attr(r, "code", "")
            prefix = f"{code} | " if code else ""
            role = get_attr(r, "stakeholder_role", "")
            role_tag = f" ({role})" if role else ""
            cat = str(get_attr(r, "category", "functional"))
            clean_title = re.sub(
                r"^(?:Missing Specification|Unresolved Decision|Needs Clarification|Clarification Needed)\s*:\s*",
                "",
                str(get_attr(r, "title", "")),
                flags=re.IGNORECASE,
            ).strip()
            entry = f"- [{prefix}{get_attr(r, 'status').upper()}]{role_tag} {clean_title}: {get_attr(r, 'description')}"
            if cat == "constraint":
                constraint_lines.append(entry)
            elif cat in {"non_functional", "security_compliance"}:
                non_functional_lines.append(entry)
            else:
                functional_lines.append(entry)

        relationships = detected_context.get("relationships") or []
        dep_lines = [
            f"- [{rel.get('relationship_type', 'dependency').replace('_', ' ').title()}] "
            f"{rel.get('source_code') or ''} -> {rel.get('target_code') or ''}: {rel.get('explanation', '')}"
            for rel in relationships
        ]

        scope_blocks: list[str] = []
        scope_blocks.append("PROJECT SCOPE — CLIENT-CONFIRMED FUNCTIONAL REQUIREMENTS:")
        scope_blocks.append("\n".join(functional_lines) if functional_lines else "- None confirmed yet.")
        scope_blocks.append("\nNON-FUNCTIONAL & SECURITY REQUIREMENTS:")
        scope_blocks.append("\n".join(non_functional_lines) if non_functional_lines else "- None confirmed yet.")
        scope_blocks.append("\nCONSTRAINTS:")
        scope_blocks.append("\n".join(constraint_lines) if constraint_lines else "- None explicitly stated.")
        scope_blocks.append("\nMODULE DEPENDENCIES & RELATIONSHIPS:")
        scope_blocks.append("\n".join(dep_lines) if dep_lines else "- No cross-module dependencies flagged yet.")
        if inferred_items:
            scope_blocks.append("\nINFERRED REQUIREMENTS & ANALYST ASSUMPTIONS (NOT CONFIRMED UNTIL APPROVED):")
            for r in inferred_items:
                scope_blocks.append(f"- [{get_attr(r, 'code', 'REQ')} | INFERRED] {get_attr(r, 'title')}: {get_attr(r, 'description')}")
        if suggested_items:
            scope_blocks.append("\nOUT-OF-SCOPE / UNAPPROVED SYSTEM SUGGESTIONS (EXCLUDED UNTIL CONFIRMED):")
            for r in suggested_items:
                scope_blocks.append(f"- [SUGGESTED — Excluded until confirmed] {get_attr(r, 'title')}: {get_attr(r, 'description')}")
        confirmed_text = "\n".join(scope_blocks) if (confirmed_items or inferred_items or suggested_items or dep_lines) else "No requirements have been formally confirmed yet. Resolve pending clarifications first."

        essential_pending = [q for q in pending_qs if get_attr(q, "priority", "medium") == "critical"]
        optional_pending = [q for q in pending_qs if get_attr(q, "priority", "medium") != "critical"]
        q_lines: list[str] = []
        if essential_pending:
            q_lines.append("ESSENTIAL DECISIONS FOR RELIABLE PLANNING:")
            for q in essential_pending:
                q_lines.append(f"- [ESSENTIAL | PENDING] {get_attr(q, 'question_text')}")
        if optional_pending or deferred_qs:
            if q_lines:
                q_lines.append("")
            q_lines.append("OUTSTANDING UNRESOLVED QUESTIONS (PENDING / DEFERRED):")
            for q in optional_pending:
                q_lines.append(f"- [PENDING | {str(get_attr(q, 'priority', 'medium')).upper()}] {get_attr(q, 'question_text')}")
            for q in deferred_qs:
                q_lines.append(f"- [DEFERRED / STILL UNRESOLVED | {str(get_attr(q, 'priority', 'medium')).upper()}] {get_attr(q, 'question_text')}")
        if answered_qs:
            q_lines.append(f"\nANSWERED DECISIONS ({len(answered_qs)}):")
            for q in answered_qs:
                q_lines.append(f"- [ANSWERED] {get_attr(q, 'question_text')} -> {get_attr(q, 'answer_text', '')}")
        open_q_text = "\n".join(q_lines) if q_lines else "No clarification questions remain open."

        # Canonical separation inside Section 5: Risks, Conflicts, Inferred Assumptions, Missing Specs, System Suggestions
        sec5_parts: list[str] = []
        identified_risks = detected_context.get("identified_risks") or []
        sec5_parts.append("1. IDENTIFIED RISKS (Potential vs. Confirmed):")
        if identified_risks:
            for rk in identified_risks:
                rk_level = str(rk.get("risk_level") or rk.get("status") or "potential").upper()
                sec5_parts.append(
                    f"- [{rk_level} RISK | {str(rk.get('severity', 'medium')).upper()}] {rk.get('title')}: {rk.get('evidence')}"
                )
        else:
            sec5_parts.append("- None identified with evidentiary backing yet.")

        sec5_parts.append("\n2. DETECTED CONFLICTS:")
        if conflict_items:
            for r in conflict_items:
                sec5_parts.append(f"- [CONFLICT] {get_attr(r, 'title')} — {get_attr(r, 'rationale') or get_attr(r, 'description')}")
        else:
            sec5_parts.append("- No direct contradictions detected.")

        sec5_parts.append("\n3. INFERRED REQUIREMENTS & UNRESOLVED DECISIONS:")
        if inferred_items or unresolved_items or deferred_qs:
            for r in inferred_items:
                sec5_parts.append(f"- [INFERRED — Awaiting Confirmation] {get_attr(r, 'title')}: {get_attr(r, 'description')}")
            for r in unresolved_items:
                sec5_parts.append(f"- [UNRESOLVED] {get_attr(r, 'title')} — {get_attr(r, 'description')}")
            for q in deferred_qs:
                sec5_parts.append(f"- [DEFERRED] {get_attr(q, 'question_text')}")
        else:
            sec5_parts.append("- None open.")

        sec5_parts.append("\n4. MISSING SPECIFICATIONS:")
        if missing_items:
            for r in missing_items:
                gap = get_attr(r, "gap_type", "required_missing")
                sec5_parts.append(f"- [{gap.upper()}] {get_attr(r, 'title')}: {get_attr(r, 'description')}")
        else:
            sec5_parts.append("- None missing.")

        sec5_parts.append("\n5. SYSTEM SUGGESTIONS (NOT CLIENT-APPROVED):")
        if suggested_items:
            for r in suggested_items:
                sec5_parts.append(f"- [SUGGESTED — Awaiting Approval] {get_attr(r, 'title')}: {get_attr(r, 'description')}")
        else:
            sec5_parts.append("- None.")

        if ambiguous_items:
            sec5_parts.append("\n6. AMBIGUOUS STATEMENTS:")
            for r in ambiguous_items:
                sec5_parts.append(f"- [AMBIGUOUS] {get_attr(r, 'title')} — {get_attr(r, 'rationale') or get_attr(r, 'description')}")

        risks_text = "\n".join(sec5_parts)

        approved_delivs = [
            d
            for d in deliverables
            if get_attr(d, "approval_status", None) in {"approved", "implemented", "verified"}
            or (get_attr(d, "approval_status", None) is None and bool(get_attr(d, "is_confirmed", False)))
        ]
        deferred_delivs = [
            d for d in deliverables if get_attr(d, "approval_status", "proposed") == "deferred"
        ]
        proposed_delivs = [
            d
            for d in deliverables
            if d not in approved_delivs
            and get_attr(d, "approval_status", "proposed") not in {"rejected", "deferred"}
        ]

        deliv_lines: list[str] = []
        if approved_delivs:
            deliv_lines.append("APPROVED DELIVERABLES & ACCEPTANCE CRITERIA:")
            for d in approved_delivs:
                d_code = get_attr(d, "code", "")
                prefix = f"{d_code} | " if d_code else ""
                ac = get_attr(d, "acceptance_criteria", "")
                ac_note = f" — Acceptance: {ac}" if ac else ""
                deliv_lines.append(
                    f"- [{prefix}APPROVED | {get_attr(d, 'phase')}] {get_attr(d, 'title')} ({get_attr(d, 'due_label', 'Unscheduled')}){ac_note}"
                )
        if proposed_delivs:
            if deliv_lines:
                deliv_lines.append("")
            deliv_lines.append("PROPOSED DELIVERABLES & ACCEPTANCE CRITERIA (AWAITING APPROVAL):")
            for d in proposed_delivs:
                d_code = get_attr(d, "code", "")
                prefix = f"{d_code} | " if d_code else ""
                ac = get_attr(d, "acceptance_criteria", "")
                ac_note = f" — Acceptance: {ac}" if ac else ""
                deliv_lines.append(
                    f"- [{prefix}PROPOSED | {get_attr(d, 'phase')}] {get_attr(d, 'title')} ({get_attr(d, 'due_label', 'Unscheduled')}){ac_note}"
                )
        if deferred_delivs:
            deliv_lines.append("\nDEFERRED DELIVERABLES (OUT OF CURRENT PHASE):")
            for d in deferred_delivs:
                d_code = get_attr(d, "code", "")
                prefix = f"{d_code} | " if d_code else ""
                deliv_lines.append(f"- [{prefix}DEFERRED | {get_attr(d, 'phase')}] {get_attr(d, 'title')}")
        deliverables_text = "\n".join(deliv_lines) if deliv_lines else "No deliverables generated yet."

        tl_val = target_timeline or detected_context.get("target_timeline", "Unspecified")
        bg_val = budget_range or detected_context.get("budget_range", "Unspecified")
        rel_sched = "; ".join(detected_context.get("schedule_notes") or detected_context.get("schedule_constraints") or []) or "None stated"
        stack_note = ""
        if bg_val and str(bg_val).lower() not in {"unspecified", ""}:
            bg_low = str(bg_val).lower()
            if any(k in bg_low for k in ("enterprise", "75,000+", "15,00,000+", "8,000,000+")):
                stack_note = "\nRecommended Tools & Materials: Managed Multi-Region Cloud, Dedicated PostgreSQL + Redis Cache, SSO/Audit Security Suite, CI/CD + Sentry Monitoring."
            elif any(k in bg_low for k in ("growth", "20,000", "4,00,000", "2,000,000")):
                stack_note = "\nRecommended Tools & Materials: Managed Cloud Hosting (Docker/Render/AWS), PostgreSQL DB, Automated Backups, Stripe/Razorpay Gateway, Automated Test Suite."
            else:
                stack_note = "\nRecommended Tools & Materials: Lean Cloud Stack (React + FastAPI + PostgreSQL), Open-Source UI System, Managed Auth, Pay-As-You-Go Payment/Email Integration."
        timeline_text = (
            f"Target Timeline: {tl_val}\n"
            f"Relative Schedule Constraints: {rel_sched}\n"
            f"Budget Guardrail: {bg_val}{stack_note}"
        )

        blockers: list[str] = []
        if conflict_items:
            blockers.append(f"{len(conflict_items)} conflicting requirement(s) must be reconciled")
        if inferred_items:
            blockers.append(f"{len(inferred_items)} inferred requirement(s) require explicit confirmation")
        if pending_qs:
            blockers.append(f"{len(pending_qs)} pending clarification question(s) await answers")
        if deferred_qs or unresolved_items:
            blockers.append(f"{len(deferred_qs) + len(unresolved_items)} deferred/unresolved decision(s) remain open")
        if deliverables and not approved_delivs:
            blockers.append(f"all {len(proposed_delivs)} proposed deliverable(s) await explicit stakeholder approval")

        if blockers:
            next_steps = (
                "BRIEF STATUS: DRAFT / NOT READY FOR FINAL SIGN-OFF.\n"
                f"Blocking items: {'; '.join(blockers)}.\n"
                "1. Resolve critical clarification decisions and reconcile conflicting requirements.\n"
                "2. Confirm inferred assumptions and approve scoped deliverables by module/phase.\n"
                "3. Re-export the 12-Section Project Brief once open decisions are finalized."
            )
        else:
            next_steps = (
                "BRIEF STATUS: READY FOR FINAL STAKEHOLDER SIGN-OFF.\n"
                "1. Perform final review of all 12 Project Brief sections.\n"
                "2. Export signed Project Brief PDF for execution kickoff."
            )

        return {
            "executive_summary": exec_summary,
            "project_context": context_text,
            "confirmed_scope": confirmed_text,
            "open_questions_summary": open_q_text,
            "risks_and_conflicts": risks_text,
            "deliverables_summary": deliverables_text,
            "timeline_and_budget": timeline_text,
            "next_steps": next_steps,
        }

    @staticmethod
    def build_12_section_brief(
        project_title: str,
        domain: str,
        detected_context: dict,
        requirements: list,
        questions: list,
        deliverables: list,
        brief_fields: dict[str, str] | None = None,
    ) -> list[tuple[str, str]]:
        """Build the 12 canonical Project Brief sections strictly separating Confirmed, Inferred, and AI Suggestions."""
        def get_attr(obj, key, default=""):
            return obj[key] if isinstance(obj, dict) else getattr(obj, key, default)

        def _dedup_12(items: list) -> list:
            seen_s: set[str] = set()
            out = []
            for r in items:
                k = re.sub(r"[^a-z0-9\u0900-\u0d7f]+", " ", f"{get_attr(r, 'title', '')} {get_attr(r, 'description', '')}".lower()).strip()
                if k and k in seen_s:
                    continue
                if k:
                    seen_s.add(k)
                out.append(r)
            return out

        brief_fields = brief_fields or {}
        confirmed_items = _dedup_12([
            r for r in requirements if get_attr(r, "status") in {"confirmed", "client_selected"}
        ])
        inferred_items = _dedup_12([r for r in requirements if get_attr(r, "status") == "inferred"])
        suggested_items = _dedup_12([r for r in requirements if get_attr(r, "status") == "suggested"])
        conflict_items = _dedup_12([r for r in requirements if get_attr(r, "status") == "conflicting"])
        missing_items = _dedup_12([r for r in requirements if get_attr(r, "status") == "missing"])
        ambiguous_items = _dedup_12([r for r in requirements if get_attr(r, "status") == "ambiguous"])
        constraint_items = [
            r for r in requirements if get_attr(r, "category") == "constraint"
        ]
        func_items = [
            r
            for r in confirmed_items
            if get_attr(r, "category") not in {"non_functional", "security_compliance", "constraint"}
        ]
        nfr_items = [
            r
            for r in confirmed_items
            if get_attr(r, "category") in {"non_functional", "security_compliance"}
        ]

        sec1 = brief_fields.get("executive_summary") or (
            f"{project_title} ({domain}) — {len(confirmed_items)} confirmed requirement(s), "
            f"{len(inferred_items)} inferred assumption(s), {len(conflict_items)} conflict(s)."
        )
        sec2 = brief_fields.get("project_context") or f"Domain: {domain}"

        def _clean_confirmed_title(obj) -> str:
            return re.sub(
                r"^(?:Missing Specification|Unresolved Decision|Needs Clarification|Clarification Needed)\s*:\s*",
                "",
                str(get_attr(obj, "title", "")),
                flags=re.IGNORECASE,
            ).strip()

        sec3 = "\n".join(
            f"- [{get_attr(r, 'code')}] ({str(get_attr(r, 'priority', 'medium')).upper()}) {_clean_confirmed_title(r)}: {get_attr(r, 'description')}"
            for r in confirmed_items
        ) or "No client-confirmed requirements finalized yet."

        sec4 = "\n".join(
            f"- [{get_attr(r, 'code')} | INFERRED] {get_attr(r, 'title')}: {get_attr(r, 'description')} "
            f"(Source note: {get_attr(r, 'source_statement') or 'Implicitly derived'})"
            for r in inferred_items
        ) or "No unconfirmed inferred assumptions remain."

        sec5 = brief_fields.get("open_questions_summary") or "No open clarification questions."

        fn_lines = [
            f"- [{get_attr(r, 'code')} | {get_attr(r, 'source_location') or 'Core'}] {_clean_confirmed_title(r)}: {get_attr(r, 'description')}"
            for r in func_items
        ]
        nfr_lines = [
            f"- [{get_attr(r, 'code')} | {str(get_attr(r, 'category')).upper()}] {_clean_confirmed_title(r)}: {get_attr(r, 'description')}"
            for r in nfr_items
        ]
        sec6 = (
            "FUNCTIONAL REQUIREMENTS (BY MODULE):\n"
            + ("\n".join(fn_lines) if fn_lines else "- None confirmed yet.")
            + "\n\nNON-FUNCTIONAL & SECURITY REQUIREMENTS:\n"
            + ("\n".join(nfr_lines) if nfr_lines else "- None confirmed yet.")
        )

        rels = detected_context.get("relationships") or []
        dep_lines = [
            f"- {rel.get('source_code', '')} -> {rel.get('target_code', '')} ({rel.get('relationship_type', 'depends_on')}): {rel.get('explanation', '')}"
            for rel in rels
        ]
        platforms = ", ".join(detected_context.get("target_platforms", [])) or "Web Application"
        sec7 = (
            f"Target Architecture / Platforms: {platforms}\n"
            "Mapped Dependencies:\n"
            + ("\n".join(dep_lines) if dep_lines else "- No inter-requirement dependencies mapped yet.")
        )

        rejected_delivs = [d for d in deliverables if get_attr(d, "approval_status", "") == "rejected"]
        deferred_delivs = [d for d in deliverables if get_attr(d, "approval_status", "") == "deferred"]
        sec8_parts = [f"In-Scope Confirmed Requirements: {len(confirmed_items)} item(s)."]
        if suggested_items:
            sec8_parts.append("AI-Suggested (Excluded Unless Approved):")
            sec8_parts.extend(f"- [SUGGESTED] {get_attr(r, 'title')}" for r in suggested_items)
        if deferred_delivs or rejected_delivs:
            sec8_parts.append("Deferred / Out-of-Scope Deliverables:")
            sec8_parts.extend(f"- [{str(get_attr(d, 'approval_status')).upper()}] {get_attr(d, 'title')}" for d in (deferred_delivs + rejected_delivs))
        sec8 = "\n".join(sec8_parts)

        sec9 = brief_fields.get("deliverables_summary") or "No deliverables defined yet."

        c_lines = [f"- [CONSTRAINT] {get_attr(r, 'title')}: {get_attr(r, 'description')}" for r in constraint_items]
        g_lines = [f"- [{str(get_attr(r, 'status')).upper()}] {get_attr(r, 'title')}: {get_attr(r, 'description')}" for r in (conflict_items + missing_items + ambiguous_items)]
        r_text = brief_fields.get("risks_and_conflicts") or ""
        sec10 = (
            "CONSTRAINTS:\n" + ("\n".join(c_lines) if c_lines else "- None explicitly stated.")
            + "\n\nCONFLICTS & MISSING SPECS:\n" + ("\n".join(g_lines) if g_lines else "- None.")
            + (f"\n\nADDITIONAL RISK ANALYSIS:\n{r_text}" if r_text else "")
        )

        sec11 = brief_fields.get("timeline_and_budget") or "Timeline and budget unspecified."
        sec12 = brief_fields.get("next_steps") or "Review open decisions and approve deliverables."

        return [
            ("1. Executive Summary", sec1),
            ("2. Project Context & Objectives", sec2),
            ("3. Confirmed Requirements", sec3),
            ("4. Inferred Requirements & Assumptions", sec4),
            ("5. Open Clarification Questions", sec5),
            ("6. Functional & Non-Functional Requirements", sec6),
            ("7. Dependencies & Architecture Considerations", sec7),
            ("8. Scope & Out-of-Scope Items", sec8),
            ("9. Deliverables & Acceptance Criteria", sec9),
            ("10. Constraints, Risks & Conflicts", sec10),
            ("11. Timeline & Budget", sec11),
            ("12. Recommended Next Steps", sec12),
        ]

    @staticmethod
    def _safe_category(val: str) -> str:
        allowed = {"functional", "non_functional", "security_compliance", "integration", "constraint", "user_role"}
        return val if val in allowed else "functional"

    @staticmethod
    def _safe_priority(val: str) -> str:
        allowed = {"critical", "high", "medium", "low"}
        return val if val in allowed else "medium"


class AlternativeEngine:
    """
    Context-Aware Alternative Interpretation Engine (Round 2):
    Surfaces up to 3 concrete implementation approaches for open client statements,
    strictly tagged `is_ai_generated=True` / `status="suggested"` until selected.
    """

    def generate(
        self,
        domain: str,
        requirements: list[ExtractedRequirement],
        detected_context: dict,
        raw_text: str,
    ) -> list[dict]:
        low = raw_text.lower()
        dom = domain.lower()

        is_medical = any(k in dom for k in ("health", "hospital", "clinic", "medical"))
        if not is_medical and (
            any(k in dom for k in ("bookstore", "e-commerce", "marketplace"))
            or any(k in low for k in ("bookstore", "bookshop", "buy books", "purchase books", "order online", "shopping cart", "storefront"))
        ):
            return [
                {
                    "id": "alt-order-basic",
                    "topic": "Book / Product Ordering Approach",
                    "title": "Option A: Basic Ordering (Order Request)",
                    "meaning": "Customers select books and submit a simple order request without online card checkout.",
                    "main_functionality": [
                        "Searchable book catalogue with stock status",
                        "Simple order request submission form",
                        "Shop admin queue to confirm availability",
                    ],
                    "additional_requirements": [
                        "Collect buyer contact details and pickup preference",
                        "Order status updates (Submitted -> Ready -> Collected)",
                    ],
                    "benefits": ["Fastest launch for urgent deadlines", "No payment gateway setup required"],
                    "limitations": ["No automated card/UPI payment collection", "Manual confirmation needed"],
                    "open_questions": ["How will buyers pay (on pickup vs bank/UPI link)?"],
                    "is_ai_generated": True,
                    "selected": False,
                    "status": "suggested",
                },
                {
                    "id": "alt-order-ecommerce",
                    "topic": "Book / Product Ordering Approach",
                    "title": "Option B: Complete E-Commerce (Cart & Online Payment)",
                    "meaning": "Customers browse books, add multiple items to a cart, and complete online payment immediately.",
                    "main_functionality": [
                        "Multi-book shopping cart and quantity updates",
                        "Online payment gateway checkout (Card / UPI / Stripe)",
                        "Automated inventory decrement and digital receipt",
                    ],
                    "additional_requirements": [
                        "Payment gateway merchant credentials & webhooks",
                        "Delivery address, shipping charges, and refund rules",
                    ],
                    "benefits": ["End-to-end automated checkout", "Accurate real-time stock control"],
                    "limitations": ["Higher implementation scope and compliance checks", "Needs gateway onboarding"],
                    "open_questions": ["Which payment provider and delivery charges apply?"],
                    "is_ai_generated": True,
                    "selected": False,
                    "status": "suggested",
                },
                {
                    "id": "alt-order-enquiry",
                    "topic": "Book / Product Ordering Approach",
                    "title": "Option C: Enquiry-Based / Store Pickup Reservation",
                    "meaning": "Students browse books online, reserve stock or send an enquiry, and settle payment on collection.",
                    "main_functionality": [
                        "Subject/semester filtered book catalogue",
                        "One-click 'Reserve / Enquire' reference ID",
                        "Counter staff pickup confirmation view",
                    ],
                    "additional_requirements": [
                        "Reservation expiry window (e.g., 48 hours)",
                        "Bookstore pickup hours and campus counter location",
                    ],
                    "benefits": ["Fits student campus pickup habits cleanly", "Low complexity and zero payment risk"],
                    "limitations": ["No upfront online payment guarantee", "Dependent on physical collection"],
                    "open_questions": ["How long should reserved books remain held?"],
                    "is_ai_generated": True,
                    "selected": False,
                    "status": "suggested",
                },
            ]

        if "learning" in dom or any(k in low for k in ("learn", "attend tests", "quiz", "assessment")):
            return [
                {
                    "id": "alt-lms-selfpaced",
                    "topic": "Learning & Assessment Delivery Model",
                    "title": "Option A: Self-Paced Modules + Auto-Graded Quizzes",
                    "meaning": "Students access study modules anytime and complete timed auto-graded assessments.",
                    "main_functionality": ["Module content reader", "Timed MCQ test runner", "Instant scorecards"],
                    "additional_requirements": ["Question bank upload/management", "Passing score configuration"],
                    "benefits": ["Scales smoothly with zero manual grading", "Immediate feedback for students"],
                    "limitations": ["Limited to auto-gradable formats without manual review"],
                    "open_questions": ["Are written/subjective test answers needed?"],
                    "is_ai_generated": True,
                    "selected": False,
                    "status": "suggested",
                },
                {
                    "id": "alt-lms-cohort",
                    "topic": "Learning & Assessment Delivery Model",
                    "title": "Option B: Faculty-Led Cohorts & Performance Analytics",
                    "meaning": "Faculty publish scheduled exams, grade submissions, and track student progress dashboards.",
                    "main_functionality": ["Faculty & Student portals", "Scheduled exam windows", "Gradebook export"],
                    "additional_requirements": ["Class roster management", "Faculty grading queue"],
                    "benefits": ["Supports structured academic grading", "Topic-level performance insights"],
                    "limitations": ["Requires faculty administration and grading time"],
                    "open_questions": ["How are students enrolled into batches (invite link, CSV, or SSO)?"],
                    "is_ai_generated": True,
                    "selected": False,
                    "status": "suggested",
                },
            ]

        if "manufacturing" in dom or any(k in low for k in ("monitor production", "machine", "factory")):
            return [
                {
                    "id": "alt-mfg-dashboard",
                    "topic": "Production Monitoring & Alerting Model",
                    "title": "Option A: Threshold Dashboard + Shift Supervisor Alerts",
                    "meaning": "Live machine status board triggering SMS/email/banner alerts when thresholds breach.",
                    "main_functionality": ["Real-time line status grid", "Configurable min/max thresholds", "Fault acknowledgement log"],
                    "additional_requirements": ["Machine signal/PLC source format", "Supervisor alert roster per shift"],
                    "benefits": ["Rapid rollout with clear accountability", "Searchable incident history"],
                    "limitations": ["Threshold-based alerts rather than predictive ML anomalies"],
                    "open_questions": ["Which equipment metrics and sensor protocols (OPC-UA, MQTT, CSV) apply?"],
                    "is_ai_generated": True,
                    "selected": False,
                    "status": "suggested",
                },
                {
                    "id": "alt-mfg-oee",
                    "topic": "Production Monitoring & Alerting Model",
                    "title": "Option B: Multi-Tier Escalation & Downtime Analytics",
                    "meaning": "Escalating alerts paired with shift OEE availability/downtime root-cause analytics.",
                    "main_functionality": ["Escalation timers for unacknowledged faults", "Downtime Pareto charts", "Maintenance ticket handoff"],
                    "additional_requirements": ["Planned vs unplanned downtime codes", "Shift calendar config"],
                    "benefits": ["Pinpoints chronic bottleneck machines", "Prevents missed shift alarms"],
                    "limitations": ["Higher integration complexity with plant equipment"],
                    "open_questions": ["Is plant connectivity cloud-capable or restricted to a local server?"],
                    "is_ai_generated": True,
                    "selected": False,
                    "status": "suggested",
                },
            ]

        if "design" in dom or any(k in low for k in ("poster", "flyer", "brochure", "banner")):
            return [
                {
                    "id": "alt-design-print",
                    "topic": "Design Deliverable Format",
                    "title": "Option A: Print-Ready Poster Master (A3/A4 CMYK PDF)",
                    "meaning": "High-resolution 300 DPI print-ready poster layout with bleed marks.",
                    "main_functionality": ["CMYK print PDF", "Typography hierarchy pass", "Rapid copy revisions"],
                    "additional_requirements": ["Final headline, venue, date/time text, and paper size"],
                    "benefits": ["Fastest urgent turnaround", "Guaranteed print colour fidelity"],
                    "limitations": ["Separate resize needed for vertical social media posts"],
                    "open_questions": ["What paper size and print vendor deadline apply?"],
                    "is_ai_generated": True,
                    "selected": False,
                    "status": "suggested",
                },
                {
                    "id": "alt-design-combo",
                    "topic": "Design Deliverable Format",
                    "title": "Option B: Coordinated Print + Social Media Kit",
                    "meaning": "Unified festival poster adapted for physical print boards plus Instagram/WhatsApp sharing.",
                    "main_functionality": ["A3/A4 print PDF", "Instagram portrait (1080x1350)", "WhatsApp promo card"],
                    "additional_requirements": ["Organizer logos, sponsor lockups, and registration link/QR"],
                    "benefits": ["Consistent branding across campus & digital channels", "Ready to post immediately"],
                    "limitations": ["More asset sizes to proof before final export"],
                    "open_questions": ["Which social channels need dedicated dimensions?"],
                    "is_ai_generated": True,
                    "selected": False,
                    "status": "suggested",
                },
            ]

        if "event" in dom or any(k in low for k in ("event", "fest", "registration")):
            return [
                {
                    "id": "alt-event-open",
                    "topic": "Event Registration & Moderation Workflow",
                    "title": "Option A: Open Student Registration + Admin Moderation",
                    "meaning": "Students register directly up to venue capacity while admins moderate published events.",
                    "main_functionality": ["Instant RSVP confirmation", "Organizer schedule editing", "Admin approval dashboard"],
                    "additional_requirements": ["Student identity verification rule (college email vs open form)"],
                    "benefits": ["Low registration friction during college fest traffic", "Simple operational model"],
                    "limitations": ["Paid ticketing and waitlist rules require extra setup"],
                    "open_questions": ["Do any events require paid entry or approval before confirming seats?"],
                    "is_ai_generated": True,
                    "selected": False,
                    "status": "suggested",
                },
                {
                    "id": "alt-event-qr",
                    "topic": "Event Registration & Moderation Workflow",
                    "title": "Option B: QR Registration Pass & Live Check-In",
                    "meaning": "Students receive unique QR passes scanned on organizer mobile browsers at entry.",
                    "main_functionality": ["QR pass generation", "Mobile web check-in view", "Live attendance totals"],
                    "additional_requirements": ["Check-in volunteer role permissions"],
                    "benefits": ["Eliminates manual attendance sheets", "Stops duplicate entry cleanly"],
                    "limitations": ["Requires volunteer devices at venue doors"],
                    "open_questions": ["Will campus venue Wi-Fi/cellular support live mobile check-in?"],
                    "is_ai_generated": True,
                    "selected": False,
                    "status": "suggested",
                },
            ]

        return []


class PrototypeEngine:
    """
    Lightweight Prototype Preview Studio Engine (Round 2):
    Generates low-fidelity HTML/CSS wireframe concept specs distinguishing
    `confirmed_requirement` blocks from `suggested_element` / `requires_confirmation`.
    """

    def generate(
        self,
        domain: str,
        project_title: str,
        requirements: list[ExtractedRequirement],
        alternatives: list[dict],
        detected_context: dict,
    ) -> list[dict]:
        confirmed = [r for r in requirements if r.status in {"confirmed", "client_selected"}]
        low_domain = domain.lower()

        def _req_items(hints: tuple[str, ...], fallback: str) -> tuple[list[str], bool]:
            matched = [
                r.title
                for r in confirmed
                if any(k in f"{r.title} {r.description}".lower() for k in hints)
            ][:3]
            return (matched, True) if matched else ([fallback], False)

        is_medical_dom = any(k in low_domain for k in ("health", "hospital", "clinic", "medical", "telehealth"))
        if is_medical_dom:
            med_modules = []
            hc_specs = [
                ("patient-reg", "Patient Registration & Intake", ("patient registration", "register", "intake", "insurance"), "Patient"),
                ("appointments", "Appointment Scheduling", ("appointment", "book", "schedule", "slot"), "Patient / Receptionist"),
                ("emr", "Electronic Medical Records & Prescriptions", ("emr", "ehr", "medical record", "prescription", "diagnosis"), "Doctor"),
                ("lab-pharmacy", "Laboratory & Pharmacy Workflow", ("lab", "pharmacy", "test", "medicine"), "Lab Tech / Pharmacist"),
                ("billing", "Hospital Billing & Payments", ("billing", "invoice", "payment", "fee"), "Billing Clerk"),
            ]
            for sid, stitle, hints, actor in hc_specs:
                matched_r = [r for r in requirements if r.status != "suggested" and any(h in f"{r.title} {r.description}".lower() for h in hints)]
                if matched_r:
                    has_conf = any(r.status in {"confirmed", "client_selected"} for r in matched_r)
                    med_modules.append(
                        {
                            "zone": actor,
                            "title": stitle,
                            "badge_type": "confirmed_requirement" if has_conf else "requires_confirmation",
                            "requires_confirmation": not has_conf,
                            "items": [f"{r.title}" for r in matched_r[:3]],
                        }
                    )
            if not med_modules:
                med_modules.append(
                    {
                        "zone": "Conceptual Healthcare Scope",
                        "title": f"{project_title} — Core Clinical Portal",
                        "badge_type": "requires_confirmation",
                        "requires_confirmation": True,
                        "items": ["Clarify specific hospital modules (appointments, EMR, lab, pharmacy, billing)"],
                    }
                )
            return [
                {
                    "id": "proto-healthcare-dynamic",
                    "title": f"{project_title} — Clinical & Hospital Modules",
                    "concept_type": "Role-Based Clinical Wireframe (Illustrative Only)",
                    "summary": f"Requirement-traceable layout for {project_title} ({domain}) scoped strictly to mentioned hospital workflows.",
                    "status": "proposed",
                    "notes": "",
                    "blocks": med_modules[:5],
                }
            ]

        if any(k in low_domain for k in ("logistic", "fleet", "transport", "shipping", "delivery", "supply")):
            log_blocks = []
            for stitle, hints, actor in [
                ("Fleet & GPS Tracking", ("fleet", "vehicle", "truck", "gps", "driver"), "Dispatcher"),
                ("Shipment & Delivery Management", ("delivery", "shipment", "parcel", "pod", "pickup"), "Courier / Customer"),
                ("Route Planning & Dispatch", ("route", "dispatch", "eta", "schedule"), "Coordinator"),
                ("Warehouse & Stock Operations", ("warehouse", "barcode", "inventory", "stock", "bin"), "Warehouse Staff"),
            ]:
                matched_r = [r for r in requirements if r.status != "suggested" and any(h in f"{r.title} {r.description}".lower() for h in hints)]
                if matched_r:
                    has_conf = any(r.status in {"confirmed", "client_selected"} for r in matched_r)
                    log_blocks.append(
                        {
                            "zone": actor,
                            "title": stitle,
                            "badge_type": "confirmed_requirement" if has_conf else "requires_confirmation",
                            "requires_confirmation": not has_conf,
                            "items": [r.title for r in matched_r[:3]],
                        }
                    )
            if log_blocks:
                return [
                    {
                        "id": "proto-logistics-dynamic",
                        "title": f"{project_title} — Logistics & Fleet Operations",
                        "concept_type": "Operations & Tracking Concept (Illustrative Only)",
                        "summary": f"Traceable logistics screens for {project_title} across fleet, routes, and shipments.",
                        "status": "proposed",
                        "notes": "",
                        "blocks": log_blocks[:5],
                    }
                ]

        req_blob = " ".join(f"{r.title} {r.description}" for r in requirements).lower()
        is_bookstore_req = any(k in f"{project_title.lower()} {req_blob}" for k in ("bookstore", "bookshop", "buy books", "isbn", "book catalog"))
        if not is_medical_dom and any(k in low_domain for k in ("bookstore", "e-commerce", "marketplace", "retail")):
            if is_bookstore_req:
                buy_items, buy_conf = _req_items(("buy", "book", "order", "purchase", "cart"), "Online book purchasing flow")
                return [
                    {
                        "id": "proto-bookstore-catalogue",
                        "title": f"{project_title} — Bookstore Catalogue & Order Flow",
                        "concept_type": "Low-Fidelity Web Wireframe",
                        "summary": f"Academic bookstore layout for {project_title} focused on fast browsing and order requests.",
                        "status": "proposed",
                        "notes": "",
                        "blocks": [
                            {
                                "zone": "Main Catalogue Grid",
                                "title": "Book Listing & Order Request",
                                "badge_type": "confirmed_requirement" if buy_conf else "suggested_element",
                                "requires_confirmation": not buy_conf,
                                "items": buy_items + ["Reserve / Submit Order button (Suggested)"],
                            },
                            {
                                "zone": "Store Admin Queue",
                                "title": "Staff Order & Stock Management",
                                "badge_type": "requires_confirmation",
                                "requires_confirmation": True,
                                "items": ["Needs confirmation: Who updates prices & stock"],
                            },
                        ],
                    },
                    {
                        "id": "proto-bookstore-cart",
                        "title": f"{project_title} — Product Catalogue with Shopping Bag",
                        "concept_type": "Low-Fidelity Web Wireframe",
                        "summary": f"Buyers add multiple items to a shopping bag and choose delivery or counter pickup for {project_title}.",
                        "status": "proposed",
                        "notes": "",
                        "blocks": [
                            {
                                "zone": "Catalogue Discovery",
                                "title": "Book Cards + Stock Availability",
                                "badge_type": "suggested_element",
                                "requires_confirmation": True,
                                "items": ["ISBN / author search (Suggested)", "Live in-stock count (Suggested)"],
                            },
                            {
                                "zone": "Shopping Cart & Checkout",
                                "title": "Online Book Checkout Flow",
                                "badge_type": "confirmed_requirement" if buy_conf else "suggested_element",
                                "requires_confirmation": not buy_conf,
                                "items": buy_items + ["Cart summary & delivery/pickup choice (Suggested)"],
                            },
                        ],
                    },
                ]
            ret_modules = []
            for stitle, hints, actor in [
                ("Product Catalogue & Inventory", ("catalog", "catalogue", "product", "inventory", "stock", "sku"), "Buyer / Store Admin"),
                ("Shopping Cart & Order Checkout", ("cart", "order", "purchase", "checkout", "delivery", "pickup"), "Customer / Staff"),
                ("Billing, Invoices & Payments", ("payment", "billing", "invoice", "cash", "upi", "stripe", "razorpay"), "Customer / Finance"),
            ]:
                matched_r = [r for r in requirements if r.status != "suggested" and any(h in f"{r.title} {r.description}".lower() for h in hints)]
                if matched_r:
                    has_conf = any(r.status in {"confirmed", "client_selected"} for r in matched_r)
                    ret_modules.append(
                        {
                            "zone": actor,
                            "title": stitle,
                            "badge_type": "confirmed_requirement" if has_conf else "requires_confirmation",
                            "requires_confirmation": not has_conf,
                            "items": [r.title for r in matched_r[:3]],
                        }
                    )
            if not ret_modules:
                ret_modules.append(
                    {
                        "zone": "Core Storefront",
                        "title": f"{project_title} — Core Commerce Flow",
                        "badge_type": "confirmed_requirement" if confirmed else "requires_confirmation",
                        "requires_confirmation": not bool(confirmed),
                        "items": [r.title for r in confirmed[:3]] or ["Clarify product catalog, ordering, and payment modes"],
                    }
                )
            return [
                {
                    "id": "proto-retail-dynamic",
                    "title": f"{project_title} — Retail & Order Management",
                    "concept_type": "Role-Based Commerce Wireframe (Illustrative Only)",
                    "summary": f"Requirement-traceable modules for {project_title} ({domain}) derived from current client requirements.",
                    "status": "proposed",
                    "notes": "",
                    "blocks": ret_modules[:5],
                }
            ]

        if any(k in low_domain for k in ("learning", "education", "school", "college")):
            learn_items, learn_conf = _req_items(("learn", "test", "performance", "student"), "Student learning & test portal")
            return [
                {
                    "id": "proto-lms-student",
                    "title": "Concept 1: Student Learning & Assessment Hub",
                    "concept_type": "Responsive Web Concept",
                    "summary": "Unified student workspace for modules, timed tests, and personal performance scorecards.",
                    "status": "proposed",
                    "notes": "",
                    "blocks": [
                        {
                            "zone": "Learning & Tests",
                            "title": "Modules & Assessment Runner",
                            "badge_type": "confirmed_requirement" if learn_conf else "suggested_element",
                            "requires_confirmation": not learn_conf,
                            "items": learn_items,
                        },
                        {
                            "zone": "Performance Dashboard",
                            "title": "Score Trends & Topic Mastery",
                            "badge_type": "suggested_element",
                            "requires_confirmation": True,
                            "items": ["Score history breakdown (Suggested)", "Test review panel (Suggested)"],
                        },
                    ],
                },
                {
                    "id": "proto-lms-dual",
                    "title": "Concept 2: Dual Student + Faculty Grading Console",
                    "concept_type": "Role-Based Application Wireframe",
                    "summary": "Pairs student learning/tests with a faculty portal for authoring quizzes and exporting grades.",
                    "status": "proposed",
                    "notes": "",
                    "blocks": [
                        {
                            "zone": "Student Workspace",
                            "title": "Study Modules & Timed Tests",
                            "badge_type": "confirmed_requirement" if learn_conf else "suggested_element",
                            "requires_confirmation": not learn_conf,
                            "items": learn_items,
                        },
                        {
                            "zone": "Faculty Console",
                            "title": "Quiz Authoring & Cohort Analytics",
                            "badge_type": "requires_confirmation",
                            "requires_confirmation": True,
                            "items": ["Requires faculty role & grading workflow confirmation"],
                        },
                    ],
                },
            ]

        if "manufacturing" in low_domain:
            mon_items, mon_conf = _req_items(("monitor", "production", "alert"), "Production monitoring & fault alerts")
            return [
                {
                    "id": "proto-mfg-wallboard",
                    "title": "Concept 1: Plant Floor Status Wallboard & Alert Feed",
                    "concept_type": "Operations Control Dashboard",
                    "summary": "Live equipment status cards with green/amber/red thresholds and supervisor alert escalation.",
                    "status": "proposed",
                    "notes": "",
                    "blocks": [
                        {
                            "zone": "Line Telemetry Grid",
                            "title": "Production Line Status & Alerts",
                            "badge_type": "confirmed_requirement" if mon_conf else "suggested_element",
                            "requires_confirmation": not mon_conf,
                            "items": mon_items,
                        },
                        {
                            "zone": "Incident Escalation",
                            "title": "Threshold Rules & Acknowledgement Queue",
                            "badge_type": "requires_confirmation",
                            "requires_confirmation": True,
                            "items": ["Needs confirmation: Machine sensor metrics & alert routing channels"],
                        },
                    ],
                }
            ]

        if "design" in low_domain:
            des_items, des_conf = _req_items(("poster", "festival", "create", "design"), "Festival poster deliverable")
            return [
                {
                    "id": "proto-design-poster",
                    "title": "Concept 1: Hierarchy-First Festival Poster Composition",
                    "concept_type": "Creative Layout Concept",
                    "summary": "Balanced visual hierarchy separating key festival artwork, event details, and sponsor/QR footer.",
                    "status": "proposed",
                    "notes": "",
                    "blocks": [
                        {
                            "zone": "Hero Title & Artwork",
                            "title": "Festival Theme Visual Band",
                            "badge_type": "confirmed_requirement" if des_conf else "suggested_element",
                            "requires_confirmation": not des_conf,
                            "items": des_items,
                        },
                        {
                            "zone": "Schedule & Venue Footer",
                            "title": "Final Text Copy, Logos & QR Placement",
                            "badge_type": "requires_confirmation",
                            "requires_confirmation": True,
                            "items": ["Pending confirmed text copy, dimensions (A3/A4/Social), and brand assets"],
                        },
                    ],
                }
            ]

        top_confirmed = [r.title for r in confirmed[:4]] or ["Core user workflow pending confirmation"]
        return [
            {
                "id": "proto-general-core",
                "title": f"Concept 1: Core {domain.split('/')[0].strip()} Workspace",
                "concept_type": "Responsive Web & Role Wireframe",
                "summary": f"Role-oriented layout for {project_title} anchored to client-stated capabilities.",
                "status": "proposed",
                "notes": "",
                "blocks": [
                    {
                        "zone": "Confirmed Core Workflow",
                        "title": "Primary Client-Stated Capabilities",
                        "badge_type": "confirmed_requirement" if confirmed else "requires_confirmation",
                        "requires_confirmation": not bool(confirmed),
                        "items": top_confirmed,
                    },
                    {
                        "zone": "Proposed UX Controls",
                        "title": "Navigation, Filtering & Validation",
                        "badge_type": "suggested_element",
                        "requires_confirmation": True,
                        "items": ["Responsive desktop & mobile layout", "Role-guarded action views (Suggested)"],
                    },
                ],
            }
        ]
