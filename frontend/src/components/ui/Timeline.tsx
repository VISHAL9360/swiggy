export interface TimelineStep {
  key: string;
  label: string;
  subtitle?: string;
}

export function Timeline({
  steps,
  currentIndex,
}: {
  steps: TimelineStep[];
  currentIndex: number;
}) {
  return (
    <ol className="grid grid-cols-2 sm:grid-cols-3 gap-3" aria-label="Order progress timeline">
      {steps.map((step, idx) => {
        const isCompleted = currentIndex > idx || (currentIndex === steps.length - 1 && idx === steps.length - 1);
        const isCurrent = currentIndex === idx && !isCompleted;
        return (
          <li
            key={step.key}
            className={`rounded-card border p-3 ${
              isCurrent
                ? 'border-swiggy-orange bg-swiggy-orange-tint'
                : isCompleted
                ? 'border-swiggy-green-border bg-swiggy-green-tint'
                : 'border-swiggy-border bg-swiggy-white'
            }`}
          >
            <div className="flex items-center gap-2">
              <span className="relative flex h-3 w-3 shrink-0 items-center justify-center">
                {isCurrent && (
                  <span className="absolute inline-flex h-full w-full rounded-full bg-swiggy-orange opacity-75 animate-ping" />
                )}
                <span
                  className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
                    isCompleted
                      ? 'bg-swiggy-green'
                      : isCurrent
                      ? 'bg-swiggy-orange'
                      : 'bg-swiggy-border'
                  }`}
                />
              </span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-swiggy-text-secondary">
                Step {idx + 1}
              </span>
            </div>
            <div className="mt-1.5 text-[13px] font-bold text-swiggy-text-primary">
              {step.label}
            </div>
            {step.subtitle && (
              <div className="text-[11px] text-swiggy-text-secondary mt-0.5">{step.subtitle}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
