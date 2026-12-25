export function GitHubMark({ size = 16 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
      <path d="M12 .5a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2.2c-3.3.7-4-1.4-4-1.4-.6-1.4-1.4-1.8-1.4-1.8-1.1-.8.1-.8.1-.8 1.2.1 1.9 1.3 1.9 1.3 1.1 1.9 2.9 1.3 3.6 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0C17.4 4.7 18.4 5 18.4 5c.6 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.2c0 .3.2.7.8.6A12 12 0 0 0 12 .5Z" />
    </svg>
  );
}

export function BrandMark({ size = 34 }) {
  return (
    <svg viewBox="0 0 36 36" width={size} height={size} aria-hidden="true" className="brand-mark">
      <rect x="1" y="1" width="34" height="34" rx="10" fill="#c8f56a" />
      <path d="M10 23V13h7a5 5 0 0 1 5 5v1M18 26h8" fill="none" stroke="#0a0b0d" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="10" cy="23" r="3" fill="#0a0b0d" />
      <circle cx="22" cy="19" r="3" fill="#0a0b0d" />
      <circle cx="26" cy="26" r="3" fill="#0a0b0d" />
    </svg>
  );
}
