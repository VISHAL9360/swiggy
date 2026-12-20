import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatRs } from '../lib/format';
import { Campus, Hold, Order } from '../types';
import {
  Badge,
  Button,
  Card,
  Countdown,
  EmptyState,
  LoadingState,
  Select,
  useToast,
} from '../components/ui';

interface ActiveHoldResponse {
  has_hold: boolean;
  hold: Hold | null;
  mcp_mode?: string;
}

export function CartCheckoutPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [consentAccepted, setConsentAccepted] = useState(false);
  const [pickupPointId, setPickupPointId] = useState('');
  const [holdExpiredLocal, setHoldExpiredLocal] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['active-hold'],
    queryFn: () => apiFetch<ActiveHoldResponse>('/api/v1/holds/active'),
    refetchInterval: 10_000,
  });

  const { data: campuses } = useQuery({
    queryKey: ['campuses'],
    queryFn: () => apiFetch<Campus[]>('/api/v1/campuses'),
  });

  const hold = data?.hold || null;

  const idempotencyKey = useMemo(
    () => (hold ? `bb-checkout-${hold.id}` : `bb-checkout-none`),
    [hold?.id],
  );

  useEffect(() => {
    if (hold) {
      const isExp =
        hold.status === 'EXPIRED' ||
        (hold.status === 'ACTIVE' && new Date(hold.expires_at).getTime() <= Date.now());
      setHoldExpiredLocal(isExp);
    }
  }, [hold]);

  useEffect(() => {
    if (!pickupPointId && campuses?.[0]?.pickup_points?.[0]) {
      setPickupPointId(campuses[0].pickup_points[0].id);
    }
  }, [campuses, pickupPointId]);

  const checkoutMutation = useMutation({
    mutationFn: () => {
      if (!hold) throw new Error('No active slot hold.');
      return apiFetch<Order>('/api/v1/orders', {
        method: 'POST',
        body: JSON.stringify({
          hold_id: hold.id,
          pickup_point_id: pickupPointId || undefined,
          idempotency_key: idempotencyKey,
          consent_accepted: consentAccepted,
          coupon_code: 'CAMPUSWAVE',
        }),
      });
    },
    onSuccess: (order) => {
      setCheckoutError(null);
      showToast({
        title: `Order ${order.order_number} (${order.status})`,
        description:
          order.status === 'UNKNOWN'
            ? 'Ambiguous MCP timeout queued for safe reconciliation.'
            : 'Wave slot confirmed! Handover QR ready.',
        tone: order.status === 'UNKNOWN' ? 'warning' : 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['active-hold'] });
      queryClient.invalidateQueries({ queryKey: ['my-orders'] });
      navigate(`/student/orders/${order.id}`);
    },
    onError: (err: any) => {
      setCheckoutError(err?.message || 'Checkout failed.');
      refetch();
    },
  });

  const reacquireMutation = useMutation({
    mutationFn: () => {
      if (!hold) throw new Error('No hold details to re-acquire.');
      return apiFetch<Hold>('/api/v1/holds', {
        method: 'POST',
        body: JSON.stringify({
          slot_id: hold.slot_id,
          items: hold.items.map((i) => ({ menu_item_id: i.menu_item_id, quantity: i.quantity })),
        }),
      });
    },
    onSuccess: () => {
      setHoldExpiredLocal(false);
      setCheckoutError(null);
      showToast({ title: '2:00 Hold Re-acquired', tone: 'success' });
      refetch();
    },
    onError: (err: any) => {
      setCheckoutError(err?.message || 'Could not re-acquire slot hold.');
    },
  });

  const releaseMutation = useMutation({
    mutationFn: (holdId: string) =>
      apiFetch<Hold>(`/api/v1/holds/${holdId}`, { method: 'DELETE' }),
    onSuccess: () => {
      showToast({ title: 'Slot hold released', tone: 'info' });
      refetch();
    },
  });

  if (isLoading) return <LoadingState label="Loading your individual cart & slot hold..." />;

  if (!hold || hold.status === 'RELEASED' || hold.status === 'CONVERTED') {
    return (
      <EmptyState
        title="Your individual BreakBite cart is empty"
        description="Browse Quick-Pick items ≤ Rs.100 and lock a 2-minute atomic slot hold to check out before the bell."
        action={
          <Link to="/student/menu">
            <Button>Browse Quick-Pick Menu</Button>
          </Link>
        }
      />
    );
  }

  const isExpired = hold.status === 'EXPIRED' || holdExpiredLocal;
  const pickupPoints = campuses?.[0]?.pickup_points || [];

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] sm:text-[32px] font-bold text-swiggy-text-primary">
            Individual Cart &amp; Checkout
          </h1>
          <p className="text-[14px] text-swiggy-text-secondary">
            One individual cart per student — zero group bill-splitting, atomic wave slot lock.
          </p>
        </div>

        <Card padding="sm" tone={isExpired ? 'white' : 'tint'} className="min-w-[200px]">
          {isExpired ? (
            <Badge tone="red">Slot Hold Expired</Badge>
          ) : (
            <Countdown
              targetIso={hold.expires_at}
              totalSeconds={120}
              onExpire={() => setHoldExpiredLocal(true)}
              label="Slot Hold Expires"
              variant="bar"
            />
          )}
        </Card>
      </div>

      {isExpired && (
        <div
          role="alert"
          className="rounded-card border border-swiggy-red-border bg-swiggy-red-tint p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-5 w-5 text-swiggy-red shrink-0 mt-0.5" />
            <div>
              <div className="text-[14px] font-bold text-swiggy-red-dark">
                Your 2-minute slot hold expired
              </div>
              <p className="text-[13px] text-swiggy-text-body">
                Reserved capacity was safely released back to the campus wave. Re-acquire a hold to
                complete individual checkout.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            disabled={reacquireMutation.isPending}
            onClick={() => reacquireMutation.mutate()}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {reacquireMutation.isPending ? 'Re-acquiring...' : 'Re-acquire 2:00 Hold'}
          </Button>
        </div>
      )}

      {checkoutError && (
        <div
          role="alert"
          className="rounded-card border border-swiggy-red-border bg-swiggy-red-tint px-4 py-3 text-[13px] font-semibold text-swiggy-red-dark"
        >
          {checkoutError}
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-12">
        <div className="md:col-span-7 space-y-4">
          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[18px] font-bold">Order Items</h2>
              {!isExpired && (
                <button
                  type="button"
                  onClick={() => releaseMutation.mutate(hold.id)}
                  className="inline-flex items-center gap-1 text-[12px] font-bold text-swiggy-red hover:underline"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Release Hold
                </button>
              )}
            </div>
            <div className="divide-y divide-swiggy-border">
              {hold.items.map((item) => (
                <div
                  key={item.menu_item_id}
                  className="py-3 flex items-center justify-between text-[14px]"
                >
                  <div>
                    <span className="font-bold text-swiggy-text-primary">{item.name}</span>
                    <span className="ml-2 text-[12px] text-swiggy-text-secondary">
                      × {item.quantity}
                    </span>
                  </div>
                  <span className="font-bold tabular-nums text-swiggy-text-primary">
                    {formatRs(item.total_price)}
                  </span>
                </div>
              ))}
            </div>
          </Card>

          <Card className="space-y-3">
            <Select
              id="checkout-pp"
              label="Campus Pickup Point"
              value={pickupPointId}
              onChange={(e) => setPickupPointId(e.target.value)}
              helperText="Mode B fallback automatically applies if the campus gate becomes restricted."
            >
              {pickupPoints.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (Mode {p.mode} · {p.walk_minutes}m walk)
                </option>
              ))}
            </Select>
          </Card>
        </div>

        <div className="md:col-span-5">
          <Card tone="grey" className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[18px] font-bold flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-swiggy-orange" />
                Payment &amp; Consent
              </h2>
            </div>

            <div className="space-y-2 text-[14px] border-b border-swiggy-border pb-3">
              <div className="flex justify-between">
                <span className="text-swiggy-text-secondary">Item Subtotal</span>
                <span className="font-bold tabular-nums">{formatRs(hold.subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-swiggy-text-secondary">Wave Rider Fee (shared)</span>
                <span className="font-bold tabular-nums">{formatRs(hold.delivery_fee)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-swiggy-text-secondary">Platform Fee</span>
                <span className="font-bold tabular-nums">{formatRs(hold.platform_fee)}</span>
              </div>
              <div className="flex justify-between text-swiggy-green font-semibold">
                <span>Campus Wave Discount</span>
                <span className="tabular-nums">-{formatRs(hold.discount)}</span>
              </div>
            </div>

            <div className="flex items-center justify-between text-[18px] font-bold text-swiggy-text-primary">
              <span>Exact Payable Total</span>
              <span className="tabular-nums">{formatRs(hold.payable_total)}</span>
            </div>

            <label className="flex items-start gap-2.5 rounded-btn bg-swiggy-white border border-swiggy-border p-3 text-[12px] text-swiggy-text-body cursor-pointer">
              <input
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-swiggy-orange shrink-0"
              />
              <span>
                <strong className="text-swiggy-text-primary">Explicit Consent:</strong> I authorise
                BreakBite / Swiggy checkout for{' '}
                <strong className="tabular-nums">{formatRs(hold.payable_total)}</strong> on this
                individual wave order and agree to collect at the designated campus bay.
              </span>
            </label>

            <Button
              fullWidth
              disabled={!consentAccepted || isExpired || checkoutMutation.isPending}
              onClick={() => checkoutMutation.mutate()}
            >
              <ShieldCheck className="h-4 w-4" />
              {checkoutMutation.isPending
                ? 'Placing Idempotent Order...'
                : `Pay ${formatRs(hold.payable_total)} & Place Order`}
            </Button>

            <p className="text-[11px] text-swiggy-text-secondary flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-swiggy-green shrink-0" />
              Idempotency key: <code className="text-[10px]">{idempotencyKey.slice(0, 18)}…</code>
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
