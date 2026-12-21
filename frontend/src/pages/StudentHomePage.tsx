import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarClock,
  Clock,
  Info,
  MapPin,
  ShieldAlert,
  Sparkles,
  Store,
  Timer,
  UtensilsCrossed,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useClock } from '../context/ClockContext';
import { formatRs } from '../lib/format';
import { BreakCard, QuickPickRestaurant } from '../types';
import { DishVisual } from '../components/DishVisual';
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
  operating_mode: { mode: string; label: string; reason: string };
  next_break: BreakCard | null;
  today_breaks: BreakCard[];
  break_time_recovered_week_minutes: number;
  collected_orders_week: number;
}

interface QuickPickPreview {
  restaurants: QuickPickRestaurant[];
}

export function StudentHomePage() {
  const { queryString, isSimulated, simulatedTime } = useClock();

  const { data, isLoading, error } = useQuery({
    queryKey: ['next-break', simulatedTime],
    queryFn: () =>
      apiFetch<NextBreakResponse>(`/api/v1/breaks/next${queryString ? `?${queryString}` : ''}`),
  });

  const { data: preview } = useQuery({
    queryKey: ['quick-pick-preview', simulatedTime, data?.next_break?.id],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (data?.next_break?.id) qs.set('break_id', data.next_break.id);
      if (simulatedTime) qs.set('at_time', simulatedTime);
      return apiFetch<QuickPickPreview>(`/api/v1/menu/quick-pick?${qs.toString()}`);
    },
    enabled: !!data?.next_break?.id,
  });

  if (isLoading) return <LoadingState label="Syncing your Break-Pulse schedule..." />;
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
  const featuredItems = (preview?.restaurants || [])
    .flatMap((r) => r.items.map((i) => ({ ...i, restName: r.name })))
    .filter((i) => i.feasible)
    .slice(0, 6);

  return (
    <div className="space-y-7 animate-fade-in-up">
      {/* Mode B Default Notice */}
      {data.operating_mode.mode !== 'A' && (
        <div
          className={`rounded-card border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[12.5px] ${
            data.operating_mode.mode === 'B'
              ? 'bg-swiggy-yellow-tint border-swiggy-yellow-border text-swiggy-yellow-dark'
              : 'bg-swiggy-red-tint border-swiggy-red-border text-swiggy-red-dark'
          }`}
        >
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>
              <strong>{data.operating_mode.label}:</strong> {data.operating_mode.reason}
            </span>
          </div>
          <Link to="/recovery" className="font-bold underline whitespace-nowrap">
            View Mode Ladder →
          </Link>
        </div>
      )}

      {/* Swiggy-inspired Orange/Navy Break-Pulse Hero */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-8 rounded-card-lg bg-gradient-to-br from-[#282C3F] via-[#282C3F] to-[#3B2A22] text-white p-6 sm:p-7 shadow-swiggy-hover flex flex-col justify-between gap-5">
          {nextBreak ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-swiggy-orange px-3 py-1 text-[11px] font-extrabold text-white">
                      <Timer className="h-3 w-3" />
                      BREAK-PULSE
                    </span>
                    {isSimulated && (
                      <span className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-bold text-amber-200 tabular-nums">
                        Clock: {data.reference_hhmm} IST (SIM)
                      </span>
                    )}
                  </div>
                  <h1 className="text-[26px] sm:text-[32px] font-extrabold text-white leading-tight">
                    {nextBreak.label} · {nextBreak.start_time} – {nextBreak.end_time}
                  </h1>
                  <p className="text-[13px] text-white/80 flex items-center gap-1.5">
                    <MapPin className="h-4 w-4 text-swiggy-orange shrink-0" />
                    {data.campus.name}
                    {data.campus.preferred_pickup_point && (
                      <> · {data.campus.preferred_pickup_point.name} ({data.campus.preferred_pickup_point.walk_minutes}m walk)</>
                    )}
                  </p>
                </div>

                <div className="rounded-card bg-white/10 border border-white/15 p-3.5 min-w-[175px]">
                  <Countdown
                    targetIso={nextBreak.target_handover_at}
                    totalSeconds={3600}
                    label="Target Bell Handover"
                    variant="bar"
                    className="[&_*]:!text-white"
                  />
                </div>
              </div>

              {/* Early Reserve vs Quick-Pick cards */}
              <div className="grid gap-3 sm:grid-cols-2">
                <Link
                  to={`/student/menu?break_id=${encodeURIComponent(nextBreak.id)}&mode=EARLY_RESERVE`}
                  className="rounded-card bg-white/10 hover:bg-white/15 border border-white/15 p-4 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13.5px] font-bold text-white">Early Reserve (Optional)</span>
                    <Badge tone={nextBreak.early_reserve_window.is_open ? 'green' : 'grey'}>
                      {nextBreak.early_reserve_window.is_open ? 'OPEN' : 'CLOSED'}
                    </Badge>
                  </div>
                  <p className="mt-1 text-[12px] font-semibold tabular-nums text-white/90">
                    {nextBreak.early_reserve_window.opens_hhmm} – {nextBreak.early_reserve_window.closes_hhmm}
                  </p>
                  <p className="mt-1 text-[11.5px] text-white/70">
                    Optional advance slot hold — never forces pre-ordering.
                  </p>
                </Link>

                <Link
                  to={`/student/menu?break_id=${encodeURIComponent(nextBreak.id)}&mode=QUICK_PICK`}
                  className="rounded-card bg-swiggy-orange hover:bg-swiggy-orange-hover p-4 transition-colors shadow-md"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13.5px] font-extrabold text-white flex items-center gap-1">
                      <Sparkles className="h-3.5 w-3.5" />
                      Quick-Pick
                    </span>
                    <span className="rounded-full bg-white text-swiggy-orange px-2 py-0.5 text-[10px] font-extrabold">
                      {nextBreak.quick_pick_window.is_open ? 'LIVE NOW' : 'PREVIEW'}
                    </span>
                  </div>
                  <p className="mt-1 text-[12px] font-bold tabular-nums text-white">
                    {nextBreak.quick_pick_window.opens_hhmm} – {nextBreak.quick_pick_window.closes_hhmm}
                  </p>
                  <p className="mt-1 text-[11.5px] text-white/90">
                    Only items passing P90 BreakClock &amp; verified slot caps.
                  </p>
                </Link>
              </div>

              <div className="flex flex-wrap gap-3">
                <Link to={`/student/menu?break_id=${encodeURIComponent(nextBreak.id)}`}>
                  <Button className="!bg-white !text-swiggy-navy hover:!bg-swiggy-orange-tint">
                    <UtensilsCrossed className="h-4 w-4 text-swiggy-orange" />
                    Explore Verified Menu
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <Link to="/student/setup">
                  <Button variant="ghost" className="!bg-white/10 !text-white !border-white/20 hover:!bg-white/20">
                    <CalendarClock className="h-4 w-4" />
                    Change Break Window
                  </Button>
                </Link>
              </div>
            </>
          ) : (
            <EmptyState
              title="No active break windows"
              description="Add your break start and end time in Timetable Setup."
              action={<Link to="/student/setup"><Button size="sm">Set Up Timetable</Button></Link>}
            />
          )}
        </div>

        {/* Break Time Recovered KPI Tile */}
        <Card padding="lg" className="lg:col-span-4 flex flex-col justify-between">
          <div className="space-y-3">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-swiggy-text-secondary">
              Weekly Break Time Recovered
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-[44px] font-extrabold leading-none tabular-nums text-swiggy-orange">
                {data.break_time_recovered_week_minutes}
              </span>
              <span className="text-[15px] font-bold text-swiggy-green">min saved</span>
            </div>
            <p className="text-[12.5px] text-swiggy-text-secondary">
              Across <strong>{data.collected_orders_week}</strong> verified handovers vs an illustrative
              26-min canteen queue baseline (simulated demo records).
            </p>
          </div>

          <div className="mt-6 pt-4 border-t border-swiggy-border space-y-2.5">
            <div className="flex items-center justify-between text-[12.5px]">
              <span className="font-bold text-swiggy-navy">Fulfilment Mode</span>
              <Badge tone={data.operating_mode.mode === 'A' ? 'green' : data.operating_mode.mode === 'B' ? 'yellow' : 'red'}>
                Mode {data.operating_mode.mode}
              </Badge>
            </div>
            <Link
              to="/student/history"
              className="inline-flex items-center gap-1 text-[13px] font-bold text-swiggy-orange hover:underline"
            >
              View Order Receipts &amp; Chart →
            </Link>
          </div>
        </Card>
      </div>

      {/* Fast-Pick Highlights Carousel */}
      {featuredItems.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-[20px] font-extrabold text-swiggy-navy">
                Ready Before {nextBreak?.start_time} · ≤₹100 Picks
              </h2>
              <p className="text-[12.5px] text-swiggy-text-secondary">
                Passing BreakClock at {data.reference_hhmm} IST with verified ≥5 prep samples.
              </p>
            </div>
            <Link to="/student/menu" className="text-[13px] font-bold text-swiggy-orange hover:underline">
              See full menu →
            </Link>
          </div>

          <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
            {featuredItems.map((item) => (
              <Link
                key={item.id}
                to={`/student/menu?break_id=${encodeURIComponent(nextBreak?.id || '')}`}
                className="food-card-hover flex gap-3.5 rounded-card border border-swiggy-border bg-swiggy-white p-3.5 shadow-swiggy-card"
              >
                <DishVisual
                  name={item.name}
                  imageUrl={item.image_url}
                  className="h-24 w-24 rounded-btn shrink-0 border border-swiggy-border"
                />
                <div className="min-w-0 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span className={`inline-flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border ${item.is_veg ? 'border-swiggy-green' : 'border-swiggy-red'}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${item.is_veg ? 'bg-swiggy-green' : 'bg-swiggy-red'}`} />
                      </span>
                      <span className="text-[10.5px] font-bold text-swiggy-text-secondary truncate">{item.restName}</span>
                    </div>
                    <h3 className="text-[14px] font-bold text-swiggy-navy leading-snug line-clamp-2">{item.name}</h3>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[12.5px]">
                      <span className="font-extrabold text-swiggy-navy tabular-nums">{formatRs(item.price)}</span>
                      <span className="text-[10.5px] font-bold text-swiggy-green-dark bg-swiggy-green-tint px-1.5 py-0.5 rounded tabular-nums">
                        Cutoff {item.latest_safe_order_hhmm}
                      </span>
                    </div>
                    <div className="text-[10.5px] text-swiggy-text-secondary tabular-nums">
                      Est. payable {formatRs(item.estimated_payable_total || item.price + 4)} · {item.total_required_minutes}m pipeline
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Partner Restaurants Discovery */}
      {preview && preview.restaurants.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-[20px] font-extrabold text-swiggy-navy">Campus-Ready Restaurants</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {preview.restaurants.map((rest) => {
              const pctUsed = Math.min(
                100,
                Math.round(((rest.slot.confirmed_count + rest.slot.held_count) / Math.max(1, rest.slot.capacity)) * 100),
              );
              const heroImg = rest.items.find((i) => i.image_url)?.image_url;
              return (
                <Card key={rest.id} padding="none" className="food-card-hover overflow-hidden">
                  <div className="relative h-36 bg-swiggy-bg-grey overflow-hidden">
                    {heroImg && <img src={heroImg} alt={rest.name} className="w-full h-full object-cover" />}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                    <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between text-white">
                      <div>
                        <h3 className="text-[18px] font-extrabold text-white">{rest.name}</h3>
                        <p className="text-[12px] text-white/85">{rest.cuisine}</p>
                      </div>
                      <span className="rounded-full bg-swiggy-green px-2.5 py-1 text-[11px] font-bold">
                        {rest.feasible_count} feasible
                      </span>
                    </div>
                  </div>
                  <div className="p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                      <span className="font-bold text-swiggy-navy flex items-center gap-1.5">
                        <Store className="h-3.5 w-3.5 text-swiggy-orange" />
                        {rest.slot.remaining_capacity} of {rest.slot.capacity} slot spots open
                      </span>
                      <span className="text-swiggy-text-secondary">
                        Bottleneck: <strong className="text-swiggy-orange">{rest.slot.limiting_label || 'Kitchen'}</strong>
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-swiggy-bg-grey overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${pctUsed >= 90 ? 'bg-swiggy-red' : pctUsed >= 60 ? 'bg-swiggy-yellow' : 'bg-swiggy-green'}`}
                        style={{ width: `${pctUsed}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11.5px] text-swiggy-text-secondary">
                        {rest.hidden_count} suppressed (slow/thin/missing)
                      </span>
                      <Link to={`/student/menu?break_id=${encodeURIComponent(nextBreak?.id || '')}`}>
                        <Button size="sm">Order Now →</Button>
                      </Link>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      {/* Today's Waves + Quick Actions */}
      <div className="grid gap-5 md:grid-cols-2">
        <Card className="space-y-3">
          <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-swiggy-text-secondary flex items-center gap-1.5">
            <Clock className="h-4 w-4 text-swiggy-orange" />
            Your Break Windows Today
          </h3>
          <div className="space-y-2.5">
            {data.today_breaks.map((b) => (
              <div
                key={b.id}
                className="flex items-center justify-between gap-3 rounded-card border border-swiggy-border bg-swiggy-bg-grey px-4 py-3"
              >
                <div>
                  <div className="text-[14px] font-bold text-swiggy-navy">
                    {b.label} ({b.start_time} – {b.end_time})
                  </div>
                  <div className="text-[11.5px] text-swiggy-text-secondary tabular-nums">
                    Quick-Pick: {b.quick_pick_window.opens_hhmm}–{b.quick_pick_window.closes_hhmm}
                  </div>
                </div>
                <Link to={`/student/menu?break_id=${encodeURIComponent(b.id)}`}>
                  <Button size="sm" variant="secondary">Open Menu</Button>
                </Link>
              </div>
            ))}
          </div>
        </Card>

        <Card className="space-y-3">
          <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-swiggy-text-secondary">
            Explore BreakBite
          </h3>
          <div className="grid grid-cols-2 gap-3">
            {[
              { to: '/student/menu', icon: UtensilsCrossed, title: 'Quick-Pick Menu', desc: '≤₹100 & P90 clock' },
              { to: '/student/setup', icon: CalendarClock, title: 'Break-Pulse Setup', desc: 'Set your class bell' },
              { to: '/recovery', icon: ShieldAlert, title: 'Fallback Ladder', desc: 'Mode A–D safety' },
              { to: '/about', icon: Info, title: 'Research & Spec', desc: 'n=55 & MCP audit' },
            ].map((q) => {
              const Icon = q.icon;
              return (
                <Link
                  key={q.to}
                  to={q.to}
                  className="food-card-hover rounded-card border border-swiggy-border bg-swiggy-white p-3.5"
                >
                  <Icon className="h-5 w-5 text-swiggy-orange mb-1.5" />
                  <div className="text-[13.5px] font-bold text-swiggy-navy">{q.title}</div>
                  <div className="text-[11.5px] text-swiggy-text-secondary">{q.desc}</div>
                </Link>
              );
            })}
          </div>
        </Card>
      </div>
    </div>
  );
}
