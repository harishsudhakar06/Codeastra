import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Lock } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useProjectWorkspace } from "../context/ProjectContext";
import type { ProjectSummary } from "../types";
import {
  getNextWorkflowStage,
  getPrevWorkflowStage,
  getStageDef,
  getStagePath,
  WORKFLOW_STAGES,
} from "../utils/workflow";

interface GuidedWorkflowProps {
  currentStage: number;
  project?: ProjectSummary | null;
  continueLabel?: string;
  continueDisabled?: boolean;
  continueDisabledReason?: string;
  onContinue?: () => Promise<boolean | void> | boolean | void;
  onBack?: () => Promise<void> | void;
  customNeedsReview?: string;
}

export function GuidedWorkflow({
  currentStage,
  project,
  continueLabel,
  continueDisabled = false,
  continueDisabledReason,
  onContinue,
  onBack,
  customNeedsReview,
}: GuidedWorkflowProps) {
  const navigate = useNavigate();
  const { syncProjectSummary, refreshWorkspace } = useProjectWorkspace();
  const [navigating, setNavigating] = useState(false);
  const [navError, setNavError] = useState("");

  const completedStages = project?.completed_stages || [];
  const maxUnlocked = project?.max_unlocked_stage ?? 1;

  const stageDef = getStageDef(currentStage);
  const prevDef = getPrevWorkflowStage(currentStage);
  const nextDef = getNextWorkflowStage(currentStage);

  const isStageCompleted = (stageNum: number) => completedStages.includes(stageNum);
  const completedDisplayCount = WORKFLOW_STAGES.filter((s) => isStageCompleted(s.stage)).length;
  const isStageLocked = (stageNum: number) => {
    if (!project) return stageNum > 1;
    return stageNum > maxUnlocked && !isStageCompleted(stageNum);
  };

  const navigateToStage = async (targetStage: number) => {
    if (isStageLocked(targetStage)) return;
    setNavError("");
    if (project) {
      setNavigating(true);
      try {
        const updated = await api.updateWorkflowStage(project.id, targetStage);
        syncProjectSummary(updated);
        void refreshWorkspace({ silent: true });
        navigate(getStagePath(targetStage, project.id));
      } catch (err) {
        setNavError(
          err instanceof Error ? err.message : `Cannot move to Step ${targetStage} yet.`
        );
      } finally {
        setNavigating(false);
      }
    } else {
      navigate(getStagePath(targetStage, null));
    }
  };

  const handleBack = async () => {
    if (!prevDef) return;
    if (onBack) {
      await onBack();
    }
    await navigateToStage(prevDef.stage);
  };

  const handleContinue = async () => {
    if (!nextDef || continueDisabled) return;
    setNavError("");
    if (onContinue) {
      setNavigating(true);
      try {
        const shouldProceed = await onContinue();
        if (shouldProceed === false) {
          setNavigating(false);
          return;
        }
      } catch (err) {
        setNavError(err instanceof Error ? err.message : "Could not advance to the next step.");
        setNavigating(false);
        return;
      }
      setNavigating(false);
    }
    await navigateToStage(nextDef.stage);
  };

  const canAdvanceToNext = Boolean(
    nextDef &&
      !continueDisabled &&
      (!project ||
        maxUnlocked >= nextDef.stage ||
        isStageCompleted(currentStage) ||
        Boolean(onContinue))
  );

  return (
    <div className="card card-compact" style={{ marginBottom: 20 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 10,
          fontSize: "0.78rem",
          color: "var(--text-muted)",
        }}
      >
        <span>
          <strong style={{ color: "var(--text-primary)" }}>
            Step {stageDef.displayStep} of {WORKFLOW_STAGES.length}
          </strong>{" "}
          — {stageDef.shortTitle}
        </span>
        <span className="mono">
          {completedDisplayCount} / {WORKFLOW_STAGES.length} completed
        </span>
      </div>

      {/* Clean 5-Stage Progress Stepper */}
      <div className="workflow-stepper" role="navigation" aria-label="Project scoping steps">
        {WORKFLOW_STAGES.map((item) => {
          const active =
            item.stage === currentStage ||
            ((currentStage === 5 || currentStage === 7) && item.stage === 6);
          const completed = isStageCompleted(item.stage);
          const locked = isStageLocked(item.stage);

          return (
            <button
              key={item.stage}
              type="button"
              disabled={locked || navigating}
              onClick={() => void navigateToStage(item.stage)}
              title={
                locked
                  ? "Complete the current required input or essential clarification first"
                  : `${item.title}: ${item.description}`
              }
              className={`workflow-step ${active ? "active" : ""} ${
                completed ? "completed" : ""
              } ${locked ? "locked" : ""}`}
              aria-current={active ? "step" : undefined}
            >
              <span className="workflow-step-icon">
                {completed && !active ? (
                  <CheckCircle2 size={14} aria-hidden="true" />
                ) : locked ? (
                  <Lock size={12} aria-hidden="true" />
                ) : (
                  <span className="mono" style={{ fontSize: "0.75rem", fontWeight: 700 }}>
                    {item.displayStep}
                  </span>
                )}
              </span>
              <span className="workflow-step-label">{item.shortTitle}</span>
            </button>
          );
        })}
      </div>

      {/* Single Calm Status & Action Bar */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          marginTop: 12,
          paddingTop: 12,
          borderTop: "1px solid var(--border-subtle)",
        }}
      >
        <div style={{ flex: "1 1 300px", minWidth: 0 }}>
          <div style={{ fontSize: "0.84rem", color: "var(--text-secondary)" }}>
            <strong style={{ color: "var(--text-primary)" }}>{stageDef.title}:</strong>{" "}
            {customNeedsReview || stageDef.description}
          </div>
          {continueDisabled && continueDisabledReason && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                marginTop: 5,
                fontSize: "0.8rem",
                color: "var(--warning)",
                fontWeight: 600,
              }}
            >
              <AlertTriangle size={14} style={{ flexShrink: 0 }} />
              <span>{continueDisabledReason}</span>
            </div>
          )}
          {navError && (
            <div style={{ marginTop: 6, fontSize: "0.8rem", color: "var(--danger)", fontWeight: 600 }}>
              {navError}
            </div>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {prevDef && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void handleBack()}
              disabled={navigating}
            >
              <ArrowLeft size={14} />
              <span>{prevDef.shortTitle}</span>
            </button>
          )}

          {nextDef && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!canAdvanceToNext || navigating}
              onClick={() => void handleContinue()}
            >
              <span>
                {navigating
                  ? "Moving..."
                  : continueLabel || `Continue: ${nextDef.shortTitle}`}
              </span>
              <ArrowRight size={14} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
