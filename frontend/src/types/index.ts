export type UserRole = "client" | "team";

export type ClarificationMode = "guided" | "quick" | "autonomous";

export interface AlternativeOption {
  id: string;
  topic: string;
  title: string;
  meaning: string;
  main_functionality: string[];
  additional_requirements: string[];
  benefits: string[];
  limitations: string[];
  open_questions: string[];
  is_ai_generated: boolean;
  selected: boolean;
  status: string;
}

export interface PrototypeBlock {
  zone: string;
  title: string;
  badge_type: "confirmed_requirement" | "suggested_element" | "requires_confirmation" | string;
  requires_confirmation: boolean;
  items: string[];
}

export interface PrototypeConcept {
  id: string;
  title: string;
  concept_type: string;
  summary: string;
  status: string;
  notes?: string;
  blocks: PrototypeBlock[];
}

export interface DemoSample {
  id: string;
  title: string;
  domain_hint: string;
  raw_text: string;
  description: string;
}

export interface PublicDemoAnalysis {
  project_title: string;
  clarification_mode: ClarificationMode;
  raw_text: string;
  domain: string;
  detected_context: Record<string, unknown>;
  certainty_score: number;
  metrics: Record<string, unknown>;
  requirements: Array<{
    code: string;
    title: string;
    description: string;
    category: string;
    priority: string;
    status: RequirementStatus | string;
    source: string;
    confidence: number;
    rationale: string;
    source_statement?: string;
    source_start?: number;
    source_end?: number;
    source_location?: string;
    stakeholder_role?: string;
  }>;
  questions: Array<{
    question_text: string;
    why_it_matters: string;
    priority: string;
    suggested_options: string[];
    related_requirement_code?: string;
  }>;
  alternatives: AlternativeOption[];
  prototype_concepts: PrototypeConcept[];
  deliverables: Array<{
    code: string;
    title: string;
    description: string;
    phase: string;
    priority: string;
  }>;
  brief_sections: Record<string, string>;
  nlp_mode: string;
}

export type ProjectStatus = "draft" | "needs_clarification" | "in_review" | "scoped";

export type RequirementCategory =
  | "functional"
  | "non_functional"
  | "security_compliance"
  | "integration"
  | "constraint"
  | "user_role";

export type RequirementPriority = "critical" | "high" | "medium" | "low";

export type RequirementStatus =
  | "confirmed"
  | "inferred"
  | "client_selected"
  | "missing"
  | "ambiguous"
  | "conflicting"
  | "unresolved"
  | "suggested";

export type RequirementSource =
  | "client_explicit"
  | "system_inferred"
  | "client_clarification"
  | "system_suggested"
  | "team_refined";

export type QuestionStatus =
  | "pending"
  | "answered"
  | "approved"
  | "rejected"
  | "deferred"
  | "unresolved"
  | "not_applicable"
  | "cancelled"
  | "dismissed";

export type ApprovalState =
  | "client_stated"
  | "inferred"
  | "extracted"
  | "suggested"
  | "proposed"
  | "client_selected"
  | "approved"
  | "rejected"
  | "deferred"
  | "implemented"
  | "verified";

export interface DomainCatalogItem {
  name: string;
  subdomains: string[];
  modules: string[];
  default_roles: string[];
}

export interface BulkActionResult {
  action: string;
  updated_count: number;
  skipped_count: number;
  updated_ids: string[];
  skipped_reasons: Array<{ id?: string; code?: string; reason: string }>;
  message: string;
}

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  organization: string;
  job_title: string;
  is_active: boolean;
  notification_preferences: Record<string, boolean>;
  created_at: string;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  expires_at: string;
  user: User;
}

export interface ForgotPasswordResponse {
  message: string;
  email_delivery_configured?: boolean;
  dev_reset_token?: string | null;
  reset_url?: string | null;
}

