from __future__ import annotations

import math
import re
from typing import Any

from sqlalchemy.orm import Session

from app.models.assistant import BudgetEstimationProfile
from app.models.project import Project

CURRENCY_CONFIG: dict[str, dict[str, Any]] = {
    "INR": {"symbol": "₹", "fx_per_usd": 83.0, "step": 10000},
    "USD": {"symbol": "$", "fx_per_usd": 1.0, "step": 500},
    "EUR": {"symbol": "€", "fx_per_usd": 0.92, "step": 500},
    "GBP": {"symbol": "£", "fx_per_usd": 0.79, "step": 500},
    "JPY": {"symbol": "¥", "fx_per_usd": 152.0, "step": 50000},
    "AUD": {"symbol": "A$", "fx_per_usd": 1.53, "step": 500},
    "CAD": {"symbol": "C$", "fx_per_usd": 1.38, "step": 500},
    "SGD": {"symbol": "S$", "fx_per_usd": 1.35, "step": 500},
    "AED": {"symbol": "AED ", "fx_per_usd": 3.67, "step": 1000},
}

DEFAULT_DOMAIN_PARAMS: dict[str, dict[str, Any]] = {
    "Core Default": {
        "base_setup_cost_usd": 1200.0,
        "per_module_cost_usd": 340.0,
        "per_role_cost_usd": 220.0,
        "per_integration_cost_usd": 400.0,
        "security_compliance_multiplier": 1.08,
        "testing_overhead_pct": 0.15,
        "deployment_buffer_pct": 0.10,
        "multi_branch_multiplier": 1.15,
        "rush_timeline_multiplier": 1.20,
        "notes": "Baseline software estimation profile across web/mobile projects.",
    },
    "Healthcare and Hospitals": {
        "base_setup_cost_usd": 1400.0,
        "per_module_cost_usd": 380.0,
        "per_role_cost_usd": 250.0,
        "per_integration_cost_usd": 480.0,
        "security_compliance_multiplier": 1.22,
        "testing_overhead_pct": 0.18,
        "deployment_buffer_pct": 0.12,
        "multi_branch_multiplier": 1.18,
        "rush_timeline_multiplier": 1.25,
        "notes": "Includes clinical privacy, audit trails, EMR/telehealth security & QA rigor.",
    },
    "Retail and E-commerce": {
        "base_setup_cost_usd": 1150.0,
        "per_module_cost_usd": 320.0,
        "per_role_cost_usd": 210.0,
        "per_integration_cost_usd": 420.0,
        "security_compliance_multiplier": 1.10,
        "testing_overhead_pct": 0.15,
        "deployment_buffer_pct": 0.10,
        "multi_branch_multiplier": 1.15,
        "rush_timeline_multiplier": 1.20,
        "notes": "Covers storefront catalogue, cart/checkout, payment webhooks, and inventory.",
    },
    "Logistics and Supply Chain": {
        "base_setup_cost_usd": 1300.0,
        "per_module_cost_usd": 360.0,
        "per_role_cost_usd": 230.0,
        "per_integration_cost_usd": 450.0,
        "security_compliance_multiplier": 1.10,
        "testing_overhead_pct": 0.16,
        "deployment_buffer_pct": 0.12,
        "multi_branch_multiplier": 1.18,
        "rush_timeline_multiplier": 1.22,
        "notes": "Covers shipment telemetry, dispatch rules, fleet roles, and SLA tracking.",
    },
    "Education, Schools and Colleges": {
        "base_setup_cost_usd": 1100.0,
        "per_module_cost_usd": 310.0,
        "per_role_cost_usd": 200.0,
        "per_integration_cost_usd": 360.0,
        "security_compliance_multiplier": 1.10,
        "testing_overhead_pct": 0.14,
        "deployment_buffer_pct": 0.10,
        "multi_branch_multiplier": 1.15,
        "rush_timeline_multiplier": 1.18,
        "notes": "Covers student/teacher roles, assessments, attendance, and academic records.",
    },
    "Manufacturing and Industrial Operations": {
        "base_setup_cost_usd": 1450.0,
        "per_module_cost_usd": 390.0,
        "per_role_cost_usd": 240.0,
        "per_integration_cost_usd": 520.0,
        "security_compliance_multiplier": 1.14,
        "testing_overhead_pct": 0.18,
        "deployment_buffer_pct": 0.12,
        "multi_branch_multiplier": 1.20,
        "rush_timeline_multiplier": 1.24,
        "notes": "Covers machine telemetry, production scheduling, QC workflows, and ERP links.",
    },
    "Banking and Financial Services": {
        "base_setup_cost_usd": 1600.0,
        "per_module_cost_usd": 420.0,
        "per_role_cost_usd": 280.0,
        "per_integration_cost_usd": 550.0,
        "security_compliance_multiplier": 1.28,
        "testing_overhead_pct": 0.22,
        "deployment_buffer_pct": 0.14,
        "multi_branch_multiplier": 1.18,
        "rush_timeline_multiplier": 1.28,
        "notes": "High compliance overhead for ledger integrity, KYC, dual approval, and PCI/SOC2.",
    },
}


