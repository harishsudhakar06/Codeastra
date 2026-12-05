export function CertaintyMeter({ score, compact = false }: { score: number; compact?: boolean }) {
  const clamped = Math.max(0, Math.min(100, score));
  const color =
    clamped >= 80 ? "#047857" : clamped >= 50 ? "#B45309" : "#BE123C";

  return (
    <div style={{ width: "100%" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: compact ? 4 : 6,
          fontSize: compact ? "0.75rem" : "0.8125rem",
        }}
      >
        <span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>
          Requirement Certainty
        </span>
        <span className="mono" style={{ fontWeight: 700, color }}>
          {clamped}%
        </span>
      </div>
      <div
        style={{
          width: "100%",
          height: compact ? 6 : 8,
          background: "#E2E8F0",
          borderRadius: 9999,
          overflow: "hidden",
        }}
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          style={{
            width: `${clamped}%`,
            height: "100%",
            background: color,
            borderRadius: 9999,
            transition: "width 0.3s ease",
          }}
        />
      </div>
    </div>
  );
}
