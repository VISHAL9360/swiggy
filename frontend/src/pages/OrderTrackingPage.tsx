import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MapPin,
  RefreshCw,
  ShieldAlert,
  Wifi,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useRealtimeOrder } from '../hooks/useRealtimeOrder';
import { formatDateTimeIST, formatRs, formatTimeIST } from '../lib/format';
import { HandoverTokenData, Order } from '../types';
import {
  Badge,
  Button,
  Card,
  Countdown,
  EmptyState,
  LoadingState,
  StatusPill,
  Timeline,
  useToast,
} from '../components/ui';

const TIMELINE_STEPS = [
  { key: 'PLACED', label: 'Placed' },
  { key: 'ACKED', label: 'Restaurant ACK' },
  { key: 'PREPARING', label: 'Preparing' },
  { key: 'READY', label: 'Ready' },
  { key: 'STAGED', label: 'Staged at Gate' },
  { key: 'COLLECTED', label: 'Collected' },
];

export function OrderTrackingPage() {
  const { id } = useParams<{ id: string }>();
  const { showToast } = useToast();
  const { transport } = useRealtimeOrder(id);

  const { data: order, isLoading, error, refetch } = useQuery({
    queryKey: ['order', id],
    queryFn: () => apiFetch<Order>(`/api/v1/orders/${id}`),
    enabled: !!id,
  });

  const canShowToken =
    order && !['FAILED', 'REFUNDED', 'UNKNOWN', 'COLLECTED'].includes(order.status);

  const {
    data: tokenData,
    refetch: refetchToken,
    isFetching: rotatingToken,
  } = useQuery({
    queryKey: ['order-token', id],
    queryFn: () => apiFetch<HandoverTokenData>(`/api/v1/orders/${id}/token`),
    enabled: !!id && !!canShowToken,
  });

  const rotateMutation = useMutation({
    mutationFn: () => apiFetch<HandoverTokenData>(`/api/v1/orders/${id}/token?rotate=true`),
    onSuccess: () => refetchToken(),
  });

  const delayMutation = useMutation({
    mutationFn: (choice: 'SHIFT_NEXT' | 'CANCEL_REFUND') =>
      apiFetch<Order>(`/api/v1/orders/${id}/delay-recovery`, {
        method: 'POST',
        body: JSON.stringify({ choice }),
      }),
    onSuccess: (updated) => {
      showToast({ title: `Recovery applied (${updated.status})`, tone: 'info' });
      refetch();
    },
  });

  const reconcileMutation = useMutation({
    mutationFn: () => apiFetch('/api/v1/recovery/reconcile', { method: 'POST' }),
    onSuccess: () => {
      showToast({ title: 'Order reconciled against MCP history', tone: 'success' });
      refetch();
    },
  });

  if (isLoading) return <LoadingState label="Connecting to live order stream..." />;
  if (error || !order) {
    return (
      <EmptyState
        title="Order not found"
        description="We couldn't find this order in your BreakBite account."
        action={
          <Link to="/student/history">
            <Button size="sm">View Order History</Button>
          </Link>
        }
      />
    );
  }

  const currentIdx = TIMELINE_STEPS.findIndex((s) => s.key === order.status);
  const isDelayedSlot = order.slot_status === 'DELAYED' || order.slot_status === 'AUTO_CLOSED';

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[28px] sm:text-[32px] font-bold text-swiggy-text-primary">
              Order {order.order_number}
            </h1>
            <StatusPill status={order.status} />
          </div>
          <p className="text-[14px] text-swiggy-text-secondary mt-0.5">
            {order.restaurant_name} · Placed {formatDateTimeIST(order.created_at)}
          </p>
        </div>

        <Badge tone={transport === 'POLLING_5S' ? 'yellow' : 'green'}>
          <Wifi className="h-3.5 w-3.5" />
          {transport === 'SUPABASE_REALTIME'
            ? 'Supabase Realtime Active'
            : transport === 'FASTAPI_WS'
            ? 'Live WebSocket Connected'
            : '5s Polling Fallback'}
        </Badge>
      </div>

      {order.status === 'UNKNOWN' && (
        <div
          role="alert"
          className="rounded-card border border-swiggy-yellow-border bg-swiggy-yellow-tint p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="h-5 w-5 text-swiggy-yellow-dark shrink-0 mt-0.5" />
            <div>
              <div className="text-[14px] font-bold text-swiggy-yellow-dark">
                Ambiguous Checkout (UNKNOWN) — Safe Reconciliation Active
              </div>
              <p className="text-[13px] text-swiggy-text-body">
                {order.failure_reason ||
                  'Checking Swiggy MCP order history before any retry to prevent duplicate billing.'}
              </p>
            </div>
          </div>
          <Button
            size="sm"
            disabled={reconcileMutation.isPending}
            onClick={() => reconcileMutation.mutate()}
          >
            {reconcileMutation.isPending ? 'Reconciling...' : 'Reconcile Against History Now'}
          </Button>
        </div>
      )}

      {isDelayedSlot && !['COLLECTED', 'REFUNDED'].includes(order.status) && (
        <div
          role="alert"
          className="rounded-card border border-swiggy-red-border bg-swiggy-red-tint p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-5 w-5 text-swiggy-red shrink-0 mt-0.5" />
            <div>
              <div className="text-[14px] font-bold text-swiggy-red-dark">
                Slot Delayed — Partner Missed ACK SLA
              </div>
              <p className="text-[13px] text-swiggy-text-body">
                To avoid food arriving mid-class, shift to the next break wave or cancel for an instant refund.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={delayMutation.isPending}
              onClick={() => delayMutation.mutate('SHIFT_NEXT')}
            >
              Shift to Next Slot
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={delayMutation.isPending}
              onClick={() => delayMutation.mutate('CANCEL_REFUND')}
            >
              Cancel &amp; Refund
            </Button>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-5">
          <Card className="space-y-4">
            <h2 className="text-[18px] font-bold">Live Fulfilment Timeline</h2>
            <Timeline steps={TIMELINE_STEPS} currentIndex={currentIdx} />

            <div className="grid gap-3 sm:grid-cols-2 pt-2">
              <Card tone="grey" padding="sm">
                <div className="text-[12px] font-bold text-swiggy-text-secondary flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-swiggy-orange" />
                  Pickup Point
                </div>
                <div className="text-[15px] font-bold text-swiggy-text-primary mt-1">
                  {order.pickup_point_name}
                </div>
                <p className="text-[12px] text-swiggy-text-secondary mt-0.5">
                  {order.pickup_point_instructions}
                </p>
              </Card>

              <Card tone="grey" padding="sm">
                <div className="text-[12px] font-bold text-swiggy-text-secondary flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-swiggy-orange" />
                  ETA vs Break Target
                </div>
                <div className="text-[15px] font-bold tabular-nums text-swiggy-text-primary mt-1">
                  ETA {formatTimeIST(order.eta_at)} · Target {formatTimeIST(order.target_handover_at)}
                </div>
                <p className="text-[12px] text-swiggy-green font-semibold mt-0.5">
                  {order.status === 'COLLECTED'
                    ? `Collected! Recovered ${order.break_time_recovered_minutes} min of break.`
                    : 'Scheduled before bell handover cutoff.'}
                </p>
              </Card>
            </div>
          </Card>

          <Card className="space-y-4">
            <h2 className="text-[18px] font-bold tabular-nums">
              Itemised Summary ({formatRs(order.total_amount)})
            </h2>
            <div className="divide-y divide-swiggy-border text-[14px]">
              {order.items.map((it) => (
                <div key={it.id} className="py-2.5 flex justify-between">
                  <span>
                    {it.item_name} × {it.quantity}
                  </span>
                  <span className="font-bold tabular-nums">{formatRs(it.total_price)}</span>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-swiggy-border">
              <h3 className="text-[12px] font-bold uppercase tracking-wider text-swiggy-text-secondary mb-2">
                Audit Trail
              </h3>
              <ul className="space-y-2 text-[12px]">
                {order.events.map((ev) => (
                  <li key={ev.id} className="flex items-start justify-between gap-3 text-swiggy-text-secondary">
                    <span>
                      <strong className="text-swiggy-text-primary">{ev.to_status}</strong> ({ev.actor_role}):{' '}
                      {ev.note}
                    </span>
                    <span className="shrink-0 font-mono tabular-nums">
                      {formatTimeIST(ev.created_at)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </Card>
        </div>

        <div className="lg:col-span-5">
          <Card tone="grey" padding="lg" className="text-center space-y-4">
            <h2 className="text-[18px] font-extrabold text-swiggy-navy">
              Handover Verification Token
            </h2>
            <Badge tone="yellow">SIMULATED QR / OTP</Badge>
            <p className="text-[11.5px] text-swiggy-text-secondary">
              Prototype-only rotating 60s signed QR &amp; 6-digit OTP. Not a live Swiggy or campus-approved gate integration.
            </p>

            {order.status === 'COLLECTED' ? (
              <div className="rounded-card bg-swiggy-green-tint border border-swiggy-green-border p-6 space-y-2">
                <CheckCircle2 className="h-10 w-10 text-swiggy-green mx-auto" />
                <div className="text-[16px] font-bold text-swiggy-green-dark">
                  Handover Verified &amp; Collected
                </div>
                <p className="text-[13px] text-swiggy-green-dark">
                  Collected at {formatTimeIST(order.handover_at)} ·{' '}
                  <strong>{order.break_time_recovered_minutes} minutes</strong> of break recovered!
                </p>
              </div>
            ) : order.status === 'FAILED' || order.status === 'REFUNDED' ? (
              <div className="rounded-card bg-swiggy-red-tint border border-swiggy-red-border p-6 space-y-2">
                <AlertTriangle className="h-8 w-8 text-swiggy-red mx-auto" />
                <div className="text-[14px] font-bold text-swiggy-red-dark">
                  Order {order.status}
                </div>
                <p className="text-[12px] text-swiggy-text-secondary">{order.failure_reason}</p>
              </div>
            ) : order.status === 'UNKNOWN' ? (
              <div className="rounded-card bg-swiggy-yellow-tint border border-swiggy-yellow-border p-6 text-[13px] text-swiggy-yellow-dark font-medium">
                Handover token will be issued once reconciliation confirms placement.
              </div>
            ) : tokenData ? (
              <div className="space-y-4">
                <div className="inline-block rounded-card-lg bg-swiggy-white p-4 border border-swiggy-border shadow-swiggy-card">
                  <QRCodeSVG value={tokenData.qr_payload} size={184} />
                </div>

                <Card padding="sm" className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-swiggy-text-secondary">
                    6-Digit Handover OTP
                  </div>
                  <div className="text-[32px] font-bold font-mono tabular-nums tracking-[0.25em] text-swiggy-orange">
                    {tokenData.otp_code}
                  </div>
                  <Countdown
                    targetIso={tokenData.expires_at}
                    totalSeconds={60}
                    onExpire={() => rotateMutation.mutate()}
                    variant="bar"
                    label="Token Rotation"
                  />
                </Card>

                <Button
                  variant="secondary"
                  fullWidth
                  disabled={rotateMutation.isPending || rotatingToken}
                  onClick={() => rotateMutation.mutate()}
                >
                  <RefreshCw className={`h-4 w-4 ${rotateMutation.isPending ? 'animate-spin' : ''}`} />
                  Rotate QR &amp; OTP Now
                </Button>
              </div>
            ) : (
              <LoadingState label="Generating signed handover token..." />
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
