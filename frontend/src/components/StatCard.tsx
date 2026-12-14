import type { LucideIcon } from "lucide-react";

interface StatCardProps {
  label: string;
  value: string | number;
  hint?: string;
  icon: LucideIcon;
  tone?: "accent" | "success" | "warning" | "danger" | "neutral";
}

const TONE_MAP = {
  accent: { bg: "#EEE6FF", fg: "#5525A8" },
  success: { bg: "#E7F8EF", fg: "#079B57" },
  warning: { bg: "#FFFBEB", fg: "#B45309" },
  danger: { bg: "#FFF1F2", fg: "#BE123C" },
  neutral: { bg: "#F4F1FA", fg: "#252044" },
};

export function StatCard({ label, value, hint, icon: Icon, tone = "accent" }: StatCardProps) {
  const colors = TONE_MAP[tone];
  return (
    <div className="card card-compact" style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
      <div
        style={{
          width: 40,
          height: 40,
          borderRadius: 10,
          background: colors.bg,
          color: colors.fg,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <Icon size={20} />
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: "0.8125rem", color: "var(--text-secondary)", fontWeight: 500 }}>
          {label}
        </div>
        <div
          className="mono"
          style={{ fontSize: "1.5rem", fontWeight: 700, lineHeight: 1.25, marginTop: 2 }}
        >
          {value}
        </div>
        {hint && (
          <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: 3 }}>
            {hint}
          </div>
        )}
      </div>
    </div>
  );
}
