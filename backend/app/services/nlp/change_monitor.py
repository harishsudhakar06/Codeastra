import re
from typing import Iterable

from app.models.project import Deliverable, Requirement
from app.services.nlp.embeddings_service import EmbeddingsService
from app.services.nlp.relationship_engine import RelationshipEngine, RequirementRelationship
from app.services.nlp.rule_engine import ExtractedRequirement


class ChangeMonitorService:
    """Compares subsequent client requests against previously analyzed/approved scope."""

    def __init__(
        self,
        embeddings: EmbeddingsService | None = None,
        relationship_engine: RelationshipEngine | None = None,
    ) -> None:
        self.embeddings = embeddings or EmbeddingsService()
        self.relationship_engine = relationship_engine or RelationshipEngine()

    @staticmethod
    def _tokens(text: str) -> set[str]:
        return {
            tok
            for tok in re.sub(r"[^a-z0-9\s]", " ", (text or "").lower()).split()
            if len(tok) > 2
        }

    def _similarity(self, a: str, b: str, vec_a: list[float] | None, vec_b: list[float] | None) -> float:
        cos = self.embeddings.cosine_similarity(vec_a or [], vec_b or []) if vec_a and vec_b else 0.0
        toks_a = self._tokens(a)
        toks_b = self._tokens(b)
        jaccard = (len(toks_a & toks_b) / len(toks_a | toks_b)) if (toks_a and toks_b) else 0.0
        return max(cos, 0.65 * cos + 0.35 * jaccard)

    def compare_requests(
        self,
        existing_requirements: Iterable[Requirement],
        existing_deliverables: Iterable[Deliverable],
        new_requirements: list[ExtractedRequirement],
        new_relationships: list[RequirementRelationship] | None = None,
    ) -> dict:
        existing_reqs = [
            r
            for r in existing_requirements
            if getattr(r, "source", "") != "system_suggested"
            and getattr(r, "status", "") not in {"missing", "rejected"}
        ]
        deliverables = list(existing_deliverables)
        candidate_new_reqs = [
            r
            for r in new_requirements
            if r.source != "system_suggested" and r.status != "missing"
        ]

        if not existing_reqs:
            return {
                "new_requirements": [r.title for r in candidate_new_reqs],
                "modified_requirements": [],
                "contradictions": [],
                "affected_deliverables": [],
                "requires_approval": False,
                "summary": "Initial baseline request captured.",
            }

        existing_texts = [f"{r.title}. {r.description}" for r in existing_reqs]
        new_texts = [f"{r.title}. {r.description}" for r in candidate_new_reqs]

        all_vecs = self.embeddings.embed_texts(existing_texts + new_texts)
        existing_vecs = all_vecs[: len(existing_texts)]
        new_vecs = all_vecs[len(existing_texts) :]

        new_req_items: list[dict] = []
        modified_items: list[dict] = []
        impacted_req_codes: set[str] = set()
        impacted_req_tokens: set[str] = set()
        requires_approval = False

        for idx, nr in enumerate(candidate_new_reqs):
            nr_text = new_texts[idx]
            nr_vec = new_vecs[idx] if idx < len(new_vecs) else []
            best_match: Requirement | None = None
            best_sim = 0.0
            for e_idx, er in enumerate(existing_reqs):
                sim = self._similarity(
                    nr_text,
                    existing_texts[e_idx],
                    nr_vec,
                    existing_vecs[e_idx] if e_idx < len(existing_vecs) else [],
                )
                if sim > best_sim:
                    best_sim = sim
                    best_match = er

            if best_match is None or best_sim < 0.48:
                new_req_items.append(
                    {
                        "title": nr.title,
                        "category": nr.category,
                        "priority": nr.priority,
                        "requirement_type": nr.requirement_type,
                        "source_statement": nr.source_statement or nr.description,
                    }
                )
                impacted_req_tokens |= self._tokens(f"{nr.title} {nr.description}")
                requires_approval = True
            elif best_sim < 0.88 or (best_match.priority != nr.priority):
                old_approval = getattr(best_match, "approval_status", "") or (
                    "approved" if getattr(best_match, "is_confirmed", False) else "extracted"
                )
                is_approved_before = old_approval in {
                    "approved",
                    "client_selected",
                    "implemented",
                    "verified",
                }
                if is_approved_before:
                    requires_approval = True
                modified_items.append(
                    {
                        "existing_code": best_match.code,
                        "existing_title": best_match.title,
                        "existing_approval_status": old_approval,
                        "new_title": nr.title,
                        "new_description": nr.description,
                        "similarity": round(best_sim, 2),
                        "was_approved": is_approved_before,
                    }
                )
                impacted_req_codes.add(best_match.code)
                impacted_req_tokens |= self._tokens(f"{best_match.title} {nr.title} {nr.description}")

        # Cross-request contradiction scan: compare candidate new requirements against existing active requirements
        pseudo_existing: list[ExtractedRequirement] = [
            ExtractedRequirement(
                temp_id=f"EX:{er.code}",
                title=er.title,
                description=er.description,
                category=er.category,
                priority=er.priority,
                status=er.status,
                source=er.source,
                rationale=er.rationale,
                confidence=er.confidence,
                source_statement=getattr(er, "source_statement", "") or er.description,
                stakeholder_role=getattr(er, "stakeholder_role", "") or "",
                requirement_type=getattr(er, "requirement_type", "functional") or "functional",
            )
            for er in existing_reqs
        ]
        pseudo_new: list[ExtractedRequirement] = [
            ExtractedRequirement(
                temp_id=f"NEW:{nr.temp_id}",
                title=nr.title,
                description=nr.description,
                category=nr.category,
                priority=nr.priority,
                status=nr.status,
                source=nr.source,
                rationale=nr.rationale,
                confidence=nr.confidence,
                source_statement=nr.source_statement or nr.description,
                stakeholder_role=nr.stakeholder_role,
                requirement_type=nr.requirement_type,
            )
            for nr in candidate_new_reqs
        ]

        combined_lowered = " ".join(
            f"{r.title} {r.description}" for r in (pseudo_existing + pseudo_new)
        ).lower()
        cross_rels = self.relationship_engine.analyze(pseudo_existing + pseudo_new, combined_lowered)
        contradictions: list[dict] = []
        seen_pairs: set[tuple[str, str]] = set()
        conflict_rel_types = {
            "direct_contradiction",
            "operational_conflict",
            "conditional_conflict",
            "feasibility_concern",
            "direct_conflict",
            "connectivity_conflict",
            "scope_conflict",
        }
        for rel in cross_rels:
            is_cross = (rel.source_temp_id.startswith("EX:") and rel.target_temp_id.startswith("NEW:")) or (
                rel.source_temp_id.startswith("NEW:") and rel.target_temp_id.startswith("EX:")
            )
            if not is_cross:
                continue
            if rel.relationship_type not in conflict_rel_types:
                continue
            pair_key = tuple(sorted([rel.source_temp_id, rel.target_temp_id]))
            if pair_key in seen_pairs:
                continue
            seen_pairs.add(pair_key)
            ex_code = rel.source_temp_id[3:] if rel.source_temp_id.startswith("EX:") else rel.target_temp_id[3:]
            impacted_req_codes.add(ex_code)
            contradictions.append(
                {
                    "existing_code": ex_code,
                    "relationship_type": rel.relationship_type,
                    "severity": rel.severity,
                    "explanation": rel.explanation,
                    "question_prompt": rel.question_prompt,
                }
            )
            requires_approval = True

        # Also include intra-new contradictions flagged in this submission
        for rel in new_relationships or []:
            if rel.relationship_type in conflict_rel_types:
                contradictions.append(
                    {
                        "existing_code": None,
                        "relationship_type": rel.relationship_type,
                        "severity": rel.severity,
                        "explanation": rel.explanation,
                        "question_prompt": rel.question_prompt,
                    }
                )
                requires_approval = True

        affected_deliverables: list[dict] = []
        for deliv in deliverables:
            linked_codes = set(getattr(deliv, "related_requirement_codes", None) or [])
            deliv_tokens = self._tokens(f"{deliv.title} {deliv.description}")
            code_overlap = linked_codes & impacted_req_codes
            token_overlap = deliv_tokens & impacted_req_tokens
            if code_overlap or len(token_overlap) >= 2:
                deliv_status = getattr(deliv, "approval_status", None) or (
                    "approved" if getattr(deliv, "is_confirmed", False) else "proposed"
                )
                is_approved_deliv = deliv_status in {"approved", "implemented", "verified"}
                if is_approved_deliv:
                    requires_approval = True
                affected_deliverables.append(
                    {
                        "id": deliv.id,
                        "code": getattr(deliv, "code", None) or f"DEL-{deliv.id}",
                        "title": deliv.title,
                        "approval_status": deliv_status,
                        "requires_reapproval": is_approved_deliv,
                        "matched_requirements": sorted(code_overlap),
                        "reason": (
                            "Previously approved deliverable may need revision due to updated or conflicting client requirements."
                            if is_approved_deliv
                            else "Proposed deliverable impacted by incoming requirement changes."
                        ),
                    }
                )

        summary_parts = []
        if new_req_items:
            summary_parts.append(f"{len(new_req_items)} new requirement(s)")
        if modified_items:
            summary_parts.append(f"{len(modified_items)} modified requirement(s)")
        if contradictions:
            summary_parts.append(f"{len(contradictions)} cross-request conflict(s)")
        if affected_deliverables:
            summary_parts.append(f"{len(affected_deliverables)} deliverable(s) impacted")

        summary = (
            "Detected " + ", ".join(summary_parts) + "."
            if summary_parts
            else "No conflicting or breaking scope changes detected against prior baseline."
        )

        return {
            "new_requirements": new_req_items,
            "modified_requirements": modified_items,
            "contradictions": contradictions,
            "affected_deliverables": affected_deliverables,
            "requires_approval": requires_approval,
            "summary": summary,
        }
