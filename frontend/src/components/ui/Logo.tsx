export function Logo({
  size = 'md',
  showWordmark = true,
  spinning = false,
}: {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  spinning?: boolean;
}) {
  const boxSize =
    size === 'sm' ? 'h-8 w-8 rounded-[8px]' : size === 'lg' ? 'h-12 w-12 rounded-[12px]' : 'h-10 w-10 rounded-[10px]';
  const svgSize = size === 'sm' ? 18 : size === 'lg' ? 28 : 22;

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <span
        className={`inline-flex items-center justify-center bg-swiggy-orange text-swiggy-white shrink-0 ${boxSize} ${
          spinning ? 'animate-pulse' : ''
        }`}
        aria-hidden="true"
      >
        <svg width={svgSize} height={svgSize} viewBox="0 0 24 24" fill="none">
          <path
            d="M12 2.5C7.86 2.5 4.5 5.86 4.5 10c0 5.65 7.5 11.5 7.5 11.5S19.5 15.65 19.5 10c0-4.14-3.36-7.5-7.5-7.5z"
            fill="currentColor"
          />
          <circle cx="12" cy="10" r="3.2" fill="var(--swiggy-orange)" />
        </svg>
      </span>
      {showWordmark && (
        <span className="text-[20px] font-bold tracking-tight text-swiggy-text-primary leading-none">
          BreakBite <span className="text-swiggy-orange">2.0</span>
        </span>
      )}
    </span>
  );
}
