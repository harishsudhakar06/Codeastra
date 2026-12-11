from sqlalchemy.orm import Session

from app.core.security import hash_password, utcnow
from app.models.project import (
    ActivityLog,
    ClarificationQuestion,
    Deliverable,
    Notification,
    Project,
    ProjectBrief,
    ProjectMember,
    ProjectRequest,
    Requirement,
)
from app.models.user import User


def seed_demo_data(db: Session) -> None:
    if db.query(User).count() > 0:
        return

    client_user = User(
        email="client@clarityflow.demo",
        full_name="Maya Lin",
        password_hash=hash_password("ClarityDemo123!"),
        role="client",
        organization="Northstar Health",
        job_title="VP of Product",
    )
    team_user = User(
        email="team@clarityflow.demo",
        full_name="Alex Rivera",
        password_hash=hash_password("ClarityDemo123!"),
        role="team",
        organization="ClarityFlow Solutions",
        job_title="Lead Solutions Architect",
    )
    db.add_all([client_user, team_user])
    db.flush()

    # ------------------------------------------------------------------
    # Demo Project 1: Healthcare Telehealth Portal (shows all 7 statuses)
    # ------------------------------------------------------------------
    proj1 = Project(
        title="Northstar Telehealth Patient Intake & Billing Portal",
        client_name="Northstar Health",
        domain="Healthcare & Clinical Systems",
        summary=(
            "Patient onboarding, clinician scheduling, and insurance billing portal "
            "transitioning from legacy spreadsheets to a compliant web platform."
        ),
        status="needs_clarification",
        certainty_score=48,
        workflow_stage=4,
        deliverables_confirmed=False,
        brief_reviewed=False,
        detected_context={
            "domain": "Healthcare & Clinical Systems",
            "domain_confidence": 0.94,
            "matched_keywords": ["patient", "clinic", "hipaa", "telehealth", "doctor"],
            "detected_personas": ["patient", "doctor", "admin"],
            "target_platforms": ["web", "mobile browser"],
            "compliance_signals": ["HIPAA"],
            "recommended_frameworks": ["HIPAA", "HITECH", "HL7/FHIR", "SOC 2"],
            "target_timeline": "10 weeks",
            "budget_range": "$45,000 - $65,000",
        },
        owner_id=client_user.id,
        assigned_team_id=team_user.id,
    )
    db.add(proj1)
    db.flush()
    db.add(
        ProjectMember(
            project_id=proj1.id,
            user_id=client_user.id,
            role="owner",
            invited_by_id=client_user.id,
        )
    )
    db.add(
        ProjectMember(
            project_id=proj1.id,
            user_id=team_user.id,
            role="developer",
            invited_by_id=client_user.id,
        )
    )

    req_doc1 = ProjectRequest(
        project_id=proj1.id,
        submitted_by_id=client_user.id,
        raw_text=(
            "We need a HIPAA-compliant telehealth patient intake portal for our clinics.\n"
            "Patients should complete digital intake forms and upload insurance cards before video visits.\n"
            "Doctors need a role-based clinician dashboard to review intake packets and approve visit notes.\n"
            "Make the portal fast, modern, and seamless with our existing clinic workflow.\n"
            "Patients should open intake links with no login required, though they also need role-based portal history.\n"
            "Launch target is 10 weeks."
        ),
        stakeholder_notes="Clinics currently use manual PDF forms and phone reminders.",
        target_timeline="10 weeks",
        budget_range="$45,000 - $65,000",
        analysis_metadata={
            "nlp_provider": "rule-based+embeddings (offline-ready)",
            "embedding_provider": "local-semantic-ngram-256d",
            "rules_triggered": [
                "ambiguity_detected:fast,modern,seamless",
                "conflict:auth_vs_anonymous_conflict",
                "missing_dimension:integrations",
            ],
            "missing_dimensions": ["integrations"],
        },
        version=1,
    )
    db.add(req_doc1)
    db.flush()

    r1 = Requirement(
        project_id=proj1.id,
        request_id=req_doc1.id,
        code="REQ-001",
        title="Digital Patient Intake Forms & Insurance Card Upload",
        description="Patients can complete structured digital intake questionnaires and upload front/back insurance card images prior to scheduled appointments.",
        category="functional",
        priority="critical",
        status="confirmed",
        source="client_explicit",
        rationale="Explicitly confirmed by client in initial scoping request.",
        confidence=0.95,
    )
    r2 = Requirement(
        project_id=proj1.id,
        request_id=req_doc1.id,
        code="REQ-002",
        title="Clinician Triage & Visit Packet Review Dashboard",
        description="Clinicians view submitted patient intake packets, flag incomplete forms, and sign off on pre-visit readiness.",
        category="functional",
        priority="high",
        status="confirmed",
        source="client_explicit",
        rationale="Core clinical workflow stated in request.",
        confidence=0.92,
    )
    r3 = Requirement(
        project_id=proj1.id,
        request_id=req_doc1.id,
        code="REQ-003",
        title="HIPAA Encryption & BAA Infrastructure Posture",
        description="Encrypt all PHI in transit (TLS 1.3) and at rest (AES-256), hosted on BAA-covered cloud infrastructure.",
        category="security_compliance",
        priority="critical",
        status="client_selected",
        source="client_clarification",
        rationale="Selected by client during compliance posture clarification.",
        confidence=0.97,
    )
    r4 = Requirement(
        project_id=proj1.id,
        request_id=req_doc1.id,
        code="REQ-004",
        title="Performance & Modern UX Criteria ('fast, modern, seamless')",
        description="Make the portal fast, modern, and seamless with existing clinic workflow.",
        category="non_functional",
        priority="medium",
        status="ambiguous",
        source="client_explicit",
        rationale="'fast', 'modern', and 'seamless' lack measurable latency SLAs, design tokens, or handoff behavior.",
        confidence=0.58,
    )
    r5 = Requirement(
        project_id=proj1.id,
        request_id=req_doc1.id,
        code="REQ-005",
        title="No-Login Intake Links vs Authenticated Patient Portal",
        description="Patients open intake links with no login required, while also accessing role-based portal visit history.",
        category="security_compliance",
        priority="critical",
        status="conflicting",
        source="client_explicit",
        rationale="Unauthenticated links conflict with authenticated patient portal history under HIPAA access controls.",
        confidence=0.42,
    )
    r6 = Requirement(
        project_id=proj1.id,
        request_id=req_doc1.id,
        code="REQ-006",
        title="Missing Specification: EHR & Video Telehealth Integrations",
        description="Request does not identify which EHR (e.g., Epic, Athenahealth, FHIR API) or video provider (Zoom, Twilio) must integrate.",
        category="integration",
        priority="high",
        status="missing",
        source="system_suggested",
        rationale="Detected missing integration specification for Healthcare & Clinical Systems.",
        confidence=0.88,
    )
    r7 = Requirement(
        project_id=proj1.id,
        request_id=req_doc1.id,
        code="REQ-007",
        title="Billing Co-Pay Collection Timing",
        description="Determine whether patient co-pay collection occurs before intake completion or post-visit.",
        category="functional",
        priority="medium",
        status="unresolved",
        source="team_refined",
        rationale="Raised during architecture review; awaiting finance stakeholder decision.",
        confidence=0.65,
    )
    r8 = Requirement(
        project_id=proj1.id,
        request_id=req_doc1.id,
        code="REQ-008",
        title="Immutable PHI Access Audit Trail",
        description="Record every view, download, and update of patient intake records with actor ID, IP, and UTC timestamp.",
        category="security_compliance",
        priority="high",
        status="suggested",
        source="system_suggested",
        rationale="System-suggested HIPAA safeguard — NOT client-confirmed until explicitly approved.",
        confidence=0.79,
    )
    db.add_all([r1, r2, r3, r4, r5, r6, r7, r8])
    db.flush()

    q1 = ClarificationQuestion(
        project_id=proj1.id,
        requirement_id=r5.id,
        question_text="Should patients access intake forms via magic-link + DOB verification, or full password/MFA accounts?",
        category="conflict_resolution",
        priority="critical",
        reason="Resolves conflict between frictionless no-login intake links and HIPAA-compliant patient portal history.",
        options=[
            "Time-limited magic link + DOB verification for intake; full login required for visit history",
            "Full patient account registration + MFA for all intake & portal actions",
            "Intake-only portal (remove persistent patient visit history)",
        ],
        status="pending",
    )
    q2 = ClarificationQuestion(
        project_id=proj1.id,
        requirement_id=r6.id,
        question_text="Which EHR and video consultation platforms must integrate in Release 1?",
        category="integration",
        priority="high",
        reason="Integration scope drives API connectors, HL7/FHIR mapping, and timeline estimates.",
        options=[
            "Standalone PDF/CSV export to clinic staff + Zoom Healthcare links",
            "Athenahealth / Epic FHIR R4 API + Twilio Video",
            "Custom webhook export to existing internal clinic API",
        ],
        status="pending",
    )
    q3 = ClarificationQuestion(
        project_id=proj1.id,
        requirement_id=r4.id,
        question_text="What measurable performance and accessibility targets define 'fast' and 'modern'?",
        category="performance",
        priority="medium",
        reason="Quantifies ambiguous non-functional criteria into testable acceptance criteria.",
        options=[
            "API p95 < 400ms, mobile-first intake < 3 min completion, WCAG 2.1 AA",
            "Standard web responsiveness (< 1s page load), desktop-first clinician view",
        ],
        status="pending",
    )
    q4 = ClarificationQuestion(
        project_id=proj1.id,
        requirement_id=r3.id,
        question_text="Confirm encryption and cloud hosting compliance posture for patient PHI.",
        category="security",
        priority="critical",
        reason="Healthcare data requires explicit encryption and BAA hosting confirmation.",
        options=[
            "HIPAA-ready cloud (AWS/GCP with BAA), TLS 1.3 & AES-256 encryption",
            "De-identified pilot only (no real PHI in Phase 1)",
        ],
        status="answered",
        selected_option="HIPAA-ready cloud (AWS/GCP with BAA), TLS 1.3 & AES-256 encryption",
        answer_text="Confirmed with Legal: AWS with signed BAA, TLS 1.3 and AES-256 required.",
        answered_by_id=client_user.id,
        answered_at=utcnow(),
    )
    db.add_all([q1, q2, q3, q4])

    d1 = Deliverable(
        project_id=proj1.id,
        requirement_id=r3.id,
        code="DEL-001",
        title="HIPAA Cloud Architecture & BAA Checklist",
        description="Provision encrypted PostgreSQL, KMS keys, and private VPC networking.",
        phase="Discovery & Architecture",
        priority="critical",
        acceptance_criteria="Security checklist signed off; AES-256 encryption verified.",
        dependencies="Signed AWS BAA & KMS policy approval",
        is_completed=True,
        is_confirmed=True,
        approval_status="approved",
        source="confirmed_scope",
        due_label="Week 2",
    )
    d2 = Deliverable(
        project_id=proj1.id,
        requirement_id=r1.id,
        code="DEL-002",
        title="Patient Digital Intake & Insurance Upload Flow",
        description="Multi-step responsive intake wizard with validated file upload and compression.",
        phase="Core Implementation",
        priority="critical",
        acceptance_criteria="Patients complete intake and upload JPEG/PDF cards under 10MB.",
        dependencies="HIPAA Cloud Architecture & BAA Checklist",
        is_completed=False,
        is_confirmed=False,
        approval_status="proposed",
        source="proposed_checklist",
        due_label="Week 5",
    )
    d3 = Deliverable(
        project_id=proj1.id,
        requirement_id=r2.id,
        code="DEL-003",
        title="Clinician Triage Dashboard & Sign-Off Queue",
        description="Role-protected dashboard showing upcoming appointments and packet readiness.",
        phase="Core Implementation",
        priority="high",
        acceptance_criteria="Clinicians filter by status, inspect packets, and mark ready.",
        dependencies="Patient Digital Intake & Insurance Upload Flow",
        is_completed=False,
        is_confirmed=False,
        approval_status="proposed",
        source="proposed_checklist",
        due_label="Week 7",
    )
    db.add_all([d1, d2, d3])

    brief1 = ProjectBrief(
        project_id=proj1.id,
        executive_summary=(
            "Northstar Telehealth Patient Intake & Billing Portal modernizes clinic onboarding and pre-visit "
            "insurance verification within a 10-week delivery window ($45k-$65k). Three core requirements are "
            "confirmed/client-selected, while authentication conflict and EHR integration gaps remain open."
        ),
        project_context=(
            "Primary Domain: Healthcare & Clinical Systems\n"
            "Target Personas: Patients, Clinicians/Doctors, Clinic Admins\n"
            "Target Platforms: Responsive Web (Desktop + Mobile Browser)\n"
            "Applicable Compliance: HIPAA, HITECH, HL7/FHIR"
        ),
        confirmed_scope=(
            "- [CONFIRMED] Digital Patient Intake Forms & Insurance Card Upload\n"
            "- [CONFIRMED] Clinician Triage & Visit Packet Review Dashboard\n"
            "- [CLIENT_SELECTED] HIPAA Encryption & BAA Infrastructure Posture (AWS BAA, TLS 1.3, AES-256)"
        ),
        open_questions_summary=(
            "- [CRITICAL] Patient intake authentication model (magic-link + DOB vs full MFA portal)\n"
            "- [HIGH] Release 1 EHR & Video Telehealth integration targets\n"
            "- [MEDIUM] Quantified performance SLA & WCAG accessibility target"
        ),
        risks_and_conflicts=(
            "- [CONFLICTING] No-login intake links vs role-based patient portal visit history.\n"
            "- [AMBIGUOUS] Unquantified 'fast, modern, seamless' criteria.\n"
            "- [MISSING] EHR & Video integration endpoints.\n"
            "- [SUGGESTED - Not Confirmed] Immutable PHI Access Audit Trail."
        ),
        deliverables_summary=(
            "- [Discovery & Architecture] HIPAA Cloud Architecture & BAA Checklist (Completed)\n"
            "- [Core Implementation] Patient Digital Intake & Insurance Upload Flow (Week 5)\n"
            "- [Core Implementation] Clinician Triage Dashboard & Sign-Off Queue (Week 7)"
        ),
        timeline_and_budget="Target Timeline: 10 weeks\nBudget Guardrail: $45,000 - $65,000",
        next_steps=(
            "1. Answer the 3 pending clarification questions in the Clarification Centre.\n"
            "2. Confirm or reject the system-suggested Immutable PHI Audit Trail requirement.\n"
            "3. Export signed-off Project Brief PDF for Sprint 1 kickoff."
        ),
        version=2,
        last_edited_by_id=team_user.id,
    )
    db.add(brief1)

    # ------------------------------------------------------------------
    # Demo Project 2: FinTech Scoped Project
    # ------------------------------------------------------------------
    proj2 = Project(
        title="VeloPay Merchant Payout & Reconciliation Console",
        client_name="VeloPay FinTech",
        domain="FinTech & Payments",
        summary="Automated marketplace vendor payouts, Stripe Connect webhook reconciliation, and finance CSV exports.",
        status="scoped",
        certainty_score=100,
        workflow_stage=7,
        deliverables_confirmed=True,
        brief_reviewed=True,
        last_brief_saved_at=utcnow(),
        detected_context={
            "domain": "FinTech & Payments",
            "domain_confidence": 0.96,
            "matched_keywords": ["payment", "stripe", "payout", "ledger", "pci"],
            "detected_personas": ["finance admin", "merchant"],
            "target_platforms": ["web", "rest api"],
            "compliance_signals": ["PCI-DSS", "SOC 2"],
            "recommended_frameworks": ["PCI-DSS", "KYC/AML", "SOC 2"],
            "target_timeline": "8 weeks",
            "budget_range": "$60,000",
        },
        owner_id=client_user.id,
        assigned_team_id=team_user.id,
    )
    db.add(proj2)
    db.flush()
    db.add(
        ProjectMember(
            project_id=proj2.id,
            user_id=client_user.id,
            role="owner",
            invited_by_id=client_user.id,
        )
    )

    req_doc2 = ProjectRequest(
        project_id=proj2.id,
        submitted_by_id=client_user.id,
        raw_text=(
            "Build a PCI-DSS compliant merchant payout console using Stripe Connect.\n"
            "Schedule T+2 automated split payouts with idempotency keys.\n"
            "Require dual-control finance admin approval for refunds above $2,500.\n"
            "Timeline is 8 weeks with a $60,000 budget."
        ),
        stakeholder_notes="Finance team needs CSV reconciliation exports.",
        target_timeline="8 weeks",
        budget_range="$60,000",
        analysis_metadata={
            "nlp_provider": "rule-based+embeddings (offline-ready)",
            "embedding_provider": "local-semantic-ngram-256d",
        },
        version=1,
    )
    db.add(req_doc2)
    db.flush()

    r2_1 = Requirement(
        project_id=proj2.id,
        request_id=req_doc2.id,
        code="REQ-001",
        title="Stripe Connect Automated Split Payouts",
        description="Schedule T+2 merchant payouts via Stripe Connect with idempotency keys.",
        category="integration",
        priority="critical",
        status="confirmed",
        source="client_explicit",
        rationale="Confirmed primary payment rail.",
        confidence=0.96,
    )
    r2_2 = Requirement(
        project_id=proj2.id,
        request_id=req_doc2.id,
        code="REQ-002",
        title="Finance Dispute & Refund Approval Queue",
        description="Require dual-control approval for refunds above $2,500.",
        category="security_compliance",
        priority="high",
        status="client_selected",
        source="client_clarification",
        rationale="Selected by client finance lead.",
        confidence=0.95,
    )
    db.add_all([r2_1, r2_2])

    db.add(
        Deliverable(
            project_id=proj2.id,
            requirement_id=r2_1.id,
            code="DEL-001",
            title="Idempotent Stripe Webhook & Payout Engine",
            description="Signature-verified webhook receiver and payout state machine.",
            phase="Core Implementation",
            priority="critical",
            acceptance_criteria="100% replay safety tested against Stripe test clock.",
            dependencies="Stripe Connect API credentials",
            is_completed=True,
            is_confirmed=True,
            approval_status="approved",
            source="confirmed_scope",
            due_label="Week 4",
        )
    )
    db.add(
        ProjectBrief(
            project_id=proj2.id,
            executive_summary="Scoped FinTech payout & reconciliation console with verified requirements and confirmed deliverables.",
            project_context="Primary Domain: FinTech & Payments | Compliance: PCI-DSS, SOC 2",
            confirmed_scope="- [CONFIRMED] Stripe Connect Automated Split Payouts\n- [CLIENT_SELECTED] Dual-Control Refund Approval Queue",
            open_questions_summary="All critical clarification questions resolved.",
            risks_and_conflicts="No unresolved conflicts remaining.",
            deliverables_summary="- [CONFIRMED | Core Implementation] Idempotent Stripe Webhook & Payout Engine (Completed)",
            timeline_and_budget="Target Timeline: 8 weeks\nBudget Guardrail: $60,000",
            next_steps="Proceed to production deployment sign-off.",
            reviewed_sections=[
                "executive_summary",
                "project_context",
                "confirmed_scope",
                "open_questions_summary",
                "risks_and_conflicts",
                "deliverables_summary",
                "timeline_and_budget",
                "next_steps",
            ],
            version=1,
            last_edited_by_id=client_user.id,
        )
    )

    # Activity logs & Notifications
    db.add_all(
        [
            ActivityLog(
                project_id=proj1.id,
                actor_id=client_user.id,
                actor_name=client_user.full_name,
                action_type="request_analyzed",
                summary="Submitted Telehealth Portal request v1; ClarityFlow identified 3 open clarifications and 1 scope conflict.",
            ),
            ActivityLog(
                project_id=proj1.id,
                actor_id=client_user.id,
                actor_name=client_user.full_name,
                action_type="question_answered",
                summary="Confirmed HIPAA AWS BAA & AES-256 encryption requirement (REQ-003).",
            ),
            ActivityLog(
                project_id=proj2.id,
                actor_id=team_user.id,
                actor_name=team_user.full_name,
                action_type="brief_updated",
                summary="Finalized VeloPay scoping brief at 91% certainty score.",
            ),
        ]
    )

    for uid in (client_user.id, team_user.id):
        db.add_all(
            [
                Notification(
                    user_id=uid,
                    project_id=proj1.id,
                    title="3 Clarifications Pending: Northstar Telehealth",
                    message="Resolve the authentication conflict and EHR integration questions to raise Certainty above 80%.",
                    level="action_required",
                    link_path=f"/app/projects/{proj1.id}/clarifications",
                ),
                Notification(
                    user_id=uid,
                    project_id=proj2.id,
                    title="Project Scoped: VeloPay Console",
                    message="VeloPay Merchant Payout Console reached 91% certainty and is ready for PDF export.",
                    level="success",
                    link_path=f"/app/projects/{proj2.id}/brief",
                ),
            ]
        )

    db.commit()
