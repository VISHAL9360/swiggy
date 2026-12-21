export function Logo({
  size = 'md',
  showWordmark = true,
  subtitle = false,
  spinning = false,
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
      {/* Custom BreakBite clock-bite emblem (distinct from Swiggy's trademarked logo) */}
      <span
        className={`inline-flex items-center justify-center bg-swiggy-orange text-swiggy-white shrink-0 shadow-sm ${boxSize} ${spinning ? 'animate-pulse' : ''}`}
        aria-hidden="true"
      >
        <svg width={svgSize} height={svgSize} viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="2.3" />
          <path d="M12 7.5V12L15.2 14" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="19" cy="5" r="2.2" fill="#FFFFFF" />
        </svg>
      </span>
      {showWordmark && (
        <span className="flex flex-col leading-none">
          <span className="text-[19px] font-extrabold tracking-tight text-swiggy-text-primary">
            Break<span className="text-swiggy-orange">Bite</span>
            <span className="ml-1 text-[11px] font-bold px-1.5 py-0.5 rounded bg-swiggy-orange-tint text-swiggy-orange align-middle">
              2.0
            </span>
          </span>
          {subtitle && (
            <span className="hidden sm:block text-[10px] font-semibold text-swiggy-text-secondary tracking-wide mt-0.5 whitespace-nowrap">
              Concept Prototype · Smart Break Access
            </span>
          )}
        </span>
      )}
    </span>
  );
}
