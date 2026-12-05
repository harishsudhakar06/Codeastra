import re
from dataclasses import dataclass, field

from app.services.nlp.domain_profiles import (
    DEFAULT_DOMAIN_PROFILE,
    DOMAIN_PROFILES,
    DomainProfile,
)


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


@dataclass
class GeneratedQuestion:
    question_text: str
    category: str
    priority: str
    reason: str
    options: list[str] = field(default_factory=list)
    linked_temp_id: str | None = None


@dataclass
class RuleAnalysisResult:
    domain_profile: DomainProfile
    detected_context: dict
    requirements: list[ExtractedRequirement]
    questions: list[GeneratedQuestion]
    rules_triggered: list[str]
    missing_dimensions: list[str]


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
}

CONFLICT_RULES = [
    {
        "name": "auth_vs_anonymous_conflict",
        "group_a": ("no login", "no authentication", "anonymous only", "without login", "no accounts"),
        "group_b": ("role-based", "rbac", "admin dashboard", "user roles", "sso", "multi-tenant", "permissions"),
        "question": "Your request mentions both no login/anonymous access and role-based or admin permissions. Which access model should apply?",
        "options": [
            "Public read-only access with authenticated accounts for admin/team actions",
            "Full authentication with Role-Based Access Control (RBAC) for all users",
            "Anonymous access only (remove admin/role-based requirements)",
        ],
        "reason": "Role-based permissions and admin dashboards require authenticated user identities.",
    },
    {
        "name": "offline_vs_realtime_conflict",
        "group_a": ("offline only", "offline-only", "no internet", "air-gapped", "no server"),
        "group_b": ("real-time", "realtime", "live sync", "webhook", "cloud sync", "push notification"),
        "question": "You requested both offline-only operation and real-time cloud/webhook synchronization. How should connectivity work?",
        "options": [
            "Offline-first with queued background sync when online",
            "Cloud-connected real-time web app (drop offline-only constraint)",
            "Strict air-gapped local deployment (remove real-time cloud sync)",
        ],
        "reason": "True offline-only / no-server constraints conflict with continuous real-time synchronization.",
    },
    {
        "name": "scope_vs_timeline_budget_conflict",
        "group_a": ("1 week", "one week", "2 weeks", "two weeks", "zero budget", "very low budget", "under $2k", "under $5k"),
        "group_b": ("ios and android", "native mobile", "erp", "hipaa", "custom ai model", "multi-region", "sap"),
        "question": "There is a tension between the aggressive timeline/budget constraint and enterprise/multi-platform scope. How should we prioritize?",
        "options": [
            "Phase 1 responsive web MVP first, defer native mobile & ERP to Phase 2",
            "Expand timeline/budget to support full multi-platform and compliance scope",
            "Reduce feature set to core workflow only for initial deadline",
        ],
        "reason": "Native mobile apps, ERP integrations, or formal compliance certifications typically exceed minimal timelines/budgets.",
    },
    {
        "name": "web_only_vs_mobile_app_conflict",
        "group_a": ("web-only", "web only", "browser only", "no mobile app"),
        "group_b": ("ios app", "android app", "native mobile", "app store", "play store"),
        "question": "The request references both a web-only constraint and native iOS/Android mobile app delivery. Which platforms are in scope for Release 1?",
        "options": [
            "Responsive web application only (mobile browser compatible)",
            "Web application + native iOS & Android apps",
            "Web MVP first, native mobile apps in Phase 2",
        ],
        "reason": "Platform delivery scope directly affects architecture, testing, and release timelines.",
    },
    {
        "name": "compliance_vs_security_skip_conflict",
        "group_a": ("hipaa", "pci", "gdpr", "soc 2", "soc2", "patient data", "credit card"),
        "group_b": ("skip encryption", "no encryption", "public bucket", "store plaintext", "no audit"),
        "question": "Regulated data/compliance frameworks conflict with skipping encryption or audit controls. Confirm your compliance posture:",
        "options": [
            "Enforce full encryption at rest/in transit and audit logging for compliance",
            "Exclude regulated PII/PHI/payment data from this system",
        ],
        "reason": "HIPAA, PCI-DSS, and GDPR strictly mandate encryption and access controls.",
    },
]


