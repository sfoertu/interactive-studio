/**
 * A link's number (its position in "Leads to", 1, 2, 3…): navy circle, black border, bold white digit. The same badge
 * marks the link on its card, in the Link to menu and in the Inspector, so a link reads the same number everywhere.
 */
export function LinkBadge({ number, size = 'md', className = '' }: { number: number; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const dims = size === 'lg' ? 'size-7 text-[12px]' : size === 'md' ? 'size-6 text-[11px]' : 'size-5 text-[10px]';
  return (
    <span
      data-testid="link-badge"
      className={`flex shrink-0 items-center justify-center rounded-full border-2 border-black bg-[#1e3a8a] font-bold leading-none tabular-nums text-white shadow-[0_2px_8px_rgba(0,0,0,0.5)] ${dims} ${className}`}
    >
      {number}
    </span>
  );
}
