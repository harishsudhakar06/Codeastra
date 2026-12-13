from __future__ import annotations

import re

from sqlalchemy.orm import Session

from app.models.assistant import ExpertProfile


class ExpertMatcher:
    """
    Matches verified, consenting professionals stored in PostgreSQL.
    Strictly enforces is_verified=True and consent_to_list=True; never invents phone numbers.
    """

    @staticmethod
    def find_matching_experts(
        db: Session,
        domain: str,
        query: str = "",
        limit: int = 3,
    ) -> list[ExpertProfile]:
        candidates = (
            db.query(ExpertProfile)
            .filter(
                ExpertProfile.is_verified.is_(True),
                ExpertProfile.consent_to_list.is_(True),
            )
            .all()
        )
        if not candidates:
            return []

        dom_tokens = set(re.findall(r"[a-z0-9]{3,}", (domain or "").lower()))
        q_tokens = set(re.findall(r"[a-z0-9]{3,}", (query or "").lower()))

        scored: list[tuple[int, ExpertProfile]] = []
        for exp in candidates:
            exp_dom = set(re.findall(r"[a-z0-9]{3,}", (exp.domain or "").lower()))
            exp_spec = set(re.findall(r"[a-z0-9]{3,}", f"{exp.specialization} {exp.bio_note}".lower()))

            score = 0
            if domain and exp.domain.lower() == domain.lower():
                score += 10
            score += 4 * len(dom_tokens & exp_dom)
            score += 3 * len(q_tokens & exp_spec)
            score += 2 * len(q_tokens & exp_dom)
            if any(t in (exp.specialization or "").lower() for t in q_tokens):
                score += 4

            if score > 0:
                scored.append((score, exp))

        scored.sort(key=lambda pair: (pair[0], pair[1].experience_years), reverse=True)
        return [exp for _, exp in scored[:limit]]
