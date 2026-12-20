export function AboutPage() {
  return (
    <div className="my-auto mx-auto w-full max-w-[700px] py-12 sm:py-20 px-4 text-center">
      <div className="mx-auto mb-5 h-1 w-12 rounded-full bg-swiggy-orange" aria-hidden="true" />
      <h1 className="text-[32px] sm:text-[38px] font-bold tracking-tight text-swiggy-text-primary leading-tight">
        About BreakBite 2.0
      </h1>
      <p className="mt-5 text-[16px] sm:text-[18px] text-swiggy-text-secondary leading-relaxed">
        BreakBite helps students get food during short campus breaks. Save your break timings, see
        only the food that will be ready before your next class, order it on your own, and collect
        it at the campus gate using a QR code. No long queues, no mid-class deliveries, no skipped
        meals.
      </p>
    </div>
  );
}