export interface RequirementRelationship {
  relationship_type:
    | "direct_contradiction"
    | "operational_conflict"
    | "conditional_conflict"
    | "feasibility_concern"
    | "dependency"
    | "duplicate"
    | "missing_prerequisite";
  severity: string;
  source_id: string | null;
  source_code: string | null;
  source_title: string | null;
  target_id: string | null;
  target_code: string | null;
  target_title: string | null;
  explanation: string;
}

export interface ProjectSummary {
  id: string;
  title: string;
  client_name: string;
  domain: string;
  summary: string;
  status: ProjectStatus;
  certainty_score: number;
  extraction_confidence: number;
  requirement_completeness: number;
  conflict_count?: number;
  conflict_severity: number;
  risk_count?: number;
  risk_severity?: string;
  clarification_progress: number;
  deliverable_approval_progress?: number;
  certainty_explanation: string;
  metrics_breakdown?: Record<string, { value?: number | null; display?: string; formula?: string; severity?: string; count?: number; score?: number; components?: Record<string, unknown> }>;
  workflow_stage: number;
  completed_stages: number[];
  max_unlocked_stage: number;
  deliverables_confirmed: boolean;
  brief_reviewed: boolean;
  last_brief_saved_at: string | null;
  detected_context: Record<string, unknown>;
  clarification_mode?: ClarificationMode;
  interaction_preferences?: {
    skip_count?: number;
    prefer_plain_language?: boolean;
    detail_level?: "concise" | "standard" | "detailed" | string;
  };
  alternatives?: AlternativeOption[];
  prototype_concepts?: PrototypeConcept[];
  owner_id: string;
  assigned_team_id: string | null;
  my_role?: "owner" | "developer" | string;
  version?: number;
  slot_answers?: Record<string, { answer?: string; selected_option?: string; question_id?: string; updated_at?: string }>;
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
  confirmed_count: number;
  inferred_count?: number;
  pending_questions_count: number;
  deferred_questions_count: number;
  open_issues_count: number;
  unapproved_suggestions_count: number;
  deliverables_completed: number;
  deliverables_confirmed_count: number;
  deliverables_deferred_count?: number;
  deliverables_rejected_count?: number;
  deliverables_verified_count?: number;
  deliverables_total: number;
  can_access_technical_view?: boolean;
  delivery_status?: "not_handed_over" | "in_progress" | "ready_for_review" | "completed" | "on_hold" | string;
  handed_over_at?: string | null;
  closure_submitted_at?: string | null;
  closure_completed_at?: string | null;
  closure_completed_by_name?: string;
  closure_notes?: string;
}

export interface DeliverySummary {
  delivery_status: "not_handed_over" | "in_progress" | "ready_for_review" | "completed" | "on_hold" | string;
  is_scope_approved: boolean;
  approved_scope_version?: number | null;
  brief_approved_at?: string | null;
  handed_over_at?: string | null;
  closure_submitted_at?: string | null;
  closure_completed_at?: string | null;
  closure_completed_by_name?: string;
  closure_notes?: string;
  total_requirements_count: number;
  confirmed_requirements_count: number;
  outstanding_requirements_count: number;
  critical_conflicts_count: number;
  active_deliverables_count: number;
  completed_deliverables_count: number;
  verified_deliverables_count: number;
  outstanding_deliverables_count: number;
  dependency_links_count: number;
  open_impact_flags_count: number;
  pending_questions_count: number;
  pending_change_requests_count: number;
  can_mark_completed: boolean;
  blocking_reasons: string[];
}

export interface ProjectRequestDoc {
  id: string;
  project_id: string;
  submitted_by_id: string;
  raw_text: string;
  stakeholder_notes: string;
  target_timeline: string;
  budget_range: string;
  analysis_metadata: Record<string, unknown>;
  version: number;
  created_at: string;
}

