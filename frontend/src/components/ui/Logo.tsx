export function Logo({
  size = 'md',
  showWordmark = true,
}: {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  subtitle?: boolean;
  spinning?: boolean;
}) {
  const boxSize =
    size === 'sm'
      ? 'h-9 w-9 rounded-[10px]'
      : size === 'lg'
      ? 'h-12 w-12 rounded-[14px]'
      : 'h-10 w-10 rounded-[12px]';
  const svgSize = size === 'sm' ? 20 : size === 'lg' ? 28 : 24;

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <span
        className={`inline-flex items-center justify-center bg-swiggy-orange text-swiggy-white shrink-0 shadow-sm ${boxSize}`}
        aria-hidden="true"
      >
        <svg width={svgSize} height={svgSize} viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="2.3" />
          <path d="M12 7.5V12L15.2 14" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="19" cy="5" r="2.2" fill="#FFFFFF" />
        </svg>
      </span>
      {showWordmark && (
        <span className="text-[19px] font-extrabold tracking-tight text-swiggy-text-primary leading-none">
          Break<span className="text-swiggy-orange">Bite</span>
        </span>
      )}
    </span>
  );
}
