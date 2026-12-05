import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  Sparkles,
  UserCheck,
} from "lucide-react";
import type { ProjectStatus, RequirementStatus } from "../types";

const REQ_STATUS_META: Record<
  RequirementStatus,
  { label: string; icon: typeof CheckCircle2 }
> = {
  confirmed: { label: "Confirmed", icon: CheckCircle2 },
  client_selected: { label: "Client-selected", icon: UserCheck },
  missing: { label: "Missing", icon: HelpCircle },
  ambiguous: { label: "Ambiguous", icon: AlertTriangle },
  conflicting: { label: "Conflicting", icon: AlertCircle },
  unresolved: { label: "Unresolved", icon: Clock },
  suggested: { label: "Suggested (AI)", icon: Sparkles },
};

export function RequirementStatusBadge({ status }: { status: RequirementStatus }) {
  const meta = REQ_STATUS_META[status] || { label: status, icon: Clock };
  const Icon = meta.icon;
  return (
    <span className={`badge badge-${status}`}>
      <Icon size={12} aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}

const PROJECT_STATUS_META: Record<ProjectStatus, { label: string; className: string }> = {
  draft: { label: "Draft", className: "badge-unresolved" },
  needs_clarification: { label: "Needs Clarification", className: "badge-missing" },
  in_review: { label: "In Review", className: "badge-client_selected" },
  scoped: { label: "Scoped", className: "badge-confirmed" },
};

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  const meta = PROJECT_STATUS_META[status] || { label: status, className: "badge-neutral" };
  return <span className={`badge ${meta.className}`}>{meta.label}</span>;
}

export function PriorityBadge({ priority }: { priority: string }) {
  const styles: Record<string, string> = {
    critical: "badge-conflicting",
    high: "badge-missing",
    medium: "badge-client_selected",
    low: "badge-unresolved",
  };
  return (
    <span className={`badge ${styles[priority] || "badge-neutral"}`}>
      {priority.charAt(0).toUpperCase() + priority.slice(1)}
    </span>
  );
}