export interface Requirement {
  id: string;
  project_id: string;
  request_id: string | null;
  code: string;
  title: string;
  description: string;
  category: RequirementCategory;
  priority: RequirementPriority;
  status: RequirementStatus;
  source: RequirementSource;
  rationale: string;
  source_statement?: string;
  source_start?: number;
  source_end?: number;
  source_location?: string;
  stakeholder_role?: string;
  requirement_type?: string;
  provenance?: string;
  approval_status?: ApprovalState | string;
  priority_rationale?: string;
  dependencies?: string[];
  conflict_with_id: string | null;
  confidence: number;
  version?: number;
  created_at: string;
  updated_at: string;
}

export interface ClarificationQuestion {
  id: string;
  project_id: string;
  requirement_id: string | null;
  question_text: string;
  category: string;
  priority: RequirementPriority;
  slot_name?: string;
  reason: string;
  options: string[];
  status: QuestionStatus;
  answer_text: string | null;
  selected_option: string | null;
  answered_by_id: string | null;
  answered_at: string | null;
  created_at: string;
}

export interface DeliverableApprovalEvent {
  action: string;
  actor: string;
  actor_id?: string;
  timestamp: string;
  previous_status: string;
  new_status: string;
  version?: number;
  notes?: string;
}

export interface Deliverable {
  id: string;
  project_id: string;
  requirement_id: string | null;
  code?: string;
  title: string;
  description: string;
  phase: string;
  priority: RequirementPriority;
  priority_rationale?: string;
  acceptance_criteria: string;
  dependencies: string;
  related_requirement_codes?: string[];
  is_completed: boolean;
  is_confirmed: boolean;
  approval_status?: ApprovalState | string;
  approval_history?: DeliverableApprovalEvent[];
  estimated_effort?: string;
  source: string;
  due_label: string;
  version?: number;
  created_at: string;
  updated_at: string;
}

export interface ProjectBriefRevision {
  id: string;
  brief_id: string;
  project_id: string;
  version: number;
  change_type: string;
  change_summary: string;
  changed_by_id: string | null;
  changed_by_name: string;
  sections_snapshot: Record<string, string>;
  created_at: string;
}

export interface ProjectBrief {
  id: string;
  project_id: string;
  executive_summary: string;
  project_context: string;
  confirmed_scope: string;
  open_questions_summary: string;
  risks_and_conflicts: string;
  deliverables_summary: string;
  timeline_and_budget: string;
  next_steps: string;
  reviewed_sections: string[];
  manual_edited_sections?: string[];
  pending_sync_updates?: Record<string, string>;
  autosaved_at?: string | null;
  approved_at?: string | null;
  approved_by_id?: string | null;
  approved_by_name?: string;
  approved_project_version?: number | null;
  approved_scope_snapshot?: {
    confirmed_requirements_count?: number;
    total_requirements_count?: number;
    unresolved_questions_at_approval?: Array<{ id?: string; question?: string; status?: string }>;
    open_issues_at_approval?: Array<{ code?: string; title?: string; status?: string }>;
    approval_notes?: string;
    approved_by_email?: string;
  };
  version: number;
  last_edited_by_id: string | null;
  updated_at: string;
  revisions?: ProjectBriefRevision[];
}

export interface ActivityLog {
  id: string;
  project_id: string;
  actor_id: string | null;
  actor_name: string;
  action_type: string;
  summary: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  project_id: string | null;
  title: string;
  message: string;
  level: "info" | "warning" | "success" | "action_required";
  link_path: string;
  is_read: boolean;
  created_at: string;
}

export type FindingClassification =
  | "confirmed"
  | "ambiguous"
  | "missing"
  | "conflicting"
  | "duplicate"
  | "inferred"
  | "incomplete_spec";

export type ConfidenceBand = "High" | "Medium" | "Low";
export type FindingReviewStatus = "pending" | "accepted" | "rejected" | "edited";

