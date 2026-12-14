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
 * Canonical 5-stage product journey mapped cleanly onto backend stage numbers
 * (backend Stage 5 deliverables remains directly accessible without blocking Brief or Export).
 */
export const WORKFLOW_STAGES: WorkflowStageDef[] = [
  {
    stage: 1,
    displayStep: 1,
    key: "setup",
    shortTitle: "Create Project",
    title: "Step 1: Create Project",
    description: "Name your project, identify the client, and choose a domain or Auto-detect.",
    subpath: "setup",
  },
  {
    stage: 2,
    displayStep: 2,
    key: "request",
    shortTitle: "Add Client Request",
    title: "Step 2: Add Client Request",
    description: "Paste the client email, notes, RFP, or rough idea and run AI Analysis.",
    subpath: "request",
  },
  {
    stage: 3,
    displayStep: 3,
    key: "analysis",
    shortTitle: "AI Analysis",
    title: "Step 3: AI Analysis",
    description: "Inspect confirmed requirements, inferred assumptions, missing details, conflicts, and risks.",
    subpath: "analysis",
  },
  {
    stage: 4,
    displayStep: 4,
    key: "clarifications",
    shortTitle: "Important Decisions",
    title: "Step 4: Resolve Important Decisions",
    description: "Resolve essential decisions; defer optional items cleanly without silently marking them solved.",
    subpath: "clarifications",
  },
  {
    stage: 6,
    displayStep: 5,
    key: "brief",
    shortTitle: "Project Brief & Export",
    title: "Step 5: Project Brief & Export",
    description: "Review all 12 Project Brief sections, manage deliverables, edit, and export PDF.",
    subpath: "brief",
  },
];

export function getStageDef(stageNumber: number): WorkflowStageDef {
  if (stageNumber === 5 || stageNumber === 7) {
    return WORKFLOW_STAGES[4];
  }
  return WORKFLOW_STAGES.find((s) => s.stage === stageNumber) || WORKFLOW_STAGES[0];
}

export function getNextWorkflowStage(stageNumber: number): WorkflowStageDef | null {
  if (stageNumber === 5) return WORKFLOW_STAGES[4];
  if (stageNumber === 7) return null;
  const idx = WORKFLOW_STAGES.findIndex((s) => s.stage === stageNumber);
  if (idx >= 0 && idx < WORKFLOW_STAGES.length - 1) {
    return WORKFLOW_STAGES[idx + 1];
  }
  return null;
}

export function getPrevWorkflowStage(stageNumber: number): WorkflowStageDef | null {
  if (stageNumber === 5 || stageNumber === 7) return WORKFLOW_STAGES[3];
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
  if (stageNumber === 7) {
    return projectId ? `/app/projects/${projectId}/review` : "/app/review";
  }
  const def = getStageDef(stageNumber);
  if (!projectId) {
    if (stageNumber === 1) return "/app/projects/new";
    return `/app/${def.subpath === "request" ? "request-input" : def.subpath}`;
  }
  return `/app/projects/${projectId}/${def.subpath}`;
}

export function getDisplayStepNumber(stage?: number | null): number {
  const s = stage || 1;
  return s >= 5 ? 5 : Math.max(1, s);
}

export function getDisplayStepForPath(pathname: string, fallbackStage?: number | null): number {
  const p = (pathname || "").toLowerCase();
  if (p.includes("/projects/new") || /\/setup(\/|$)/.test(p)) return 1;
  if (/\/(request|request-input)(\/|$)/.test(p)) return 2;
  if (/\/analysis(\/|$)/.test(p)) return 3;
  if (/\/clarifications(\/|$)/.test(p)) return 4;
  if (/\/(brief|deliverables|review|developer-workspace|history)(\/|$)/.test(p)) return 5;
  return getDisplayStepNumber(fallbackStage);
}

export function getResumeStagePath(
  project: Pick<ProjectSummary, "id" | "workflow_stage" | "max_unlocked_stage">
): string {
  const stage = Math.max(1, Math.min(project.workflow_stage || 1, project.max_unlocked_stage || 7));
  return getStagePath(stage, project.id);
}
