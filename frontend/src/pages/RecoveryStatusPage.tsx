import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldAlert } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDateTimeIST, formatRs } from '../lib/format';
import {
  Badge,
  Button,
  Card,
  Chip,
  DataTable,
  EmptyState,
  LoadingState,
  StatusPill,
  useToast,
} from '../components/ui';

interface RecoveryStatusData {
  ladder: Array<{ mode: string; title: string; description: string }>;
  campuses: Array<{
    id: string;
    name: string;
    code: string;
    written_campus_approval?: boolean;
    gate_restricted: boolean;
    external_serviceable: boolean;
    simulation_allowed: boolean;
    active_mode: string;
    active_label: string;
    active_reason: string;
  }>;
  delayed_or_closed_slots: Array<{
    id: string;
    restaurant_name: string;
    break_label: string;
    slot_date: string;
    status: string;
    confirmed_count: number;
    reason: string;
    target_handover_at: string;
  }>;
  unknown_orders: Array<{
    id: string;
    order_number: string;
    idempotency_key: string;
    total_amount: number;
    failure_reason: string | null;
    created_at: string;
  }>;
  incidents: Array<{
    id: string;
    incident_type: string;
    severity: string;
    message: string;
    resolution_status: string;
    created_at: string;
    resolved_at: string | null;
  }>;
}

