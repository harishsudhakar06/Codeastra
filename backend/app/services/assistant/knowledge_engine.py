from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
import re

from pydantic import BaseModel, Field, ValidationError
from sqlalchemy.orm import Session
import yaml

from app.models.assistant import DomainKnowledgeEntry
from app.services.nlp.embeddings_service import EmbeddingsService

KNOWLEDGE_PACKS_DIR = Path(__file__).resolve().parent / "knowledge_packs"


class TeamRoleSpecSchema(BaseModel):
    role: str
    count: str
    why: str


class TeamTierSchema(BaseModel):
    label: str
    roles: list[TeamRoleSpecSchema] = Field(default_factory=list)
    tech_stack: list[str] = Field(default_factory=list)


class FaqEntrySchema(BaseModel):
    topic: str
    keywords: list[str] = Field(default_factory=list)
    question_examples: list[str] = Field(default_factory=list)
    answer: str
    simple_example: str = ""


class DomainKnowledgePackSchema(BaseModel):
    domain: str
    aliases: list[str] = Field(default_factory=list)
    keywords: list[str] = Field(default_factory=list)
    synonyms: list[str | dict[str, str]] = Field(default_factory=list)
    summary: str = ""
    workflows: list[str] = Field(default_factory=list)
    functional_requirements: list[str] = Field(default_factory=list)
    non_functional_requirements: list[str] = Field(default_factory=list)
    security_requirements: list[str] = Field(default_factory=list)
    typical_roles: list[str] = Field(default_factory=list)
    required_integrations: list[str] = Field(default_factory=list)
    common_missing_specs: list[str] = Field(default_factory=list)
    common_conflicts: list[str] = Field(default_factory=list)
    dependencies: list[str] = Field(default_factory=list)
    architecture_suggestions: list[str] = Field(default_factory=list)
    testing_criteria: list[str] = Field(default_factory=list)
    expert_specializations: list[str] = Field(default_factory=list)
    team_recommendations: dict[str, TeamTierSchema] = Field(default_factory=dict)
    faqs: list[FaqEntrySchema] = Field(default_factory=list)


@dataclass
class KnowledgeMatch:
    source_type: str  # pack_faq | db_faq | domain_section
    domain: str
    topic: str
    answer: str
    example: str
    score: float


def _load_pack_file(path: Path) -> DomainKnowledgePackSchema:
    raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict):
        raise ValueError(f"Knowledge pack '{path.name}' must be a mapping.")
    try:
        return DomainKnowledgePackSchema.model_validate(raw)
    except ValidationError as exc:
        raise ValueError(f"Invalid knowledge pack '{path.name}': {exc}") from exc


@lru_cache(maxsize=1)
def load_all_knowledge_packs() -> dict[str, DomainKnowledgePackSchema]:
    packs: dict[str, DomainKnowledgePackSchema] = {}
    if not KNOWLEDGE_PACKS_DIR.is_dir():
        return packs
    for path in sorted(KNOWLEDGE_PACKS_DIR.glob("*.yaml")):
        packs[path.stem] = _load_pack_file(path)
    return packs


