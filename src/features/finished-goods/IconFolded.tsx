// Finished goods: a stack of folded pieces. Decorative only; it always sits next to visible text.
// Same drawing rules as src/features/washroom/Icons.tsx.

export function IconFolded({ size = '1.25em' }: { size?: number | string }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="3" y="14" width="18" height="6" rx="1.5" />
      <rect x="5" y="8" width="14" height="6" rx="1.5" />
      <path d="M8 4h8" />
    </svg>
  );
}