export function RecoveryStatusPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const { data, isLoading, error } = useQuery({
    queryKey: ['recovery-status'],
    queryFn: () => apiFetch<RecoveryStatusData>('/api/v1/recovery/status'),
    refetchInterval: 8000,
  });

  const reconcileMutation = useMutation({
    mutationFn: () =>
      apiFetch<{
        expired_holds_released: number;
        slots_auto_closed: number;
        unknown_orders_reconciled: number;
      }>('/api/v1/recovery/reconcile', { method: 'POST' }),
    onSuccess: (res) => {
      showToast({
        title: 'Worker Reconciliation Sweep Complete',
        description: `${res.expired_holds_released} holds released, ${res.slots_auto_closed} slots closed, ${res.unknown_orders_reconciled} UNKNOWN reconciled.`,
        tone: 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['recovery-status'] });
    },
  });

  const modeMutation = useMutation({
    mutationFn: ({ campusId, mode }: { campusId: string; mode: string }) =>
      apiFetch(`/api/v1/recovery/campuses/${campusId}/mode`, {
        method: 'POST',
        body: JSON.stringify({ serviceability_mode: mode }),
      }),
    onSuccess: (_res, vars) => {
      showToast({ title: `Campus switched to Mode ${vars.mode}`, tone: 'info' });
      queryClient.invalidateQueries({ queryKey: ['recovery-status'] });
      queryClient.invalidateQueries({ queryKey: ['campuses'] });
      queryClient.invalidateQueries({ queryKey: ['next-break'] });
      queryClient.invalidateQueries({ queryKey: ['quick-pick'] });
    },
  });

  if (isLoading) return <LoadingState label="Loading fallback ladder & reconciliation logs..." />;
  if (error || !data) {
    return (
      <EmptyState
        title="Recovery status unavailable"
        description="Sign in to view live campus serviceability and reconciliation telemetry."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <ShieldAlert className="h-6 w-6 text-swiggy-orange" />
            <h1 className="text-[28px] sm:text-[32px] font-bold text-swiggy-text-primary">
              Fallback &amp; Recovery Status
            </h1>
          </div>
          <p className="text-[14px] text-swiggy-text-secondary">
            Operating mode A→D ladder, auto-closed slots, UNKNOWN order reconciliation, and incident trail.
          </p>
        </div>

        <Button
          size="sm"
          disabled={reconcileMutation.isPending}
          onClick={() => reconcileMutation.mutate()}
        >
          <RefreshCw className={`h-4 w-4 ${reconcileMutation.isPending ? 'animate-spin' : ''}`} />
          Run Worker Reconciliation Now
        </Button>
      </div>

      {reconcileMutation.data && (
        <div className="rounded-card border border-swiggy-green-border bg-swiggy-green-tint px-4 py-3 text-[13px] font-bold text-swiggy-green-dark flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          Reconciliation sweep complete: {reconcileMutation.data.expired_holds_released} expired holds
          released · {reconcileMutation.data.slots_auto_closed} slots auto-closed ·{' '}
          {reconcileMutation.data.unknown_orders_reconciled} UNKNOWN orders reconciled.
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-6 space-y-4">
          <h2 className="text-[18px] font-bold">Mode A → D Operating Ladder</h2>
          <div className="space-y-2.5">
            {data.ladder.map((step) => {
              const isActive = data.campuses.some((c) => c.active_mode === step.mode);
              return (
                <Card
                  key={step.mode}
                  padding="sm"
                  tone={isActive ? 'tint' : 'white'}
                  className={isActive ? 'border-swiggy-orange' : 'opacity-85'}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-bold text-swiggy-text-primary">
                      {step.title}
                    </span>
                  </div>
                  <p className="text-[12px] text-swiggy-text-secondary mt-1">{step.description}</p>
                </Card>
              );
            })}
          </div>
        </Card>

        <Card className="lg:col-span-6 space-y-4">
          <h2 className="text-[18px] font-bold">Campus Serviceability State</h2>
          {data.campuses.map((c) => (
            <Card key={c.id} tone="grey" padding="sm" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-[15px] text-swiggy-text-primary">
                    {c.name} ({c.code})
                  </div>
                  <div className="text-[12px] text-swiggy-text-secondary">{c.active_reason}</div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <Badge tone={c.written_campus_approval ? 'green' : 'yellow'}>
                      Written Approval: {c.written_campus_approval ? 'ON (Simulated)' : 'PENDING (Mode B Default)'}
                    </Badge>
                    <Badge tone={c.external_serviceable ? 'green' : 'red'}>
                      External Delivery: {c.external_serviceable ? 'Serviceable' : 'Paused'}
                    </Badge>
                  </div>
                </div>
              </div>

              {user?.role === 'ADMIN' ? (
                <div className="flex flex-wrap gap-2 pt-1">
                  {(['A', 'B', 'C', 'D'] as const).map((m) => (
                    <Chip
                      key={m}
                      active={c.active_mode === m}
                      onClick={() => modeMutation.mutate({ campusId: c.id, mode: m })}
                    >
                      Set Mode {m}
                    </Chip>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-swiggy-text-secondary">
                  Admin role can update campus gate restrictions &amp; Mode A–D transitions here.
                </p>
              )}
            </Card>
          ))}

          <div className="pt-2">
            <h3 className="text-[14px] font-bold text-swiggy-text-primary mb-2">
              Orders in UNKNOWN State ({data.unknown_orders.length})
            </h3>
            {data.unknown_orders.length === 0 ? (
              <div className="rounded-card bg-swiggy-green-tint border border-swiggy-green-border p-3 text-[12px] font-semibold text-swiggy-green-dark">
                Zero unresolved UNKNOWN orders — all checkouts reconciled.
              </div>
            ) : (
              <div className="space-y-2">
                {data.unknown_orders.map((o) => (
                  <div
                    key={o.id}
                    className="rounded-card border border-swiggy-yellow-border bg-swiggy-yellow-tint p-3 text-[12px] space-y-1"
                  >
                    <div className="flex items-center justify-between font-bold text-swiggy-yellow-dark">
                      <span>
                        {o.order_number} · {formatRs(o.total_amount)}
                      </span>
                      <StatusPill status="UNKNOWN" />
                    </div>
                    <p className="text-swiggy-text-body">{o.failure_reason}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>

      <section className="space-y-3">
        <h2 className="text-[18px] font-bold flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-swiggy-red" />
          Delayed &amp; Auto-Closed Slots ({data.delayed_or_closed_slots.length})
        </h2>
        <DataTable
          columns={[
            {
              key: 'rest',
              header: 'Restaurant',
              render: (s) => <span className="font-bold text-swiggy-text-primary">{s.restaurant_name}</span>,
            },
            { key: 'break', header: 'Break Wave', render: (s) => `${s.break_label} (${s.slot_date})` },
            { key: 'reason', header: 'Reason', render: (s) => s.reason },
            {
              key: 'status',
              header: 'Status',
              align: 'right',
              render: (s) => <StatusPill status={s.status} />,
            },
          ]}
          rows={data.delayed_or_closed_slots}
          rowKey={(s) => s.id}
          emptyText="No delayed or auto-closed slots recorded."
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-[18px] font-bold">Reconciliation &amp; Incident Audit Log</h2>
        <DataTable
          columns={[
            {
              key: 'type',
              header: 'Incident Type',
              render: (inc) => <Badge tone="orange">{inc.incident_type}</Badge>,
            },
            { key: 'msg', header: 'Details', render: (inc) => inc.message },
            {
              key: 'res',
              header: 'Resolution',
              render: (inc) => <StatusPill status={inc.resolution_status} />,
            },
            {
              key: 'ts',
              header: 'Time',
              align: 'right',
              render: (inc) => (
                <span className="font-mono text-[12px] text-swiggy-text-secondary tabular-nums">
                  {formatDateTimeIST(inc.created_at)}
                </span>
              ),
            },
          ]}
          rows={data.incidents}
          rowKey={(inc) => inc.id}
          emptyText="No incidents logged yet."
        />
      </section>
    </div>
  );
}
