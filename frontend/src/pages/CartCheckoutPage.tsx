import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Info,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatRs, parseUtcDate } from '../lib/format';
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
  const { user } = useAuth();
  const { showToast } = useToast();

  const [consentAccepted, setConsentAccepted] = useState(false);
  const [pickupPointId, setPickupPointId] = useState('');
  const [simulateTimeout, setSimulateTimeout] = useState(false);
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

  const activeCampus = useMemo(() => {
    if (!campuses?.length) return null;
    return campuses.find((c) => c.id === user?.campus_id) || campuses[0];
  }, [campuses, user?.campus_id]);

  const hold = data?.hold || null;

  const idempotencyKey = useMemo(
    () => (hold ? `bb-checkout-${hold.id}` : 'bb-checkout-none'),
    [hold?.id],
  );

  useEffect(() => {
    if (hold) {
      const isExp =
        hold.status === 'EXPIRED' ||
        (hold.status === 'ACTIVE' && parseUtcDate(hold.expires_at).getTime() <= Date.now());
      setHoldExpiredLocal(isExp);
    }
  }, [hold]);

  useEffect(() => {
    if (!pickupPointId && activeCampus?.pickup_points?.length) {
      const preferred = activeCampus.pickup_points.find(
        (p) => p.id === user?.preferred_pickup_point_id,
      );
      const defaultModeB = activeCampus.pickup_points.find((p) => p.mode === 'B');
      setPickupPointId(preferred?.id || defaultModeB?.id || activeCampus.pickup_points[0].id);
    }
  }, [activeCampus, pickupPointId, user?.preferred_pickup_point_id]);

  const checkoutMutation = useMutation({
    mutationFn: () => {
      if (!hold) throw new Error('No active internal slot hold.');
      return apiFetch<Order>('/api/v1/orders', {
        method: 'POST',
        body: JSON.stringify({
          hold_id: hold.id,
          pickup_point_id: pickupPointId || undefined,
          idempotency_key: idempotencyKey,
          consent_accepted: consentAccepted,
          coupon_code: 'CAMPUSWAVE',
          simulate_mcp_timeout: simulateTimeout,
        }),
      });
    },
    onSuccess: (order) => {
      setCheckoutError(null);
      showToast({
        title: `Order ${order.order_number} (${order.status})`,
        description:
          order.status === 'UNKNOWN'
            ? 'MCP timeout simulated — queued for safe history reconciliation.'
            : 'Simulated checkout complete! Handover token issued.',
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
      showToast({ title: 'Internal 2:00 hold re-acquired', tone: 'success' });
      refetch();
    },
    onError: (err: any) => setCheckoutError(err?.message || 'Could not re-acquire slot hold.'),
  });

  const releaseMutation = useMutation({
    mutationFn: (holdId: string) =>
      apiFetch<Hold>(`/api/v1/holds/${holdId}`, { method: 'DELETE' }),
    onSuccess: () => {
      showToast({ title: 'Internal slot hold released — capacity restored', tone: 'info' });
      refetch();
    },
  });

  if (isLoading) return <LoadingState label="Loading your cart & internal slot hold..." />;

  if (!hold || hold.status === 'RELEASED' || hold.status === 'CONVERTED') {
    return (
      <EmptyState
        title="No active internal slot hold"
        description="Browse feasible Quick-Pick items (≤ ₹100) and lock a 2-minute internal slot hold before checkout."
        action={
          <Link to="/student/menu">
            <Button>Browse Quick-Pick Menu</Button>
          </Link>
        }
      />
    );
  }

  const isExpired = hold.status === 'EXPIRED' || holdExpiredLocal;
  const pickupPoints = activeCampus?.pickup_points || [];

  return (
    <div className="space-y-6 max-w-4xl mx-auto animate-fade-in-up">
      {/* Explicit Internal Hold Distinction Banner */}
      <div className="rounded-card border border-swiggy-orange-soft bg-swiggy-orange-tint px-4 py-3 text-[12.5px] text-swiggy-navy flex items-start gap-2.5">
        <Info className="h-4 w-4 text-swiggy-orange shrink-0 mt-0.5" />
        <span>
          <strong>Internal Slot Hold Only ({data?.mcp_mode || 'SIMULATED'}):</strong>{' '}
          {hold.hold_disclaimer ||
            'This 2-minute hold reserves prototype wave capacity and does NOT lock a live restaurant kitchen or Swiggy delivery rider.'}
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] sm:text-[32px] font-extrabold text-swiggy-navy">
            Individual Checkout
          </h1>
          <p className="text-[13.5px] text-swiggy-text-secondary">
            Full payable price refreshed before confirmation · zero forced group bill-splitting.
          </p>
        </div>

        <Card padding="sm" tone={isExpired ? 'white' : 'tint'} className="min-w-[210px]">
          {isExpired ? (
            <Badge tone="red">Internal Hold Expired</Badge>
          ) : (
            <Countdown
              targetIso={hold.expires_at}
              totalSeconds={120}
              onExpire={() => setHoldExpiredLocal(true)}
              label="Internal Hold TTL"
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
                Your 2-minute internal hold expired
              </div>
              <p className="text-[12.5px] text-swiggy-text-body">
                Slot capacity was safely restored to the wave. Re-acquire a hold to check out.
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
              <h2 className="text-[17px] font-extrabold text-swiggy-navy">Order Items</h2>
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
                <div key={item.menu_item_id} className="py-3 flex items-center justify-between text-[14px]">
                  <div>
                    <span className="font-bold text-swiggy-navy">{item.name}</span>
                    <span className="ml-2 text-[12px] text-swiggy-text-secondary">× {item.quantity}</span>
                  </div>
                  <span className="font-extrabold tabular-nums text-swiggy-navy">
                    {formatRs(item.total_price)}
                  </span>
                </div>
              ))}
            </div>
          </Card>

          <Card className="space-y-3">
            <Select
              id="checkout-pp"
              label="Delivery / Handover Point"
              value={pickupPointId}
              onChange={(e) => setPickupPointId(e.target.value)}
              helperText={
                activeCampus?.written_campus_approval
                  ? 'Mode A campus approval is toggled ON (simulated).'
                  : 'Mode B default active: awaiting written campus approval for Mode A pickup.'
              }
            >
              {pickupPoints.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name.includes(`Mode ${p.mode}`)
                    ? `${p.name} · ${p.walk_minutes}m walk`
                    : `${p.name} (Mode ${p.mode} · ${p.walk_minutes}m walk)`}
                </option>
              ))}
            </Select>

            <label className="flex items-center gap-2.5 rounded-btn border border-swiggy-border bg-swiggy-bg-grey px-3 py-2.5 text-[12px] cursor-pointer">
              <input
                type="checkbox"
                checked={simulateTimeout}
                onChange={(e) => setSimulateTimeout(e.target.checked)}
                className="h-4 w-4 accent-swiggy-orange shrink-0"
              />
              <span>
                <strong className="text-swiggy-navy">Test Fault Injection:</strong> Simulate MCP timeout →{' '}
                <code className="font-mono font-bold text-swiggy-yellow-dark">UNKNOWN</code> state + history reconciliation
              </span>
            </label>
          </Card>
        </div>

        <div className="md:col-span-5">
          <Card className="space-y-4 border-swiggy-border">
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-extrabold text-swiggy-navy flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-swiggy-orange" />
                Bill Details
              </h2>
              <Badge tone="yellow">SIMULATED</Badge>
            </div>

            <div className="space-y-2 text-[13.5px] border-b border-swiggy-border pb-3">
              <div className="flex justify-between">
                <span className="text-swiggy-text-secondary">Item Subtotal</span>
                <span className="font-bold tabular-nums">{formatRs(hold.subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-swiggy-text-secondary">Wave Rider Fee (shared assumption)</span>
                <span className="font-bold tabular-nums">{formatRs(hold.delivery_fee)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-swiggy-text-secondary">Platform Fee</span>
                <span className="font-bold tabular-nums">{formatRs(hold.platform_fee)}</span>
              </div>
              <div className="flex justify-between text-swiggy-green font-bold">
                <span>Coupon (CAMPUSWAVE)</span>
                <span className="tabular-nums">−{formatRs(hold.discount)}</span>
              </div>
            </div>

            <div className="flex items-center justify-between text-[19px] font-extrabold text-swiggy-navy">
              <span>To Pay</span>
              <span className="tabular-nums">{formatRs(hold.payable_total)}</span>
            </div>

            <label className="flex items-start gap-2.5 rounded-btn bg-swiggy-bg-grey border border-swiggy-border p-3 text-[11.5px] text-swiggy-text-body cursor-pointer">
              <input
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-swiggy-orange shrink-0"
              />
              <span>
                <strong className="text-swiggy-navy">Explicit Consent:</strong> I confirm this{' '}
                <strong>simulated</strong> checkout for{' '}
                <strong className="tabular-nums">{formatRs(hold.payable_total)}</strong> (no real payment charged).
              </span>
            </label>

            <Button
              fullWidth
              disabled={!consentAccepted || isExpired || checkoutMutation.isPending}
              onClick={() => checkoutMutation.mutate()}
            >
              <ShieldCheck className="h-4 w-4" />
              {checkoutMutation.isPending
                ? 'Placing Simulated Order...'
                : `Confirm Simulated Order · ${formatRs(hold.payable_total)}`}
            </Button>

            <p className="text-[11px] text-swiggy-text-secondary flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-swiggy-green shrink-0" />
              Idempotency key: <code className="text-[10px]">{idempotencyKey.slice(0, 22)}…</code>
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
