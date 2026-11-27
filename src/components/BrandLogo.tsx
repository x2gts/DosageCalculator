interface BrandLogoProps {
  size?: number;
  className?: string;
}

/**
 * Logo #6 ("Unit Scale") — minimalist graduated tick marks with accent target indicator dot.
 * Automatically adapts to both Cream + Teal (light) and Search Dark + Teal (dark) themes.
 */
export function BrandLogo({ size = 28, className = '' }: BrandLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <line
        x1="6.5"
        y1="20"
        x2="6.5"
        y2="12.8"
        stroke="var(--ink)"
        strokeWidth="1.9"
        strokeLinecap="round"
        opacity="0.4"
      />
      <line
        x1="11.5"
        y1="20"
        x2="11.5"
        y2="10.2"
        stroke="var(--ink)"
        strokeWidth="1.9"
        strokeLinecap="round"
        opacity="0.7"
      />
      <line
        x1="16.5"
        y1="20"
        x2="16.5"
        y2="8.2"
        stroke="var(--accent)"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
      <line
        x1="21.5"
        y1="20"
        x2="21.5"
        y2="13.8"
        stroke="var(--ink)"
        strokeWidth="1.9"
        strokeLinecap="round"
        opacity="0.4"
      />
      <circle cx="16.5" cy="4.8" r="1.9" fill="var(--accent)" />
    </svg>
  );
}