class BudgetFeasibilityEngine:
    """
    Deterministic, configurable domain cost estimation & budget feasibility analyzer.
    Evaluates whether a client's proposed budget and timeline are realistic against
    extracted modules, user roles, integrations, security/compliance, multi-branch scope,
    and deliverables.
    """

    @staticmethod
    def ensure_default_profiles(db: Session) -> None:
        existing = {p.domain for p in db.query(BudgetEstimationProfile).all()}
        added = False
        for dom, cfg in DEFAULT_DOMAIN_PARAMS.items():
            if dom not in existing:
                db.add(BudgetEstimationProfile(domain=dom, **cfg))
                added = True
        if added:
            db.flush()

    @classmethod
    def get_profile_for_domain(cls, db: Session | None, domain: str) -> dict[str, Any]:
        dom_low = (domain or "").lower()
        if db is not None:
            profiles = db.query(BudgetEstimationProfile).all()
            for p in profiles:
                if p.domain.lower() == dom_low:
                    return cls._profile_to_dict(p)
            for p in profiles:
                key_head = p.domain.lower().split()[0]
                if len(key_head) >= 4 and key_head in dom_low:
                    return cls._profile_to_dict(p)
            for p in profiles:
                if p.domain == "Core Default":
                    return cls._profile_to_dict(p)

        for key, cfg in DEFAULT_DOMAIN_PARAMS.items():
            if key != "Core Default" and key.split()[0].lower() in dom_low:
                return {"domain": key, **cfg}
        return {"domain": "Core Default", **DEFAULT_DOMAIN_PARAMS["Core Default"]}

    @staticmethod
    def _profile_to_dict(p: BudgetEstimationProfile) -> dict[str, Any]:
        return {
            "id": p.id,
            "domain": p.domain,
            "base_setup_cost_usd": float(p.base_setup_cost_usd),
            "per_module_cost_usd": float(p.per_module_cost_usd),
            "per_role_cost_usd": float(p.per_role_cost_usd),
            "per_integration_cost_usd": float(p.per_integration_cost_usd),
            "security_compliance_multiplier": float(p.security_compliance_multiplier),
            "testing_overhead_pct": float(p.testing_overhead_pct),
            "deployment_buffer_pct": float(p.deployment_buffer_pct),
            "multi_branch_multiplier": float(p.multi_branch_multiplier),
            "rush_timeline_multiplier": float(p.rush_timeline_multiplier),
            "notes": p.notes or "",
        }

    @staticmethod
    def format_money(amount: float, currency: str) -> str:
        cfg = CURRENCY_CONFIG.get(currency, CURRENCY_CONFIG["USD"])
        sym = cfg["symbol"]
        rounded = int(round(amount))
        if currency == "INR":
            # Indian numbering formatting (e.g. ₹4,00,000)
            s = str(abs(rounded))
            if len(s) > 3:
                last3 = s[-3:]
                rest = s[:-3]
                groups = []
                while len(rest) > 2:
                    groups.insert(0, rest[-2:])
                    rest = rest[:-2]
                if rest:
                    groups.insert(0, rest)
                formatted = ",".join(groups) + "," + last3
            else:
                formatted = s
            return f"{'-' if rounded < 0 else ''}{sym}{formatted}"
        return f"{'-' if rounded < 0 else ''}{sym}{rounded:,}"

    @staticmethod
    def parse_budget_string(budget_text: str) -> tuple[str, float | None, float | None]:
        raw = (budget_text or "").strip()
        if not raw or raw.lower() in {"unspecified", "tbd", "not sure", "pending", "unknown", "none"}:
            return "INR" if "₹" in raw else "USD", None, None

        low = raw.lower()
        currency = "USD"
        if "₹" in raw or "inr" in low or "rs" in low or "lakh" in low or "crore" in low:
            currency = "INR"
        elif "€" in raw or "eur" in low:
            currency = "EUR"
        elif "£" in raw or "gbp" in low:
            currency = "GBP"
        elif "¥" in raw or "jpy" in low:
            currency = "JPY"
        elif "aed" in low:
            currency = "AED"
        elif "sgd" in low or "s$" in low:
            currency = "SGD"
        elif "aud" in low or "a$" in low:
            currency = "AUD"
        elif "cad" in low or "c$" in low:
            currency = "CAD"

        nums: list[float] = []
        # Match numbers with optional unit suffix (k, lakh/lac/L, cr/crore, million/m)
        for m in re.finditer(r"(\d[\d,]*(?:\.\d+)?)\s*(crore|cr|lakh|lac|million|m|k)?\b", low):
            num_str = m.group(1).replace(",", "")
            try:
                val = float(num_str)
            except ValueError:
                continue
            unit = (m.group(2) or "").lower()
            if unit in {"k"}:
                val *= 1_000
            elif unit in {"lakh", "lac"}:
                val *= 100_000
            elif unit in {"crore", "cr"}:
                val *= 10_000_000
            elif unit in {"million", "m"}:
                val *= 1_000_000
            if val > 0:
                nums.append(val)

        if not nums:
            # Handle tier words like "Starter (Lean MVP)" without numeric amount
            fx = CURRENCY_CONFIG.get(currency, CURRENCY_CONFIG["USD"])["fx_per_usd"]
            if "under" in low or "starter" in low or "lean mvp" in low:
                return currency, 1500.0 * fx, 4000.0 * fx
            if "standard" in low or "mid-tier" in low:
                return currency, 5000.0 * fx, 15000.0 * fx
            if "growth" in low:
                return currency, 15000.0 * fx, 45000.0 * fx
            if "enterprise" in low:
                return currency, 50000.0 * fx, 120000.0 * fx
            return currency, None, None

        if len(nums) >= 2 and ("-" in raw or "–" in raw or "to" in low):
            lo, hi = min(nums[0], nums[1]), max(nums[0], nums[1])
            return currency, lo, hi
        if "under" in low or "below" in low or "max" in low:
            return currency, nums[0] * 0.7, nums[0]
        if "+" in raw or "above" in low:
            return currency, nums[0], nums[0] * 1.4
        return currency, nums[0], nums[0]

    @staticmethod
    def _parse_timeline_weeks_with_status(timeline_text: str) -> tuple[float | None, str]:
        """Return (weeks_or_none, status) where status is 'valid' | 'missing' | 'unreadable'."""
        raw = (timeline_text or "").strip()
        low = raw.lower()
        if not low or low in {"unspecified", "flexible", "tbd", "not sure", "pending", "unknown", "none"}:
            return None, "missing"
        m_day = re.search(r"(\d+(?:\.\d+)?)\s*(?:-|to|–)?\s*(\d+(?:\.\d+)?)?\s*days?\b", low)
        if m_day:
            a = float(m_day.group(1)) / 7.0
            b = (float(m_day.group(2)) / 7.0) if m_day.group(2) else a
            weeks = (a + b) / 2.0
            return (weeks, "valid") if 0 < weeks <= 260 else (None, "unreadable")
        m_wk = re.search(r"(\d+(?:\.\d+)?)\s*(?:-|to|–)?\s*(\d+(?:\.\d+)?)?\s*weeks?\b", low)
        if m_wk:
            a = float(m_wk.group(1))
            b = float(m_wk.group(2)) if m_wk.group(2) else a
            weeks = (a + b) / 2.0
            return (weeks, "valid") if 0 < weeks <= 260 else (None, "unreadable")
        m_mo = re.search(r"(\d+(?:\.\d+)?)\s*(?:-|to|–)?\s*(\d+(?:\.\d+)?)?\s*months?\b", low)
        if m_mo:
            a = float(m_mo.group(1)) * 4.3
            b = (float(m_mo.group(2)) * 4.3) if m_mo.group(2) else a
            weeks = (a + b) / 2.0
            return (weeks, "valid") if 0 < weeks <= 260 else (None, "unreadable")
        m_yr = re.search(r"(\d+(?:\.\d+)?)\s*(?:-|to|–)?\s*(\d+(?:\.\d+)?)?\s*years?\b", low)
        if m_yr:
            a = float(m_yr.group(1)) * 52.0
            b = (float(m_yr.group(2)) * 52.0) if m_yr.group(2) else a
            weeks = (a + b) / 2.0
            return (weeks, "valid") if 0 < weeks <= 260 else (None, "unreadable")
        if any(re.search(rf"\b{kw}\b", low) for kw in ("urgent", "asap", "immediately")):
            return 2.0, "valid"
        return None, "unreadable"

    @staticmethod
    def _parse_timeline_weeks(timeline_text: str) -> float | None:
        weeks, _ = BudgetFeasibilityEngine._parse_timeline_weeks_with_status(timeline_text)
        return weeks

    @classmethod
    def assess_project(cls, db: Session | None, project: Project) -> dict[str, Any]:
        latest_req = project.requests[0] if getattr(project, "requests", None) else None
        raw_budget = (latest_req.budget_range if latest_req else "") or ""
        raw_timeline = (latest_req.target_timeline if latest_req else "") or ""
        ctx = dict(getattr(project, "detected_context", None) or {})
        if not raw_budget and ctx.get("budget_range") and str(ctx.get("budget_range")).lower() != "unspecified":
            raw_budget = str(ctx["budget_range"])
        if not raw_timeline and ctx.get("target_timeline") and str(ctx.get("target_timeline")).lower() != "unspecified":
            raw_timeline = str(ctx["target_timeline"])

        # Fallback: inspect client request text for inline currency amounts or timelines if blank
        all_reqs = [r for r in (getattr(project, "requirements", None) or []) if r.status != "rejected"]
        if not raw_timeline and latest_req:
            m_tl_inline = re.search(
                r"\b(?:first\s+(?:version|release)|mvp|ready|launch|within|in)\s+"
                r"(\d+(?:\s*(?:-|to|–)\s*\d+)?\s*(?:days?|weeks?|months?))\b|\b(\d+\s*(?:days?|weeks?|months?))\b",
                latest_req.raw_text,
                flags=re.IGNORECASE,
            )
            if m_tl_inline:
                raw_timeline = (m_tl_inline.group(1) or m_tl_inline.group(2) or "").strip()

        if not raw_budget and latest_req:
            m_inline = re.search(
                r"((?:₹|\$|€|£|¥)\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:k|lakh|crore|million|m))?|\d[\d,]*(?:\.\d+)?\s*(?:lakh|crore|usd|inr|eur|gbp|jpy))",
                latest_req.raw_text,
                flags=re.IGNORECASE,
            )
            if m_inline:
                raw_budget = m_inline.group(1)
            elif re.search(r"\b(?:limited|tight|small|low)\s+(?:initial\s+)?budget\b", latest_req.raw_text, flags=re.IGNORECASE):
                m_lim = re.search(r"\b((?:limited|tight|small|low)\s+(?:initial\s+)?budget)\b", latest_req.raw_text, flags=re.IGNORECASE)
                if m_lim:
                    raw_budget = m_lim.group(1).strip().capitalize()

        currency, client_min, client_max = cls.parse_budget_string(raw_budget)
        cfg = CURRENCY_CONFIG.get(currency, CURRENCY_CONFIG["USD"])
        fx = float(cfg["fx_per_usd"])
        round_step = int(cfg["step"])

        profile = cls.get_profile_for_domain(db, project.domain)
        project_type = str(ctx.get("project_type") or "")
        is_design_asset = bool(re.search(r"logo|poster|brand identity|graphic", project_type, re.I)) and not any(
            k in (latest_req.raw_text.lower() if latest_req else "") for k in ("portal", "payment", "database", "inventory", "api")
        )

        # Count real scope drivers from extracted requirements & deliverables
        active_reqs = [
            r
            for r in all_reqs
            if r.status not in {"missing", "suggested"} or r.requirement_type == "functional"
        ]
        functional_modules = [r for r in active_reqs if r.category == "functional"]
        integrations = [
            r
            for r in all_reqs
            if r.category == "integration"
            or any(k in f"{r.title} {r.description}".lower() for k in ("payment", "stripe", "razorpay", "emr", "ehr", "api", "webhook", "sms", "whatsapp", "erp"))
        ]
        security_reqs = [
            r
            for r in all_reqs
            if r.category == "security_compliance"
            or any(k in f"{r.title} {r.description}".lower() for k in ("hipaa", "gdpr", "pci", "encryption", "audit", "privacy", "security"))
        ]
        deliverables = [d for d in (getattr(project, "deliverables", None) or []) if d.approval_status != "rejected"]

        roles = set(ctx.get("explicit_personas") or []) | set(ctx.get("detected_personas") or [])
        for r in all_reqs:
            if r.stakeholder_role:
                roles.add(r.stakeholder_role)
        role_count = max(1, len(roles) if roles else (2 if len(all_reqs) >= 3 else 1))
        unique_module_areas = {
            (getattr(r, "module_area", "") or r.title[:32]).strip().lower()
            for r in functional_modules
        }
        effective_func_modules = max(len(unique_module_areas), min(len(functional_modules), 6)) if functional_modules else 0
        module_count = max(effective_func_modules, min(len(all_reqs), 4)) if all_reqs else 0
        integration_count = len(integrations)
        combined_text = " ".join(
            [latest_req.raw_text if latest_req else ""] + [f"{r.title} {r.description}" for r in all_reqs]
        ).lower()
        multi_branch = any(
            k in combined_text
            for k in ("multi-branch", "multiple branch", "multi branch", "multiple clinic", "multiple store", "multi-tenant", "multi warehouse", "franchise")
        )
        timeline_weeks, timeline_state = cls._parse_timeline_weeks_with_status(raw_timeline)
        estimated_weeks = max(
            2,
            math.ceil(1.5 + module_count * 0.75 + integration_count * 0.8 + role_count * 0.35),
        )
        is_rush_timeline = timeline_weeks is not None and timeline_weeks < max(2.0, estimated_weeks * 0.72)

        if not all_reqs:
            return {
                "client_budget_display": raw_budget or "Not provided",
                "currency": currency,
                "estimated_min": None,
                "estimated_max": None,
                "estimated_range_display": "Pending scope analysis",
                "feasibility_status": "Insufficient Information",
                "difference_summary": "Submit and analyze project requirements first before estimating budget feasibility.",
                "cost_drivers": ["Project modules, roles, and integrations have not been extracted yet."],
                "high_cost_items": [],
                "cost_reduction_suggestions": ["Complete Step 2 (Add Client Request) and specify your budget range."],
                "timeline_budget_joint_assessment": "insufficient_data",
                "timeline_budget_explanation": "Both project scope requirements and budget details are needed to evaluate timeline feasibility.",
                "assumptions": ["No requirements analyzed yet."],
                "disclaimer": "Indicative planning estimate only — not a market quotation or financially verified bid.",
                "parameters_used": profile,
            }

        # Cost synthesis in USD equivalent
        base_usd = float(profile["base_setup_cost_usd"])
        module_cost = module_count * float(profile["per_module_cost_usd"])
        role_cost = role_count * float(profile["per_role_cost_usd"])
        integration_cost = integration_count * float(profile["per_integration_cost_usd"])
        subtotal = base_usd + module_cost + role_cost + integration_cost

        if security_reqs or ctx.get("compliance_signals"):
            subtotal *= float(profile["security_compliance_multiplier"])
        if multi_branch:
            subtotal *= float(profile["multi_branch_multiplier"])
        if is_rush_timeline:
            subtotal *= float(profile["rush_timeline_multiplier"])

        overhead_factor = 1.0 + float(profile["testing_overhead_pct"]) + float(profile["deployment_buffer_pct"])
        total_usd = subtotal * overhead_factor
        if is_design_asset:
            total_usd *= 0.25

        raw_min = total_usd * 0.88 * fx
        raw_max = total_usd * 1.12 * fx
        est_min = max(round_step, round(raw_min / round_step) * round_step)
        est_max = max(est_min + round_step, round(raw_max / round_step) * round_step)
        est_range_display = f"{cls.format_money(est_min, currency)}–{cls.format_money(est_max, currency)}"

        cost_drivers: list[str] = [
            f"{module_count} functional workflow module(s) & {max(len(deliverables), 1)} planned deliverable(s)",
            f"{role_count} distinct user role(s) & access boundary controls",
        ]
        if integration_count > 0:
            cost_drivers.append(f"{integration_count} external/payment/notification integration(s)")
        if security_reqs or ctx.get("compliance_signals"):
            cost_drivers.append("Security, encryption, audit logging, and domain compliance controls")
        if multi_branch:
            cost_drivers.append("Multi-branch / multi-location data partitioning and reporting")
        if is_rush_timeline:
            cost_drivers.append(f"Compressed delivery timeline (~{int(timeline_weeks)} weeks vs ~{estimated_weeks} recommended weeks)")

        high_cost_items: list[str] = []
        for r in (integrations + security_reqs + functional_modules)[:5]:
            label = f"{r.code}: {r.title}" if getattr(r, "code", None) else r.title
            if label not in high_cost_items:
                high_cost_items.append(label)

        cost_reduction_suggestions = [
            "Prioritize core Phase 1 workflows and launch with essential roles only.",
            "Defer secondary analytics dashboards, complex reporting exports, and automated multi-channel alerts to Phase 2.",
        ]
        if multi_branch:
            cost_reduction_suggestions.append("Pilot with a single branch first before adding multi-branch management.")
        if integration_count >= 2:
            cost_reduction_suggestions.append("Start with manual CSV/workflow handoffs before building real-time two-way third-party API sync.")

        assumptions = [
            f"Uses configurable domain profile '{profile['domain']}' (Base + Module + Role + Integration + QA/Deployment overheads).",
            f"Includes {int(float(profile['testing_overhead_pct']) * 100)}% QA testing & {int(float(profile['deployment_buffer_pct']) * 100)}% deployment/hosting setup overhead.",
            f"Indicative FX normalization applied when converting base effort model to {currency}.",
        ]
        disclaimer = (
            "Indicative scoping estimate calculated from configurable domain cost parameters — "
            "not a guaranteed quote or financially verified vendor bid."
        )

        if client_min is None or client_max is None:
            if is_rush_timeline and timeline_weeks is not None:
                tl_display = raw_timeline or f"~{round(timeline_weeks, 1)} weeks"
                joint_status = "not_jointly_achievable"
                joint_expl = (
                    f"Timeline conflict: stated target ({tl_display} ≈ {round(timeline_weeks, 1)} weeks) is not achievable "
                    f"for the estimated ~{estimated_weeks}-week full scope ({est_range_display}) without reducing Release 1 "
                    f"features or expanding team capacity. Enter a numeric budget in your local currency (e.g., INR, USD, EUR) to complete budget assessment."
                )
            else:
                joint_status = "insufficient_data"
                joint_expl = (
                    f"Estimated build time is ~{estimated_weeks} weeks"
                    + (f" vs stated timeline ({raw_timeline}). " if raw_timeline else ". ")
                    + "Provide a numeric budget in your local currency to confirm joint timeline-budget feasibility."
                )
            return {
                "client_budget_display": raw_budget or "Not provided",
                "currency": currency,
                "estimated_min": est_min,
                "estimated_max": est_max,
                "estimated_range_display": est_range_display,
                "feasibility_status": "Insufficient Information",
                "difference_summary": (
                    f"Estimated scope range is {est_range_display}, but no numeric client budget has been entered yet"
                    + (f" (stated budget note: '{raw_budget}')." if raw_budget else ".")
                ),
                "cost_drivers": cost_drivers,
                "high_cost_items": high_cost_items,
                "cost_reduction_suggestions": [
                    "Enter a numeric client budget in your local currency (e.g., INR, USD, EUR, GBP) in Step 2 or Clarify Questions to validate affordability.",
                    *cost_reduction_suggestions[:2],
                ],
                "timeline_budget_joint_assessment": joint_status,
                "timeline_budget_explanation": joint_expl,
                "assumptions": assumptions,
                "disclaimer": disclaimer,
                "parameters_used": profile,
            }

        has_explicit_budget_numbers = bool(re.search(r"\d", raw_budget))
        is_budget_range = client_max > client_min
        budget_range_display = (
            f"{cls.format_money(client_min, currency)}–{cls.format_money(client_max, currency)}"
            if is_budget_range
            else cls.format_money(client_min, currency)
        )
        client_budget_display = (
            f"{raw_budget} ({budget_range_display})"
            if (raw_budget and not has_explicit_budget_numbers and is_budget_range)
            else (raw_budget or budget_range_display)
        )

        client_mid = (client_min + client_max) / 2.0
        ratio = client_mid / max(1.0, est_min)
        if ratio >= 0.95:
            status_label = "Realistic"
            headroom = max(0.0, client_max - est_min if is_budget_range else client_mid - est_min)
            if is_budget_range:
                diff_summary = (
                    f"Proposed budget range ({budget_range_display}) aligns with estimated scope range {est_range_display}."
                )
            else:
                diff_summary = (
                    f"Proposed budget ({budget_range_display}) aligns with estimated range {est_range_display}"
                    + (f" (+{cls.format_money(headroom, currency)} buffer over minimum estimate)." if headroom > round_step else ".")
                )
        elif ratio >= 0.72:
            status_label = "Tight"
            shortfall = est_min - (client_max if is_budget_range else client_mid)
            if is_budget_range:
                diff_summary = (
                    f"Proposed budget range ({budget_range_display}) is tight against estimated range ({est_range_display}); achievable with strict MVP prioritization."
                )
            else:
                diff_summary = (
                    f"{cls.format_money(max(0.0, shortfall), currency)} below lower estimated bound ({est_range_display}); achievable with strict MVP prioritization."
                )
        elif ratio >= 0.45:
            status_label = "Underestimated"
            if is_budget_range:
                diff_summary = (
                    f"Proposed budget range ({budget_range_display}) sits below the estimated scope range ({est_range_display})."
                )
            else:
                shortfall = est_min - client_mid
                diff_summary = (
                    f"Shortfall of ~{cls.format_money(shortfall, currency)} to ~{cls.format_money(est_max - client_mid, currency)} below estimated range ({est_range_display})."
                )
        else:
            status_label = "Unrealistic"
            if is_budget_range:
                diff_summary = (
                    f"Proposed budget range ({budget_range_display}) is critically below the estimated scope range ({est_range_display})."
                )
            else:
                shortfall = est_min - client_mid
                diff_summary = (
                    f"Critically underfunded by ~{cls.format_money(shortfall, currency)}+ vs estimated {est_range_display} (covers under {int(ratio * 100)}% of minimum scope cost)."
                )

        if timeline_state == "unreadable":
            joint_status = "insufficient_data"
            joint_expl = (
                f"Insufficient Information: Target timeline '{raw_timeline}' could not be read as a valid duration. "
                f"Provide a clear unit (e.g., '8 weeks', '3 months', or '45 days') to check schedule feasibility against the ~{estimated_weeks}-week estimate."
            )
            if status_label == "Realistic":
                assumptions.append(
                    f"Target timeline '{raw_timeline}' had no readable time unit; schedule feasibility marked Insufficient Information."
                )
        elif timeline_state == "missing":
            joint_status = "insufficient_data"
            joint_expl = (
                f"Insufficient Information: No target timeline specified yet. "
                f"Estimated scope requires ~{estimated_weeks} weeks; enter a target duration (e.g., '{estimated_weeks} weeks') to verify joint schedule feasibility."
            )
        elif status_label in {"Underestimated", "Unrealistic"} and is_rush_timeline:
            joint_status = "not_jointly_achievable"
            joint_expl = (
                f"Both the target timeline ({raw_timeline or '~' + str(int(timeline_weeks or 2)) + ' wks'}) and budget "
                f"({client_budget_display}) conflict with a ~{estimated_weeks}-week / {est_range_display} scope. Reduce Release 1 features or expand budget/timeline."
            )
        elif status_label in {"Underestimated", "Unrealistic"}:
            joint_status = "not_jointly_achievable"
            joint_expl = (
                f"Full requested scope requires ~{estimated_weeks} weeks and {est_range_display}; delivery within {client_budget_display} requires cutting Phase 1 features."
            )
        elif status_label == "Tight" or is_rush_timeline:
            joint_status = "tight_tradeoff"
            joint_expl = (
                f"Schedule ({raw_timeline or str(estimated_weeks) + ' wks est.'}) and budget ({client_budget_display}) require strict change control on add-ons."
            )
        else:
            joint_status = "achievable"
            joint_expl = (
                f"Proposed budget ({client_budget_display}) and timeline ({raw_timeline or str(estimated_weeks) + ' wks est.'}) are jointly feasible for the confirmed scope."
            )

        return {
            "client_budget_display": client_budget_display,
            "currency": currency,
            "estimated_min": est_min,
            "estimated_max": est_max,
            "estimated_range_display": est_range_display,
            "feasibility_status": status_label,
            "difference_summary": diff_summary,
            "cost_drivers": cost_drivers,
            "high_cost_items": high_cost_items,
            "cost_reduction_suggestions": cost_reduction_suggestions,
            "timeline_budget_joint_assessment": joint_status,
            "timeline_budget_explanation": joint_expl,
            "assumptions": assumptions,
            "disclaimer": disclaimer,
            "parameters_used": profile,
        }
