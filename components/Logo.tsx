export function Mark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={Math.round(size * 1.12)} viewBox="0 0 34 38" fill="none" aria-hidden="true">
      <path d="M3 3h28v32l-4.7-3-4.6 3-4.7-3-4.6 3-4.7-3L3 35z" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M10 18l5 5 10-11" stroke="#E9AD48" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="brand">
      <Mark />
      <span>Clerra</span>
    </span>
  );
}
