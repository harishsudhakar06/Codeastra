import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  Sparkles,
} from "lucide-react";
import { useI18n } from "../context/LanguageContext";
import type { ProjectStatus, RequirementStatus } from "../types";

export const STATUS_EXPLANATIONS: Array<{
  status: string;
  label: string;
  meaning: string;
}> = [
  {
    status: "confirmed",
    label: "Confirmed",
    meaning: "Explicitly stated by the client or answered and verified during clarification.",
  },
  {
    status: "inferred",
    label: "Inferred",
    meaning: "Derived from stakeholder notes or indirect cues — requires explicit confirmation before locking scope.",
  },
  {
    status: "missing",
    label: "Needs Clarification",
    meaning: "Important specification is missing or wording is too vague to estimate reliably.",
  },
  {
    status: "conflicting",
    label: "Conflict",
    meaning: "Contradicts another stated requirement, budget, or delivery constraint.",
  },
  {
    status: "suggested",
    label: "Suggested",
    meaning: "AI assumption or domain recommendation — never treated as approved scope unless confirmed.",
  },
  {
    status: "unresolved",
    label: "Pending",
    meaning: "Acknowledged open decision or skipped optional question preserved for follow-up.",
  },
];

const REQ_STATUS_META: Record<
  RequirementStatus,
  { label: string; title: string; icon: typeof CheckCircle2 }
> = {
  confirmed: {
    label: "Confirmed",
    title: "Explicitly stated or verified by the client.",
    icon: CheckCircle2,
  },
  inferred: {
    label: "Inferred",
    title: "Derived assumption from notes or indirect phrasing — confirm explicitly before locking scope.",
    icon: AlertTriangle,
  },
  client_selected: {
    label: "Confirmed",
    title: "Selected by the client during clarification.",
    icon: CheckCircle2,
  },
  missing: {
    label: "Needs Clarification",
    title: "Required domain detail not yet specified in the client request.",
    icon: HelpCircle,
  },
  ambiguous: {
    label: "Needs Clarification",
    title: "Vague or subjective wording that needs measurable criteria.",
    icon: AlertTriangle,
  },
  conflicting: {
    label: "Conflict",
    title: "Contradicts another requirement or stated constraint.",
    icon: AlertCircle,
  },
  unresolved: {
    label: "Pending",
    title: "Marked as pending resolution — kept visible in the final brief.",
    icon: Clock,
  },
  suggested: {
    label: "Suggested",
    title: "AI recommendation or assumption — not part of confirmed scope unless approved.",
    icon: Sparkles,
  },
};

export function RequirementStatusBadge({ status }: { status: RequirementStatus }) {
  const { translateStatusLabel } = useI18n();
  const meta = REQ_STATUS_META[status] || {
    label: status,
    title: status,
    icon: Clock,
  };
  const Icon = meta.icon;
  return (
    <span className={`badge badge-${status}`} title={meta.title}>
      <Icon size={12} aria-hidden="true" />
      <span>{translateStatusLabel(status)}</span>
    </span>
  );
}

const PROJECT_STATUS_META: Record<ProjectStatus, { label: string; className: string }> = {
  draft: { label: "Draft", className: "badge-unresolved" },
  needs_clarification: { label: "Needs Clarification", className: "badge-missing" },
  in_review: { label: "In Review", className: "badge-client_selected" },
  scoped: { label: "Brief Ready", className: "badge-confirmed" },
};

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  const { translateProjectStatus } = useI18n();
  const meta = PROJECT_STATUS_META[status] || { label: status, className: "badge-neutral" };
  return <span className={`badge ${meta.className}`}>{translateProjectStatus(status)}</span>;
}

export function PriorityBadge({ priority }: { priority: string }) {
  const { translatePriority } = useI18n();
  const styles: Record<string, string> = {
    critical: "badge-conflicting",
    high: "badge-missing",
    medium: "badge-client_selected",
    low: "badge-unresolved",
  };
  return (
    <span className={`badge ${styles[priority] || "badge-neutral"}`}>
      {translatePriority(priority)}
    </span>
  );
}

const APPROVAL_META: Record<string, { label: string; className: string }> = {
  client_stated: { label: "Client Stated", className: "badge-client_selected" },
  inferred: { label: "Inferred", className: "badge-inferred" },
  extracted: { label: "Extracted", className: "badge-client_selected" },
  suggested: { label: "Suggested", className: "badge-suggested" },
  proposed: { label: "Pending Approval", className: "badge-missing" },
  client_selected: { label: "Confirmed", className: "badge-client_selected" },
  approved: { label: "Confirmed", className: "badge-confirmed" },
  rejected: { label: "Rejected", className: "badge-conflicting" },
  deferred: { label: "Deferred (Open)", className: "badge-unresolved" },
  cancelled: { label: "Cancelled", className: "badge-neutral" },
  implemented: { label: "Implemented", className: "badge-confirmed" },
  verified: { label: "Verified", className: "badge-confirmed" },
};

export function ApprovalStatusBadge({ status }: { status?: string }) {
  const key = status || "proposed";
  const meta = APPROVAL_META[key] || { label: key.replace(/_/g, " "), className: "badge-neutral" };
  return <span className={`badge ${meta.className}`}>{meta.label}</span>;
}
