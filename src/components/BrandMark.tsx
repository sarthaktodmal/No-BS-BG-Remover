export function BrandMark({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <rect x="2" y="2" width="20" height="20" rx="6.5" fill="#0A0A0A" />
      <circle cx="12" cy="12" r="5" stroke="#FFFFFF" strokeWidth="1.75" />
      <path
        d="M12 6.5V8.2M12 15.8V17.5M6.5 12H8.2M15.8 12H17.5"
        stroke="#FFFFFF"
        strokeOpacity="0.6"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
