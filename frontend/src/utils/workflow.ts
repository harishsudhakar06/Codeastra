import type { ProjectSummary } from "../types";

export interface WorkflowStageDef {
  stage: number;
  displayStep: number;
  key: string;
  shortTitle: string;
  title: string;
  description: string;
  subpath: string;
}

/**
 * Canonical 6-step product journey mapped cleanly onto backend stage numbers
 * (backend Stage 5 deliverables remains directly accessible without blocking Brief or Export).
 */
export const WORKFLOW_STAGES: WorkflowStageDef[] = [
  {
    stage: 1,
    displayStep: 1,
    key: "setup",
    shortTitle: "Start Project",
    title: "Step 1: Start a Project",
    description: "Name your project, identify the client or organization, and optionally choose a domain.",
    subpath: "setup",
  },
  {
    stage: 2,
    displayStep: 2,
    key: "request",
    shortTitle: "Analyze Request",
    title: "Step 2: Analyze Client Request",
    description: "Paste the client email, notes, RFP, or rough idea and click Analyze Request.",
    subpath: "request",
  },
  {
    stage: 3,
    displayStep: 3,
    key: "analysis",
    shortTitle: "Review Analysis",
    title: "Step 3: Review the Analysis",
    description: "Inspect confirmed scope, assumptions, missing details, conflicts, and risks.",
    subpath: "analysis",
  },
  {
    stage: 4,
    displayStep: 4,
    key: "clarifications",
    shortTitle: "Clarify Gaps",
    title: "Step 4: Clarify Requirements",
    description: "Answer targeted questions or mark nonessential items as pending without blocking.",
    subpath: "clarifications",
  },
  {
    stage: 6,
    displayStep: 5,
    key: "brief",
    shortTitle: "Project Brief",
    title: "Step 5: Generate Project Brief",
    description: "Review and refine the complete structured project brief and deliverables.",
    subpath: "brief",
  },
  {
    stage: 7,
    displayStep: 6,
    key: "review",
    shortTitle: "Export & Track",
    title: "Step 6: Export and Track",
    description: "Download the formatted PDF brief, verify readiness, and inspect version changes.",
    subpath: "review",
  },
];

export function getStageDef(stageNumber: number): WorkflowStageDef {
  if (stageNumber === 5) {
    return WORKFLOW_STAGES[4];
  }
  return WORKFLOW_STAGES.find((s) => s.stage === stageNumber) || WORKFLOW_STAGES[0];
}

export function getNextWorkflowStage(stageNumber: number): WorkflowStageDef | null {
  if (stageNumber === 5) return WORKFLOW_STAGES[4];
  const idx = WORKFLOW_STAGES.findIndex((s) => s.stage === stageNumber);
  if (idx >= 0 && idx < WORKFLOW_STAGES.length - 1) {
    return WORKFLOW_STAGES[idx + 1];
  }
  return null;
}

export function getPrevWorkflowStage(stageNumber: number): WorkflowStageDef | null {
  if (stageNumber === 5) return WORKFLOW_STAGES[3];
  const idx = WORKFLOW_STAGES.findIndex((s) => s.stage === stageNumber);
  if (idx > 0) {
    return WORKFLOW_STAGES[idx - 1];
  }
  return null;
}

export function getStagePath(stageNumber: number, projectId?: string | null): string {
  if (stageNumber === 5) {
    return projectId ? `/app/projects/${projectId}/deliverables` : "/app/deliverables";
  }
  const def = getStageDef(stageNumber);
  if (!projectId) {
    if (stageNumber === 1) return "/app/projects/new";
    return `/app/${def.subpath === "request" ? "request-input" : def.subpath}`;
  }
  return `/app/projects/${projectId}/${def.subpath}`;
}

export function getResumeStagePath(
  project: Pick<ProjectSummary, "id" | "workflow_stage" | "max_unlocked_stage">
): string {
  const stage = Math.max(1, Math.min(project.workflow_stage || 1, project.max_unlocked_stage || 7));
  return getStagePath(stage, project.id);
}
