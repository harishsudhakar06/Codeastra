from dataclasses import dataclass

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
    deliverables: list[dict]
    brief_sections: dict[str, str]
    certainty_score: int
    metadata: dict


class IntelligencePipeline:
    """
    Domain-Adaptive Requirements Intelligence Pipeline:
    1. Rule-based context identification, clause extraction, ambiguity/conflict/gap detection.
    2. Sentence embeddings semantic deduplication.
    3. Optional LLM enhancement (strictly tagged `suggested`, never `confirmed`).
    4. Deliverables checklist & Project Brief synthesis.
    """

    def __init__(self) -> None:
        self.rule_engine = RuleEngine()
        self.embeddings = EmbeddingsService()
        self.llm = LLMService()

    def run(
        self,
        project_title: str,
        raw_text: str,
        explicit_domain: str = "Auto-detect",
        stakeholder_notes: str = "",
        target_timeline: str = "",
        budget_range: str = "",
    ) -> PipelineOutput:
        rule_result = self.rule_engine.analyze(
            raw_text=raw_text,
            explicit_domain=explicit_domain,
            stakeholder_notes=stakeholder_notes,
            target_timeline=target_timeline,
            budget_range=budget_range,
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

        certainty_score = self.compute_certainty_score(requirements)
        deliverables = self._build_initial_deliverables(requirements, rule_result.domain_profile.name)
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

        metadata = {
            "nlp_provider": self.llm.active_provider,
            "embedding_provider": self.embeddings.active_provider,
            "rules_triggered": rule_result.rules_triggered,
            "missing_dimensions": rule_result.missing_dimensions,
        }

        return PipelineOutput(
            domain=rule_result.domain_profile.name,
            detected_context=rule_result.detected_context,
            requirements=requirements,
            questions=questions,
            deliverables=deliverables,
            brief_sections=brief_sections,
            certainty_score=certainty_score,
            metadata=metadata,
        )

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
            is_dup = False
            for k_req, k_vec in zip(kept, kept_vecs):
                # Never drop conflicting pairs or distinct missing items
                if req.status == "conflicting" or k_req.status == "conflicting":
                    continue
                if req.status == "missing" and k_req.status == "missing":
                    continue
                sim = self.embeddings.cosine_similarity(vec, k_vec)
                if sim >= 0.88:
                    is_dup = True
                    break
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
            if any(self.embeddings.cosine_similarity(vec, kv) >= 0.85 for kv in kept_vecs):
                continue
            kept.append(q)
            kept_vecs.append(vec)
        return kept

    @staticmethod
    def compute_certainty_score(requirements: list[dict | ExtractedRequirement]) -> int:
        if not requirements:
            return 0

        counts = {
            "confirmed": 0,
            "client_selected": 0,
            "missing": 0,
            "ambiguous": 0,
            "conflicting": 0,
            "unresolved": 0,
            "suggested": 0,
        }
        for item in requirements:
            st = item["status"] if isinstance(item, dict) else item.status
            if st in counts:
                counts[st] += 1

        verified = counts["confirmed"] + counts["client_selected"]
        risk_weight = (
            1.2 * counts["conflicting"]
            + 0.9 * counts["missing"]
            + 0.65 * counts["ambiguous"]
            + 0.55 * counts["unresolved"]
            + 0.25 * counts["suggested"]
        )
        if verified == 0 and risk_weight == 0:
            return 0
        raw_score = round(100 * verified / max(verified + risk_weight, 1.0))
        return max(5, min(100, raw_score))

    @staticmethod
    def _build_initial_deliverables(
        requirements: list[ExtractedRequirement], domain: str
    ) -> list[dict]:
        deliverables: list[dict] = [
            {
                "title": "Architecture & Domain Data Model Specification",
                "description": f"Finalize entity schema, API contracts, and {domain} security controls.",
                "phase": "Discovery & Architecture",
                "priority": "critical",
                "acceptance_criteria": "Schema reviewed, open critical questions resolved, and technical spec signed off.",
                "source": "confirmed_scope",
                "due_label": "Milestone 1",
                "linked_temp_id": None,
            }
        ]

        for req in requirements:
            if req.status in {"confirmed", "client_selected"}:
                deliverables.append(
                    {
                        "title": f"Implement: {req.title}",
                        "description": req.description,
                        "phase": (
                            "Security & QA"
                            if req.category == "security_compliance"
                            else "Core Implementation"
                        ),
                        "priority": req.priority,
                        "acceptance_criteria": f"Verified end-to-end behavior and automated tests for {req.title}.",
                        "source": "confirmed_scope",
                        "due_label": "Sprint 1" if req.priority in {"critical", "high"} else "Sprint 2",
                        "linked_temp_id": req.temp_id,
                    }
                )

        deliverables.append(
            {
                "title": "End-to-End QA, UAT Sign-Off & Production Deployment",
                "description": "Execute integration testing, accessibility checks, and containerized deployment.",
                "phase": "Launch & Handover",
                "priority": "high",
                "acceptance_criteria": "Zero critical defects, brief sign-off completed, and runbook delivered.",
                "source": "confirmed_scope",
                "due_label": "Release Gate",
                "linked_temp_id": None,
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

        confirmed_items = [
            r for r in requirements if get_attr(r, "status") in {"confirmed", "client_selected"}
        ]
        risk_items = [
            r
            for r in requirements
            if get_attr(r, "status") in {"conflicting", "ambiguous", "missing", "unresolved"}
        ]
        suggested_items = [r for r in requirements if get_attr(r, "status") == "suggested"]
        pending_qs = [q for q in questions if get_attr(q, "status", "pending") == "pending"]

        exec_summary = llm_summary or (
            f"{project_title} is scoped within the {domain} domain. "
            f"ClarityFlow identified {len(confirmed_items)} confirmed/client-selected requirements, "
            f"{len(risk_items)} items requiring clarification or conflict resolution, and "
            f"{len(suggested_items)} system-proposed recommendations awaiting client approval."
        )

        personas = ", ".join(detected_context.get("detected_personas", [])) or "To be confirmed"
        platforms = ", ".join(detected_context.get("target_platforms", [])) or "Web"
        frameworks = ", ".join(detected_context.get("recommended_frameworks", [])) or "Standard OWASP"
        context_text = (
            f"Primary Domain: {domain}\n"
            f"Target Personas: {personas}\n"
            f"Target Platforms: {platforms}\n"
            f"Applicable Compliance / Standards: {frameworks}"
        )

        if confirmed_items:
            confirmed_lines = [
                f"- [{get_attr(r, 'status').upper()}] {get_attr(r, 'title')}: {get_attr(r, 'description')}"
                for r in confirmed_items
            ]
            confirmed_text = "\n".join(confirmed_lines)
        else:
            confirmed_text = "No requirements have been formally confirmed yet. Resolve pending clarifications first."

        if pending_qs:
            q_lines = [
                f"- [{get_attr(q, 'priority').upper()}] {get_attr(q, 'question_text')}"
                for q in pending_qs
            ]
            open_q_text = "\n".join(q_lines)
        else:
            open_q_text = "All identified clarification questions have been answered."

        risk_lines = [
            f"- [{get_attr(r, 'status').upper()}] {get_attr(r, 'title')} — {get_attr(r, 'rationale') or get_attr(r, 'description')}"
            for r in risk_items
        ]
        if suggested_items:
            risk_lines.append(
                f"\nSystem-Suggested Additions (NOT client-confirmed — {len(suggested_items)} items):"
            )
            for r in suggested_items:
                risk_lines.append(f"- [SUGGESTED] {get_attr(r, 'title')}: {get_attr(r, 'description')}")
        risks_text = "\n".join(risk_lines) if risk_lines else "No unresolved conflicts, ambiguities, or missing dimensions detected."

        deliv_lines = [
            f"- [{get_attr(d, 'phase')}] {get_attr(d, 'title')} ({get_attr(d, 'due_label', 'TBD')})"
            for d in deliverables
        ]
        deliverables_text = "\n".join(deliv_lines) if deliv_lines else "Deliverables will populate as scope is confirmed."

        timeline_text = (
            f"Target Timeline: {target_timeline or detected_context.get('target_timeline', 'Unspecified')}\n"
            f"Budget Guardrail: {budget_range or detected_context.get('budget_range', 'Unspecified')}"
        )

        next_steps = (
            "1. Review and answer all critical & high-priority clarification questions in the Clarification Centre.\n"
            "2. Explicitly confirm or reject system-suggested requirements before engineering commitment.\n"
            "3. Lock deliverables checklist and export the signed-off Project Brief PDF."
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
    def _safe_category(val: str) -> str:
        allowed = {"functional", "non_functional", "security_compliance", "integration", "constraint", "user_role"}
        return val if val in allowed else "functional"

    @staticmethod
    def _safe_priority(val: str) -> str:
        allowed = {"critical", "high", "medium", "low"}
        return val if val in allowed else "medium"
