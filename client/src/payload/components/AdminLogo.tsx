"use client";

export default function AdminLogo() {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: "10px",
        padding: "4px 0",
      }}
    >
      {/* SVG логотип Vandrouka */}
      <svg
        width="32"
        height="32"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect width="32" height="32" rx="8" fill="#2563EB" />
        <path
          d="M8 10L16 22L24 10"
          stroke="white"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="16" cy="16" r="3" fill="white" />
      </svg>
      <span
        style={{
          fontSize: "18px",
          fontWeight: 700,
          color: "var(--theme-text)",
          letterSpacing: "-0.02em",
        }}
      >
        Vandrouka
        <span
          style={{
            fontSize: "11px",
            fontWeight: 500,
            color: "var(--theme-text-dim)",
            marginLeft: "6px",
            textTransform: "uppercase",
            letterSpacing: "0.08em",
          }}
        >
          Admin
        </span>
      </span>
    </div>
  );
}