class RuleEngine:
    """Deterministic domain identification, requirement extraction, gap/ambiguity/conflict detection."""

    def analyze(
        self,
        raw_text: str,
        explicit_domain: str = "Auto-detect",
        stakeholder_notes: str = "",
        target_timeline: str = "",
        budget_range: str = "",
    ) -> RuleAnalysisResult:
        combined_text = "\n".join(
            part for part in [raw_text.strip(), stakeholder_notes.strip(), target_timeline.strip(), budget_range.strip()] if part
        )
        lowered = combined_text.lower()

        domain_profile, domain_confidence, matched_keywords = self._identify_domain(
            lowered, explicit_domain
        )
        detected_context = self._extract_context(
            lowered, domain_profile, domain_confidence, matched_keywords, target_timeline, budget_range
        )

        clauses = self._split_clauses(raw_text)
        if stakeholder_notes.strip():
            clauses.extend(self._split_clauses(stakeholder_notes))

        requirements: list[ExtractedRequirement] = []
        questions: list[GeneratedQuestion] = []
        rules_triggered: list[str] = []

        # 1. Extract and classify client clauses
        for idx, clause in enumerate(clauses, start=1):
            temp_id = f"tmp-{idx}"
            category = self._classify_category(clause)
            priority = self._infer_priority(clause)
            ambiguous_hits = self._find_ambiguous_terms(clause)

            if ambiguous_hits:
                rules_triggered.append(f"ambiguity_detected:{','.join(ambiguous_hits)}")
                reasons = [f"'{term}': {AMBIGUOUS_TERMS[term]}" for term in ambiguous_hits]
                requirements.append(
                    ExtractedRequirement(
                        temp_id=temp_id,
                        title=self._make_title(clause),
                        description=clause,
                        category=category,
                        priority=priority,
                        status="ambiguous",
                        source="client_explicit",
                        rationale=" ".join(reasons),
                        confidence=0.62,
                    )
                )
                questions.append(
                    GeneratedQuestion(
                        question_text=f"Regarding \"{self._make_title(clause)}\": can you define measurable criteria for {', '.join(ambiguous_hits)}?",
                        category=self._map_question_category(category),
                        priority="high" if priority in {"critical", "high"} else "medium",
                        reason=" ".join(reasons),
                        options=self._options_for_ambiguity(ambiguous_hits[0], category),
                        linked_temp_id=temp_id,
                    )
                )
            else:
                requirements.append(
                    ExtractedRequirement(
                        temp_id=temp_id,
                        title=self._make_title(clause),
                        description=clause,
                        category=category,
                        priority=priority,
                        status="confirmed",
                        source="client_explicit",
                        rationale="Explicitly stated in client request with actionable scope.",
                        confidence=0.9,
                    )
                )

        # 2. Detect conflicts across combined text & clauses
        for conflict in CONFLICT_RULES:
            hit_a = next((kw for kw in conflict["group_a"] if kw in lowered), None)
            hit_b = next((kw for kw in conflict["group_b"] if kw in lowered), None)
            if hit_a and hit_b:
                rules_triggered.append(f"conflict:{conflict['name']}")
                req_a = self._find_matching_req(requirements, hit_a)
                req_b = self._find_matching_req(requirements, hit_b)
                if req_a:
                    req_a.status = "conflicting"
                    req_a.rationale = f"Conflicts with '{hit_b}': {conflict['reason']}"
                    req_a.confidence = 0.45
                if req_b and req_b is not req_a:
                    req_b.status = "conflicting"
                    req_b.rationale = f"Conflicts with '{hit_a}': {conflict['reason']}"
                    req_b.confidence = 0.45
                    if req_a:
                        req_a.conflict_temp_id = req_b.temp_id
                        req_b.conflict_temp_id = req_a.temp_id

                if not req_a and not req_b:
                    c_id = f"tmp-conflict-{len(requirements) + 1}"
                    requirements.append(
                        ExtractedRequirement(
                            temp_id=c_id,
                            title=f"Scope Conflict: '{hit_a}' vs '{hit_b}'",
                            description=f"Request contains conflicting signals: '{hit_a}' alongside '{hit_b}'.",
                            category="constraint",
                            priority="critical",
                            status="conflicting",
                            source="client_explicit",
                            rationale=conflict["reason"],
                            confidence=0.4,
                        )
                    )
                    linked_id = c_id
                else:
                    linked_id = (req_a or req_b).temp_id

                questions.append(
                    GeneratedQuestion(
                        question_text=conflict["question"],
                        category="conflict_resolution",
                        priority="critical",
                        reason=conflict["reason"],
                        options=list(conflict["options"]),
                        linked_temp_id=linked_id,
                    )
                )

        # 3. Missing-information detection
        missing_dimensions = self._detect_missing_dimensions(
            lowered, domain_profile, target_timeline, budget_range
        )
        for dim in missing_dimensions:
            rules_triggered.append(f"missing_dimension:{dim}")
            m_req, m_q = self._build_missing_item(dim, domain_profile, len(requirements) + 1)
            requirements.append(m_req)
            questions.append(m_q)

        # 4. System-suggested domain best practices (strictly status='suggested')
        for idx, suggestion in enumerate(domain_profile.suggested_defaults, start=1):
            # Only suggest if not already explicitly covered
            if not any(
                suggestion["title"].lower().split()[0] in req.description.lower()
                and suggestion["title"].lower().split()[-1] in req.description.lower()
                for req in requirements
            ):
                requirements.append(
                    ExtractedRequirement(
                        temp_id=f"tmp-sug-{idx}",
                        title=suggestion["title"],
                        description=suggestion["description"],
                        category=suggestion["category"],
                        priority=suggestion["priority"],
                        status="suggested",
                        source="system_suggested",
                        rationale=suggestion["rationale"],
                        confidence=0.72,
                    )
                )

        return RuleAnalysisResult(
            domain_profile=domain_profile,
            detected_context=detected_context,
            requirements=requirements,
            questions=questions,
            rules_triggered=rules_triggered,
            missing_dimensions=missing_dimensions,
        )

    def _identify_domain(
        self, lowered_text: str, explicit_domain: str
    ) -> tuple[DomainProfile, float, list[str]]:
        if explicit_domain and explicit_domain != "Auto-detect":
            for profile in DOMAIN_PROFILES:
                if profile.name.lower() == explicit_domain.lower():
                    hits = [kw for kw in profile.keywords if kw in lowered_text]
                    return profile, 0.95, hits

        best_profile = DEFAULT_DOMAIN_PROFILE
        best_hits: list[str] = []
        for profile in DOMAIN_PROFILES:
            hits = [kw for kw in profile.keywords if kw in lowered_text]
            if len(hits) > len(best_hits):
                best_hits = hits
                best_profile = profile

        confidence = min(0.95, 0.55 + 0.1 * len(best_hits)) if best_hits else 0.5
        return best_profile, round(confidence, 2), best_hits

    def _extract_context(
        self,
        lowered: str,
        profile: DomainProfile,
        confidence: float,
        matched_keywords: list[str],
        target_timeline: str,
        budget_range: str,
    ) -> dict:
        personas = [
            p
            for p in (
                "admin",
                "client",
                "customer",
                "patient",
                "doctor",
                "clinician",
                "vendor",
                "manager",
                "analyst",
                "student",
                "teacher",
                "operator",
                "team",
            )
            if p in lowered
        ]
        platforms = [
            p
            for p in ("web", "ios", "android", "mobile", "desktop", "api", "slack", "whatsapp")
            if p in lowered
        ]
        compliance_signals = [
            fw for fw in profile.compliance_frameworks if fw.lower().split("/")[0] in lowered
        ]

        return {
            "domain": profile.name,
            "domain_confidence": confidence,
            "matched_keywords": matched_keywords,
            "detected_personas": personas or ["Unspecified end-users"],
            "target_platforms": platforms or ["Web (assumed unless clarified)"],
            "compliance_signals": compliance_signals,
            "recommended_frameworks": list(profile.compliance_frameworks),
            "target_timeline": target_timeline or "Unspecified",
            "budget_range": budget_range or "Unspecified",
        }

    @staticmethod
    def _split_clauses(text: str) -> list[str]:
        lines = [line.strip(" \t•-*") for line in text.splitlines() if line.strip()]
        clauses: list[str] = []
        for line in lines:
            # Remove numbered list prefixes like "1. " or "2) "
            cleaned_line = re.sub(r"^\d+[\.\)]\s+", "", line).strip()
            parts = re.split(r"(?<=[.!?])\s+|;\s+", cleaned_line)
            for part in parts:
                p = part.strip()
                if len(p) >= 10:
                    clauses.append(p)
        return clauses[:25]

    @staticmethod
    def _classify_category(clause: str) -> str:
        c = clause.lower()
        if any(k in c for k in ("hipaa", "gdpr", "pci", "soc", "encrypt", "auth", "login", "sso", "mfa", "rbac", "password", "permission", "security", "audit")):
            return "security_compliance"
        if any(k in c for k in ("integrat", "webhook", "api", "stripe", "salesforce", "hubspot", "slack", "erp", "oauth", "sync", "import", "export")):
            return "integration"
        if any(k in c for k in ("budget", "cost", "deadline", "week", "month", "timeline", "only", "must not", "cannot", "constraint")):
            return "constraint"
        if any(k in c for k in ("admin", "client", "patient", "doctor", "vendor", "manager", "user role", "persona", "staff")):
            return "user_role"
        if any(k in c for k in ("latency", "uptime", "sla", "scalable", "fast", "performance", "concurrent", "backup", "responsive", "accessibility", "wcag")):
            return "non_functional"
        return "functional"

    @staticmethod
    def _infer_priority(clause: str) -> str:
        c = clause.lower()
        if any(k in c for k in ("must", "critical", "required", "hipaa", "pci", "payment", "auth", "security", "launch blocker")):
            return "critical"
        if any(k in c for k in ("should", "important", "dashboard", "workflow", "integration", "report")):
            return "high"
        if any(k in c for k in ("nice to have", "optional", "future", "phase 2", "later")):
            return "low"
        return "medium"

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
            "constraint": "timeline",
            "user_role": "users",
            "non_functional": "performance",
        }
        return mapping.get(req_category, "scope")

    @staticmethod
    def _options_for_ambiguity(term: str, category: str) -> list[str]:
        if term in {"fast", "scalable"}:
            return [
                "Standard SaaS (< 500ms API p95, up to 1,000 concurrent users)",
                "High-throughput (< 200ms API p95, 10,000+ concurrent users)",
                "Internal team scale (< 100 concurrent users, standard SLA)",
            ]
        if term in {"soon", "asap", "tbd"}:
            return [
                "4–6 weeks (MVP release)",
                "8–12 weeks (Full Release 1)",
                "Flexible / phased delivery",
            ]
        if term in {"secure"} or category == "security_compliance":
            return [
                "Email/password + RBAC + TLS/AES-256 encryption",
                "SSO (SAML/OIDC) + MFA + full audit trail",
                "Basic authentication for MVP, enterprise security in Phase 2",
            ]
        return [
            "Define strict MVP acceptance criteria now",
            "Keep minimal baseline for Phase 1 and revisit in Phase 2",
            "Provide custom specification in notes",
        ]

    @staticmethod
    def _find_matching_req(requirements: list[ExtractedRequirement], keyword: str) -> ExtractedRequirement | None:
        for req in requirements:
            if keyword in req.description.lower():
                return req
        return None

    def _detect_missing_dimensions(
        self,
        lowered: str,
        profile: DomainProfile,
        target_timeline: str,
        budget_range: str,
    ) -> list[str]:
        checks = {
            "auth_roles": ("login", "auth", "sso", "rbac", "role", "permission", "account", "admin", "anonymous"),
            "timeline_budget": ("week", "month", "quarter", "deadline", "budget", "$", "usd", "eur", "inr", "q1", "q2", "q3", "q4"),
            "integrations": ("api", "webhook", "stripe", "slack", "erp", "crm", "email", "smtp", "oauth", "google", "sso", "no integration", "standalone"),
            "compliance": ("gdpr", "hipaa", "pci", "soc", "iso", "privacy", "compliance", "encrypt", "audit"),
            "deployment": ("aws", "gcp", "azure", "docker", "cloud", "on-prem", "vercel", "self-host", "kubernetes"),
            "scale": ("users", "concurrent", "traffic", "requests", "records", "tenants", "volume"),
            "reconciliation": ("reconcil", "ledger", "refund", "dispute", "payout"),
            "fulfillment": ("shipping", "inventory", "fulfillment", "return", "warehouse"),
            "human_in_loop": ("review", "approval", "override", "human", "confirm", "confidence"),
            "data_sources": ("csv", "pdf", "database", "postgres", "s3", "warehouse", "upload", "feed"),
            "tenancy": ("tenant", "workspace", "organization", "single-tenant", "multi-tenant"),
        }

        missing: list[str] = []
        for dim in profile.required_dimensions:
            if dim == "timeline_budget" and (target_timeline.strip() or budget_range.strip()):
                continue
            keywords = checks.get(dim, ())
            if keywords and not any(kw in lowered for kw in keywords):
                missing.append(dim)
        return missing

    @staticmethod
    def _build_missing_item(
        dimension: str, profile: DomainProfile, index: int
    ) -> tuple[ExtractedRequirement, GeneratedQuestion]:
        templates = {
            "auth_roles": (
                "Missing Specification: User Roles & Authentication Model",
                "The request does not define how users authenticate or which distinct permission roles exist.",
                "security_compliance",
                "critical",
                "Who are the distinct user roles, and how should authentication work?",
                "users",
                [
                    "Email/password with Role-Based Access Control (Client + Admin/Team)",
                    "Enterprise SSO (SAML / Google OAuth) + MFA",
                    "Public portal + authenticated workspace owners",
                ],
            ),
            "timeline_budget": (
                "Missing Specification: Target Delivery Timeline & Budget Guardrails",
                "No delivery deadline, milestone window, or budget constraint was provided.",
                "constraint",
                "high",
                "What is the target launch timeline and budget bracket for Release 1?",
                "timeline",
                [
                    "4–6 weeks MVP (lean scope)",
                    "8–12 weeks production launch",
                    "Phased quarterly roadmap",
                ],
            ),
            "integrations": (
                "Missing Specification: Third-Party System Integrations",
                "External APIs, identity providers, billing gateways, or data exports are not specified.",
                "integration",
                "high",
                "Which external systems or APIs must this platform integrate with in Release 1?",
                "integration",
                [
                    "Standalone system (email notifications & PDF/CSV export only)",
                    "Payment gateway (Stripe) + Transactional email",
                    "CRM / ERP / Webhook integrations required",
                ],
            ),
            "compliance": (
                f"Missing Specification: Data Privacy & Compliance ({', '.join(profile.compliance_frameworks[:2])})",
                f"For {profile.name}, regulatory obligations and data retention rules are currently unstated.",
                "security_compliance",
                "critical",
                f"Which compliance or data-protection standards apply ({', '.join(profile.compliance_frameworks[:3])})?",
                "security",
                [
                    f"Full {profile.compliance_frameworks[0]} compliance & audit logging required",
                    "Standard GDPR privacy + encryption at rest/in transit",
                    "Internal non-sensitive data only (standard OWASP controls)",
                ],
            ),
            "deployment": (
                "Missing Specification: Hosting & Deployment Environment",
                "Cloud provider, containerization, or on-premise hosting constraints have not been specified.",
                "non_functional",
                "medium",
                "Where will the application be hosted and operated?",
                "infrastructure",
                [
                    "Managed Cloud (AWS / GCP / Render / Railway via Docker)",
                    "Client-managed VPC or on-premise Docker cluster",
                    "No preference — recommend standard containerized deployment",
                ],
            ),
            "scale": (
                "Missing Specification: Expected User Volume & Performance SLA",
                "Expected active users, concurrent load, and response-time targets are missing.",
                "non_functional",
                "medium",
                "What initial user scale and uptime targets should the architecture support?",
                "performance",
                [
                    "Early stage (< 500 daily users, 99.5% uptime)",
                    "Growth SaaS (500–10,000 daily users, 99.9% uptime)",
                    "Enterprise scale (10,000+ daily users, multi-AZ HA)",
                ],
            ),
            "reconciliation": (
                "Missing Specification: Refunds, Disputes & Financial Reconciliation",
                "Payment exception flows (chargebacks, partial refunds, ledger exports) are unstated.",
                "functional",
                "high",
                "How should refunds, failed payouts, and financial reconciliation be handled?",
                "scope",
                [
                    "Automated gateway refunds + CSV reconciliation export",
                    "Manual finance-team approval workflow before refunds",
                    "Read-only payment tracking in Phase 1",
                ],
            ),
            "fulfillment": (
                "Missing Specification: Shipping, Inventory & Returns Workflow",
                "Order fulfillment carriers, stock sync, and return approvals are not described.",
                "functional",
                "high",
                "How are inventory updates, shipping labels, and customer returns managed?",
                "scope",
                [
                    "Built-in inventory counter + manual tracking entry",
                    "Third-party carrier / 3PL API integration",
                    "Digital-only fulfillment (no physical shipping)",
                ],
            ),
            "human_in_loop": (
                "Missing Specification: Human Review & Approval Thresholds",
                "It is unclear where automated AI outputs require explicit human sign-off.",
                "non_functional",
                "high",
                "Where must human reviewers approve or override AI-generated outputs?",
                "scope",
                [
                    "All AI outputs require explicit user confirmation before finalizing",
                    "Auto-accept high-confidence items, flag low-confidence for review",
                    "Advisory suggestions only (never auto-committed)",
                ],
            ),
            "data_sources": (
                "Missing Specification: Input Data Formats & Ingestion Sources",
                "Supported file formats, database connectors, and refresh cadence are unstated.",
                "integration",
                "high",
                "What data sources and file formats must the platform ingest?",
                "integration",
                [
                    "Manual form input + CSV / PDF uploads",
                    "Scheduled sync from PostgreSQL / data warehouse",
                    "Real-time REST / webhook ingestion",
                ],
            ),
            "tenancy": (
                "Missing Specification: Multi-Tenancy & Workspace Isolation",
                "Whether organizations share a workspace or require strict tenant isolation is unstated.",
                "security_compliance",
                "high",
                "Should organizations operate in isolated multi-tenant workspaces?",
                "security",
                [
                    "Multi-tenant SaaS with strict per-organization data isolation",
                    "Single-organization dedicated deployment",
                ],
            ),
        }

        title, desc, cat, prio, q_text, q_cat, options = templates.get(
            dimension,
            (
                f"Missing Specification: {dimension.replace('_', ' ').title()}",
                "Required scoping dimension was not covered in the initial request.",
                "functional",
                "medium",
                f"Please clarify requirements for {dimension.replace('_', ' ')}.",
                "scope",
                ["Define for MVP", "Defer to Phase 2"],
            ),
        )

        temp_id = f"tmp-missing-{index}"
        req = ExtractedRequirement(
            temp_id=temp_id,
            title=title,
            description=desc,
            category=cat,
            priority=prio,
            status="missing",
            source="system_suggested",
            rationale=f"Detected missing critical scoping dimension '{dimension}' for {profile.name}.",
            confidence=0.85,
        )
        question = GeneratedQuestion(
            question_text=q_text,
            category=q_cat,
            priority=prio,
            reason=f"Required to close missing '{dimension}' gap in {profile.name}.",
            options=options,
            linked_temp_id=temp_id,
        )
        return req, question
