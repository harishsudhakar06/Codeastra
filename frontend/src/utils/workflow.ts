import type { ProjectSummary } from "../types";

export interface WorkflowStageDef {
  stage: number;
  key: string;
  shortTitle: string;
  title: string;
  description: string;
  whatYouAreDoing: string;
  needsReviewText: string;
  onContinueText: string;
  subpath: string;
}

export const WORKFLOW_STAGES: WorkflowStageDef[] = [
  {
    stage: 1,
    key: "setup",
    shortTitle: "Project Creation",
    title: "Stage 1: Project Creation",
    description: "Define project title, client or organization, domain profile, and high-level goal.",
    whatYouAreDoing: "Establishing the project workspace and baseline client context.",
    needsReviewText: "Ensure the project title, client/organization name, and domain profile are accurate.",
    onContinueText: "Saves project metadata and opens Stage 2 to paste or upload the raw client request.",
    subpath: "setup",
  },
  {
    stage: 2,
    key: "request",
    shortTitle: "Client Request",
    title: "Stage 2: Client Request Submission",
    description: "Submit the original unstructured client request, stakeholder context, and constraints.",
    whatYouAreDoing: "Capturing the exact original client request alongside optional timeline and budget constraints.",
    needsReviewText: "Provide a client request (min 15 chars) and run analysis to generate initial findings.",
    onContinueText: "Opens Stage 3 to inspect extracted, missing, ambiguous, conflicting, and suggested requirements.",
    subpath: "request",
  },
  {
    stage: 3,
    key: "analysis",
    shortTitle: "Requirement Analysis",
    title: "Stage 3: Requirement Analysis",
    description: "Review extracted requirements, gaps, ambiguities, conflicts, and AI suggestions.",
    whatYouAreDoing: "Validating how ClarityFlow classified client statements versus system suggestions.",
    needsReviewText: "Inspect confirmed items, open gaps, conflicts, and accept or reject system suggestions.",
    onContinueText: "Advances to Stage 4 to answer or explicitly defer generated client clarification questions.",
    subpath: "analysis",
  },
  {
    stage: 4,
    key: "clarifications",
    shortTitle: "Clarification Resolution",
    title: "Stage 4: Clarification Resolution",
    description: "Answer client clarification questions or explicitly defer unresolved items.",
    whatYouAreDoing: "Resolving missing specifications, ambiguities, and contradictions with client input.",
    needsReviewText: "Answer every pending question or explicitly mark remaining items as deferred/unresolved.",
    onContinueText: "Unlocks Stage 5 so you can review and confirm the resulting deliverables checklist.",
    subpath: "clarifications",
  },
  {
    stage: 5,
    key: "deliverables",
    shortTitle: "Deliverables Review",
    title: "Stage 5: Deliverables Review",
    description: "Review proposed deliverables, dependencies, acceptance criteria, and confirm scope.",
    whatYouAreDoing: "Distinguishing proposed deliverables from client-confirmed delivery milestones.",
    needsReviewText: "Review dependencies and acceptance criteria, confirm applicable deliverables, then confirm the checklist.",
    onContinueText: "Locks in deliverables review and opens Stage 6 to refine the 8-section Project Brief.",
    subpath: "deliverables",
  },
  {
    stage: 6,
    key: "brief",
    shortTitle: "Editable Project Brief",
    title: "Stage 6: Editable Project Brief",
    description: "Edit and review all eight project brief sections with autosave and revision tracking.",
    whatYouAreDoing: "Refining each structured section of the Project Brief before final sign-off.",
    needsReviewText: "Review or edit sections as needed and save or mark the brief reviewed.",
    onContinueText: "Proceeds to Stage 7 for the complete Final Review, uncertainty audit, and PDF export.",
    subpath: "brief",
  },
  {
    stage: 7,
    key: "review",
    shortTitle: "Final Review & Export",
    title: "Stage 7: Final Review and Export",
    description: "Inspect the complete brief preview, unresolved uncertainties, and export Copy or PDF.",
    whatYouAreDoing: "Conducting final scope readiness review across confirmed scope and open risks.",
    needsReviewText: "Verify confirmed scope, open/deferred uncertainties, and unapproved suggestions before exporting.",
    onContinueText: "Download the formatted PDF brief or copy structured Markdown for stakeholder handoff.",
    subpath: "review",
  },
];

export function getStageDef(stageNumber: number): WorkflowStageDef {
  return WORKFLOW_STAGES.find((s) => s.stage === stageNumber) || WORKFLOW_STAGES[0];
}

export function getStagePath(stageNumber: number, projectId?: string | null): string {
  const def = getStageDef(stageNumber);
  if (!projectId) {
    if (stageNumber === 1) return "/app/projects/new";
    return `/app/${def.subpath === "request" ? "request-input" : def.subpath}`;
  }
  return `/app/projects/${projectId}/${def.subpath}`;
}

export function getResumeStagePath(project: Pick<ProjectSummary, "id" | "workflow_stage" | "max_unlocked_stage">): string {
  const stage = Math.max(1, Math.min(project.workflow_stage || 1, project.max_unlocked_stage || 7));
  return getStagePath(stage, project.id);
}
