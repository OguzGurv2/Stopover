/** The Stopover mark: a stop on a line, as on a transit map. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 16"
      width="32"
      height="16"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path d="M1 8h30" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <circle
        cx="16"
        cy="8"
        r="5.5"
        fill="var(--color-paper)"
        stroke="currentColor"
        strokeWidth="3"
      />
    </svg>
  );
}
