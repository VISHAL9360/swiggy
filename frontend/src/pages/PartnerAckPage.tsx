import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  ChefHat,
  Clock,
  Sliders,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatDateTimeIST, formatRs, formatTimeIST } from '../lib/format';
import {
  Badge,
  Button,
  Card,
  Countdown,
  DataTable,
  EmptyState,
  LoadingState,
  StatusPill,
  useToast,
} from '../components/ui';

interface PartnerConsoleData {
  restaurant: { id: string; name: string; cuisine: string };
  available_restaurants: Array<{ id: string; name: string }>;
  slots: Array<{
    id: string;
    slot_date: string;
    break_label: string;
    target_handover_at: string;
    capacity: number;
    held_count: number;
    confirmed_count: number;
    remaining_capacity: number;
    status: string;
    operating_mode: string;
    acked_at: string | null;
    ack_deadline_at: string | null;
    ack_seconds_remaining: number | null;
    missing_ack_warning: boolean;
    auto_closed_reason: string | null;
    orders: Array<{
      id: string;
      order_number: string;
      student_name: string;
      status: string;
      total_amount: number;
      pickup_point_name: string;
      created_at: string;
      items: Array<{ name: string; quantity: number; total_price: number }>;
    }>;
  }>;
  ack_logs: Array<{
    id: string;
    slot_id: string;
    action: string;
    note: string;
    created_at: string;
  }>;
}

