import {
  ArrowRight,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import React, { useEffect, useRef, useState } from "react";

interface IntroChapter {
  id: number;
  title: string;
  caption: string;
  badge: string;
  highlights: string[];
  accentColor: string;
}

const CHAPTERS: IntroChapter[] = [
  {
    id: 1,
    title: "1. What ClarityFlow Does",
    badge: "Overview",
    caption:
      "ClarityFlow turns messy client emails, ideas, and RFPs into a verified 5-stage software plan — separating facts from assumptions before coding starts.",
    highlights: ["Messy Client Idea", "Structured Scope & Gaps", "Verified Brief + PDF"],
    accentColor: "#15803d",
  },
  {
    id: 2,
    title: "2. Create Your Project",
    badge: "Step 1",
    caption:
      "Start with zero setup friction: name your project, pick your industry (Healthcare, Retail, Logistics, Education, Manufacturing, or Auto-detect), and continue.",
    highlights: ["Name & Organisation", "Industry Profile Selector", "Website / App / Brand Type"],
    accentColor: "#15803d",
  },
  {
    id: 3,
    title: "3. Submit a Client Request",
    badge: "Step 2",
    caption:
      "Write freely in plain language or use guided prompts. Add your target timeline and currency-aware budget (INR, USD, EUR, GBP, JPY) for feasibility checking.",
    highlights: ["Write Freely or Guided Form", "Currency & Budget Input", "Tooling Recommendations"],
    accentColor: "#166534",
  },
  {
    id: 4,
    title: "4. Intelligent Requirements Analysis",
    badge: "Step 3",
    caption:
      "ClarityFlow extracts atomic requirements, highlights exact client source quotes, classifies ambiguities & conflicts, and keeps AI suggestions separate from confirmed scope.",
    highlights: ["Confirmed Client Facts", "Source Quote Highlighting", "Suggestions Kept Separate"],
    accentColor: "#15803d",
  },
  {
    id: 5,
    title: "5. Review Missing, Ambiguous & Conflicting Specs",
    badge: "Improvement 1",
    caption:
      "Use 'Looks right' bulk confirm for clear explicit facts, then inspect 'Needs your answer' for conflicts, missing details, duplicates, and incomplete specifications — with Undo.",
    highlights: ["Looks Right (Confirm All)", "Needs Your Answer Triage", "Rejections Stay Rejected"],
    accentColor: "#b45309",
  },
  {
    id: 6,
    title: "6. Answer Clarification Questions",
    badge: "Step 4 · Imp. 3",
    caption:
      "Answer one clear question at a time in topic sets of 3, complete with 'Why we ask', everyday examples, and 'Not sure yet'. Confirmed decision slots never repeat.",
    highlights: ["Sets of 3 · Autosaved", "Domain Decision Slots", "Contradiction Guard"],
    accentColor: "#15803d",
  },
  {
    id: 7,
    title: "7. Dependency & Change-Impact Intelligence",
    badge: "Improvement 2",
    caption:
      "Directed links connect decisions, requirements, deliverables, and brief sections with cycle detection. Changing a requirement flags only connected downstream items with explainable paths.",
    highlights: ["Cycle-Safe Graph Links", "Path-Explained Impact Flags", "Full Snapshot History"],
    accentColor: "#0f766e",
  },
  {
    id: 8,
    title: "8. Intelligent Budget Feasibility Assessment",
    badge: "Budget Engine",
    caption:
      "ClarityFlow evaluates whether your proposed budget and timeline are Realistic, Tight, Underestimated, or Unrealistic against domain modules, roles, integrations, and compliance.",
    highlights: ["Realistic vs Underestimated", "Cost Drivers & Savings", "Timeline Joint Check"],
    accentColor: "#15803d",
  },
  {
    id: 9,
    title: "9. Project Brief, PDF Export & Developer Handover",
    badge: "Step 5 → Dev",
    caption:
      "Approve your structured Project Brief, inspect visual system sketches, export localized PDFs, ask the Local Domain Assistant anytime, and click 'Hand Over to Development' to enter Technical Workspace.",
    highlights: ["Scope Approval & PDF Export", "Customer → Developer Handover", "Visual Sketches & Assistant"],
    accentColor: "#14532d",
  },
];

const CHAPTER_DURATION_SEC = 5;
const TOTAL_DURATION_SEC = CHAPTERS.length * CHAPTER_DURATION_SEC;

interface DemoIntroModalProps {
  open: boolean;
  onClose: () => void;
}

export function DemoIntroModal({ open, onClose }: DemoIntroModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastSpokenChapterRef = useRef<number>(-1);
  const speakingRef = useRef<boolean>(false);
  const closeTimerRef = useRef<number | null>(null);

  const [playing, setPlaying] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [speed, setSpeed] = useState<1 | 1.25 | 1.5>(1);
  const [narrationOn, setNarrationOn] = useState(true);
  const [voiceBlocked, setVoiceBlocked] = useState(false);
  const [exiting, setExiting] = useState(false);

  const chapterIdx = Math.min(
    CHAPTERS.length - 1,
    Math.floor(elapsedSec / CHAPTER_DURATION_SEC)
  );
  const activeChapter = CHAPTERS[chapterIdx];
  const chapterProgress = Math.min(
    1,
    Math.max(0, (elapsedSec - chapterIdx * CHAPTER_DURATION_SEC) / CHAPTER_DURATION_SEC)
  );
  const activeHighlightIdx = Math.min(
    activeChapter.highlights.length - 1,
    Math.floor(chapterProgress * activeChapter.highlights.length)
  );
  const isFinished = elapsedSec >= TOTAL_DURATION_SEC - 0.15;

  const stopSpeech = () => {
    speakingRef.current = false;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speech cancellation errors on unsupported hosts
      }
    }
  };

  useEffect(() => {
    if (!open) {
      stopSpeech();
      setExiting(false);
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      return;
    }
    setExiting(false);
    setElapsedSec(0);
    setPlaying(true);
    setNarrationOn(true);
    setVoiceBlocked(false);
    lastSpokenChapterRef.current = -1;
    return () => {
      stopSpeech();
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [open]);

  // Playback clock waits cleanly while active voice narration finishes a chapter
  useEffect(() => {
    if (!open || !playing) return;
    let lastTs = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = (now - lastTs) / 1000;
      lastTs = now;
      setElapsedSec((prev) => {
        const curChapterEnd = Math.min(
          TOTAL_DURATION_SEC,
          (Math.min(CHAPTERS.length - 1, Math.floor(prev / CHAPTER_DURATION_SEC)) + 1) *
            CHAPTER_DURATION_SEC
        );
        const rawNext = prev + dt * speed;
        if (narrationOn && speakingRef.current && rawNext >= curChapterEnd - 0.05) {
          return curChapterEnd - 0.05;
        }
        const next = Math.min(TOTAL_DURATION_SEC, rawNext);
        if (next >= TOTAL_DURATION_SEC) {
          setPlaying(false);
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [open, playing, speed, narrationOn]);

  // Full-content Web Speech narration synced cleanly per chapter
  useEffect(() => {
    if (!open || !playing || !narrationOn) {
      stopSpeech();
      return;
    }
    if (lastSpokenChapterRef.current === chapterIdx) return;
    lastSpokenChapterRef.current = chapterIdx;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
        const ch = CHAPTERS[chapterIdx];
        const spokenScript = `${ch.title}. ${ch.caption} Key highlights: ${ch.highlights.join(", ")}.`;
        const utter = new SpeechSynthesisUtterance(spokenScript);
        utter.rate = speed;
        speakingRef.current = true;
        setVoiceBlocked(false);
        utter.onend = () => {
          speakingRef.current = false;
          if (chapterIdx >= CHAPTERS.length - 1) {
            setElapsedSec(TOTAL_DURATION_SEC);
            setPlaying(false);
          } else {
            setElapsedSec((chapterIdx + 1) * CHAPTER_DURATION_SEC);
          }
        };
        utter.onerror = (ev) => {
          speakingRef.current = false;
          if (ev && (ev.error === "not-allowed" || ev.error === "audio-busy")) {
            setVoiceBlocked(true);
          }
        };
        window.speechSynthesis.speak(utter);
      } catch {
        speakingRef.current = false;
      }
    }
  }, [open, playing, narrationOn, chapterIdx, speed]);

  // Render crisp animated storyboard frames onto HTML5 Canvas
  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    const localProgress = chapterProgress;
    const pulseWave = 0.5 + 0.5 * Math.sin(elapsedSec * Math.PI * 2.4);

    // Background gradient (Dark Navy to Primary Brand Purple)
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#252044");
    bg.addColorStop(1, "#5525a8");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Sweeping spotlight glow behind the active highlight card
    const cardY = 108;
    const cardW = 212;
    const gap = 18;
    const spotlightCenterX = 28 + activeHighlightIdx * (cardW + gap) + cardW / 2;
    const spotGrad = ctx.createRadialGradient(
      spotlightCenterX,
      cardY + 66,
      12,
      spotlightCenterX,
      cardY + 66,
      180
    );
    spotGrad.addColorStop(0, `rgba(7, 155, 87, ${playing ? 0.3 + pulseWave * 0.08 : 0.16})`);
    spotGrad.addColorStop(1, "rgba(85, 37, 168, 0)");
    ctx.fillStyle = spotGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle grid lines
    ctx.strokeStyle = "rgba(255,255,255,0.05)";
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 38) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 0; y < H; y += 38) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Header badge inside video frame
    ctx.fillStyle = "rgba(240, 253, 244, 0.14)";
    ctx.beginPath();
    ctx.roundRect(28, 22, 185, 28, 14);
    ctx.fill();
    ctx.fillStyle = "#86efac";
    ctx.font = "bold 12px system-ui, -apple-system, sans-serif";
    ctx.fillText(`CLARITYFLOW · ${activeChapter.badge.toUpperCase()}`, 42, 40);

    // Live playing badge / pulsing dot in center-top
    if (playing) {
      ctx.fillStyle = "rgba(34, 197, 94, 0.22)";
      ctx.beginPath();
      ctx.roundRect(226, 22, 146, 28, 14);
      ctx.fill();
      ctx.fillStyle = "#4ade80";
      ctx.beginPath();
      ctx.arc(242, 36, 4 + pulseWave * 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#bbf7d0";
      ctx.font = "bold 11px system-ui, -apple-system, sans-serif";
      ctx.fillText(`HIGHLIGHT ${activeHighlightIdx + 1}/3 LIVE`, 254, 40);
    }

    // Right timer chip inside video frame
    const totalPct = Math.round((elapsedSec / TOTAL_DURATION_SEC) * 100);
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.roundRect(W - 148, 22, 120, 28, 14);
    ctx.fill();
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "600 12px system-ui, -apple-system, sans-serif";
    ctx.fillText(`Scene ${activeChapter.id} of ${CHAPTERS.length} · ${totalPct}%`, W - 136, 40);

    // Main title
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 25px system-ui, -apple-system, sans-serif";
    ctx.fillText(activeChapter.title, 28, 84);

    // Animated step nodes card mockup with synchronized live playing highlight
    activeChapter.highlights.forEach((item, i) => {
      const cardX = 28 + i * (cardW + gap);
      const isHighlighted = i === activeHighlightIdx;
      const slideOffset =
        Math.max(0, 1 - Math.min(1, localProgress * 2.4 - i * 0.25)) * 16 -
        (isHighlighted && playing ? 4 + pulseWave * 2 : 0);
      const alpha = isHighlighted ? 1 : Math.min(0.88, Math.max(0.25, localProgress * 2.6 - i * 0.22));

      ctx.save();
      ctx.globalAlpha = alpha;
      if (isHighlighted) {
        ctx.shadowColor = "rgba(7, 155, 87, 0.58)";
        ctx.shadowBlur = 18 + pulseWave * 8;
      }
      ctx.fillStyle = isHighlighted ? "#079b57" : "rgba(255, 255, 255, 0.96)";
      ctx.beginPath();
      ctx.roundRect(cardX, cardY + slideOffset, cardW, 134, 12);
      ctx.fill();

      // Active highlight glowing ring border
      if (isHighlighted) {
        ctx.shadowBlur = 0;
        ctx.strokeStyle = "#9ae6bd";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(cardX, cardY + slideOffset, cardW, 134, 12);
        ctx.stroke();

        // "ACTIVE" tag on top-right of highlighted card
        ctx.fillStyle = "#e7f8ef";
        ctx.beginPath();
        ctx.roundRect(cardX + cardW - 64, cardY + slideOffset + 14, 50, 20, 10);
        ctx.fill();
        ctx.fillStyle = "#067d46";
        ctx.font = "bold 10px system-ui, -apple-system, sans-serif";
        ctx.fillText("ACTIVE", cardX + cardW - 55, cardY + slideOffset + 27);
      }

      // Number circle
      ctx.shadowBlur = 0;
      ctx.fillStyle = isHighlighted ? "#ffffff" : "#5525a8";
      ctx.beginPath();
      ctx.arc(cardX + 26, cardY + slideOffset + 28, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isHighlighted ? "#079b57" : "#ffffff";
      ctx.font = "bold 12px system-ui, -apple-system, sans-serif";
      ctx.fillText(String(i + 1), cardX + 22, cardY + slideOffset + 32);

      // Highlight label
      ctx.fillStyle = isHighlighted ? "#ffffff" : "#252044";
      ctx.font = "bold 15px system-ui, -apple-system, sans-serif";
      const words = item.split(" ");
      let line1 = "";
      let line2 = "";
      for (const w of words) {
        if ((line1 + " " + w).trim().length <= 18) {
          line1 = (line1 + " " + w).trim();
        } else {
          line2 = (line2 + " " + w).trim();
        }
      }
      ctx.fillText(line1, cardX + 16, cardY + slideOffset + 66);
      if (line2) {
        ctx.fillText(line2, cardX + 16, cardY + slideOffset + 86);
      }

      // Animated segment progress bar inside each card
      const segmentStart = i / activeChapter.highlights.length;
      const segmentSpan = 1 / activeChapter.highlights.length;
      const cardFill = Math.min(1, Math.max(0.08, (localProgress - segmentStart) / segmentSpan));
      ctx.fillStyle = isHighlighted ? "rgba(255,255,255,0.25)" : "#dcfce7";
      ctx.beginPath();
      ctx.roundRect(cardX + 16, cardY + slideOffset + 104, cardW - 32, 10, 5);
      ctx.fill();
      ctx.fillStyle = isHighlighted ? "#86efac" : "#15803d";
      ctx.beginPath();
      ctx.roundRect(
        cardX + 16,
        cardY + slideOffset + 104,
        Math.max(18, (cardW - 32) * (i < activeHighlightIdx ? 1 : cardFill)),
        10,
        5
      );
      ctx.fill();
      ctx.restore();

      // Connector arrow between cards
      if (i < 2) {
        ctx.fillStyle = i < activeHighlightIdx ? "#4ade80" : "rgba(134, 239, 172, 0.55)";
        ctx.font = "bold 18px system-ui, sans-serif";
        ctx.fillText("→", cardX + cardW + 2, cardY + 72);
      }
    });

    // Bottom 5-stage progress strip inside video frame
    const stages = ["1. Create", "2. Request", "3. Analysis", "4. Clarify", "5. Brief & PDF"];
    const barY = 276;
    const pillW = 130;
    const activeStageIdx =
      chapterIdx <= 1 ? 0 : chapterIdx === 2 ? 1 : chapterIdx <= 4 ? 2 : chapterIdx === 5 ? 3 : 4;
    stages.forEach((st, idx) => {
      const px = 28 + idx * (pillW + 10);
      const active = idx === activeStageIdx;
      ctx.save();
      if (active) {
        ctx.shadowColor = "rgba(74, 222, 128, 0.5)";
        ctx.shadowBlur = 12;
      }
      ctx.fillStyle = active ? "#22c55e" : idx < activeStageIdx ? "rgba(34,197,94,0.3)" : "rgba(255,255,255,0.1)";
      ctx.beginPath();
      ctx.roundRect(px, barY, pillW, 30, 8);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = active ? "#052e16" : "#f8fafc";
      ctx.font = active ? "bold 12px system-ui, sans-serif" : "600 12px system-ui, sans-serif";
      ctx.fillText(st, px + 14, barY + 19);
      ctx.restore();
    });

    // Caption bar with live karaoke-style sweep underline in canvas
    ctx.fillStyle = "rgba(0,0,0,0.46)";
    ctx.beginPath();
    ctx.roundRect(28, H - 36, W - 56, 26, 6);
    ctx.fill();
    ctx.fillStyle = "rgba(34, 197, 94, 0.25)";
    ctx.beginPath();
    ctx.roundRect(28, H - 36, Math.max(12, (W - 56) * localProgress), 26, 6);
    ctx.fill();
    ctx.fillStyle = "#dcfce7";
    ctx.font = "500 12px system-ui, -apple-system, sans-serif";
    ctx.fillText(activeChapter.caption.slice(0, 96) + (activeChapter.caption.length > 96 ? "..." : ""), 38, H - 19);
  }, [open, elapsedSec, chapterIdx, activeChapter, chapterProgress, activeHighlightIdx, playing]);

  if (!open) return null;

  const formatTime = (sec: number) => {
    const s = Math.max(0, Math.floor(sec));
    const mm = String(Math.floor(s / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return `${mm}:${ss}`;
  };

  const handleCloseSkip = () => {
    if (exiting) return;
    stopSpeech();
    setPlaying(false);
    setExiting(true);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      onClose();
    }, 230);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="demo-intro-video-title"
      className={`intro-modal-backdrop ${exiting ? "exiting" : ""}`}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1300,
        background: "rgba(15, 23, 42, 0.74)",
        backdropFilter: "blur(8px)",
        WebkitBackdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <div
        className={`card intro-modal-card ${exiting ? "exiting" : ""}`}
        style={{
          width: "100%",
          maxWidth: 820,
          maxHeight: "94vh",
          overflowY: "auto",
          padding: 20,
          boxShadow: "0 25px 65px rgba(0,0,0,0.45)",
          background: "var(--bg-card)",
          border: "1px solid var(--border-subtle)",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
            marginBottom: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className="badge badge-confirmed">
              <Sparkles size={13} /> Product Walkthrough
            </span>
            <h2 id="demo-intro-video-title" style={{ margin: 0, fontSize: "1.15rem" }}>
              Welcome to ClarityFlow — Interactive Guided Tour
            </h2>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button
              type="button"
              className="btn btn-sm btn-skip-intro"
              disabled={exiting}
              onClick={handleCloseSkip}
            >
              <span className="skip-icon-anim">
                <SkipForward size={14} />
              </span>
              <span>{exiting ? "Skipping..." : "Skip Introduction"}</span>
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-label="Close introduction"
              disabled={exiting}
              onClick={handleCloseSkip}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Interactive HTML5 Video Canvas Stage */}
        <div
          style={{
            borderRadius: 10,
            overflow: "hidden",
            border: "1px solid var(--border-subtle)",
            background: "#0f172a",
          }}
        >
          <canvas
            ref={canvasRef}
            width={760}
            height={360}
            style={{ width: "100%", height: "auto", display: "block" }}
          />

          {/* Player Controls Bar */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 10,
              padding: "10px 14px",
              background: "#111827",
              color: "#f8fafc",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ minHeight: 34, padding: "4px 12px" }}
                onClick={() => {
                  if (isFinished) setElapsedSec(0);
                  setPlaying((p) => !p);
                }}
              >
                {playing ? <Pause size={14} /> : <Play size={14} />}
                <span>{playing ? "Pause" : isFinished ? "Replay" : "Play"}</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ minHeight: 34, padding: "4px 10px" }}
                onClick={() => {
                  setElapsedSec(0);
                  setPlaying(true);
                  lastSpokenChapterRef.current = -1;
                }}
                aria-label="Restart video"
                title="Restart video"
              >
                <RotateCcw size={14} />
              </button>
              <span className="mono" style={{ fontSize: "0.78rem", color: "#cbd5e1" }}>
                {formatTime(elapsedSec)} / {formatTime(TOTAL_DURATION_SEC)}
              </span>
            </div>

            <div style={{ flex: 1, minWidth: 160 }}>
              <input
                type="range"
                aria-label="Video playback timeline"
                min={0}
                max={TOTAL_DURATION_SEC}
                step={0.1}
                value={elapsedSec}
                onChange={(e) => {
                  lastSpokenChapterRef.current = -1;
                  setElapsedSec(Number(e.target.value));
                }}
                style={{ width: "100%", accentColor: "#22c55e", cursor: "pointer" }}
              />
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ minHeight: 34, padding: "4px 10px" }}
                onClick={() => {
                  lastSpokenChapterRef.current = -1;
                  setVoiceBlocked(false);
                  setNarrationOn((v) => !v);
                }}
                aria-label={narrationOn ? "Mute voice narration" : "Enable voice narration"}
                title={narrationOn ? "Mute voice narration" : "Enable voice narration"}
              >
                {narrationOn ? <Volume2 size={14} /> : <VolumeX size={14} />}
                <span>{voiceBlocked ? "Tap to Hear Voice" : narrationOn ? "Voice On" : "Voice Off"}</span>
              </button>
              <select
                aria-label="Playback speed"
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value) as 1 | 1.25 | 1.5)}
                style={{
                  background: "#1f2937",
                  color: "#f8fafc",
                  border: "1px solid #374151",
                  borderRadius: 6,
                  padding: "4px 8px",
                  fontSize: "0.78rem",
                }}
              >
                <option value={1}>1x</option>
                <option value={1.25}>1.25x</option>
                <option value={1.5}>1.5x</option>
              </select>
            </div>
          </div>
        </div>

        {/* Full Subtitle Strip + 9 Jump Chapters */}
        <div
          style={{
            marginTop: 12,
            padding: "10px 12px",
            borderRadius: 8,
            background: "var(--accent-soft)",
            border: "1px solid var(--border-subtle)",
            fontSize: "0.9rem",
            color: "var(--text-primary)",
          }}
        >
          <div>
            <strong>{activeChapter.title}:</strong> {activeChapter.caption}
          </div>
          <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--text-secondary)" }}>
              Live Highlights:
            </span>
            {activeChapter.highlights.map((hl, idx) => (
              <span
                key={hl}
                className={`intro-highlight-chip ${idx === activeHighlightIdx ? "active" : ""}`}
              >
                <span>{idx + 1}. {hl}</span>
              </span>
            ))}
          </div>
          {voiceBlocked && (
            <div style={{ marginTop: 6 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  lastSpokenChapterRef.current = -1;
                  setVoiceBlocked(false);
                  setNarrationOn(true);
                  setPlaying(true);
                }}
              >
                <Volume2 size={14} />
                <span>Click to Start Voice Narration</span>
              </button>
            </div>
          )}
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
          {CHAPTERS.map((ch, idx) => (
            <button
              key={ch.id}
              type="button"
              className={`btn btn-sm ${idx === chapterIdx ? "btn-primary" : "btn-secondary"}`}
              style={{ minHeight: 32, padding: "4px 10px", fontSize: "0.78rem" }}
              onClick={() => {
                lastSpokenChapterRef.current = -1;
                setElapsedSec(idx * CHAPTER_DURATION_SEC);
                setPlaying(true);
              }}
            >
              {ch.id}. {ch.badge}
            </button>
          ))}
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 10,
            marginTop: 14,
            paddingTop: 12,
            borderTop: "1px solid var(--border-subtle)",
          }}
        >
          <span style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
            Clean judge sandbox: create your own project and explore all 5 stages, improvements, budget assessment, and PDF export.
          </span>
          <button
            type="button"
            className="btn btn-primary btn-skip-intro"
            disabled={exiting}
            onClick={handleCloseSkip}
          >
            <span>{exiting ? "Entering Workspace..." : isFinished ? "Start Using ClarityFlow" : "Enter ClarityFlow Workspace"}</span>
            <span className="skip-icon-anim">
              <ArrowRight size={15} />
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
