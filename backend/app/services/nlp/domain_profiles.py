from dataclasses import dataclass, field


@dataclass(frozen=True)
class DomainProfile:
    name: str
    keywords: tuple[str, ...]
    compliance_frameworks: tuple[str, ...]
    required_dimensions: tuple[str, ...]
    suggested_defaults: tuple[dict, ...]


DOMAIN_PROFILES: list[DomainProfile] = [
    DomainProfile(
        name="Healthcare & Clinical Systems",
        keywords=(
            "patient",
            "clinic",
            "hospital",
            "hipaa",
            "ehr",
            "emr",
            "telehealth",
            "doctor",
            "medical",
            "diagnosis",
            "prescription",
            "phi",
        ),
        compliance_frameworks=("HIPAA", "HITECH", "HL7/FHIR", "SOC 2"),
        required_dimensions=("auth_roles", "compliance", "audit_logging", "timeline_budget", "integrations"),
        suggested_defaults=[
            {
                "title": "Immutable PHI Access Audit Trail",
                "description": "Log all read, export, and modification events on patient records with actor ID and timestamp.",
                "category": "security_compliance",
                "priority": "high",
                "rationale": "Recommended baseline control for healthcare platforms handling sensitive patient data.",
            },
            {
                "title": "Session Timeout & MFA for Clinical Staff",
                "description": "Enforce multi-factor authentication and automatic idle session lock for clinician accounts.",
                "category": "security_compliance",
                "priority": "high",
                "rationale": "System-suggested safeguard to prevent unauthorized workstation access in clinical environments.",
            },
        ],
    ),
    DomainProfile(
        name="FinTech & Payments",
        keywords=(
            "payment",
            "stripe",
            "invoice",
            "billing",
            "wallet",
            "ledger",
            "pci",
            "kyc",
            "aml",
            "bank",
            "transaction",
            "payout",
            "subscription",
        ),
        compliance_frameworks=("PCI-DSS", "KYC/AML", "SOC 2", "GDPR"),
        required_dimensions=("auth_roles", "compliance", "reconciliation", "timeline_budget", "integrations"),
        suggested_defaults=[
            {
                "title": "Idempotent Payment Webhook Processing",
                "description": "Ensure payment gateway webhooks verify cryptographic signatures and handle duplicate delivery safely.",
                "category": "integration",
                "priority": "high",
                "rationale": "Recommended reliability safeguard for financial transactions.",
            },
            {
                "title": "Double-Entry Ledger & Exportable Audit Log",
                "description": "Maintain immutable transaction state history for finance reconciliation and dispute review.",
                "category": "functional",
                "priority": "medium",
                "rationale": "System-suggested financial governance requirement.",
            },
        ],
    ),
    DomainProfile(
        name="E-Commerce & Marketplace",
        keywords=(
            "store",
            "cart",
            "checkout",
            "catalog",
            "inventory",
            "order",
            "shipping",
            "vendor",
            "marketplace",
            "sku",
            "ecommerce",
            "e-commerce",
            "shop",
        ),
        compliance_frameworks=("PCI-DSS", "GDPR", "CCPA"),
        required_dimensions=("auth_roles", "payments", "fulfillment", "timeline_budget", "scale"),
        suggested_defaults=[
            {
                "title": "Order State Machine & Inventory Reservation",
                "description": "Prevent overselling during concurrent checkouts using atomic stock reservation.",
                "category": "functional",
                "priority": "high",
                "rationale": "Recommended for multi-user checkout concurrency.",
            },
            {
                "title": "Automated Transactional Order Emails",
                "description": "Send confirmation, shipping tracking, and refund status notifications to buyers.",
                "category": "functional",
                "priority": "medium",
                "rationale": "System-suggested customer experience standard for e-commerce.",
            },
        ],
    ),
    DomainProfile(
        name="AI & Data Analytics Platform",
        keywords=(
            "ai",
            "llm",
            "machine learning",
            "ml",
            "nlp",
            "embedding",
            "rag",
            "analytics",
            "dashboard",
            "pipeline",
            "etl",
            "dataset",
            "prediction",
            "model",
        ),
        compliance_frameworks=("SOC 2", "GDPR", "AI Transparency / Auditability"),
        required_dimensions=("data_sources", "human_in_loop", "latency_scale", "auth_roles", "timeline_budget"),
        suggested_defaults=[
            {
                "title": "Provenance & Confidence Scoring for AI Outputs",
                "description": "Distinguish model-generated suggestions from verified ground truth with confidence metadata.",
                "category": "non_functional",
                "priority": "high",
                "rationale": "System-suggested trust and human-oversight guardrail for AI workflows.",
            },
            {
                "title": "PII Redaction & Prompt Rate Limiting",
                "description": "Sanitize sensitive inputs before external model calls and enforce per-tenant token budgets.",
                "category": "security_compliance",
                "priority": "medium",
                "rationale": "Recommended cost and privacy control for LLM-enabled systems.",
            },
        ],
    ),
    DomainProfile(
        name="B2B SaaS & Enterprise Workflow",
        keywords=(
            "saas",
            "tenant",
            "multi-tenant",
            "workspace",
            "sso",
            "rbac",
            "crm",
            "erp",
            "portal",
            "workflow",
            "onboarding",
            "b2b",
            "admin",
            "reporting",
        ),
        compliance_frameworks=("SOC 2", "GDPR", "ISO 27001"),
        required_dimensions=("auth_roles", "tenancy", "integrations", "timeline_budget", "deployment"),
        suggested_defaults=[
            {
                "title": "Tenant Data Isolation & Role-Based Permissions",
                "description": "Enforce strict workspace-scoped authorization across API endpoints and exports.",
                "category": "security_compliance",
                "priority": "high",
                "rationale": "Recommended baseline for B2B multi-workspace SaaS applications.",
            },
            {
                "title": "CSV / PDF Reporting & Audit Export",
                "description": "Allow workspace administrators to export scoped records and activity logs.",
                "category": "functional",
                "priority": "medium",
                "rationale": "System-suggested enterprise usability feature.",
            },
        ],
    ),
]

DEFAULT_DOMAIN_PROFILE = DomainProfile(
    name="General Web & Software Platform",
    keywords=(),
    compliance_frameworks=("GDPR", "OWASP ASVS"),
    required_dimensions=("auth_roles", "integrations", "deployment", "timeline_budget", "scale"),
    suggested_defaults=[
        {
            "title": "Automated Health Checks & Structured Error Logging",
            "description": "Expose service health endpoints and capture structured diagnostic logs without leaking secrets.",
            "category": "non_functional",
            "priority": "medium",
            "rationale": "System-suggested operational readiness practice.",
        },
        {
            "title": "Responsive Desktop, Tablet & Mobile Layout",
            "description": "Ensure core workflows remain accessible and usable across desktop and mobile viewports.",
            "category": "non_functional",
            "priority": "medium",
            "rationale": "System-suggested UX accessibility standard.",
        },
    ],
)