export interface Finding {
  id: string;
  project_id: string;
  requirement_id: string | null;
  request_id: string | null;
  finding_key: string;
  classification: FindingClassification | string;
  title: string;
  description: string;
  source_quote: string;
  reason: string;
  severity: RequirementPriority | string;
  confidence_band: ConfidenceBand | string;
  review_status: FindingReviewStatus | string;
  slot_name?: string;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface FindingsBulkAcceptResult {
  accepted_count: number;
  skipped_count: number;
  accepted_ids: string[];
  skipped_reasons: Array<{ id?: string; reason: string }>;
  message: string;
}

export type NodeType = "requirement" | "decision" | "deliverable" | "brief_section";
export type LinkType = "depends_on" | "requires" | "implements" | "informs" | "blocks";
export type LinkStatus = "proposed" | "confirmed" | "rejected";

export interface RequirementLink {
  id: string;
  project_id: string;
  source_type: NodeType | string;
  source_id: string;
  source_label: string;
  target_type: NodeType | string;
  target_id: string;
  target_label: string;
  link_type: LinkType | string;
  origin: string;
  status: LinkStatus | string;
  reason: string;
  created_by_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface RequirementVersion {
  id: string;
  project_id: string;
  requirement_id: string;
  requirement_code: string;
  version_number: number;
  action: "created" | "updated" | "status_changed" | "deleted" | string;
  title: string;
  description: string;
  status: string;
  priority: string;
  changed_by_id: string | null;
  changed_by_name: string;
  change_summary: string;
  created_at: string;
}

export interface ImpactFlag {
  id: string;
  project_id: string;
  trigger_requirement_id: string | null;
  trigger_code: string;
  target_type: NodeType | string;
  target_id: string;
  target_label: string;
  severity_flag: "review_needed" | "possibly_affected" | string;
  path_json: Array<Record<string, unknown>>;
  path_explanation: string;
  status: "open" | "resolved" | "dismissed" | string;
  created_at: string;
  resolved_at: string | null;
}

export interface ImpactPreviewItem {
  target_type: string;
  target_id: string;
  target_label: string;
  severity_flag: "review_needed" | "possibly_affected" | string;
  depth: number;
  path_json: Array<Record<string, unknown>>;
  path_explanation: string;
}

export interface ImpactPreview {
  trigger_id: string;
  trigger_label: string;
  affected_count: number;
  impacts: ImpactPreviewItem[];
}

export type BudgetFeasibilityStatus =
  | "Realistic"
  | "Tight"
  | "Underestimated"
  | "Unrealistic"
  | "Insufficient Information";

export interface BudgetAssessment {
  client_budget_display: string;
  currency: string;
  estimated_min: number | null;
  estimated_max: number | null;
  estimated_range_display: string;
  feasibility_status: BudgetFeasibilityStatus | string;
  difference_summary: string;
  cost_drivers: string[];
  high_cost_items: string[];
  cost_reduction_suggestions: string[];
  timeline_budget_joint_assessment: string;
  timeline_budget_explanation: string;
  assumptions: string[];
  disclaimer: string;
  parameters_used: Record<string, unknown>;
}

export interface BudgetEstimationConfig {
  id: string;
  domain: string;
  base_setup_cost_usd: number;
  per_module_cost_usd: number;
  per_role_cost_usd: number;
  per_integration_cost_usd: number;
  security_compliance_multiplier: number;
  testing_overhead_pct: number;
  deployment_buffer_pct: number;
  multi_branch_multiplier: number;
  rush_timeline_multiplier: number;
  notes: string;
}

export interface ReadinessCheck {
  dimension: string;
  status: "pass" | "warn" | "fail" | string;
  detail: string;
}

export interface ProjectReadiness {
  readiness_state:
    | "Ready for development planning"
    | "Ready with outstanding decisions"
    | "Needs further clarification"
    | "Not ready due to critical unresolved issues"
    | string;
  health_status?: "Healthy" | "Attention Needed" | "At Risk" | string;
  summary: string;
  blocking_reasons: string[];
  warnings: string[];
  recommended_actions: string[];
  checks: ReadinessCheck[];
}

export interface ExpertContactSummary {
  id: string;
  full_name: string;
  domain: string;
  specialization: string;
  location: string;
  experience_years: number;
  availability: string;
  phone_number: string;
  is_verified: boolean;
}

export interface ExpertRecommendation {
  key: string;
  expertise: string;
  reason: string;
  areas_for_review: string[];
  related_requirement_codes: string[];
  related_question_ids: string[];
  importance: "important" | "optional" | string;
  suggested_next_action: string;
  decision_status: "active" | "acknowledged" | "deferred" | "dismissed" | string;
  disclaimer: string;
  verified_contacts: ExpertContactSummary[];
  no_verified_contact_note: string;
}

export interface DeveloperPlan {
  complexity_level: string;
  recommended_roles: Array<{ role: string; count: number; skills: string[]; why: string }>;
  architecture_options: string[];
  technical_dependencies_count: number;
  key_integrations: string[];
  security_considerations: string[];
  indicative_note: string;
}

export interface RequirementModuleGroup {
  module_name: string;
  requirement_ids: string[];
  requirement_count: number;
  confirmed_count: number;
  needs_attention_count: number;
  conflicting_count: number;
  missing_count: number;
  ambiguous_count: number;
  inferred_count: number;
  suggested_count: number;
  dependency_count: number;
  review_summary: string;
  unresolved_issues: string[];
}

export interface RequirementGroupsData {
  total_requirements: number;
  confirmed_count: number;
  ambiguous_count: number;
  missing_count: number;
  conflicting_count: number;
  inferred_count: number;
  suggested_count: number;
  unresolved_count: number;
  functional_group_count: number;
  critical_attention_count: number;
  needs_confirmation_count: number;
  clearly_understood_count: number;
  attention_items_count: number;
  review_summary_text: string;
  level_1_critical_ids: string[];
  level_2_needs_confirmation_ids: string[];
  level_3_clear_ids: string[];
  groups: RequirementModuleGroup[];
}

export interface ChangeRequestItem {
  id: string;
  project_id: string;
  baseline_version: number;
  change_type: "add" | "modify" | "remove" | string;
  target_requirement_code: string;
  title: string;
  description: string;
  justification: string;
  affected_requirement_codes: string[];
  affected_deliverable_codes: string[];
  proposed_acceptance_criteria: string[];
  effort_impact_summary: string;
  budget_impact_summary: string;
  timeline_impact_summary: string;
  status: "pending" | "approved" | "rejected" | string;
  requested_by_name: string;
  reviewed_by_name: string;
  decision_notes: string;
  reviewed_at: string | null;
  created_at: string;
}

export interface TraceabilityRow {
  requirement_id: string;
  requirement_code: string;
  requirement_title: string;
  requirement_status: string;
  deliverable_codes: string[];
  deliverable_titles: string[];
  acceptance_criteria: string;
  criteria_status: "confirmed" | "attached_pending_approval" | "proposed" | string;
  proposed_criteria: string[];
  is_vague_spec: boolean;
  is_mapped: boolean;
}

export interface DecisionRegisterEntry {
  category: string;
  item: string;
  rationale: string;
  actor: string;
  timestamp: string;
  status: string;
}

export interface DecisionRegisterData {
  confirmed_count: number;
  rejected_count: number;
  undecided_count: number;
  assumptions_count: number;
  entries: DecisionRegisterEntry[];
}

export interface ProjectDetail extends ProjectSummary {
  requests: ProjectRequestDoc[];
  requirements: Requirement[];
  findings?: Finding[];
  clarifications: ClarificationQuestion[];
  deliverables: Deliverable[];
  brief: ProjectBrief | null;
  activities: ActivityLog[];
  links?: RequirementLink[];
  requirement_versions?: RequirementVersion[];
  impact_flags?: ImpactFlag[];
  budget_assessment?: BudgetAssessment | null;
  readiness_assessment?: ProjectReadiness | null;
  expert_recommendations?: ExpertRecommendation[];
  developer_recommendations?: DeveloperPlan | null;
  requirement_groups?: RequirementGroupsData | null;
  is_scope_frozen?: boolean;
  approved_scope_version?: number | null;
  project_health_status?: string;
  change_requests?: ChangeRequestItem[];
  traceability_matrix?: TraceabilityRow[];
  decision_register?: DecisionRegisterData | null;
  delivery_summary?: DeliverySummary | null;
}

export interface RequestDiffItem {
  code: string | null;
  title: string;
  status: string;
  priority: string;
  reason: string;
}

export interface RequestDiffChangeItem {
  code: string | null;
  existing_title: string;
  new_title: string;
  detail: string;
}

export interface RequestPreviewResponse {
  added: RequestDiffItem[];
  changed: RequestDiffChangeItem[];
  removed: RequestDiffItem[];
  possible_duplicates: RequestDiffChangeItem[];
  protected_kept: RequestDiffItem[];
  answered_questions_skipped: number;
  sentences_total: number;
  sentences_processed: number;
  was_truncated: boolean;
}

export interface ProjectMember {
  id: string;
  project_id: string;
  user_id: string;
  full_name: string;
  email: string;
  role: "owner" | "developer" | string;
  invited_by_id: string | null;
  created_at: string;
}

export interface ProjectInvite {
  id: string;
  project_id: string;
  role: string;
  expires_at: string;
  used_at: string | null;
  used_by_id: string | null;
  created_at: string;
  invite_token?: string | null;
  invite_url?: string | null;
}

export interface InvitePreview {
  project_id: string;
  project_title: string;
  domain: string;
  role: string;
  expires_at: string;
  invited_by_name: string;
}

export interface AcceptInviteResult {
  project_id: string;
  project_title: string;
  role: string;
  message: string;
}

export interface AnalysisRunResponse {
  project: ProjectSummary;
  request: ProjectRequestDoc;
  extracted_count: number;
  confirmed_count: number;
  inferred_count?: number;
  suggested_count: number;
  missing_count: number;
  ambiguous_count: number;
  conflicting_count: number;
  questions_generated: number;
  deliverables_generated: number;
  certainty_score: number;
  nlp_pipeline_mode: string;
  diff_report?: RequestPreviewResponse | null;
}

export interface DashboardData {
  role: string;
  total_projects: number;
  projects_requiring_clarification: number;
  confirmed_requirements: number;
  pending_questions: number;
  average_certainty_score: number;
  status_breakdown: Record<RequirementStatus, number>;
  projects: ProjectSummary[];
  recent_activity: ActivityLog[];
  notifications: NotificationItem[];
  unread_notifications: number;
}

export interface AssistantActionLink {
  label: string;
  to: string;
}

export interface TeamRoleItem {
  role: string;
  count: string;
  why: string;
}

export interface TeamRecommendationOut {
  tier_label: string;
  indicative_note: string;
  roles: TeamRoleItem[];
  tech_stack: string[];
}

export interface ExpertProfileOut {
  id: string;
  full_name: string;
  phone_number: string;
  email: string;
  domain: string;
  specialization: string;
  location: string;
  experience_years: number;
  availability: string;
  bio_note: string;
}

export interface ExpertAdminOut extends ExpertProfileOut {
  is_verified: boolean;
  consent_to_list: boolean;
  created_at: string;
  updated_at: string;
}

export interface KnowledgeEntryOut {
  id: string;
  domain: string;
  topic: string;
  keywords: string[];
  question_patterns: string[];
  answer_summary: string;
  example_text: string;
  recommended_roles: string[];
  is_active: boolean;
  created_at: string;
}

export interface AssistantChatResponse {
  reply: string;
  intent: string;
  detected_domain: string;
  confidence_label: string;
  suggested_questions: string[];
  suggested_actions: AssistantActionLink[];
  team_recommendation: TeamRecommendationOut | null;
  expert_matches: ExpertProfileOut[];
  no_expert_note: string;
  updated_context: Record<string, unknown>;
}