class KnowledgeEngine:
    """
    Extensible local domain knowledge & semantic retrieval engine.
    Combines modular YAML domain packs, dynamic DB FAQ entries, keyword/synonym matching,
    and local 256-dim n-gram semantic similarity without external APIs.
    """

    def __init__(self) -> None:
        self.embeddings = EmbeddingsService()

    @staticmethod
    def _normalize(text: str) -> str:
        return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s]", " ", (text or "").lower())).strip()

    @staticmethod
    def list_domains() -> list[dict]:
        packs = load_all_knowledge_packs()
        return [
            {
                "slug": slug,
                "domain": p.domain,
                "summary": p.summary,
                "faq_count": len(p.faqs),
                "roles_count": len(p.typical_roles),
            }
            for slug, p in packs.items()
        ]

    def resolve_domain_pack(
        self,
        query: str = "",
        explicit_domain: str = "",
        fallback_domain: str = "",
    ) -> DomainKnowledgePackSchema:
        packs = load_all_knowledge_packs()
        if not packs:
            raise RuntimeError("No assistant knowledge packs loaded.")

        q_low = (query or "").lower()
        # 1. Explicit mention in query takes priority when strong domain keywords appear
        best_pack: DomainKnowledgePackSchema | None = None
        best_score = 0
        for slug, pack in packs.items():
            if slug == "core":
                continue
            score = 0
            if pack.domain.lower() in q_low:
                score += 10
            for alias in pack.aliases:
                if alias.lower() in q_low:
                    score += 6
            for kw in pack.keywords:
                if re.search(rf"\b{re.escape(kw.lower())}\b", q_low):
                    score += 3
            if score > best_score:
                best_score = score
                best_pack = pack

        if best_pack and best_score >= 3:
            return best_pack

        # 2. Match explicit / project / context domain
        for candidate_dom in (explicit_domain, fallback_domain):
            cand_low = (candidate_dom or "").strip().lower()
            if not cand_low or cand_low in {"auto-detect", "general business management"}:
                continue
            for pack in packs.values():
                if pack.domain.lower() == cand_low or any(a.lower() == cand_low for a in pack.aliases):
                    return pack
                if any(tok in pack.domain.lower() for tok in cand_low.split() if len(tok) >= 4):
                    return pack

        # 3. Check core aliases or return core pack
        if "software_it" in packs and best_score == 0 and any(
            k in q_low for k in ("website", "mobile app", "software", "tech stack", "framework", "cloud", "logo")
        ):
            return packs["software_it"]
        return packs.get("core") or next(iter(packs.values()))

    def _expand_synonyms(self, text: str, packs: dict[str, DomainKnowledgePackSchema]) -> str:
        expanded = (text or "").lower()
        for pack in packs.values():
            for syn in pack.synonyms:
                if isinstance(syn, dict):
                    for raw_src, raw_tgt in syn.items():
                        src, tgt = str(raw_src).strip().lower(), str(raw_tgt).strip().lower()
                        if src and src in expanded and tgt not in expanded:
                            expanded += f" {tgt}"
                elif isinstance(syn, str) and ":" in syn:
                    src, tgt = [s.strip().lower() for s in syn.split(":", 1)]
                    if src and src in expanded and tgt not in expanded:
                        expanded += f" {tgt}"
        return expanded

    def search_faq(
        self,
        db: Session,
        query: str,
        preferred_domain: str = "",
    ) -> KnowledgeMatch | None:
        packs = load_all_knowledge_packs()
        expanded_query = self._expand_synonyms(query, packs)
        q_norm = self._normalize(expanded_query)
        q_tokens = set(q_norm.split())
        q_vec = self.embeddings._embed_local(expanded_query)

        candidates: list[KnowledgeMatch] = []

        # A. Dynamic DB FAQ entries first (supports live additions without code changes)
        db_entries = (
            db.query(DomainKnowledgeEntry)
            .filter(DomainKnowledgeEntry.is_active.is_(True))
            .all()
        )
        for entry in db_entries:
            kw_hits = sum(
                1 for kw in (entry.keywords or []) if str(kw).lower() in expanded_query
            )
            corpus = f"{entry.domain} {entry.topic} {' '.join(entry.keywords or [])} {' '.join(entry.question_patterns or [])}"
            sem = EmbeddingsService.cosine_similarity(q_vec, self.embeddings._embed_local(corpus))
            dom_bonus = 0.25 if preferred_domain and preferred_domain.lower() in entry.domain.lower() else 0.0
            score = min(1.0, sem * 0.55 + min(kw_hits * 0.28, 0.7) + dom_bonus)
            candidates.append(
                KnowledgeMatch(
                    source_type="db_faq",
                    domain=entry.domain,
                    topic=entry.topic,
                    answer=entry.answer_summary,
                    example=entry.example_text,
                    score=score,
                )
            )

        # B. Modular YAML FAQ entries
        for pack in packs.values():
            dom_bonus = 0.2 if preferred_domain and preferred_domain.lower() == pack.domain.lower() else 0.0
            for faq in pack.faqs:
                kw_hits = sum(
                    1
                    for kw in faq.keywords
                    if re.search(rf"\b{re.escape(kw.lower())}\b", expanded_query)
                )
                title_overlap = len(q_tokens & set(self._normalize(faq.topic).split()))
                corpus = f"{faq.topic} {' '.join(faq.keywords)} {' '.join(faq.question_examples)}"
                sem = EmbeddingsService.cosine_similarity(q_vec, self.embeddings._embed_local(corpus))
                score = min(
                    1.0,
                    sem * 0.5 + min(kw_hits * 0.24, 0.68) + min(title_overlap * 0.15, 0.35) + dom_bonus,
                )
                candidates.append(
                    KnowledgeMatch(
                        source_type="pack_faq",
                        domain=pack.domain,
                        topic=faq.topic,
                        answer=faq.answer,
                        example=faq.simple_example,
                        score=score,
                    )
                )

        if not candidates:
            return None
        best = max(candidates, key=lambda c: c.score)
        return best if best.score >= 0.44 else None
