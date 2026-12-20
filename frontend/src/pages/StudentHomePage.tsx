import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarClock,
  History,
  Info,
  MapPin,
  ShieldAlert,
  Timer,
  UtensilsCrossed,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { BreakCard } from '../types';
import {
  Badge,
  Button,
  Card,
  Countdown,
  EmptyState,
  LoadingState,
} from '../components/ui';

interface NextBreakResponse {
  has_break: boolean;
  clock_mode: string;
  reference_now: string;
  reference_hhmm: string;
  campus: {
    id: string;
    name: string;
    code: string;
    preferred_pickup_point?: {
      id: string;
      name: string;
      code: string;
      mode: string;
      instructions: string;
      walk_minutes: number;
    } | null;
  };
  operating_mode: {
    mode: string;
    label: string;
    reason: string;
  };
  next_break: BreakCard | null;
  today_breaks: BreakCard[];
  break_time_recovered_week_minutes: number;
  collected_orders_week: number;
}

export function StudentHomePage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['next-break'],
    queryFn: () => apiFetch<NextBreakResponse>('/api/v1/breaks/next'),
  });

  if (isLoading) return <LoadingState label="Checking your break timetable..." />;
  if (error || !data) {
    return (
      <EmptyState
        title="Could not load break dashboard"
        description="Check your connection or configure your campus timetable first."
        action={
          <Link to="/student/setup">
            <Button size="sm">Open Timetable Setup</Button>
          </Link>
        }
      />
    );
  }

  const nextBreak = data.next_break;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[28px] sm:text-[32px] font-bold text-swiggy-text-primary">
              Break Dashboard
            </h1>
          </div>
          <p className="text-[14px] text-swiggy-text-secondary mt-0.5">
            {data.campus.name} · Current time:{' '}
            <span className="font-bold tabular-nums text-swiggy-text-primary">
              {data.reference_hhmm} IST
            </span>
          </p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <Card padding="lg" className="lg:col-span-8 space-y-5">
          {nextBreak ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <Badge tone="orange">
                    <Timer className="h-3 w-3" />
                    Next Synchronised Break
                  </Badge>
                  <h2 className="mt-2 text-[24px] sm:text-[28px] font-bold text-swiggy-text-primary">
                    {nextBreak.label} · {nextBreak.start_time} – {nextBreak.end_time}
                  </h2>
                  {data.campus.preferred_pickup_point && (
                    <p className="mt-1 text-[13px] text-swiggy-text-secondary flex items-center gap-1.5">
                      <MapPin className="h-4 w-4 text-swiggy-orange" />
                      {data.campus.preferred_pickup_point.name} (
                      {data.campus.preferred_pickup_point.walk_minutes} min walk)
                    </p>
                  )}
                </div>

                <Card tone="grey" padding="sm" className="min-w-[180px]">
                  <Countdown
                    targetIso={nextBreak.target_handover_at}
                    totalSeconds={3600}
                    label="Bell Countdown"
                    variant="bar"
                  />
                </Card>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Card padding="sm" tone={nextBreak.early_reserve_window.is_open ? 'tint' : 'white'}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-bold text-swiggy-text-primary">
                      Early Reserve (Optional)
                    </span>
                    <Badge tone={nextBreak.early_reserve_window.is_open ? 'green' : 'grey'}>
                      {nextBreak.early_reserve_window.is_open ? 'OPEN' : 'CLOSED'}
                    </Badge>
                  </div>
                  <p className="mt-1 text-[13px] font-semibold tabular-nums text-swiggy-text-body">
                    Window: {nextBreak.early_reserve_window.opens_hhmm} –{' '}
                    {nextBreak.early_reserve_window.closes_hhmm}
                  </p>
                  <p className="mt-1 text-[12px] text-swiggy-text-secondary">
                    Pre-book your slot early while keeping individual checkout.
                  </p>
                </Card>

                <Card
                  padding="sm"
                  tone={nextBreak.quick_pick_window.is_open ? 'tint' : 'white'}
                  className="border-swiggy-orange"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-bold text-swiggy-text-primary">
                      Quick-Pick (Last-Minute)
                    </span>
                    <Badge tone={nextBreak.quick_pick_window.is_open ? 'green' : 'yellow'}>
                      {nextBreak.quick_pick_window.is_open ? 'OPEN NOW' : 'OPENS SOON'}
                    </Badge>
                  </div>
                  <p className="mt-1 text-[13px] font-semibold tabular-nums text-swiggy-text-body">
                    Window: {nextBreak.quick_pick_window.opens_hhmm} –{' '}
                    {nextBreak.quick_pick_window.closes_hhmm}
                  </p>
                  <p className="mt-1 text-[12px] text-swiggy-text-secondary">
                    BreakClock shows only items guaranteed ready before the bell.
                  </p>
                </Card>
              </div>

              <div className="flex flex-wrap gap-3">
                <Link to={`/student/menu?break_id=${encodeURIComponent(nextBreak.id)}`}>
                  <Button>
                    <UtensilsCrossed className="h-4 w-4" />
                    Browse Quick-Pick Menu
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <Link to="/student/setup">
                  <Button variant="secondary">
                    <CalendarClock className="h-4 w-4" />
                    Edit Timetable
                  </Button>
                </Link>
              </div>
            </>
          ) : (
            <EmptyState
              title="No active break windows"
              description="Configure your break windows in Timetable Setup to start ordering."
              action={
                <Link to="/student/setup">
                  <Button size="sm">Set Up Timetable</Button>
                </Link>
              }
            />
          )}
        </Card>

        <Card padding="lg" className="lg:col-span-4 flex flex-col justify-between">
          <div>
            <h3 className="text-[14px] font-bold text-swiggy-text-secondary">
              Break Time Recovered This Week
            </h3>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-[40px] font-bold leading-none tabular-nums text-swiggy-orange">
                {data.break_time_recovered_week_minutes}
              </span>
              <span className="text-[15px] font-bold text-swiggy-green">minutes saved</span>
            </div>
            <p className="mt-2 text-[13px] text-swiggy-text-secondary">
              Across {data.collected_orders_week} verified gate handovers this week vs 26-min canteen queue baseline.
            </p>
          </div>

          <div className="mt-6 pt-4 border-t border-swiggy-border space-y-2">
            <div className="text-[13px] font-bold text-swiggy-text-primary">
              {data.operating_mode.label}
            </div>
            <p className="text-[12px] text-swiggy-text-secondary">{data.operating_mode.reason}</p>
            <Link
              to="/student/history"
              className="inline-flex items-center gap-1 text-[13px] font-bold text-swiggy-text-primary underline hover:text-swiggy-orange"
            >
              View Full History &amp; Impact Chart →
            </Link>
          </div>
        </Card>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <Card className="space-y-3">
          <h3 className="text-[13px] font-bold uppercase tracking-wider text-swiggy-text-secondary">
            Today&apos;s Break Waves
          </h3>
          <div className="space-y-2.5">
            {data.today_breaks.map((b) => (
              <div
                key={b.id}
                className="flex items-center justify-between gap-3 rounded-card border border-swiggy-border bg-swiggy-bg-grey px-4 py-3"
              >
                <div>
                  <div className="text-[14px] font-bold text-swiggy-text-primary">
                    {b.label} ({b.start_time} – {b.end_time})
                  </div>
                  <div className="text-[12px] text-swiggy-text-secondary tabular-nums">
                    Quick-Pick: {b.quick_pick_window.opens_hhmm}–{b.quick_pick_window.closes_hhmm}
                  </div>
                </div>
                <Link to={`/student/menu?break_id=${encodeURIComponent(b.id)}`}>
                  <Button size="sm">Open Menu</Button>
                </Link>
              </div>
            ))}
          </div>
        </Card>

        <Card className="space-y-3">
          <h3 className="text-[13px] font-bold uppercase tracking-wider text-swiggy-text-secondary">
            Quick Navigation
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <Link
              to="/student/menu"
              className="rounded-card border border-swiggy-border p-3.5 hover:bg-swiggy-orange-tint"
            >
              <UtensilsCrossed className="h-5 w-5 text-swiggy-orange mb-1.5" />
              <div className="text-[14px] font-bold text-swiggy-text-primary">Quick-Pick Menu</div>
              <div className="text-[12px] text-swiggy-text-secondary">Items ≤ Rs.100 &amp; P90 clock</div>
            </Link>
            <Link
              to="/student/history"
              className="rounded-card border border-swiggy-border p-3.5 hover:bg-swiggy-orange-tint"
            >
              <History className="h-5 w-5 text-swiggy-orange mb-1.5" />
              <div className="text-[14px] font-bold text-swiggy-text-primary">Orders &amp; Impact</div>
              <div className="text-[12px] text-swiggy-text-secondary">Live QR/OTP &amp; receipts</div>
            </Link>
            <Link
              to="/recovery"
              className="rounded-card border border-swiggy-border p-3.5 hover:bg-swiggy-orange-tint"
            >
              <ShieldAlert className="h-5 w-5 text-swiggy-orange mb-1.5" />
              <div className="text-[14px] font-bold text-swiggy-text-primary">Fallback &amp; Recovery</div>
              <div className="text-[12px] text-swiggy-text-secondary">Mode A–D &amp; slot status</div>
            </Link>
            <Link
              to="/about"
              className="rounded-card border border-swiggy-border p-3.5 hover:bg-swiggy-orange-tint"
            >
              <Info className="h-5 w-5 text-swiggy-orange mb-1.5" />
              <div className="text-[14px] font-bold text-swiggy-text-primary">About</div>
              <div className="text-[12px] text-swiggy-text-secondary">About BreakBite 2.0</div>
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
