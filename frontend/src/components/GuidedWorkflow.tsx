import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Lock } from "lucide-react";
import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useI18n } from "../context/LanguageContext";
import { useProjectWorkspace } from "../context/ProjectContext";
import type { ProjectSummary } from "../types";
import type { TranslationKey } from "../i18n/translations";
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
  hideStatusBar?: boolean;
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
  hideStatusBar = false,
}: GuidedWorkflowProps) {
  const navigate = useNavigate();
  const { t } = useI18n();
  const { syncProjectSummary, refreshWorkspace } = useProjectWorkspace();
  const [navigating, setNavigating] = useState(false);
  const [navError, setNavError] = useState("");
  const navLockRef = useRef(false);

  const stepLabel = (stage: number, fallback: string) => {
    const keyMap: Record<number, TranslationKey> = {
      1: "step1Short",
      2: "step2Short",
      3: "step3Short",
      4: "step4Short",
      5: "step5Short",
      6: "step6Short",
      7: "step7Short",
    };
    return keyMap[stage] ? t(keyMap[stage]) : fallback;
  };
  const stepDesc = (stage: number, fallback: string) => {
    const keyMap: Record<number, TranslationKey> = {
      1: "step1Desc",
      2: "step2Desc",
      3: "step3Desc",
      4: "step4Desc",
      5: "step5Desc",
      6: "step6Desc",
      7: "step7Desc",
    };
    return keyMap[stage] ? t(keyMap[stage]) : fallback;
  };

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
    if (isStageLocked(targetStage) || navLockRef.current) return;
    setNavError("");
    if (project) {
      navLockRef.current = true;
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
        navLockRef.current = false;
        setNavigating(false);
      }
    } else {
      navigate(getStagePath(targetStage, null));
    }
  };

  const handleBack = async () => {
    if (!prevDef || navLockRef.current) return;
    if (onBack) {
      await onBack();
    }
    await navigateToStage(prevDef.stage);
  };

  const handleContinue = async () => {
    if (!nextDef || continueDisabled || navLockRef.current) return;
    setNavError("");
    if (onContinue) {
      navLockRef.current = true;
      setNavigating(true);
      try {
        const shouldProceed = await onContinue();
        if (shouldProceed === false) {
          navLockRef.current = false;
          setNavigating(false);
          return;
        }
      } catch (err) {
        setNavError(err instanceof Error ? err.message : "Could not advance to the next step.");
        navLockRef.current = false;
        setNavigating(false);
        return;
      }
      navLockRef.current = false;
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
            {stageDef.displayStep} / {WORKFLOW_STAGES.length}
          </strong>{" "}
          — {stepLabel(stageDef.stage, stageDef.shortTitle)}
        </span>
        <span className="mono">
          {t("wfCompletedPrefix")}: {completedDisplayCount} / {WORKFLOW_STAGES.length}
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
              <span className="workflow-step-label">{stepLabel(item.stage, item.shortTitle)}</span>
            </button>
          );
        })}
      </div>

      {/* Single Calm Status & Action Bar (optional) */}
      {!hideStatusBar && (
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
            <strong style={{ color: "var(--text-primary)" }}>
              {stepLabel(stageDef.stage, stageDef.title)}:
            </strong>{" "}
            {customNeedsReview || stepDesc(stageDef.stage, stageDef.description)}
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
              <span>{stepLabel(prevDef.stage, prevDef.shortTitle)}</span>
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
                  ? "..."
                  : continueLabel || `${t("wfContinue")}: ${stepLabel(nextDef.stage, nextDef.shortTitle)}`}
              </span>
              <ArrowRight size={14} />
            </button>
          )}
        </div>
      </div>
      )}
    </div>
  );
}
