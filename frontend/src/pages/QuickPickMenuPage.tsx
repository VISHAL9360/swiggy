import { useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Minus,
  Plus,
  ShoppingBag,
  Sparkles,
  Store,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatRs } from '../lib/format';
import { useRealtimeSlots } from '../hooks/useRealtimeSlot';
import { Campus, Hold, QuickPickItem, QuickPickRestaurant } from '../types';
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
  reference_hhmm: string;
  break_window: {
    id: string;
    label: string;
    start_time: string;
    end_time: string;
    target_handover_at: string;
  };
  operating_mode: { mode: string; label: string; reason: string };
  pickup_point?: { id: string; name: string; code: string; mode: string; instructions: string } | null;
  restaurants: QuickPickRestaurant[];
}

export function QuickPickMenuPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const breakIdParam = searchParams.get('break_id') || '';
  const [pickupPointId, setPickupPointId] = useState('');
  const [showHidden, setShowHidden] = useState(false);

  const [cartSlotId, setCartSlotId] = useState<string | null>(null);
  const [cartRestaurantName, setCartRestaurantName] = useState<string>('');
  const [cartCounts, setCartCounts] = useState<Record<string, { item: QuickPickItem; qty: number }>>({});
  const [holdError, setHoldError] = useState<string | null>(null);

  const { data: campuses } = useQuery({
    queryKey: ['campuses'],
    queryFn: () => apiFetch<Campus[]>('/api/v1/campuses'),
  });

  const { data: nextBreakData } = useQuery({
    queryKey: ['next-break'],
    queryFn: () =>
      apiFetch<{ today_breaks: Array<{ id: string; label: string; start_time: string }> }>(
        '/api/v1/breaks/next',
      ),
  });

  const queryParams = new URLSearchParams();
  if (breakIdParam) queryParams.set('break_id', breakIdParam);
  if (pickupPointId) queryParams.set('pickup_point_id', pickupPointId);

  const { data, isLoading, error } = useQuery({
    queryKey: ['quick-pick', breakIdParam, pickupPointId],
    queryFn: () => apiFetch<QuickPickResponse>(`/api/v1/menu/quick-pick?${queryParams.toString()}`),
  });

  const slotIds = useMemo(
    () => (data?.restaurants || []).map((r) => r.slot.id),
    [data?.restaurants],
  );
  const slotLiveOverrides = useRealtimeSlots(slotIds);

  const holdMutation = useMutation({
    mutationFn: () => {
      if (!cartSlotId) throw new Error('Select items first.');
      const items = Object.values(cartCounts).map(({ item, qty }) => ({
        menu_item_id: item.id,
        quantity: qty,
      }));
      return apiFetch<Hold>('/api/v1/holds', {
        method: 'POST',
        body: JSON.stringify({ slot_id: cartSlotId, items }),
      });
    },
    onSuccess: () => {
      setHoldError(null);
      showToast({
        title: '2:00 Slot Hold Locked',
        description: 'Capacity reserved atomically. Complete individual checkout.',
        tone: 'success',
      });
      navigate('/student/cart');
    },
    onError: (err: any) => {
      setHoldError(err?.message || 'Could not acquire atomic slot hold.');
    },
  });

  const cartItems = useMemo(() => Object.values(cartCounts), [cartCounts]);
  const cartTotal = useMemo(
    () => cartItems.reduce((sum, entry) => sum + entry.item.price * entry.qty, 0),
    [cartItems],
  );
  const cartQty = useMemo(() => cartItems.reduce((sum, entry) => sum + entry.qty, 0), [cartItems]);

  const adjustQty = (rest: QuickPickRestaurant, item: QuickPickItem, delta: number) => {
    setHoldError(null);
    if (cartSlotId && cartSlotId !== rest.slot.id && delta > 0) {
      setCartSlotId(rest.slot.id);
      setCartRestaurantName(rest.name);
      setCartCounts({ [item.id]: { item, qty: 1 } });
      return;
    }
    setCartSlotId(rest.slot.id);
    setCartRestaurantName(rest.name);
    setCartCounts((prev) => {
      const current = prev[item.id]?.qty || 0;
      const nextQty = Math.min(5, Math.max(0, current + delta));
      const updated = { ...prev };
      if (nextQty === 0) {
        delete updated[item.id];
      } else {
        updated[item.id] = { item, qty: nextQty };
      }
      if (Object.keys(updated).length === 0) {
        setCartSlotId(null);
        setCartRestaurantName('');
      }
      return updated;
    });
  };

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
  const pickupPoints = campuses?.[0]?.pickup_points || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[28px] sm:text-[32px] font-bold text-swiggy-text-primary">
              Quick-Pick Menu
            </h1>
          </div>
          <p className="text-[14px] text-swiggy-text-secondary mt-0.5">
            Wave:{' '}
            <span className="font-bold text-swiggy-text-primary">
              {data.break_window.label} ({data.break_window.start_time})
            </span>{' '}
            · Evaluated at <span className="font-bold tabular-nums">{data.reference_hhmm} IST</span> ·
            All items ≤ Rs.100
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={showHidden ? 'primary' : 'ghost'}
            size="sm"
            onClick={() => setShowHidden((s) => !s)}
          >
            {showHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {showHidden ? 'Hide infeasible items' : `Show hidden items (${totalHidden})`}
          </Button>
        </div>
      </div>

      <Card tone="grey" padding="sm" className="grid gap-3 sm:grid-cols-2">
        <Select
          id="qp-break"
          label="Target Break Window"
          value={data.break_window.id}
          onChange={(e) => setSearchParams({ break_id: e.target.value })}
        >
          {(nextBreakData?.today_breaks || []).map((b) => (
            <option key={b.id} value={b.id}>
              {b.label} ({b.start_time})
            </option>
          ))}
        </Select>

        <Select
          id="qp-pp"
          label="Handover Pickup Point"
          value={pickupPointId || data.pickup_point?.id || ''}
          onChange={(e) => setPickupPointId(e.target.value)}
        >
          {pickupPoints.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} (Mode {p.mode})
            </option>
          ))}
        </Select>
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

      <div className="space-y-6">
        {data.restaurants.map((rest) => {
          const liveSlot = slotLiveOverrides[rest.slot.id];
          const remainingCapacity = liveSlot ? liveSlot.remaining : rest.slot.remaining_capacity;
          const slotStatus = liveSlot ? liveSlot.status : rest.slot.status;
          const visibleItems = showHidden ? rest.items : rest.items.filter((i) => i.feasible);
          const slotFull = remainingCapacity <= 0 || slotStatus !== 'OPEN';

          return (
            <Card key={rest.id} padding="none" className="overflow-hidden">
              <div className="border-b border-swiggy-border bg-swiggy-bg-grey px-5 py-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-card bg-swiggy-white border border-swiggy-border text-swiggy-orange">
                    <Store className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-[18px] font-bold text-swiggy-text-primary">{rest.name}</h2>
                    <p className="text-[12px] text-swiggy-text-secondary">{rest.cuisine}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill status={slotStatus} />
                  <Badge
                    tone={
                      remainingCapacity > 2
                        ? 'green'
                        : remainingCapacity > 0
                        ? 'yellow'
                        : 'red'
                    }
                  >
                    {remainingCapacity} of {rest.slot.capacity} left
                  </Badge>
                  {rest.hidden_count > 0 && !showHidden && (
                    <span className="text-[12px] text-swiggy-text-secondary">
                      ({rest.hidden_count} hidden by BreakClock)
                    </span>
                  )}
                </div>
              </div>

              {visibleItems.length === 0 ? (
                <div className="p-6 text-center text-[14px] text-swiggy-text-secondary">
                  No items feasible at {data.reference_hhmm} IST for {data.break_window.start_time}.
                  Toggle &ldquo;Show hidden items&rdquo; or select another break window above.
                </div>
              ) : (
                <div className="divide-y divide-swiggy-border">
                  {visibleItems.map((item) => {
                    const inCart = cartSlotId === rest.slot.id ? cartCounts[item.id]?.qty || 0 : 0;

                    return (
                      <div
                        key={item.id}
                        className={`p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                          item.feasible ? 'bg-swiggy-white' : 'bg-swiggy-bg-grey/60'
                        }`}
                      >
                        <div className="flex items-start gap-3.5 max-w-2xl">
                          {item.image_url && (
                            <img
                              src={item.image_url}
                              alt={item.name}
                              className="h-16 w-16 rounded-card object-cover border border-swiggy-border shrink-0"
                            />
                          )}
                          <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex h-4 w-4 items-center justify-center rounded-[3px] border ${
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
                            <h3 className="text-[16px] font-bold text-swiggy-text-primary">
                              {item.name}
                            </h3>
                            <span className="text-[15px] font-bold tabular-nums text-swiggy-text-primary">
                              {formatRs(item.price)}
                            </span>
                            {item.feasible ? (
                              <Badge tone="green">
                                <Sparkles className="h-3 w-3" />
                                FEASIBLE · Latest safe {item.latest_safe_order_hhmm}
                              </Badge>
                            ) : (
                              <Badge tone="red">INFEASIBLE (Hidden)</Badge>
                            )}
                          </div>

                          <p className="text-[13px] text-swiggy-text-secondary">{item.description}</p>

                          <div className="flex flex-wrap items-center gap-2 pt-1 text-[12px] text-swiggy-text-secondary">
                            <span className="rounded-btn bg-swiggy-orange-tint border border-swiggy-orange-soft px-2.5 py-0.5 font-semibold text-swiggy-text-primary tabular-nums">
                              P90: {item.p90_prep_minutes}m prep + {item.p90_travel_minutes}m travel +{' '}
                              {item.staging_minutes}m staging + {item.margin_minutes}m margin ={' '}
                              {item.total_required_minutes}m
                            </span>
                            <span className="tabular-nums">
                              ({item.minutes_remaining}m left until {data.break_window.start_time})
                            </span>
                          </div>

                          {!item.feasible && (
                            <p className="text-[12px] font-semibold text-swiggy-red">{item.reason}</p>
                          )}
                          </div>
                        </div>

                        <div className="shrink-0 flex items-center">
                          {item.feasible && !slotFull ? (
                            inCart > 0 ? (
                              <div className="inline-flex h-10 items-center rounded-btn border border-swiggy-border bg-swiggy-white shadow-swiggy-card">
                                <button
                                  type="button"
                                  onClick={() => adjustQty(rest, item, -1)}
                                  aria-label={`Remove one ${item.name}`}
                                  className="px-3 h-full text-swiggy-green font-bold hover:bg-swiggy-bg-grey rounded-l-btn"
                                >
                                  <Minus className="h-4 w-4" />
                                </button>
                                <span className="px-3 text-[14px] font-bold tabular-nums text-swiggy-green">
                                  {inCart}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => adjustQty(rest, item, 1)}
                                  aria-label={`Add one more ${item.name}`}
                                  className="px-3 h-full text-swiggy-green font-bold hover:bg-swiggy-bg-grey rounded-r-btn"
                                >
                                  <Plus className="h-4 w-4" />
                                </button>
                              </div>
                            ) : (
                              <Button
                                variant="add"
                                size="sm"
                                onClick={() => adjustQty(rest, item, 1)}
                                className="min-w-[96px]"
                              >
                                ADD
                              </Button>
                            )
                          ) : (
                            <Badge tone="grey">{slotFull ? 'Slot Full' : 'Blocked'}</Badge>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          );
        })}
      </div>

      {cartQty > 0 && (
        <div className="sticky bottom-16 md:bottom-4 z-20 rounded-card border border-swiggy-text-primary bg-swiggy-text-primary text-swiggy-white p-4 shadow-swiggy-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-[12px] text-swiggy-orange-soft font-semibold">
              Individual Wave Cart · {cartRestaurantName}
            </div>
            <div className="text-[16px] font-bold tabular-nums">
              {cartQty} item{cartQty > 1 ? 's' : ''} · {formatRs(cartTotal)} (before wave discount)
            </div>
          </div>
          <Button
            variant="primary"
            disabled={holdMutation.isPending}
            onClick={() => holdMutation.mutate()}
          >
            <ShoppingBag className="h-4 w-4" />
            {holdMutation.isPending ? 'Locking Slot Hold...' : 'Lock 2:00 Hold & Checkout →'}
          </Button>
        </div>
      )}
    </div>
  );
}
