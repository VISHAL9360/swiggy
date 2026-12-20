import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronDown, ChevronUp, Clock, ExternalLink, Receipt } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatDateTimeIST, formatRs } from '../lib/format';
import { SWIGGY_CHART_COLORS, SWIGGY_TOKENS } from '../styles/theme';
import { Order } from '../types';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingState,
  StatTile,
  StatusPill,
} from '../components/ui';

interface OrdersHistoryResponse {
  orders: Order[];
  impact_summary: {
    collected_orders: number;
    total_minutes_recovered: number;
    avg_minutes_recovered: number;
    baseline_minutes: number;
    formula: string;
    daily_series: Array<{
      date: string;
      recovered_minutes: number;
      baseline_minutes: number;
      actual_minutes: number;
      orders: number;
    }>;
  };
}

export function OrderHistoryPage() {
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['my-orders'],
    queryFn: () => apiFetch<OrdersHistoryResponse>('/api/v1/orders'),
  });

  if (isLoading) return <LoadingState label="Loading order receipts and break time impact..." />;
  if (error || !data) {
    return (
      <EmptyState
        title="Could not load order history"
        description="Please sign in again or check backend connectivity."
      />
    );
  }

  const { orders, impact_summary } = data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] sm:text-[32px] font-bold text-swiggy-text-primary">
          Order History &amp; Break Impact
        </h1>
        <p className="text-[14px] text-swiggy-text-secondary">
          Receipts and your north-star Break Time Recovered metric across waves.
        </p>
      </div>

      <Card tone="tint" className="grid gap-4 md:grid-cols-12 items-center">
        <div className="md:col-span-6 space-y-2">
          <h2 className="text-[20px] font-bold text-swiggy-text-primary">
            Break Time Recovered per Student
          </h2>
          <p className="text-[12px] text-swiggy-text-body font-mono bg-swiggy-white rounded-btn px-3 py-2 border border-swiggy-border">
            {impact_summary.formula}
          </p>
        </div>

        <div className="md:col-span-6 grid grid-cols-3 gap-3">
          <StatTile
            label="Total Recovered"
            value={`${impact_summary.total_minutes_recovered}m`}
            tone="orange"
          />
          <StatTile
            label="Avg / Order"
            value={`${impact_summary.avg_minutes_recovered}m`}
            tone="green"
          />
          <StatTile
            label="Waves Collected"
            value={impact_summary.collected_orders}
          />
        </div>
      </Card>

      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[18px] font-bold flex items-center gap-2">
            <Clock className="h-4 w-4 text-swiggy-orange" />
            Break Time Recovered Over Time (Minutes)
          </h2>
          <span className="text-[12px] text-swiggy-text-secondary">
            Baseline ({impact_summary.baseline_minutes}m/break) vs BreakBite Handover
          </span>
        </div>

        {impact_summary.daily_series.length === 0 ? (
          <EmptyState
            title="No collected wave impact yet"
            description="Complete your first verified gate handover to see daily break time savings charted here."
          />
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={impact_summary.daily_series}>
                <CartesianGrid strokeDasharray="3 3" stroke={SWIGGY_TOKENS.border} />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: SWIGGY_TOKENS.textSecondary }} />
                <YAxis tick={{ fontSize: 11, fill: SWIGGY_TOKENS.textSecondary }} unit="m" />
                <Tooltip />
                <Legend />
                <Bar
                  dataKey="recovered_minutes"
                  name="Minutes Recovered"
                  fill={SWIGGY_CHART_COLORS[2]}
                  radius={[6, 6, 0, 0]}
                />
                <Bar
                  dataKey="actual_minutes"
                  name="BreakBite Walk + Handover"
                  fill={SWIGGY_CHART_COLORS[0]}
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <section className="space-y-3">
        <h2 className="text-[18px] font-bold">Orders &amp; Itemised Receipts ({orders.length})</h2>
        {orders.length === 0 ? (
          <EmptyState
            title="No orders yet"
            description="Place your first Quick-Pick wave order before your next break."
            action={
              <Link to="/student/menu">
                <Button size="sm">Explore Menu</Button>
              </Link>
            }
          />
        ) : (
          <div className="space-y-3">
            {orders.map((order) => {
              const isOpen = expandedOrderId === order.id;
              return (
                <Card key={order.id} padding="none" className="overflow-hidden">
                  <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[15px] text-swiggy-text-primary">
                          {order.order_number}
                        </span>
                        <StatusPill status={order.status} />
                        {order.status === 'COLLECTED' && (
                          <Badge tone="green">+{order.break_time_recovered_minutes}m saved</Badge>
                        )}
                      </div>
                      <div className="text-[12px] text-swiggy-text-secondary">
                        {order.restaurant_name} · {order.pickup_point_name} ·{' '}
                        {formatDateTimeIST(order.created_at)}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-[16px] font-bold tabular-nums text-swiggy-text-primary mr-2">
                        {formatRs(order.total_amount)}
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setExpandedOrderId(isOpen ? null : order.id)}
                      >
                        <Receipt className="h-3.5 w-3.5" />
                        Receipt
                        {isOpen ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </Button>
                      <Link to={`/student/orders/${order.id}`}>
                        <Button variant="secondary" size="sm">
                          Track / QR
                          <ExternalLink className="h-3 w-3" />
                        </Button>
                      </Link>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="border-t border-swiggy-border bg-swiggy-bg-grey px-4 py-3 text-[12px] space-y-2">
                      {order.items.map((it) => (
                        <div key={it.id} className="flex justify-between">
                          <span>
                            {it.item_name} × {it.quantity}
                          </span>
                          <span className="font-bold tabular-nums">{formatRs(it.total_price)}</span>
                        </div>
                      ))}
                      <div className="border-t border-swiggy-border pt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 text-swiggy-text-secondary tabular-nums">
                        <div>Subtotal: {formatRs(order.subtotal)}</div>
                        <div>Wave Delivery: {formatRs(order.delivery_fee)}</div>
                        <div>Platform: {formatRs(order.platform_fee)}</div>
                        <div className="text-swiggy-green font-semibold">
                          Discount: -{formatRs(order.discount)}
                        </div>
                      </div>
                      <div className="text-[11px] text-swiggy-text-secondary pt-1">
                        Mode {order.operating_mode} · Idempotency: <code>{order.idempotency_key}</code>
                        {order.external_mcp_order_id && ` · MCP ID: ${order.external_mcp_order_id}`}
                      </div>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
