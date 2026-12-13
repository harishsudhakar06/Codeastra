import re
from dataclasses import dataclass, field

from app.services.nlp.embeddings_service import EmbeddingsService


@dataclass
class RequirementRelationship:
    relationship_type: str  # direct_contradiction | operational_conflict | conditional_conflict | feasibility_concern | dependency | duplicate | missing_prerequisite
    source_temp_id: str
    target_temp_id: str
    severity: str  # critical | high | medium
    explanation: str
    question_prompt: str = ""
    question_category: str = "scope"
    options: list[str] = field(default_factory=list)


class RelationshipEngine:
    """
    Analyzes relationships across extracted requirements rather than inspecting each statement in isolation.
    Detects direct contradictions, operational/conditional conflicts, physical/SLA feasibility concerns,
    dependencies, missing prerequisites, and semantic duplicates.
    """

    def __init__(self, embeddings: EmbeddingsService | None = None) -> None:
        self.embeddings = embeddings or EmbeddingsService()

    def analyze(self, requirements: list, combined_lowered: str) -> list[RequirementRelationship]:
        relationships: list[RequirementRelationship] = []
        client_reqs = [r for r in requirements if r.source != "system_suggested"]

        self._detect_privacy_biometric_contradictions(client_reqs, relationships)
        self._detect_operational_route_conflicts(client_reqs, relationships)
        self._detect_auth_access_conflicts(client_reqs, relationships)
        self._detect_connectivity_mode_conflicts(client_reqs, relationships)
        self._detect_platform_scope_conflicts(client_reqs, relationships)
        self._detect_compliance_security_conflicts(client_reqs, relationships)
        self._detect_payment_conflicts(client_reqs, relationships)

        # Engineering & physical feasibility concerns (distinct from logical contradictions!)
        self._detect_mass_payload_feasibility(client_reqs, relationships)
        self._detect_energy_battery_feasibility(client_reqs, relationships)
        self._detect_sla_feasibility(client_reqs, relationships)

        # Dependencies & missing prerequisites
        self._detect_dependencies(client_reqs, relationships)
        self._detect_missing_prerequisites(client_reqs, combined_lowered, relationships)

        # Semantic duplicates across client statements
        self._detect_duplicates(client_reqs, relationships)

        return relationships

    @staticmethod
    def _is_prohibition(text: str) -> bool:
        return bool(
            re.search(
                r"\b(no|never|prohibit\w*|forbid\w*|ban\w*|without|disallow\w*|not permitted|not allowed|must not|cannot)\b",
                text,
            )
        )

    def _detect_privacy_biometric_contradictions(
        self, reqs: list, relationships: list[RequirementRelationship]
    ) -> None:
        prohibit_terms = (
            "camera",
            "cameras",
            "video",
            "recording",
            "biometric",
            "facial",
            "face data",
            "facial data",
            "face recognition",
            "facial recognition",
        )
        require_terms = (
            "facial recognition",
            "face recognition",
            "biometric identification",
            "biometric authentication",
            "face verification",
            "face scan",
            "video feed",
            "camera stream",
        )

        prohibitions = []
        capabilities = []
        for req in reqs:
            low = req.description.lower()
            if self._is_prohibition(low) and any(t in low for t in prohibit_terms):
                prohibitions.append(req)
            elif any(t in low for t in require_terms):
                capabilities.append(req)

        for p_req in prohibitions:
            for c_req in capabilities:
                relationships.append(
                    RequirementRelationship(
                        relationship_type="direct_contradiction",
                        source_temp_id=c_req.temp_id,
                        target_temp_id=p_req.temp_id,
                        severity="critical",
                        explanation=(
                            f"Direct privacy and technical contradiction: '{c_req.title}' requires biometric/camera "
                            f"sensing, while '{p_req.title}' explicitly prohibits cameras, video recording, or biometric data."
                        ),
                        question_prompt=(
                            "Your request requires facial/biometric recognition while also prohibiting cameras, "
                            "video recording, or biometric storage. Should verification avoid facial recognition?"
                        ),
                        question_category="conflict_resolution",
                        options=[
                            "Use non-biometric verification (QR code, PIN, or campus ID card) and prohibit facial data",
                            "Permit non-recording depth/LiDAR sensors for navigation and PIN/NFC for handoff",
                            "Obtain formal privacy exception for facial recognition (update safety/privacy rule)",
                        ],
                    )
                )

    def _detect_operational_route_conflicts(
        self, reqs: list, relationships: list[RequirementRelationship]
    ) -> None:
        mutable_patterns = (
            "redirect",
            "reroute",
            "re-route",
            "change route",
            "modify route",
            "override route",
            "change destination",
            "update route",
        )
        immutable_terms = (
            "route",
            "routes",
            "destination",
            "assigned path",
            "departure",
        )

        mutable_reqs = []
        immutable_reqs = []
        for req in reqs:
            low = req.description.lower()
            if self._is_prohibition(low) and any(t in low for t in immutable_terms) and any(
                k in low for k in ("change", "changes", "modify", "alter", "reroute", "redirect", "departure", "locked")
            ):
                immutable_reqs.append(req)
            elif any(p in low for p in mutable_patterns):
                mutable_reqs.append(req)

        for m_req in mutable_reqs:
            for i_req in immutable_reqs:
                if m_req.temp_id == i_req.temp_id:
                    continue
                relationships.append(
                    RequirementRelationship(
                        relationship_type="operational_conflict",
                        source_temp_id=m_req.temp_id,
                        target_temp_id=i_req.temp_id,
                        severity="critical",
                        explanation=(
                            f"Direct operational conflict: '{m_req.title}' requires post-departure route redirection, "
                            f"whereas '{i_req.title}' prohibits changing assigned routes after departure."
                        ),
                        question_prompt=(
                            "Administrators request remote route redirection while safety rules prohibit post-departure "
                            "route changes. Which authority can authorize a route change after departure?"
                        ),
                        question_category="conflict_resolution",
                        options=[
                            "Allow route changes only for emergency safe-stop / safety-officer override",
                            "Permit authenticated admin redirection with logged safety-check precondition",
                            "Enforce strict immutable routes after departure (remove remote redirection)",
                        ],
                    )
                )

    def _detect_auth_access_conflicts(
        self, reqs: list, relationships: list[RequirementRelationship]
    ) -> None:
        anon_kws = ("no login", "no authentication", "anonymous only", "without login", "no accounts")
        rbac_kws = ("role-based", "rbac", "admin dashboard", "user roles", "sso", "multi-tenant", "permissions")

        anon_reqs = [r for r in reqs if any(k in r.description.lower() for k in anon_kws)]
        rbac_reqs = [r for r in reqs if any(k in r.description.lower() for k in rbac_kws)]

        for a_req in anon_reqs:
            for r_req in rbac_reqs:
                relationships.append(
                    RequirementRelationship(
                        relationship_type="direct_contradiction",
                        source_temp_id=a_req.temp_id,
                        target_temp_id=r_req.temp_id,
                        severity="critical",
                        explanation=(
                            f"Access model conflict: '{a_req.title}' specifies unauthenticated access while "
                            f"'{r_req.title}' requires role-based permissions."
                        ),
                        question_prompt="How should unauthenticated access coexist with role-based permissions?",
                        question_category="conflict_resolution",
                        options=[
                            "Authenticated accounts with RBAC for admin/staff; scoped access links for external users",
                            "Require authentication with RBAC across all user flows",
                            "Keep fully anonymous access and drop role-based features",
                        ],
                    )
                )

    def _detect_connectivity_mode_conflicts(
        self, reqs: list, relationships: list[RequirementRelationship]
    ) -> None:
        offline_kws = (
            "offline",
            "without internet",
            "no internet",
            "no network",
            "disconnected",
            "air-gapped",
            "no server",
        )
        live_kws = (
            "real-time",
            "realtime",
            "instant sync",
            "instant synchronization",
            "live sync",
            "remote monitoring",
            "live monitoring",
            "live tracking",
            "cloud sync",
            "push notification",
        )

        offline_reqs = [r for r in reqs if any(k in r.description.lower() for k in offline_kws)]
        live_reqs = [r for r in reqs if any(k in r.description.lower() for k in live_kws)]

        for off_req in offline_reqs:
            for live_req in live_reqs:
                relationships.append(
                    RequirementRelationship(
                        relationship_type="conditional_conflict",
                        source_temp_id=off_req.temp_id,
                        target_temp_id=live_req.temp_id,
                        severity="critical",
                        explanation=(
                            f"Connectivity conflict: '{off_req.title}' requires offline operation while "
                            f"'{live_req.title}' requires instant synchronization and real-time remote monitoring."
                        ),
                        question_prompt=(
                            "Your request requires both offline operation and instant real-time monitoring/sync. "
                            "What functionality must remain available during network outages?"
                        ),
                        question_category="conflict_resolution",
                        options=[
                            "Autonomous local navigation & queued telemetry offline; real-time sync only when connected",
                            "Always-connected campus Wi-Fi/5G required (drop fully offline requirement)",
                            "Strict offline operation with periodic manual dock synchronization",
                        ],
                    )
                )

    def _detect_payment_conflicts(
        self, reqs: list, relationships: list[RequirementRelationship]
    ) -> None:
        cash_only_kws = (
            "no online payment",
            "no online payments",
            "cash only",
            "cash-only",
            "without online payment",
            "no payment gateway",
        )
        online_pay_kws = (
            "online payment",
            "payment gateway",
            "stripe",
            "razorpay",
            "upi",
            "card checkout",
            "credit card",
            "debit card",
        )

        no_pay_reqs = [
            r for r in reqs if any(k in f"{r.title} {r.description}".lower() for k in cash_only_kws)
        ]
        pay_reqs = [
            r
            for r in reqs
            if any(k in f"{r.title} {r.description}".lower() for k in online_pay_kws)
            and not any(k in f"{r.title} {r.description}".lower() for k in cash_only_kws)
        ]

        for np_req in no_pay_reqs:
            for p_req in pay_reqs:
                if np_req.temp_id == p_req.temp_id:
                    continue
                relationships.append(
                    RequirementRelationship(
                        relationship_type="direct_contradiction",
                        source_temp_id=np_req.temp_id,
                        target_temp_id=p_req.temp_id,
                        severity="critical",
                        explanation=(
                            f"Payment scope conflict: '{np_req.title}' restricts to cash/no online payments, "
                            f"while '{p_req.title}' includes online payment processing."
                        ),
                        question_prompt="Should online payments be supported or kept strictly cash-only?",
                        question_category="conflict_resolution",
                        options=[
                            "Cash on delivery / counter only (remove online payment)",
                            "Support online card/UPI payments alongside cash",
                        ],
                    )
                )

    def _detect_platform_scope_conflicts(
        self, reqs: list, relationships: list[RequirementRelationship]
    ) -> None:
        web_only_kws = ("web-only", "web only", "browser only", "no mobile app")
        native_kws = ("ios app", "android app", "native mobile", "ios and android", "app store", "play store")

        web_reqs = [r for r in reqs if any(k in r.description.lower() for k in web_only_kws)]
        nat_reqs = [r for r in reqs if any(k in r.description.lower() for k in native_kws)]

        for w_req in web_reqs:
            for n_req in nat_reqs:
                if w_req.temp_id == n_req.temp_id:
                    continue
                relationships.append(
                    RequirementRelationship(
                        relationship_type="direct_contradiction",
                        source_temp_id=w_req.temp_id,
                        target_temp_id=n_req.temp_id,
                        severity="high",
                        explanation=(
                            f"Platform scope conflict: '{w_req.title}' restricts delivery to web-only while "
                            f"'{n_req.title}' requests native mobile apps."
                        ),
                        question_prompt="Which target platforms are in scope for Release 1?",
                        question_category="conflict_resolution",
                        options=[
                            "Responsive web application only",
                            "Web MVP in Release 1, native iOS & Android in Phase 2",
                            "Web + native iOS & Android together",
                        ],
                    )
                )

    def _detect_compliance_security_conflicts(
        self, reqs: list, relationships: list[RequirementRelationship]
    ) -> None:
        reg_kws = ("hipaa", "pci", "gdpr", "soc 2", "soc2", "patient data", "credit card")
        skip_kws = ("skip encryption", "no encryption", "public bucket", "store plaintext", "no audit")

        reg_reqs = [r for r in reqs if any(k in r.description.lower() for k in reg_kws)]
        skip_reqs = [r for r in reqs if any(k in r.description.lower() for k in skip_kws)]

        for r_req in reg_reqs:
            for s_req in skip_reqs:
                if r_req.temp_id == s_req.temp_id:
                    continue
                relationships.append(
                    RequirementRelationship(
                        relationship_type="direct_contradiction",
                        source_temp_id=r_req.temp_id,
                        target_temp_id=s_req.temp_id,
                        severity="critical",
                        explanation=(
                            f"Compliance contradiction: '{r_req.title}' requires regulatory controls while "
                            f"'{s_req.title}' waives encryption or audit logging."
                        ),
                        question_prompt="Confirm encryption and compliance controls for regulated data:",
                        question_category="conflict_resolution",
                        options=[
                            "Enforce full encryption at rest/in transit and audit logging",
                            "Exclude regulated PII/PHI/payment data from this system",
                        ],
                    )
                )

    @staticmethod
    def _extract_kg(text: str) -> float | None:
        match = re.search(r"(\d+(?:\.\d+)?)\s*(kg|kilograms?|lbs?|pounds?)\b", text.lower())
        if not match:
            return None
        val = float(match.group(1))
        unit = match.group(2)
        if unit.startswith("lb") or unit.startswith("pound"):
            val *= 0.453592
        return val

    def _detect_mass_payload_feasibility(
        self, reqs: list, relationships: list[RequirementRelationship]
    ) -> None:
        weight_reqs: list[tuple[object, float]] = []
        payload_reqs: list[tuple[object, float]] = []

        for req in reqs:
            low = req.description.lower()
            # Handle same-sentence or cross-sentence mentions cleanly
            weight_match = re.search(
                r"(?:robot|vehicle|unit|device|chassis|curb|empty|max(?:imum)?)\s*(?:weight|mass)?[^.\d]{0,20}(\d+(?:\.\d+)?)\s*(kg|kilograms?|lbs?)",
                low,
            )
            payload_match = re.search(
                r"(?:payload|cargo|carry|load|parcel)[^.\d]{0,25}(\d+(?:\.\d+)?)\s*(kg|kilograms?|lbs?)",
                low,
            )
            if weight_match:
                val = float(weight_match.group(1))
                if weight_match.group(2).startswith("lb"):
                    val *= 0.453592
                weight_reqs.append((req, val))
            elif any(k in low for k in ("robot weight", "chassis weight", "weight limit", "weigh under", "weighs")):
                kg = self._extract_kg(low)
                if kg is not None:
                    weight_reqs.append((req, kg))

            if payload_match:
                val = float(payload_match.group(1))
                if payload_match.group(2).startswith("lb"):
                    val *= 0.453592
                payload_reqs.append((req, val))
            elif any(k in low for k in ("payload", "carry", "cargo", "load capacity")):
                kg = self._extract_kg(low)
                if kg is not None:
                    payload_reqs.append((req, kg))

        for w_req, w_kg in weight_reqs:
            for p_req, p_kg in payload_reqs:
                if p_kg >= w_kg * 0.5:
                    relationships.append(
                        RequirementRelationship(
                            relationship_type="feasibility_concern",
                            source_temp_id=p_req.temp_id,
                            target_temp_id=w_req.temp_id,
                            severity="high",
                            explanation=(
                                f"Mechanical feasibility concern: '{p_req.title}' specifies a {p_kg:g} kg payload "
                                f"while '{w_req.title}' limits robot weight to {w_kg:g} kg (payload-to-chassis ratio "
                                f"exceeds typical stability and actuator margins)."
                            ),
                            question_prompt=(
                                f"Does the {w_kg:g} kg robot weight limit include the {p_kg:g} kg payload, "
                                "and what tipping/braking safety margins are required?"
                            ),
                            question_category="engineering_feasibility",
                            options=[
                                f"{w_kg:g} kg is empty curb weight; gross loaded weight may reach {w_kg + p_kg:g} kg",
                                f"Total loaded weight must stay under {w_kg:g} kg (reduce payload target)",
                                "Increase robot chassis weight allowance to support payload safely",
                            ],
                        )
                    )

    def _detect_energy_battery_feasibility(
        self, reqs: list, relationships: list[RequirementRelationship]
    ) -> None:
        endurance_reqs: list[tuple[object, float]] = []
        compact_reqs: list[object] = []

        for req in reqs:
            low = req.description.lower()
            hr_match = re.search(r"(\d+(?:\.\d+)?)\s*(hours?|hrs?|days?)\b", low)
            if hr_match and any(
                k in low for k in ("without charging", "battery", "charge", "continuous", "endurance", "runtime", "operate")
            ):
                hrs = float(hr_match.group(1))
                if hr_match.group(2).startswith("day"):
                    hrs *= 24.0
                if hrs >= 16.0:
                    endurance_reqs.append((req, hrs))

            if any(
                k in low
                for k in ("compact battery", "small battery", "lightweight battery", "minimal battery", "compact form")
            ):
                compact_reqs.append(req)

        for e_req, hrs in endurance_reqs:
            for c_req in compact_reqs:
                relationships.append(
                    RequirementRelationship(
                        relationship_type="feasibility_concern",
                        source_temp_id=e_req.temp_id,
                        target_temp_id=c_req.temp_id,
                        severity="high",
                        explanation=(
                            f"Energy feasibility concern: {hrs:g} hours of operation without charging in "
                            f"'{e_req.title}' conflicts physically with the compact battery constraint in '{c_req.title}'."
                        ),
                        question_prompt=(
                            f"Is {hrs:g} hours of continuous runtime without recharging required on a compact battery, "
                            "or are autonomous docking / swappable batteries permitted?"
                        ),
                        question_category="engineering_feasibility",
                        options=[
                            "Allow automated charging docks between trips (8–12 hr active shift)",
                            "Use hot-swappable battery packs to achieve 72-hour fleet uptime",
                            "Relax compact battery/weight constraints for higher-capacity cells",
                        ],
                    )
                )

    def _detect_sla_feasibility(
        self, reqs: list, relationships: list[RequirementRelationship]
    ) -> None:
        sla_pattern = re.compile(
            r"\b(guaranteed|always|every delivery|every order|within \d+\s*min\w*|five-minute|5-minute|100% on-time)\b"
        )
        unbounded_pattern = re.compile(
            r"\b(regardless of|any distance|all weather|any condition|all conditions|simultaneous|traffic|weather)\b"
        )
        for req in reqs:
            low = req.description.lower()
            if sla_pattern.search(low) and unbounded_pattern.search(low):
                relationships.append(
                    RequirementRelationship(
                        relationship_type="feasibility_concern",
                        source_temp_id=req.temp_id,
                        target_temp_id=req.temp_id,
                        severity="high",
                        explanation=(
                            f"Service-level feasibility concern: '{req.title}' promises a strict delivery time "
                            "guarantee regardless of distance, traffic, weather, or simultaneous order load."
                        ),
                        question_prompt=(
                            "Is the guaranteed delivery-time target applicable only within a defined service radius, "
                            "weather envelope, and fleet concurrency limit?"
                        ),
                        question_category="performance",
                        options=[
                            "Apply 5-minute SLA only within defined building/zone radius under normal weather",
                            "Use target SLA (e.g., < 10 min median) with dynamic ETA during peak load or storms",
                            "Increase fleet size to guarantee SLA and exclude severe weather outages",
                        ],
                    )
                )

    def _detect_dependencies(
        self, reqs: list, relationships: list[RequirementRelationship]
    ) -> None:
        def _find_first(keywords: tuple[str, ...]):
            return [
                r
                for r in reqs
                if any(k in f"{r.title} {r.description}".lower() for k in keywords)
            ]

        seen_pairs: set[tuple[str, str]] = set()

        def _add_dep(src_list: list, tgt_list: list, rationale: str) -> None:
            if not src_list or not tgt_list:
                return
            src = src_list[0]
            for tgt in tgt_list:
                if tgt.temp_id == src.temp_id:
                    continue
                pair = (src.temp_id, tgt.temp_id)
                if pair in seen_pairs:
                    continue
                seen_pairs.add(pair)
                relationships.append(
                    RequirementRelationship(
                        relationship_type="dependency",
                        source_temp_id=src.temp_id,
                        target_temp_id=tgt.temp_id,
                        severity="medium",
                        explanation=rationale.format(src=src.title, tgt=tgt.title),
                    )
                )
                break

        # 1. Logistics & Transportation dependencies
        _add_dep(
            _find_first(("proof of delivery", "delivery verification", "signature", "handoff", "deliver")),
            _find_first(("shipment", "dispatch", "route", "navigate", "localization")),
            "'{src}' depends on upstream shipment assignment & route execution in '{tgt}'.",
        )
        # 2. Healthcare dependencies
        _add_dep(
            _find_first(("medical record", "emr", "ehr", "visit note")),
            _find_first(("patient registration", "intake", "register patient", "patient profile")),
            "'{src}' depends on registered patient records and demographics in '{tgt}'.",
        )
        _add_dep(
            _find_first(("appointment", "schedule visit", "booking")),
            _find_first(("patient registration", "intake", "register patient")),
            "'{src}' depends on registered patient records in '{tgt}'.",
        )
        _add_dep(
            _find_first(("appointment", "schedule visit", "booking")),
            _find_first(("doctor", "clinician schedule", "provider availability", "roster")),
            "'{src}' depends on clinician availability schedules in '{tgt}'.",
        )
        _add_dep(
            _find_first(("prescription", "prescribe", "medication order")),
            _find_first(("consultation", "doctor", "medical record", "visit note")),
            "'{src}' depends on clinical consultation and diagnosis in '{tgt}'.",
        )
        _add_dep(
            _find_first(("lab report", "diagnostic report", "test result")),
            _find_first(("lab test", "laboratory", "pathology", "radiology")),
            "'{src}' depends on diagnostic lab request orders in '{tgt}'.",
        )
        _add_dep(
            _find_first(("billing", "invoice", "refund", "insurance claim")),
            _find_first(("payment", "checkout", "consultation", "pharmacy")),
            "'{src}' billing & settlement accuracy depends on '{tgt}'.",
        )
        _add_dep(
            _find_first(("medical record", "emr", "ehr", "patient record")),
            _find_first(("hipaa", "privacy", "access control", "encryption", "role", "consent")),
            "'{src}' requires privacy and role access controls defined in '{tgt}'.",
        )
        # 3. Education dependencies
        _add_dep(
            _find_first(("exam", "examination", "quiz", "assessment", "gradebook")),
            _find_first(("course registration", "course", "student registration", "enroll")),
            "'{src}' depends on enrolled students & course records in '{tgt}'.",
        )
        # 4. Library dependencies
        _add_dep(
            _find_first(("reserve", "reservation", "borrow", "issue")),
            _find_first(("catalog", "catalogue", "isbn", "book listing", "availability")),
            "'{src}' depends on indexed book catalogue & stock status in '{tgt}'.",
        )
        _add_dep(
            _find_first(("reserve", "reservation", "borrow", "issue", "renew", "overdue")),
            _find_first(("member", "membership", "patron")),
            "'{src}' depends on verified library membership status in '{tgt}'.",
        )
        # 5. Retail / Wholesale / E-commerce dependencies
        _add_dep(
            _find_first(("checkout", "order", "cart", "fulfillment", "dispatch")),
            _find_first(("inventory", "stock", "sku", "catalog", "catalogue")),
            "'{src}' depends on real-time product & inventory state in '{tgt}'.",
        )
        # 6. Manufacturing dependencies
        _add_dep(
            _find_first(("alert", "alarm", "escalat", "downtime report")),
            _find_first(("sensor", "telemetry", "monitor", "threshold", "plc")),
            "'{src}' depends on live equipment telemetry & threshold monitoring in '{tgt}'.",
        )
        # 7. Financial / Banking dependencies
        _add_dep(
            _find_first(("reconcil", "settlement", "payout")),
            _find_first(("ledger", "transaction", "payment", "invoice")),
            "'{src}' depends on captured financial transaction events in '{tgt}'.",
        )
        # 8. Telemetry offline sync dependency
        _add_dep(
            _find_first(("monitor", "dashboard", "telemetry", "sync")),
            _find_first(("offline", "no internet", "disconnected")),
            "'{src}' telemetry freshness depends on connectivity rules in '{tgt}'.",
        )

    def _detect_missing_prerequisites(
        self, reqs: list, combined_lowered: str, relationships: list[RequirementRelationship]
    ) -> None:
        # Robot physical prerequisites ONLY fire when robots/AMR/AGV are explicitly mentioned (Bug 5f)
        if not re.search(
            r"\b(robot|robots|robotics|autonomous\s+(?:mobile\s+)?(?:robot|robots|bot|bots)|amr|agv|quadruped|lidar)\b",
            combined_lowered,
        ):
            return

        # 1. GPS unavailable indoors + no additional infrastructure
        gps_indoor = [
            r
            for r in reqs
            if any(k in r.description.lower() for k in ("gps", "indoor", "no additional infrastructure", "no infrastructure"))
        ]
        has_local_tech = any(
            k in combined_lowered
            for k in ("slam", "lidar", "uwb", "apriltag", "visual odometry", "wheel odometry", "qr marker")
        )
        if gps_indoor and not has_local_tech and (
            "gps" in combined_lowered and ("unavailable" in combined_lowered or "no gps" in combined_lowered or "indoor" in combined_lowered)
        ):
            relationships.append(
                RequirementRelationship(
                    relationship_type="missing_prerequisite",
                    source_temp_id=gps_indoor[0].temp_id,
                    target_temp_id="PREREQ:indoor_localization",
                    severity="critical",
                    explanation=(
                        f"Missing prerequisite for '{gps_indoor[0].title}': GPS is unavailable indoors and "
                        "no physical beacons/infrastructure are allowed, leaving indoor localization undefined."
                    ),
                    question_prompt=(
                        "What indoor localization and navigation methods are permitted without installed building infrastructure?"
                    ),
                    question_category="architecture",
                    options=[
                        "Onboard LiDAR SLAM + IMU/wheel odometry (zero external infrastructure)",
                        "Visual-inertial odometry using non-recording depth sensors",
                        "Allow passive printed fiducial markers (AprilTags) at doorways/elevators",
                    ],
                )
            )

        # 2. Stairs and elevators without mobility/building-access strategy
        stairs_reqs = [
            r for r in reqs if any(k in r.description.lower() for k in ("stair", "stairs", "elevator", "multi-floor"))
        ]
        has_mobility_spec = any(
            k in combined_lowered
            for k in ("legged", "stair-climbing", "tracked", "elevator api", "elevator relay", "ramp only", "ground floor")
        )
        if stairs_reqs and not has_mobility_spec:
            relationships.append(
                RequirementRelationship(
                    relationship_type="missing_prerequisite",
                    source_temp_id=stairs_reqs[0].temp_id,
                    target_temp_id="PREREQ:mobility_building_access",
                    severity="high",
                    explanation=(
                        f"Missing prerequisite for '{stairs_reqs[0].title}': stairs and elevators are mentioned "
                        "without defining mechanical stair-climbing vs elevator integration/access control."
                    ),
                    question_prompt=(
                        "How should robots traverse multi-floor buildings involving stairs and elevators?"
                    ),
                    question_category="hardware_mobility",
                    options=[
                        "Wheeled chassis using automated elevator API/RF integration + ramps (no stair climbing)",
                        "Quadruped / tracked stair-capable platform for staircases",
                        "Restrict autonomous delivery to ground floors and elevator-connected lobbies",
                    ],
                )
            )

        # 3. Emergency evacuation and hazardous materials
        emerg_reqs = [
            r
            for r in reqs
            if any(k in r.description.lower() for k in ("evacuation", "hazardous", "hazmat", "fire", "emergency"))
        ]
        has_emerg_spec = any(
            k in combined_lowered
            for k in ("safe-stop", "safe stop", "pull over", "fire alarm relay", "hazmat lockout", "clear hallway")
        )
        if emerg_reqs and not has_emerg_spec:
            relationships.append(
                RequirementRelationship(
                    relationship_type="missing_prerequisite",
                    source_temp_id=emerg_reqs[0].temp_id,
                    target_temp_id="PREREQ:emergency_safety_protocol",
                    severity="critical",
                    explanation=(
                        f"Missing safety prerequisite for '{emerg_reqs[0].title}': emergency evacuations and "
                        "hazardous materials lack explicit safe-stop, egress-clearance, and payload-restriction rules."
                    ),
                    question_prompt=(
                        "What safety, hazardous-material, and emergency evacuation behaviors are required?"
                    ),
                    question_category="safety_compliance",
                    options=[
                        "Pull to corridor edge + safe-stop on fire alarm; strictly prohibit hazardous payloads",
                        "Return to nearest dock if clear, otherwise halt out of egress paths; allow sealed items only",
                        "Manual safety-officer override + mandatory cargo screening",
                    ],
                )
            )

    def _detect_duplicates(
        self, reqs: list, relationships: list[RequirementRelationship]
    ) -> None:
        if len(reqs) < 2:
            return
        texts = [f"{r.title}. {r.description}" for r in reqs]
        vecs = self.embeddings.embed_texts(texts)
        for i in range(len(reqs)):
            for j in range(i + 1, len(reqs)):
                sim = self.embeddings.cosine_similarity(vecs[i], vecs[j])
                if sim >= 0.94:
                    relationships.append(
                        RequirementRelationship(
                            relationship_type="duplicate",
                            source_temp_id=reqs[i].temp_id,
                            target_temp_id=reqs[j].temp_id,
                            severity="medium",
                            explanation=(
                                f"Exact/near-identical duplicate ({round(sim * 100)}% similarity) between "
                                f"'{reqs[i].title}' and '{reqs[j].title}'."
                            ),
                        )
                    )
                elif sim >= 0.78:
                    relationships.append(
                        RequirementRelationship(
                            relationship_type="possible_duplicate",
                            source_temp_id=reqs[i].temp_id,
                            target_temp_id=reqs[j].temp_id,
                            severity="medium",
                            explanation=(
                                f"Possible duplicate ({round(sim * 100)}% similarity) between "
                                f"'{reqs[i].title}' and '{reqs[j].title}' — kept separate for review."
                            ),
                        )
                    )
