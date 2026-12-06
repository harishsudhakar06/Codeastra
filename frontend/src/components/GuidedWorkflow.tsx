import { ArrowLeft, ArrowRight, CheckCircle2, Compass, Lock } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useProjectWorkspace } from "../context/ProjectContext";
import type { ProjectSummary } from "../types";
import { getStageDef, getStagePath, WORKFLOW_STAGES } from "../utils/workflow";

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
  const progressPct = Math.round((completedStages.length / WORKFLOW_STAGES.length) * 100);

  const stageDef = getStageDef(currentStage);
  const prevDef = currentStage > 1 ? getStageDef(currentStage - 1) : null;
  const nextDef = currentStage < 7 ? getStageDef(currentStage + 1) : null;

  const isStageCompleted = (stageNum: number) => completedStages.includes(stageNum);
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
          err instanceof Error ? err.message : `Cannot move to Stage ${targetStage} yet.`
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
        setNavError(err instanceof Error ? err.message : "Could not advance to next stage.");
        setNavigating(false);
        return;
      }
      setNavigating(false);
    }
    await navigateToStage(nextDef.stage);
  };

  const canAdvanceToNext = Boolean(
    nextDef && !continueDisabled && (!project || maxUnlocked >= nextDef.stage || isStageCompleted(currentStage) || Boolean(onContinue))
  );

  return (
    <div style={{ marginBottom: 22 }}>
      {/* 7-Stage Stepper Card */}
      <div className="card card-compact" style={{ marginBottom: 14 }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            marginBottom: 12,
          }}
        >
          <div>
            <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--accent)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Guided Scoping Workflow · {completedStages.length} of 7 Stages Complete
            </div>
            <div style={{ fontWeight: 700, fontSize: "1.05rem", color: "var(--text-primary)", marginTop: 2 }}>
              {stageDef.title}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 180 }}>
            <div style={{ flex: 1, height: 8, background: "#E2E8F0", borderRadius: 9999, overflow: "hidden" }}>
              <div
                style={{
                  width: `${progressPct}%`,
                  height: "100%",
                  background: progressPct === 100 ? "#047857" : "var(--accent)",
                  transition: "width 0.3s ease",
                }}
              />
            </div>
            <span className="mono" style={{ fontSize: "0.8125rem", fontWeight: 700 }}>
              {progressPct}%
            </span>
          </div>
        </div>

        {/* Step Pills */}
        <div className="workflow-stepper" role="navigation" aria-label="Project scoping stages">
          {WORKFLOW_STAGES.map((item) => {
            const active = item.stage === currentStage;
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
                    ? `Locked — complete Stage ${maxUnlocked} first`
                    : `${item.title}: ${item.description}`
                }
                className={`workflow-step ${active ? "active" : ""} ${
                  completed ? "completed" : ""
                } ${locked ? "locked" : ""}`}
                aria-current={active ? "step" : undefined}
              >
                <span className="workflow-step-icon">
                  {completed ? (
                    <CheckCircle2 size={14} aria-hidden="true" />
                  ) : locked ? (
                    <Lock size={13} aria-hidden="true" />
                  ) : (
                    <span className="mono" style={{ fontSize: "0.75rem", fontWeight: 700 }}>
                      {item.stage}
                    </span>
                  )}
                </span>
                <span className="workflow-step-label">{item.shortTitle}</span>
              </button>
            );
          })}
        </div>

        <p style={{ margin: "10px 0 0", fontSize: "0.84rem", color: "var(--text-secondary)" }}>
          {stageDef.description}
        </p>
      </div>

      {/* Prominent Next Action & Stage Guidance Panel */}
      <div
        className="card card-compact"
        style={{
          background: "#F8FAFC",
          borderColor: "var(--border-strong)",
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: 8,
              background: "var(--accent-soft)",
              color: "var(--accent)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              marginTop: 2,
            }}
          >
            <Compass size={17} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--text-primary)" }}>
              What You Are Doing &amp; Next Action
            </div>
            <div className="guidance-grid">
              <div>
                <span className="guidance-label">Current Focus:</span>{" "}
                <span>{stageDef.whatYouAreDoing}</span>
              </div>
              <div>
                <span className="guidance-label">Needs Review / Completion:</span>{" "}
                <span>{customNeedsReview || stageDef.needsReviewText}</span>
              </div>
              {nextDef && (
                <div>
                  <span className="guidance-label">Next Stage ({nextDef.shortTitle}):</span>{" "}
                  <span>{stageDef.onContinueText}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {navError && (
          <div className="alert alert-error" style={{ marginBottom: 0 }}>
            {navError}
          </div>
        )}

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            paddingTop: 10,
            borderTop: "1px solid var(--border-subtle)",
          }}
        >
          <div>
            {prevDef ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void handleBack()}
                disabled={navigating}
              >
                <ArrowLeft size={14} />
                <span>Back to Stage {prevDef.stage}: {prevDef.shortTitle}</span>
              </button>
            ) : (
              <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
                Stage 1 of 7 — Initial Setup
              </span>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            {continueDisabled && continueDisabledReason && (
              <span style={{ fontSize: "0.8rem", color: "var(--warning)", fontWeight: 500 }}>
                {continueDisabledReason}
              </span>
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
                    ? "Advancing..."
                    : continueLabel || `Continue to Stage ${nextDef.stage}: ${nextDef.shortTitle}`}
                </span>
                <ArrowRight size={14} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
