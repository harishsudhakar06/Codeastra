interface BrandLogoProps {
  lightText?: boolean;
}

export function BrandLogo({ lightText = false }: BrandLogoProps) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
      <svg
        width="28"
        height="28"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect width="28" height="28" rx="7" fill="#15803D" />
        <path
          d="M7.5 10.5H16.5M7.5 14H20.5M7.5 17.5H13.5"
          stroke="#FFFFFF"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <circle cx="19.5" cy="17.5" r="2.2" fill="#86EFAC" />
      </svg>
      <span
        style={{
          fontWeight: 700,
          fontSize: "1.0625rem",
          letterSpacing: "-0.02em",
          color: lightText ? "#FFFFFF" : "var(--text-primary)",
        }}
      >
        ClarityFlow
      </span>
    </span>
  );
}
