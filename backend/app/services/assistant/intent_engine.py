from __future__ import annotations

from dataclasses import dataclass
import re


@dataclass
class DetectedIntent:
    intent: str
    confidence: float
    is_followup: bool = False


class IntentEngine:
    """
    Deterministic multi-turn intent recognizer using keyword patterns, phrase structure,
    and session conversation context (zero external LLM API calls).
    """

    @staticmethod
    def classify(message: str, context_state: dict | None = None) -> DetectedIntent:
        text = (message or "").strip()
        low = re.sub(r"\s+", " ", text.lower()).strip(" !?.")
        ctx = context_state or {}
        last_intent = str(ctx.get("last_intent") or "")

        if not low:
            return DetectedIntent("greeting", 0.9)

        # 1. Greetings & social responses
        if re.match(
            r"^(hi|hello|hey|hii+|good\s+(morning|afternoon|evening)|greetings|namaste|vanakkam|hola)(\s+(there|assistant|clarityflow))?$",
            low,
        ):
            return DetectedIntent("greeting", 0.98)

        if re.match(r"^(thanks|thank\s+you|thx|ty|appreciated|great\s+thanks|ok\s+thanks|cool\s+thanks)$", low) or (
            len(low.split()) <= 4 and any(k in low for k in ("thank you", "thanks"))
        ):
            return DetectedIntent("thanks", 0.96)

        # 2. Assistant capabilities
        if any(
            p in low
            for p in (
                "what can you do",
                "how can you help",
                "who are you",
                "what do you do",
                "your features",
                "capabilities",
            )
        ):
            return DetectedIntent("capabilities", 0.95)

        # 3. Developer & Team sizing / roles estimation
        if any(
            p in low
            for p in (
                "how many developer",
                "how many devs",
                "team size",
                "which developer",
                "what roles do i need",
                "who should build",
                "estimate team",
                "specialists needed",
                "developer recommendation",
                "team recommendation",
            )
        ) or (
            any(k in low for k in ("developer", "team", "roles", "engineer"))
            and any(k in low for k in ("need", "size", "how many", "recommend", "require", "suggest"))
        ):
            return DetectedIntent("team_estimation", 0.93)

        # 4. Verified Expert Contact / Consultation matching
        if any(
            p in low
            for p in (
                "who can help",
                "expert",
                "specialist",
                "consultant",
                "advisor",
                "verified contact",
                "talk to someone",
                "human help",
                "phone number",
                "recommend someone",
            )
        ):
            return DetectedIntent("expert_help", 0.92)

        # 4b. Budget Feasibility & Cost Assessment
        if any(
            k in low
            for k in (
                "budget",
                "cost",
                "price",
                "realistic",
                "underestimated",
                "unrealistic",
                "feasible",
                "how much",
                "reduce cost",
                "too expensive",
                "rupees",
                "dollars",
            )
        ):
            return DetectedIntent("budget_feasibility", 0.93)

        # 5. Project-specific context questions (missing specs, conflicts, dependencies, status, next step)
        if any(
            p in low
            for p in (
                "my project",
                "what is missing",
                "missing in",
                "what's missing",
                "whats missing",
                "what stage",
                "what should i do next",
                "next step",
                "my requirements",
                "my conflicts",
                "my deliverables",
                "my brief",
                "anything unclear",
            )
        ) or (
            any(k in low for k in ("missing", "conflict", "contradict", "dependency", "dependencies", "impact", "deliverable", "brief"))
            and any(k in low for k in ("project", "current", "this", "open", "status", "check"))
        ):
            return DetectedIntent("project_analysis", 0.9)

        # 6. Explain requirement or scoping term in plain words
        if any(
            p in low
            for p in (
                "don't understand",
                "do not understand",
                "dont understand",
                "explain this requirement",
                "explain req",
                "what does req-",
                "confused about",
                "clarify this",
                "in simple terms",
                "simple language",
            )
        ) or re.search(r"\breq-\d+\b", low):
            if any(k in low for k in ("security", "banking", "compliance", "hipaa", "gdpr", "pci")) and "expert" not in low:
                return DetectedIntent("domain_inquiry", 0.87)
            return DetectedIntent("explain_requirement", 0.88)

        # 7. Technology stack & architecture questions
        if any(
            p in low
            for p in (
                "what technology",
                "which technology",
                "tech stack",
                "which framework",
                "which database",
                "how to build",
                "architecture",
                "should i use react",
                "frontend or backend",
            )
        ):
            return DetectedIntent("tech_stack", 0.9)

        # 8. Software/scoping glossary & concept questions
        if re.match(r"^(what is|what are|define|meaning of|difference between)\b", low):
            return DetectedIntent("concept_glossary", 0.86)

        # 9. Idea intake ("I want to develop a...", "I have an idea for...")
        if any(
            p in low
            for p in (
                "i want to develop",
                "i want to build",
                "i want to create",
                "i want to make",
                "i have an idea",
                "building a",
                "developing a",
                "new project for",
                "startup idea",
            )
        ):
            return DetectedIntent("idea_intake", 0.91)

        # 10. Conversational follow-ups ("tell me more", "what about security", "what features", "and testing?")
        if last_intent and (
            len(low.split()) <= 6
            and any(
                k in low
                for k in (
                    "security",
                    "privacy",
                    "features",
                    "workflows",
                    "testing",
                    "acceptance",
                    "missing",
                    "conflicts",
                    "roles",
                    "integrations",
                    "yes",
                    "more",
                    "why",
                    "how",
                    "estimate",
                    "team",
                    "tech",
                    "stack",
                    "expert",
                )
            )
        ):
            if any(k in low for k in ("team", "developer", "estimate")):
                return DetectedIntent("team_estimation", 0.85, is_followup=True)
            if any(k in low for k in ("tech", "stack")):
                return DetectedIntent("tech_stack", 0.85, is_followup=True)
            if "expert" in low:
                return DetectedIntent("expert_help", 0.85, is_followup=True)
            return DetectedIntent("domain_inquiry", 0.82, is_followup=True)

        # 11. General domain inquiry (mentions features/security/workflows/domains)
        if any(
            k in low
            for k in (
                "feature",
                "requirement",
                "workflow",
                "security",
                "privacy",
                "integration",
                "testing",
                "criteria",
                "hospital",
                "clinic",
                "healthcare",
                "school",
                "college",
                "student",
                "logistics",
                "fleet",
                "delivery",
                "retail",
                "shop",
                "ecommerce",
                "manufacturing",
                "factory",
                "bank",
                "finance",
                "real estate",
                "property",
                "travel",
                "hotel",
                "agriculture",
                "farm",
                "restaurant",
                "food",
                "cybersecurity",
                "software",
            )
        ):
            return DetectedIntent("domain_inquiry", 0.8)

        return DetectedIntent("unknown_fallback", 0.2)
