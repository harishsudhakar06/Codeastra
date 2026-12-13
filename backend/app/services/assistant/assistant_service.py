from __future__ import annotations

import re
from sqlalchemy.orm import Session

from app.models.user import User
from app.services.assistant.expert_matcher import ExpertMatcher
from app.services.assistant.intent_engine import IntentEngine
from app.services.assistant.knowledge_engine import DomainKnowledgePackSchema, KnowledgeEngine
from app.services.assistant.project_context_engine import ProjectContextEngine


class AssistantService:
    """
    Universal Domain Knowledge Assistant connected directly to ClarityFlow's
    Domain-Specific Intelligence, Adaptive Clarification Engine, and Verified Expert Directory.
    """

    def __init__(self) -> None:
        self.knowledge = KnowledgeEngine()
        self.intents = IntentEngine()

    def get_suggestions(
        self,
        db: Session,
        user: User,
        project_id: str | None = None,
        stage: int | None = None,
    ) -> list[str]:
        snap = ProjectContextEngine.load_snapshot(db, user, project_id) if project_id else None
        if not snap:
            return [
                "What can you do?",
                "I want to develop a hospital management system.",
                "How many developers do I need?",
                "What is an API?",
            ]

        active_stage = stage or snap["workflow_stage"]
        dom = snap["domain"]
        suggestions = [
            f"What is missing in my {dom} project?",
            "Is my budget realistic for this scope?",
            "How many developers do I need for this scope?",
            f"Who can help me with {dom} security or compliance?",
        ]
        if active_stage == 2:
            suggestions[0] = f"What features should a {dom} request include?"
        elif active_stage == 3 and (snap["ambiguous"] or snap["conflicting"]):
            suggestions[0] = "Why are some requirements flagged ambiguous or conflicting?"
        elif active_stage == 4 and snap["pending_questions"]:
            suggestions[0] = "Explain why these clarification questions matter."
        elif active_stage >= 5:
            suggestions[0] = "Check if my project brief is ready for sign-off."
        return suggestions

    def chat(
        self,
        db: Session,
        user: User,
        message: str,
        project_id: str | None = None,
        context_state: dict | None = None,
        stage: int | None = None,
        technical_view: bool = False,
    ) -> dict:
        ctx = dict(context_state or {})
        snap = ProjectContextEngine.load_snapshot(db, user, project_id) if project_id else None
        detected = self.intents.classify(message, ctx)
        last_domain = str(ctx.get("last_domain") or "")
        proj_domain = snap["domain"] if snap else ""

        pack = self.knowledge.resolve_domain_pack(
            query=message,
            explicit_domain=proj_domain if not detected.is_followup else (last_domain or proj_domain),
            fallback_domain=last_domain or proj_domain,
        )
        # If user introduced a fresh domain inside their message, update sticky context domain
        if detected.intent in {"idea_intake", "domain_inquiry"} or pack.domain != "Core Scoping & Software Concepts":
            ctx["last_domain"] = pack.domain

        ctx["last_intent"] = detected.intent
        actions: list[dict] = []
        team_rec: dict | None = None
        expert_matches_out: list[dict] = []
        no_expert_note = ""
        followups: list[str] = []
        confidence_label = "High"

        if detected.intent == "greeting":
            if snap:
                reply = (
                    f"Hello {user.full_name.split()[0]}! Welcome back to ClarityFlow. "
                    f"I see you're currently working on **{snap['title']}** ({snap['domain']}). "
                    "Would you like help checking missing requirements, estimating developers, or explaining any item?"
                )
            else:
                reply = (
                    "Hello! Nice to meet you. Welcome to ClarityFlow. "
                    "Are you planning a new software idea, or do you need help clarifying an existing requirement or choosing developers?"
                )
            followups = self.get_suggestions(db, user, project_id, stage)[:3]

        elif detected.intent == "thanks":
            reply = (
                "You're welcome! Whenever you want to check missing details, understand a requirement, "
                "estimate team size, or find domain specialists, just ask."
            )
            followups = self.get_suggestions(db, user, project_id, stage)[:3]

        elif detected.intent == "capabilities":
            reply = (
                "I'm the ClarityFlow Local Domain Assistant (no external AI APIs). I can help you:\n"
                "• Turn a rough idea (Hospital, Retail Store, Logistics, Banking, Education, Manufacturing, etc.) into clear functional & non-functional requirements.\n"
                "• Check what is missing, ambiguous, or conflicting in your active project.\n"
                "• Explain technical terms (APIs, databases, RBAC, dependencies) in everyday language.\n"
                "• Suggest indicative developer roles, team sizes, and tech stacks for your project.\n"
                "• Match you with verified, consenting specialists from the Expert Directory when human guidance helps."
            )
            followups = [
                "I want to develop an online shopping portal.",
                "How many developers do I need?",
                "What is the difference between functional and non-functional requirements?",
            ]

        elif detected.intent == "idea_intake":
            wf_preview = ", ".join(pack.workflows[:2]) or "Core user actions and admin review"
            fn_preview = "\n".join(f"• {item}" for item in pack.functional_requirements[:4])
            nfr_preview = "\n".join(f"• {item}" for item in pack.non_functional_requirements[:2])
            reply = (
                f"Great! Based on your **{pack.domain}** idea, core workflows typically cover: {wf_preview}.\n\n"
                f"**Typical Functional Requirements:**\n{fn_preview}\n\n"
                f"**Key Quality & Security Needs (Non-Functional):**\n{nfr_preview}\n\n"
                "Would you like me to estimate the indicative development team, review security rules, or help write this into Step 2?"
            )
            actions.append({"label": "Create / Open Project Request", "to": "/app/projects/new"})
            followups = [
                f"How many developers do I need for {pack.domain}?",
                f"What security requirements apply to {pack.domain}?",
                f"What are common missing specs in {pack.domain}?",
            ]

        elif detected.intent == "budget_feasibility":
            if snap and snap.get("budget_assessment"):
                ba = snap["budget_assessment"]
                drivers = "\n".join(f"• {d}" for d in (ba.get("cost_drivers") or [])[:3])
                savings = "\n".join(f"• {s}" for s in (ba.get("cost_reduction_suggestions") or [])[:3])
                reply = (
                    f"**Budget Feasibility Assessment — {ba['feasibility_status']}**\n"
                    f"• **Client budget:** {ba['client_budget_display']}\n"
                    f"• **Indicative scope estimate:** {ba['estimated_range_display']}\n"
                    f"• **Difference:** {ba['difference_summary']}\n\n"
                    f"**Main Cost Drivers:**\n{drivers}\n\n"
                    f"**Ways to Reduce Cost:**\n{savings}\n\n"
                    f"**Timeline Check:** {ba['timeline_budget_explanation']}\n\n"
                    f"*{ba['disclaimer']}*"
                )
                actions.append({"label": "View Full Budget Assessment", "to": f"/app/projects/{snap['project_id']}/analysis"})
                followups = [
                    "How many developers do I need for this scope?",
                    "What is missing in my project?",
                ]
            else:
                reply = (
                    f"ClarityFlow estimates project feasibility for **{pack.domain}** using configurable domain cost drivers: "
                    "number of functional modules, user roles, integrations, compliance/security overhead, QA testing, and multi-branch rules.\n\n"
                    "Open a project and enter your requirements + budget in Step 2 so I can compare your budget against the live scope!"
                )
                followups = [
                    "How many developers do I need?",
                    f"What features apply to {pack.domain}?",
                ]

        elif detected.intent == "team_estimation":
            tier_key, complexity_reason = self._choose_team_tier(message, snap)
            tier = pack.team_recommendations.get(tier_key) or self._fallback_core_tier(tier_key)
            lines = [
                f"**Indicative Team Estimate ({tier.label})** — *{complexity_reason}*:",
                *(f"• **{r.count} {r.role}** — {r.why}" for r in tier.roles),
                "",
                "*Note: Team counts and timelines are indicative estimates that vary with final scope, integrations, and deadline.*",
            ]
            reply = "\n".join(lines)
            team_rec = {
                "tier_label": tier.label,
                "indicative_note": "Indicative estimate based on project complexity & timeline.",
                "roles": [r.model_dump() for r in tier.roles],
                "tech_stack": list(tier.tech_stack),
            }
            followups = [
                f"What technology should I use for {pack.domain}?",
                "Who can help me review this architecture?",
                "What deliverables are needed first?",
            ]

        elif detected.intent == "tech_stack":
            tier_key, _ = self._choose_team_tier(message, snap)
            tier = pack.team_recommendations.get(tier_key) or self._fallback_core_tier(tier_key)
            arch_lines = "\n".join(f"• {a}" for a in (pack.architecture_suggestions or tier.tech_stack))
            int_lines = ", ".join(pack.required_integrations[:4]) or "Standard email & auth"
            reply = (
                f"Recommended **indicative technology stack** for **{pack.domain}**:\n"
                f"{arch_lines}\n\n"
                f"**Typical Integrations:** {int_lines}.\n"
                "*Tip: Choose tools your team can maintain reliably — ClarityFlow pairs clean React/TypeScript UIs with validated PostgreSQL APIs.*"
            )
            followups = [
                "How many developers do I need?",
                f"What testing criteria apply to {pack.domain}?",
            ]

        elif detected.intent == "project_analysis":
            if not snap:
                reply = (
                    "Open or select a project first so I can inspect its real requirements, gaps, "
                    "open questions, and deliverables. Or tell me your industry and idea!"
                )
                actions.append({"label": "Go to My Projects", "to": "/app/client-dashboard"})
                confidence_label = "Medium"
            else:
                reply, actions = self._compose_project_analysis_reply(snap, pack, technical_view)
            followups = [
                "How many developers do I need for this project?",
                "Explain my first open issue in simple words.",
            ]

        elif detected.intent == "explain_requirement":
            reply, actions = self._compose_requirement_explanation(db, message, snap, pack, technical_view)
            followups = [
                "What is missing in my project?",
                "Who can help me clarify this?",
            ]

        elif detected.intent == "expert_help":
            experts = ExpertMatcher.find_matching_experts(db, pack.domain, message)
            ctx_recs = (snap or {}).get("expert_recommendations") or []
            active_recs = [r for r in ctx_recs if r.get("decision_status") != "dismissed"]
            specs = ", ".join(r["expertise"] for r in active_recs) or (
                ", ".join(pack.expert_specializations[:3]) or "Solutions Architect & Domain Specialist"
            )
            reason_lines = ""
            if active_recs:
                reason_lines = "\n\n**Why recommended for your project:**\n" + "\n".join(
                    f"• **{r['expertise']}** ({r['importance']}): {r['reason']}"
                    for r in active_recs[:2]
                )
            if experts:
                expert_matches_out = [
                    {
                        "id": e.id,
                        "full_name": e.full_name,
                        "phone_number": e.phone_number,
                        "email": e.email,
                        "domain": e.domain,
                        "specialization": e.specialization,
                        "location": e.location,
                        "experience_years": e.experience_years,
                        "availability": e.availability,
                        "bio_note": e.bio_note,
                    }
                    for e in experts
                ]
                reply = (
                    f"For **{pack.domain}**, recommended specialist expertise includes **{specs}**."
                    f"{reason_lines}\n\n"
                    f"Here are **{len(experts)} verified, consenting expert(s)** matching your needs:"
                )
            else:
                no_expert_note = (
                    "No verified, consenting expert contact is currently listed in the directory for this specialty."
                )
                reply = (
                    f"For **{pack.domain}**, look for expertise in: **{specs}**."
                    f"{reason_lines}\n\n"
                    f"{no_expert_note} Note: Recommendations are saved inside Review Analysis, Clarify Questions, and your Project Brief."
                )
            followups = [
                f"What security rules apply to {pack.domain}?",
                "Is my project ready for development planning?",
            ]

        elif detected.intent in {"concept_glossary", "domain_inquiry"}:
            faq_hit = self.knowledge.search_faq(db, message, preferred_domain=pack.domain)
            low_msg = message.lower()
            if any(k in low_msg for k in ("security", "privacy", "compliance", "hipaa", "gdpr", "pci")):
                sec_list = "\n".join(f"• {s}" for s in pack.security_requirements[:4])
                reply = f"**{pack.domain} — Security & Privacy Guidance:**\n{sec_list}"
                if faq_hit and faq_hit.example:
                    reply += f"\n\n**Example:** {faq_hit.example}"
                if "confused" in low_msg or "help" in low_msg or "expert" in low_msg:
                    exps = ExpertMatcher.find_matching_experts(db, pack.domain, message, limit=2)
                    if exps:
                        expert_matches_out = [
                            {
                                "id": e.id,
                                "full_name": e.full_name,
                                "phone_number": e.phone_number,
                                "email": e.email,
                                "domain": e.domain,
                                "specialization": e.specialization,
                                "location": e.location,
                                "experience_years": e.experience_years,
                                "availability": e.availability,
                                "bio_note": e.bio_note,
                            }
                            for e in exps
                        ]
                    else:
                        no_expert_note = "No verified contact is currently listed for this specialization."
                        reply += f"\n\n**Specialist Note:** Recommended role: {', '.join(pack.expert_specializations[:2]) or 'Security Specialist'}. {no_expert_note}"
            elif any(k in low_msg for k in ("test", "criteria", "given", "when", "verify")):
                tc = "\n".join(f"• {c}" for c in pack.testing_criteria[:4])
                reply = f"**{pack.domain} — Testing & Acceptance Criteria:**\n{tc}"
            elif any(k in low_msg for k in ("missing", "gap", "risk")):
                ms = "\n".join(f"• {m}" for m in pack.common_missing_specs[:4])
                reply = f"**{pack.domain} — Frequently Missed Specifications:**\n{ms}"
            elif any(k in low_msg for k in ("conflict", "contradict", "depend")):
                cf = "\n".join(f"• {c}" for c in (pack.common_conflicts + pack.dependencies)[:4])
                reply = f"**{pack.domain} — Common Conflicts & Dependencies:**\n{cf}"
            elif faq_hit:
                reply = f"**{faq_hit.topic}** ({faq_hit.domain})\n\n{faq_hit.answer}"
                if faq_hit.example:
                    reply += f"\n\n**Simple Example:** {faq_hit.example}"
            elif pack.domain != "Core Scoping & Software Concepts":
                fn = "\n".join(f"• {f}" for f in pack.functional_requirements[:4])
                roles = ", ".join(pack.typical_roles[:4])
                reply = (
                    f"**{pack.domain} Overview:** {pack.summary}\n\n"
                    f"**Typical Roles:** {roles}\n"
                    f"**Core Capabilities:**\n{fn}"
                )
            else:
                confidence_label = "Low"
                reply = (
                    "I couldn't find an exact verified answer for that specific question in the local knowledge base. "
                    "Could you share which industry or project step (Requirements, Clarifications, Dependencies, Team Sizing, or Brief) you're asking about?"
                )
            followups = [
                f"How many developers do I need for {pack.domain}?",
                f"Who can help me with {pack.domain}?",
            ]

        else:
            # Unknown fallback: search FAQ/DB generously before honest fallback
            faq_hit = self.knowledge.search_faq(db, message, preferred_domain=pack.domain)
            if faq_hit:
                reply = f"**{faq_hit.topic}**\n\n{faq_hit.answer}"
                if faq_hit.example:
                    reply += f"\n\n**Example:** {faq_hit.example}"
                confidence_label = "Medium"
            else:
                confidence_label = "Low"
                reply = (
                    "I don't have enough specific local knowledge on that phrasing yet, and I won't guess or invent an unverified answer.\n\n"
                    "Try asking me about:\n"
                    "• Your current project's missing items, conflicts, or next step\n"
                    "• Features, security, or workflows for any domain (Healthcare, Retail, Banking, Logistics, Education, Manufacturing, etc.)\n"
                    "• Indicative developer roles, team size, or technology stack\n"
                    "• Matching with a verified specialist"
                )
            followups = self.get_suggestions(db, user, project_id, stage)[:3]

        return {
            "reply": reply,
            "intent": detected.intent,
            "detected_domain": pack.domain,
            "confidence_label": confidence_label,
            "suggested_questions": followups,
            "suggested_actions": actions,
            "team_recommendation": team_rec,
            "expert_matches": expert_matches_out,
            "no_expert_note": no_expert_note,
            "updated_context": ctx,
        }

    def _choose_team_tier(self, message: str, snap: dict | None) -> tuple[str, str]:
        low = (message or "").lower()
        if any(k in low for k in ("enterprise", "large", "high traffic", "hospital chain", "national", "10,000+")):
            return "enterprise", "enterprise scale requested"
        if snap:
            req_count = snap["total_requirements"]
            if req_count >= 22 or snap["links_count"] >= 10:
                return "enterprise", f"your project has {req_count} classified items"
            if req_count >= 9:
                return "standard_release", f"your project has {req_count} classified items"
            return "small_mvp", f"initial MVP scope ({req_count or 'focused'} requirements)"
        if any(k in low for k in ("multi", "hospital", "marketplace", "erp", "platform", "banking")):
            return "standard_release", "multi-role industry workflow"
        return "small_mvp", "initial Version 1 / MVP scope"

    def _fallback_core_tier(self, tier_key: str):
        core = self.knowledge.resolve_domain_pack(explicit_domain="Core Scoping & Software Concepts")
        return core.team_recommendations.get(tier_key) or next(iter(core.team_recommendations.values()))

    @staticmethod
    def _compose_project_analysis_reply(
        snap: dict, pack: DomainKnowledgePackSchema, technical_view: bool
    ) -> tuple[str, list[dict]]:
        pid = snap["project_id"]
        readiness = snap.get("readiness_assessment") or {}
        r_state = readiness.get("readiness_state") or "Unknown"
        parts = [
            f"**{snap['title']}** ({snap['domain']}) — Certainty: **{snap['certainty_score']}%**",
            f"• **Project Readiness:** {r_state}",
            f"• Confirmed scope: **{snap['confirmed_count']}** (Non-functional: {snap['nfr_count']})",
            f"• Missing specs: **{len(snap['missing'])}** | Ambiguous: **{len(snap['ambiguous'])}** | Conflicts: **{len(snap['conflicting'])}**",
            f"• Open clarification questions: **{len(snap['pending_questions'])}** | Deliverables: **{snap['deliverables_count']}**",
        ]
        if readiness.get("blocking_reasons"):
            parts.append(f"• **Blocking Issue:** {readiness['blocking_reasons'][0]}")
        elif readiness.get("warnings"):
            parts.append(f"• **Attention Note:** {readiness['warnings'][0]}")
        recs = [r for r in (snap.get("expert_recommendations") or []) if r.get("decision_status") != "dismissed"]
        if recs:
            parts.append(f"• **Recommended Specialist:** {recs[0]['expertise']} ({recs[0]['importance']})")
        if snap["open_impacts"]:
            parts.append(f"• Dependency change impacts flagged: **{len(snap['open_impacts'])}**")

        if snap["conflicting"]:
            top_c = snap["conflicting"][0]
            label = f"{top_c.code}: {top_c.title}" if technical_view else top_c.title
            parts.append(f"\n**Priority Conflict:** {label} — {top_c.rationale}")
        elif snap["missing"]:
            top_m = snap["missing"][0]
            parts.append(f"\n**Top Missing Item:** {top_m.title}")
        elif snap["pending_questions"]:
            parts.append(f"\n**Next Question:** {snap['pending_questions'][0].question_text}")
        else:
            parts.append(f"\n**Domain Tip ({pack.domain}):** Also check {', '.join(pack.common_missing_specs[:2])}.")

        actions = [
            {"label": "Review Analysis (Step 3)", "to": f"/app/projects/{pid}/analysis"},
            {"label": f"Answer Questions ({len(snap['pending_questions'])})", "to": f"/app/projects/{pid}/clarifications"},
            {"label": "View Brief (Step 5)", "to": f"/app/projects/{pid}/brief"},
        ]
        return "\n".join(parts), actions

    def _compose_requirement_explanation(
        self,
        db: Session,
        message: str,
        snap: dict | None,
        pack: DomainKnowledgePackSchema,
        technical_view: bool,
    ) -> tuple[str, list[dict]]:
        actions: list[dict] = []
        code_match = re.search(r"\b(REQ-\d+)\b", message, flags=re.IGNORECASE)
        if snap and snap["requirements"]:
            target = None
            if code_match:
                code_upper = code_match.group(1).upper()
                target = next((r for r in snap["requirements"] if r.code.upper() == code_upper), None)
            if not target:
                # Pick first ambiguous/conflicting/missing requirement or match token overlap
                msg_tokens = set(re.findall(r"[a-z0-9]{4,}", message.lower()))
                best_overlap = 0
                for r in snap["requirements"]:
                    r_tokens = set(re.findall(r"[a-z0-9]{4,}", f"{r.title} {r.description}".lower()))
                    ov = len(msg_tokens & r_tokens)
                    if ov > best_overlap:
                        best_overlap = ov
                        target = r
                if not target:
                    target = next(
                        (r for r in snap["requirements"] if r.status in {"ambiguous", "conflicting", "missing", "unresolved"}),
                        snap["requirements"][0],
                    )
            if target:
                heading = f"{target.code}: {target.title}" if technical_view else target.title
                explanation = (
                    f"**{heading}** (Status: *{target.status}*)\n"
                    f"• **What it means:** {target.description}\n"
                )
                if target.rationale:
                    explanation += f"• **Why ClarityFlow noted it:** {target.rationale}\n"
                explanation += (
                    "\n**Next step:** You can clarify measurable details with Edit, click **Add** to include it, or click **Add to gaps** if it still needs review."
                )
                actions.append({"label": "Open in Analysis", "to": f"/app/projects/{snap['project_id']}/analysis"})
                return explanation, actions

        faq_hit = self.knowledge.search_faq(db, message, preferred_domain=pack.domain)
        if faq_hit:
            return f"**{faq_hit.topic}**\n\n{faq_hit.answer}\n\n**Example:** {faq_hit.example}", actions
        return (
            "Paste the requirement wording or REQ code (while inside a project) and I'll break down what it means in plain language and give a concrete example."
        ), actions