export function PartnerAckPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [selectedRestId, setSelectedRestId] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['partner-console', selectedRestId],
    queryFn: () =>
      apiFetch<PartnerConsoleData>(
        `/api/v1/partner/console${selectedRestId ? `?restaurant_id=${selectedRestId}` : ''}`,
      ),
    refetchInterval: 8000,
  });

  const refreshConsole = () => {
    queryClient.invalidateQueries({ queryKey: ['partner-console'] });
  };

  const ackMutation = useMutation({
    mutationFn: (slotId: string) =>
      apiFetch(`/api/v1/partner/slots/${slotId}/ack`, { method: 'POST' }),
    onSuccess: () => {
      showToast({ title: 'Slot batch accepted (ACKED)', tone: 'success' });
      refreshConsole();
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (slotId: string) =>
      apiFetch(`/api/v1/partner/slots/${slotId}/reject`, { method: 'POST' }),
    onSuccess: () => {
      showToast({ title: 'Slot batch rejected & students refunded', tone: 'warning' });
      refreshConsole();
    },
  });

  const readyMutation = useMutation({
    mutationFn: (slotId: string) =>
      apiFetch(`/api/v1/partner/slots/${slotId}/mark-ready`, { method: 'POST' }),
    onSuccess: () => {
      showToast({ title: 'Batch marked READY for dispatch', tone: 'success' });
      refreshConsole();
    },
  });

  const simulateTimeoutMutation = useMutation({
    mutationFn: (slotId: string) =>
      apiFetch(`/api/v1/recovery/simulate-ack-timeout/${slotId}`, { method: 'POST' }),
    onSuccess: () => {
      showToast({
        title: 'ACK Timeout Simulated',
        description: 'Slot marked DELAYED and subsequent open slots auto-closed.',
        tone: 'warning',
      });
      refreshConsole();
    },
  });

  const orderStatusMutation = useMutation({
    mutationFn: ({ orderId, target }: { orderId: string; target: string }) =>
      apiFetch(`/api/v1/partner/orders/${orderId}/status?target_status=${target}`, {
        method: 'POST',
      }),
    onSuccess: () => refreshConsole(),
  });

  if (isLoading) return <LoadingState label="Loading partner wave batches..." />;
  if (error || !data) {
    return (
      <EmptyState
        title="Partner ACK console unavailable"
        description={(error as any)?.message || 'Sign in with a Partner or Admin account.'}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <ChefHat className="h-6 w-6 text-swiggy-orange" />
            <h1 className="text-[26px] sm:text-[30px] font-extrabold text-swiggy-navy">
              Partner ACK Console · {data.restaurant.name}
            </h1>
            <Badge tone="yellow">SIMULATED POS</Badge>
          </div>
          <p className="text-[13px] text-swiggy-text-secondary">
            {data.restaurant.cuisine} · No live restaurant POS integration — partner acknowledgement is simulated for demo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data.available_restaurants.length > 0 && (
            <select
              aria-label="Select Restaurant"
              value={selectedRestId || data.restaurant.id}
              onChange={(e) => setSelectedRestId(e.target.value)}
              className="h-9 rounded-btn border border-swiggy-border bg-swiggy-white px-3 text-[13px] font-semibold text-swiggy-text-primary"
            >
              {data.available_restaurants.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          )}
          <Link to="/partner/slots">
            <Button variant="secondary" size="sm">
              <Sliders className="h-4 w-4" />
              Manage Slots &amp; SKUs
            </Button>
          </Link>
        </div>
      </div>

      <div className="space-y-5">
        {data.slots.length === 0 ? (
          <EmptyState
            title="No active wave slots"
            description="Wave slots appear here automatically for each campus break."
          />
        ) : (
          data.slots.map((slot) => (
            <Card
              key={slot.id}
              padding="none"
              className={`overflow-hidden ${
                slot.missing_ack_warning ? 'border-swiggy-yellow' : ''
              }`}
            >
              {slot.missing_ack_warning && (
                <div className="bg-swiggy-yellow-tint border-b border-swiggy-yellow-border px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-[12px] text-swiggy-yellow-dark">
                  <span className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    Missing-ACK SLA Warning: Accept within{' '}
                    <Countdown
                      initialSeconds={slot.ack_seconds_remaining ?? 180}
                      variant="inline"
                      className="text-swiggy-red"
                    />{' '}
                    or subsequent slots auto-close!
                  </span>
                </div>
              )}

              <div className="border-b border-swiggy-border bg-swiggy-bg-grey px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[18px] font-bold text-swiggy-text-primary">
                      {slot.break_label} · {slot.slot_date}
                    </h2>
                    <StatusPill status={slot.status} />
                    <Badge tone="orange">
                      {slot.confirmed_count}/{slot.capacity} orders · {slot.held_count} held
                    </Badge>
                  </div>
                  <div className="text-[12px] text-swiggy-text-secondary flex items-center gap-2">
                    <Clock className="h-3.5 w-3.5 text-swiggy-orange" />
                    Handover target: {formatTimeIST(slot.target_handover_at)} IST · Countdown:{' '}
                    <Countdown targetIso={slot.target_handover_at} variant="inline" />
                  </div>
                  {slot.auto_closed_reason && (
                    <p className="text-[12px] font-bold text-swiggy-red">{slot.auto_closed_reason}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={ackMutation.isPending || slot.orders.length === 0}
                    onClick={() => ackMutation.mutate(slot.id)}
                  >
                    <Check className="h-3.5 w-3.5" />
                    Accept Batch (ACK)
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={readyMutation.isPending || slot.orders.length === 0}
                    onClick={() => readyMutation.mutate(slot.id)}
                  >
                    Mark Batch Ready
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={rejectMutation.isPending || slot.status === 'CLOSED'}
                    onClick={() => rejectMutation.mutate(slot.id)}
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject Slot
                  </Button>
                  {slot.status === 'OPEN' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={simulateTimeoutMutation.isPending}
                      onClick={() => simulateTimeoutMutation.mutate(slot.id)}
                    >
                      Simulate ACK Timeout
                    </Button>
                  )}
                </div>
              </div>

              {slot.orders.length === 0 ? (
                <div className="px-5 py-4 text-[13px] text-swiggy-text-secondary">
                  No confirmed orders in this slot yet ({slot.remaining_capacity} of {slot.capacity} spots open).
                </div>
              ) : (
                <div className="divide-y divide-swiggy-border">
                  {slot.orders.map((ord) => (
                    <div
                      key={ord.id}
                      className="px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-[14px] text-swiggy-text-primary">
                            {ord.order_number}
                          </span>
                          <StatusPill status={ord.status} />
                          <span className="text-[13px] font-semibold text-swiggy-text-primary">
                            {ord.student_name}
                          </span>
                          <span className="text-[12px] text-swiggy-text-secondary">
                            → {ord.pickup_point_name}
                          </span>
                        </div>
                        <div className="text-[12px] text-swiggy-text-secondary">
                          {ord.items.map((it) => `${it.name} ×${it.quantity}`).join(', ')} ·{' '}
                          <strong className="text-swiggy-text-primary tabular-nums">
                            {formatRs(ord.total_amount)}
                          </strong>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {ord.status === 'PLACED' && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              orderStatusMutation.mutate({ orderId: ord.id, target: 'ACKED' })
                            }
                          >
                            Accept
                          </Button>
                        )}
                        {['PLACED', 'ACKED'].includes(ord.status) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              orderStatusMutation.mutate({ orderId: ord.id, target: 'PREPARING' })
                            }
                          >
                            Preparing
                          </Button>
                        )}
                        {['PLACED', 'ACKED', 'PREPARING'].includes(ord.status) && (
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() =>
                              orderStatusMutation.mutate({ orderId: ord.id, target: 'READY' })
                            }
                          >
                            Mark Ready
                          </Button>
                        )}
                        {ord.status === 'PLACED' && (
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() =>
                              orderStatusMutation.mutate({ orderId: ord.id, target: 'REFUNDED' })
                            }
                          >
                            Reject
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          ))
        )}
      </div>

      <section className="space-y-3">
        <h2 className="text-[18px] font-bold">Recent Partner ACK Logs</h2>
        <DataTable
          columns={[
            {
              key: 'action',
              header: 'Action',
              render: (log) => <Badge tone="orange">{log.action}</Badge>,
            },
            { key: 'note', header: 'Note', render: (log) => log.note },
            {
              key: 'time',
              header: 'Timestamp',
              align: 'right',
              render: (log) => (
                <span className="font-mono text-[12px] text-swiggy-text-secondary tabular-nums">
                  {formatDateTimeIST(log.created_at)}
                </span>
              ),
            },
          ]}
          rows={data.ack_logs}
          rowKey={(r) => r.id}
          emptyText="No partner ACK events logged yet."
        />
      </section>
    </div>
  );
}
