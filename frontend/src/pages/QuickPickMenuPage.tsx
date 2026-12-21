import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  Clock,
  Eye,
  EyeOff,
  Info,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Store,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatRs } from '../lib/format';
import { useClock } from '../context/ClockContext';
import { useCart } from '../context/CartContext';
import { useAuth } from '../lib/auth';
import { useRealtimeSlots } from '../hooks/useRealtimeSlot';
import { Campus, QuickPickItem, QuickPickRestaurant } from '../types';
import { DishVisual } from '../components/DishVisual';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingState,
  Select,
  StatusPill,
  useToast,
} from '../components/ui';

interface QuickPickResponse {
  mcp_mode: string;
  clock_mode: string;
  window_mode: string;
  reference_hhmm: string;
  break_window: {
    id: string;
    label: string;
    start_time: string;
    end_time: string;
    duration_minutes?: number;
    target_handover_at: string;
  };
  operating_mode: { mode: string; label: string; reason: string };
  pickup_point?: { id: string; name: string; code: string; mode: string; instructions: string } | null;
  restaurants: QuickPickRestaurant[];
}

export function QuickPickMenuPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { user } = useAuth();
  const { simulatedTime } = useClock();
  const cart = useCart();

  const breakIdParam = searchParams.get('break_id') || '';
  const initialMode = (searchParams.get('mode') || 'QUICK_PICK') as 'QUICK_PICK' | 'EARLY_RESERVE' | 'ALL';

  const [windowMode, setWindowMode] = useState<'QUICK_PICK' | 'EARLY_RESERVE' | 'ALL'>(initialMode);
  const [pickupPointId, setPickupPointId] = useState('');
  const [showHidden, setShowHidden] = useState(initialMode === 'ALL');
  const [vegFilter, setVegFilter] = useState<'ALL' | 'VEG' | 'NONVEG'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedItem, setSelectedItem] = useState<{ item: QuickPickItem; restaurant: QuickPickRestaurant } | null>(null);
  const [holdError, setHoldError] = useState<string | null>(null);

  const { data: campuses } = useQuery({
    queryKey: ['campuses'],
    queryFn: () => apiFetch<Campus[]>('/api/v1/campuses'),
  });

  const activeCampus = useMemo(() => {
    if (!campuses?.length) return null;
    return campuses.find((c) => c.id === user?.campus_id) || campuses[0];
  }, [campuses, user?.campus_id]);

  const { data: nextBreakData } = useQuery({
    queryKey: ['next-break', simulatedTime],
    queryFn: () =>
      apiFetch<{ today_breaks: Array<{ id: string; label: string; start_time: string; end_time: string }> }>(
        `/api/v1/breaks/next${simulatedTime ? `?at_time=${encodeURIComponent(simulatedTime)}` : ''}`,
      ),
  });

  const queryParams = new URLSearchParams();
  if (breakIdParam) queryParams.set('break_id', breakIdParam);
  if (pickupPointId) queryParams.set('pickup_point_id', pickupPointId);
  if (simulatedTime) queryParams.set('at_time', simulatedTime);
  queryParams.set('window_mode', windowMode);

  const { data, isLoading, error } = useQuery({
    queryKey: ['quick-pick', breakIdParam, pickupPointId, simulatedTime, windowMode],
    queryFn: () => apiFetch<QuickPickResponse>(`/api/v1/menu/quick-pick?${queryParams.toString()}`),
  });

  const slotIds = useMemo(
    () => (data?.restaurants || []).map((r) => r.slot.id),
    [data?.restaurants],
  );
  const slotLiveOverrides = useRealtimeSlots(slotIds);

  const holdMutation = useMutation({
    mutationFn: () => {
      if (!cart.slotId) throw new Error('Select items first.');
      const items = cart.itemsList.map(({ item, qty }) => ({
        menu_item_id: item.id,
        quantity: qty,
      }));
      return apiFetch('/api/v1/holds', {
        method: 'POST',
        body: JSON.stringify({ slot_id: cart.slotId, items }),
      });
    },
    onSuccess: (createdHold: any) => {
      setHoldError(null);
      queryClient.setQueryData(['active-hold'], {
        has_hold: true,
        hold: createdHold,
        mcp_mode: data?.mcp_mode || 'SIMULATED',
      });
      queryClient.invalidateQueries({ queryKey: ['active-hold'] });
      cart.clearCart();
      showToast({
        title: 'Internal Slot Hold Locked (2:00)',
        description: 'Reserves prototype slot capacity only — not a live kitchen or rider.',
        tone: 'success',
      });
      navigate('/student/cart');
    },
    onError: (err: any) => {
      setHoldError(err?.message || 'Could not acquire internal slot hold.');
    },
  });

  if (isLoading) return <LoadingState label="Evaluating BreakClock P90 feasibility..." />;
  if (error || !data) {
    return (
      <EmptyState
        title="Quick-Pick menu unavailable"
        description={(error as any)?.message || 'Please check your break timetable.'}
      />
    );
  }

  const totalHidden = data.restaurants.reduce((acc, r) => acc + r.hidden_count, 0);
  const totalWithheld = data.restaurants.reduce((acc, r) => acc + (r.withheld_count || 0), 0);
  const pickupPoints = activeCampus?.pickup_points || [];

  const handleModeSwitch = (mode: 'QUICK_PICK' | 'EARLY_RESERVE' | 'ALL') => {
    setWindowMode(mode);
    if (mode === 'ALL') setShowHidden(true);
    else if (mode === 'QUICK_PICK') setShowHidden(false);
  };

  return (
    <div className="space-y-6 animate-fade-in-up">
      {/* Header */}
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[28px] sm:text-[32px] font-extrabold text-swiggy-navy">
              Break-Timed Menu
            </h1>
            <Badge tone={data.clock_mode === 'SIMULATED' ? 'yellow' : 'green'}>
              <Clock className="h-3 w-3" />
              {data.reference_hhmm} IST ({data.clock_mode})
            </Badge>
            <Badge tone={data.operating_mode.mode === 'A' ? 'green' : data.operating_mode.mode === 'B' ? 'yellow' : 'red'}>
              Mode {data.operating_mode.mode}
            </Badge>
          </div>
          <p className="text-[13.5px] text-swiggy-text-secondary mt-1">
            {data.break_window.label} ({data.break_window.start_time} – {data.break_window.end_time}) ·
            All pilot SKUs ≤ ₹100 · Full payable total shown upfront · MCP: <strong>{data.mcp_mode}</strong>
          </p>
        </div>

        {/* Mode Tabs */}
        <div className="inline-flex rounded-btn bg-swiggy-white border border-swiggy-border p-1 shadow-swiggy-card">
          {[
            { key: 'QUICK_PICK', label: 'Quick-Pick' },
            { key: 'EARLY_RESERVE', label: 'Early Reserve' },
            { key: 'ALL', label: `All (${totalHidden} suppressed)` },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => handleModeSwitch(tab.key as any)}
              className={`rounded-[7px] px-3 py-1.5 text-[12px] font-bold whitespace-nowrap transition-colors ${
                windowMode === tab.key
                  ? 'bg-swiggy-orange text-white'
                  : 'text-swiggy-text-secondary hover:text-swiggy-navy'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Mode D Suspension Banner */}
      {data.operating_mode.mode === 'D' && (
        <div
          role="alert"
          className="rounded-card border border-swiggy-red-border bg-swiggy-red-tint p-4 text-[13px] text-swiggy-red-dark flex items-center gap-2.5"
        >
          <XCircle className="h-5 w-5 shrink-0" />
          <span>
            <strong>Mode D Active — Timed Offers Suspended:</strong> {data.operating_mode.reason}
          </span>
        </div>
      )}

      {/* Control Bar: Break, Pickup Point, Search, Veg Filter, Suppressed Toggle */}
      <Card padding="sm" className="space-y-3">
        <div className="grid gap-3 md:grid-cols-3">
          <Select
            id="qp-break"
            label="Target Break Window"
            value={data.break_window.id}
            onChange={(e) => setSearchParams({ break_id: e.target.value, mode: windowMode })}
          >
            {(nextBreakData?.today_breaks || []).map((b) => (
              <option key={b.id} value={b.id}>
                {b.label} ({b.start_time} – {b.end_time})
              </option>
            ))}
          </Select>

          <Select
            id="qp-pp"
            label="Handover Point"
            value={pickupPointId || data.pickup_point?.id || ''}
            onChange={(e) => setPickupPointId(e.target.value)}
          >
            {pickupPoints.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name.includes(`Mode ${p.mode}`) ? p.name : `${p.name} (Mode ${p.mode})`}
              </option>
            ))}
          </Select>

          <label className="block">
            <span className="mb-1 block text-[12px] font-bold text-swiggy-text-primary">Search Dishes</span>
            <div className="relative">
              <Search className="h-4 w-4 text-swiggy-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Wrap, dosa, coffee, roll..."
                className="h-10 w-full rounded-input border border-swiggy-border bg-swiggy-bg-grey pl-9 pr-3 text-[13.5px] font-medium text-swiggy-navy focus:border-swiggy-orange focus:bg-white"
              />
            </div>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-swiggy-border">
          <div className="flex items-center gap-1.5">
            {(['ALL', 'VEG', 'NONVEG'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setVegFilter(f)}
                className={`rounded-full border px-3 py-1 text-[11.5px] font-bold transition-colors ${
                  vegFilter === f
                    ? f === 'VEG'
                      ? 'border-swiggy-green bg-swiggy-green-tint text-swiggy-green-dark'
                      : f === 'NONVEG'
                      ? 'border-swiggy-red bg-swiggy-red-tint text-swiggy-red-dark'
                      : 'border-swiggy-navy bg-swiggy-navy text-white'
                    : 'border-swiggy-border bg-white text-swiggy-text-secondary hover:border-swiggy-orange'
                }`}
              >
                {f === 'ALL' ? 'All Items' : f === 'VEG' ? '● Veg Only' : '▲ Non-Veg'}
              </button>
            ))}
          </div>

          <Button
            variant={showHidden ? 'primary' : 'ghost'}
            size="sm"
            onClick={() => setShowHidden((s) => !s)}
          >
            {showHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {showHidden
              ? 'Hide suppressed items'
              : `Inspect suppressed (${totalHidden} · ${totalWithheld} withheld)`}
          </Button>
        </div>
      </Card>

      {holdError && (
        <div
          role="alert"
          className="rounded-card border border-swiggy-red-border bg-swiggy-red-tint px-4 py-3 text-[13px] font-semibold text-swiggy-red-dark flex items-center gap-2"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          {holdError}
        </div>
      )}

      {/* Restaurant Sections with 2-Column Swiggy Menu Cards */}
      <div className="space-y-6">
        {data.restaurants.map((rest) => {
          const liveSlot = slotLiveOverrides[rest.slot.id];
          const remainingCapacity = liveSlot ? liveSlot.remaining : rest.slot.remaining_capacity;
          const slotStatus = liveSlot ? liveSlot.status : rest.slot.status;
          const slotFull = remainingCapacity <= 0 || slotStatus !== 'OPEN';

          const filteredItems = rest.items.filter((item) => {
            if (!showHidden && !item.feasible) return false;
            if (vegFilter === 'VEG' && !item.is_veg) return false;
            if (vegFilter === 'NONVEG' && item.is_veg) return false;
            if (searchQuery.trim()) {
              const q = searchQuery.toLowerCase();
              if (!item.name.toLowerCase().includes(q) && !item.description.toLowerCase().includes(q)) return false;
            }
            return true;
          });

          return (
            <Card key={rest.id} padding="none" className="overflow-hidden">
              {/* Restaurant Header Bar */}
              <div className="border-b border-swiggy-border bg-swiggy-white px-5 py-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-card bg-swiggy-orange-tint text-swiggy-orange shrink-0">
                    <Store className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-[19px] font-extrabold text-swiggy-navy">{rest.name}</h2>
                    <p className="text-[12px] text-swiggy-text-secondary">
                      {rest.cuisine} · Weakest capacity link:{' '}
                      <strong className="text-swiggy-orange">{rest.slot.limiting_label || 'Kitchen'}</strong>
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill status={slotStatus} />
                  <Badge tone={remainingCapacity > 2 ? 'green' : remainingCapacity > 0 ? 'yellow' : 'red'}>
                    {remainingCapacity} / {rest.slot.capacity} left
                  </Badge>
                  {rest.hidden_count > 0 && !showHidden && (
                    <span className="text-[11.5px] font-semibold text-swiggy-text-secondary">
                      {rest.hidden_count} suppressed
                    </span>
                  )}
                </div>
              </div>

              {/* 5-Factor Auto-Slot Micro-Strip */}
              {rest.slot.capacity_factors && (
                <div className="bg-swiggy-bg-grey border-b border-swiggy-border px-5 py-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-swiggy-text-secondary">
                  <span className="font-bold text-swiggy-navy">Auto-Slot Cap = min(</span>
                  {Object.entries(rest.slot.capacity_factors).map(([k, v]) => {
                    const isMin = rest.slot.limiting_factors?.map((x) => x.toLowerCase()).includes(k);
                    return (
                      <span
                        key={k}
                        className={`capitalize tabular-nums ${isMin ? 'font-extrabold text-swiggy-orange' : ''}`}
                      >
                        {k}: {v}
                      </span>
                    );
                  })}
                  <span className="font-bold text-swiggy-navy">) − {rest.slot.held_count} held − {rest.slot.confirmed_count} confirmed</span>
                </div>
              )}

              {/* Menu Item Grid */}
              {filteredItems.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <p className="text-[14px] font-semibold text-swiggy-text-primary">
                    No feasible items match your filters at {data.reference_hhmm} IST.
                  </p>
                  <p className="text-[12.5px] text-swiggy-text-secondary">
                    Try switching the Demo Clock to <strong>10:58</strong>, selecting Lunch Break, or toggling suppressed items.
                  </p>
                </div>
              ) : (
                <div className="p-4 sm:p-5 grid gap-4 md:grid-cols-2 bg-swiggy-bg-grey/40">
                  {filteredItems.map((item) => {
                    const inCart = cart.getQty(rest.slot.id, item.id);
                    const isWithheld = item.breakclock_status?.startsWith('WITHHELD');
                    const isFeasible = item.feasible && !slotFull;

                    return (
                      <article
                        key={item.id}
                        className={`food-card-hover relative flex gap-3.5 rounded-card border p-3.5 sm:p-4 bg-swiggy-white ${
                          item.feasible
                            ? 'border-swiggy-border shadow-swiggy-card'
                            : isWithheld
                            ? 'border-swiggy-yellow-border bg-swiggy-yellow-tint/25'
                            : 'border-swiggy-red-border/70 bg-swiggy-bg-grey/50'
                        }`}
                      >
                        {/* Info Column */}
                        <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex h-4 w-4 items-center justify-center rounded-[3px] border shrink-0 ${
                                  item.is_veg ? 'border-swiggy-green' : 'border-swiggy-red'
                                }`}
                                title={item.is_veg ? 'Veg' : 'Non-veg'}
                              >
                                <span
                                  className={`h-2 w-2 rounded-full ${
                                    item.is_veg ? 'bg-swiggy-green' : 'bg-swiggy-red'
                                  }`}
                                />
                              </span>
                              <span className="text-[10.5px] font-bold uppercase tracking-wide text-swiggy-text-muted">
                                {item.category}
                              </span>
                            </div>

                            <h3 className="text-[15.5px] font-extrabold text-swiggy-navy leading-snug">
                              {item.name}
                            </h3>

                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 tabular-nums">
                              <span className="text-[15px] font-extrabold text-swiggy-navy">
                                {formatRs(item.price)}
                              </span>
                              <span className="text-[11px] font-semibold text-swiggy-text-secondary">
                                Full payable ~{formatRs(item.estimated_payable_total || item.price + 4)}
                              </span>
                            </div>

                            <p className="text-[12px] text-swiggy-text-secondary line-clamp-2">
                              {item.description}
                            </p>
                          </div>

                          <div className="space-y-1.5 pt-1">
                            {/* BreakClock Status Badge */}
                            <div className="flex flex-wrap items-center gap-1.5">
                              {item.feasible ? (
                                <span className="inline-flex items-center gap-1 rounded-md bg-swiggy-green-tint border border-swiggy-green-border px-2 py-0.5 text-[10.5px] font-extrabold text-swiggy-green-dark tabular-nums">
                                  <Sparkles className="h-3 w-3" />
                                  Safe till {item.latest_safe_order_hhmm} · {item.total_required_minutes}m
                                </span>
                              ) : item.breakclock_status === 'WITHHELD_THIN_SAMPLE' ? (
                                <span className="inline-flex items-center gap-1 rounded-md bg-swiggy-yellow-tint border border-swiggy-yellow-border px-2 py-0.5 text-[10.5px] font-extrabold text-swiggy-yellow-dark">
                                  <AlertTriangle className="h-3 w-3" />
                                  Thin sample ({item.prep_sample_count}/{item.min_required_samples})
                                </span>
                              ) : item.breakclock_status === 'WITHHELD_MISSING_DATA' ? (
                                <span className="inline-flex items-center gap-1 rounded-md bg-swiggy-yellow-tint border border-swiggy-yellow-border px-2 py-0.5 text-[10.5px] font-extrabold text-swiggy-yellow-dark">
                                  <AlertTriangle className="h-3 w-3" />
                                  Missing telemetry
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-md bg-swiggy-red-tint border border-swiggy-red-border px-2 py-0.5 text-[10.5px] font-extrabold text-swiggy-red-dark tabular-nums">
                                  <XCircle className="h-3 w-3" />
                                  {item.total_required_minutes ? `Needs ${item.total_required_minutes}m · Hidden` : 'Blocked'}
                                </span>
                              )}

                              <button
                                type="button"
                                onClick={() => setSelectedItem({ item, restaurant: rest })}
                                className="inline-flex items-center gap-1 rounded-md border border-swiggy-border bg-white hover:border-swiggy-orange px-2 py-0.5 text-[10.5px] font-bold text-swiggy-navy"
                              >
                                <Info className="h-3 w-3 text-swiggy-orange" />
                                Details
                              </button>
                            </div>

                            {item.next_feasible_break && !item.feasible && (
                              <button
                                type="button"
                                onClick={() =>
                                  setSearchParams({
                                    break_id: item.next_feasible_break!.id,
                                    mode: windowMode,
                                  })
                                }
                                className="text-[11px] font-bold text-swiggy-orange hover:underline text-left"
                              >
                                Try {item.next_feasible_break.label} ({item.next_feasible_break.start_time}) · Safe till{' '}
                                {item.next_feasible_break.latest_safe_hhmm} →
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Photo + Floating Swiggy ADD Button */}
                        <div className="relative w-28 sm:w-32 shrink-0 flex flex-col items-center">
                          <button
                            type="button"
                            onClick={() => setSelectedItem({ item, restaurant: rest })}
                            className="w-full h-28 sm:h-32 rounded-card overflow-hidden border border-swiggy-border focus:outline-none"
                            aria-label={`View BreakClock details for ${item.name}`}
                          >
                            <DishVisual
                              name={item.name}
                              imageUrl={item.image_url}
                              muted={!item.feasible}
                              className="w-full h-full"
                            />
                          </button>

                          <div className="-mt-4 z-10 w-[92px]">
                            {isFeasible ? (
                              inCart > 0 ? (
                                <div className="flex h-9 w-full items-center justify-between rounded-btn border border-swiggy-green-border bg-white shadow-swiggy-card">
                                  <button
                                    type="button"
                                    onClick={() => cart.setQty(rest.slot.id, rest.id, rest.name, item, -1)}
                                    aria-label={`Remove one ${item.name}`}
                                    className="px-2 h-full text-swiggy-green font-extrabold hover:bg-swiggy-green-tint rounded-l-btn"
                                  >
                                    <Minus className="h-3.5 w-3.5" />
                                  </button>
                                  <span className="text-[13px] font-extrabold tabular-nums text-swiggy-green">
                                    {inCart}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => cart.setQty(rest.slot.id, rest.id, rest.name, item, 1)}
                                    aria-label={`Add one more ${item.name}`}
                                    className="px-2 h-full text-swiggy-green font-extrabold hover:bg-swiggy-green-tint rounded-r-btn"
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => cart.setQty(rest.slot.id, rest.id, rest.name, item, 1)}
                                  className="h-9 w-full rounded-btn border border-swiggy-border bg-white hover:bg-swiggy-green-tint hover:border-swiggy-green text-swiggy-green text-[13px] font-extrabold tracking-wide shadow-swiggy-card"
                                >
                                  ADD
                                </button>
                              )
                            ) : (
                              <span className="inline-flex h-8 w-full items-center justify-center rounded-btn border border-swiggy-border bg-swiggy-bg-grey text-[10px] font-extrabold text-swiggy-text-secondary">
                                {slotFull ? 'SLOT FULL' : isWithheld ? 'WITHHELD' : 'HIDDEN'}
                              </span>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </Card>
          );
        })}
      </div>

      {/* Persistent Swiggy Floating Cart Bar */}
      {cart.totalQty > 0 && (
        <div className="sticky bottom-16 md:bottom-4 z-30 rounded-card border border-swiggy-navy bg-swiggy-navy text-white px-4 sm:px-5 py-3.5 shadow-swiggy-hover flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold text-swiggy-orange-soft">
              {cart.restaurantName} · Draft saved locally (internal hold locks on click)
            </div>
            <div className="text-[15.5px] font-extrabold tabular-nums">
              {cart.totalQty} item{cart.totalQty > 1 ? 's' : ''} · {formatRs(cart.subtotal)}{' '}
              <span className="text-[12px] font-semibold text-white/75">
                (Est. payable {formatRs(cart.estimatedPayable)})
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={cart.clearCart}
              className="text-[12px] font-bold text-white/75 hover:text-white px-2"
            >
              Clear
            </button>
            <Button
              variant="primary"
              disabled={holdMutation.isPending}
              onClick={() => holdMutation.mutate()}
            >
              <ShoppingBag className="h-4 w-4" />
              {holdMutation.isPending ? 'Locking Hold...' : 'Lock 2:00 Internal Hold →'}
            </Button>
          </div>
        </div>
      )}

      {/* Item Details & BreakClock Breakdown Modal (portaled to body for true viewport centering) */}
      {selectedItem && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${selectedItem.item.name} BreakClock details`}
          className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/55 p-0 sm:p-4 backdrop-blur-[2px]"
          onClick={() => setSelectedItem(null)}
        >
          <div
            className="w-full max-w-lg rounded-t-card-lg sm:rounded-card-lg bg-swiggy-white overflow-hidden shadow-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative h-48 bg-swiggy-bg-grey">
              <DishVisual
                name={selectedItem.item.name}
                imageUrl={selectedItem.item.image_url}
                muted={!selectedItem.item.feasible}
                className="w-full h-full"
              />
              <button
                type="button"
                aria-label="Close item details"
                onClick={() => setSelectedItem(null)}
                className="absolute top-3 right-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/95 text-swiggy-navy shadow-md hover:bg-swiggy-orange hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[11px] font-bold text-swiggy-orange uppercase">
                    {selectedItem.restaurant.name} · {selectedItem.item.category}
                  </div>
                  <h2 className="text-[20px] font-extrabold text-swiggy-navy">
                    {selectedItem.item.name}
                  </h2>
                </div>
                <span className="text-[20px] font-extrabold text-swiggy-navy tabular-nums">
                  {formatRs(selectedItem.item.price)}
                </span>
              </div>

              <p className="text-[13px] text-swiggy-text-body">{selectedItem.item.description}</p>

              {/* BreakClock Stacked Breakdown */}
              <Card tone="grey" padding="sm" className="space-y-2.5">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-extrabold text-swiggy-navy">BreakClock P90 Pipeline (No LLM)</span>
                  <span className="font-bold tabular-nums text-swiggy-orange">
                    {selectedItem.item.total_required_minutes !== null
                      ? `${selectedItem.item.total_required_minutes}m req / ${Math.max(0, selectedItem.item.minutes_remaining)}m left`
                      : 'Withheld'}
                  </span>
                </div>

                {selectedItem.item.total_required_minutes !== null && !selectedItem.item.telemetry_missing ? (
                  <>
                    <div className="flex h-3 w-full overflow-hidden rounded-full bg-white border border-swiggy-border">
                      <div
                        className="bg-swiggy-orange h-full"
                        style={{ width: `${((selectedItem.item.p90_prep_minutes || 0) / selectedItem.item.total_required_minutes) * 100}%` }}
                        title="P90 Prep"
                      />
                      <div
                        className="bg-swiggy-navy h-full"
                        style={{ width: `${((selectedItem.item.p90_travel_minutes || 0) / selectedItem.item.total_required_minutes) * 100}%` }}
                        title="P90 Route"
                      />
                      <div
                        className="bg-swiggy-yellow h-full"
                        style={{ width: `${((selectedItem.item.staging_minutes || 0) / selectedItem.item.total_required_minutes) * 100}%` }}
                        title="Staging"
                      />
                      <div
                        className="bg-swiggy-green h-full"
                        style={{ width: `${((selectedItem.item.margin_minutes || 0) / selectedItem.item.total_required_minutes) * 100}%` }}
                        title="Safety Margin"
                      />
                    </div>
                    <div className="grid grid-cols-4 gap-2 text-[11px] tabular-nums">
                      <div><span className="inline-block h-2 w-2 rounded-full bg-swiggy-orange mr-1" />Prep: <strong>{selectedItem.item.p90_prep_minutes}m</strong></div>
                      <div><span className="inline-block h-2 w-2 rounded-full bg-swiggy-navy mr-1" />Route: <strong>{selectedItem.item.p90_travel_minutes}m</strong></div>
                      <div><span className="inline-block h-2 w-2 rounded-full bg-swiggy-yellow mr-1" />Stage: <strong>{selectedItem.item.staging_minutes}m</strong></div>
                      <div><span className="inline-block h-2 w-2 rounded-full bg-swiggy-green mr-1" />Margin: <strong>{selectedItem.item.margin_minutes}m</strong></div>
                    </div>
                  </>
                ) : (
                  <p className="text-[12px] font-semibold text-swiggy-yellow-dark">
                    Timing data unavailable — BreakClock suspends the timed promise rather than inventing an ETA.
                  </p>
                )}

                <div className="pt-2 border-t border-swiggy-border text-[11.5px] text-swiggy-text-secondary">
                  <strong>Reason:</strong> {selectedItem.item.reason}
                </div>
                <div className="text-[11px] text-swiggy-text-secondary tabular-nums">
                  Observed prep samples: <strong>{selectedItem.item.prep_sample_count}/{selectedItem.item.min_required_samples}</strong> required
                  {selectedItem.item.prep_samples?.length
                    ? ` (${selectedItem.item.prep_samples.join(', ')} min)`
                    : ' (none logged)'}
                </div>
              </Card>

              {/* Upfront Full Payable Price */}
              <div className="rounded-card border border-swiggy-border p-3.5 text-[12.5px] space-y-1.5 tabular-nums">
                <div className="font-extrabold text-swiggy-navy mb-1">Full Payable Preview (SIMULATED Quote)</div>
                <div className="flex justify-between"><span>Item Price</span><span>{formatRs(selectedItem.item.price)}</span></div>
                <div className="flex justify-between"><span>Wave Rider Fee (shared)</span><span>{formatRs(selectedItem.item.estimated_delivery_fee || 6)}</span></div>
                <div className="flex justify-between"><span>Platform Fee</span><span>{formatRs(selectedItem.item.estimated_platform_fee || 2)}</span></div>
                <div className="flex justify-between text-swiggy-green font-semibold"><span>Wave Discount</span><span>−{formatRs(selectedItem.item.estimated_discount || 4)}</span></div>
                <div className="flex justify-between pt-1.5 border-t border-swiggy-border font-extrabold text-[14px] text-swiggy-navy">
                  <span>Estimated Total</span>
                  <span>{formatRs(selectedItem.item.estimated_payable_total || selectedItem.item.price + 4)}</span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={() => setSelectedItem(null)}>Close</Button>
                {selectedItem.item.feasible && (
                  <Button
                    size="sm"
                    onClick={() => {
                      cart.setQty(
                        selectedItem.restaurant.slot.id,
                        selectedItem.restaurant.id,
                        selectedItem.restaurant.name,
                        selectedItem.item,
                        1,
                      );
                      setSelectedItem(null);
                      showToast({ title: `Added ${selectedItem.item.name}`, tone: 'success' });
                    }}
                  >
                    <Plus className="h-4 w-4" />
                    Add to Draft Cart
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
