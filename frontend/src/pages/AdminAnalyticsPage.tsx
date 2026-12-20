import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Calculator, ShieldCheck, TrendingUp } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatRs } from '../lib/format';
import { SWIGGY_CHART_COLORS, SWIGGY_TOKENS } from '../styles/theme';
import {
  Button,
  Card,
  EmptyState,
  LoadingState,
  StatTile,
} from '../components/ui';

interface AdminAnalyticsResponse {
  kpis: {
    orders_per_wave: number;
    ready_before_break_rate: number;
    ready_before_break_target: number;
    capacity_oversells: number;
    capacity_oversells_target: number;
    avg_break_time_recovered: number;
    failed_handover_rate: number;
    total_orders: number;
  };
  daily_series: Array<{
    date: string;
    orders_per_wave: number;
    ready_before_break_rate: number;
    avg_break_time_recovered: number;
    failed_handover_rate: number;
    total_orders: number;
  }>;
  status_breakdown: Array<{ status: string; count: number }>;
}

export function AdminAnalyticsPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-analytics'],
    queryFn: () => apiFetch<AdminAnalyticsResponse>('/api/v1/admin/analytics'),
  });

  const [waveSize, setWaveSize] = useState(6);
  const [completionRate, setCompletionRate] = useState(100);
  const [netRevenue, setNetRevenue] = useState(40);
  const [waveRiderPayout, setWaveRiderPayout] = useState(72);
  const [paymentSupport, setPaymentSupport] = useState(3.5);
  const [incentive, setIncentive] = useState(2.5);

  const econ = useMemo(() => {
    const effectiveOrders = Math.max(0.5, waveSize * (completionRate / 100));
    const riderPerOrder = waveRiderPayout / effectiveOrders;
    const contribution = netRevenue - riderPerOrder - paymentSupport - incentive;
    const waveTotal = contribution * effectiveOrders;
    const marginBeforeRider = netRevenue - paymentSupport - incentive;
    const breakEvenExact = marginBeforeRider > 0 ? waveRiderPayout / marginBeforeRider : null;
    const breakEvenCeil = breakEvenExact !== null ? Math.ceil(breakEvenExact) : null;

    return {
      riderPerOrder,
      contribution,
      waveTotal,
      breakEvenExact,
      breakEvenCeil,
      chartData: [
        { name: 'Normal Solo (Low)', value: -8.5 },
        { name: 'Normal Solo (High)', value: 1.5 },
        { name: 'Eco Saver (Low)', value: 12.5 },
        { name: 'Eco Saver (High)', value: 16.5 },
        { name: 'BreakBite Wave', value: Number(contribution.toFixed(2)) },
      ],
    };
  }, [waveSize, completionRate, netRevenue, waveRiderPayout, paymentSupport, incentive]);

  if (isLoading) return <LoadingState label="Aggregating 14-day campus wave KPIs..." />;
  if (error || !data) {
    return (
      <EmptyState
        title="Admin analytics unavailable"
        description={(error as any)?.message || 'Sign in as an ADMIN account to view platform KPIs.'}
      />
    );
  }

  const { kpis } = data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] sm:text-[32px] font-bold text-swiggy-text-primary">
          Admin Analytics &amp; Unit Economics
        </h1>
        <p className="text-[14px] text-swiggy-text-secondary">
          14-day operational telemetry across Sri Eshwar College of Engineering waves + live unit economics simulator.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatTile
          label="Orders / Wave"
          value={kpis.orders_per_wave}
          caption={`${kpis.total_orders} total orders`}
        />
        <StatTile
          label="Ready-Before-Break Rate"
          value={`${kpis.ready_before_break_rate}%`}
          tone="green"
          caption={`Target ≥ ${kpis.ready_before_break_target}%`}
        />
        <StatTile
          label="Capacity Oversells"
          value={kpis.capacity_oversells}
          tone="green"
          icon={<ShieldCheck className="h-4 w-4 text-swiggy-green" />}
          caption={`Target: ${kpis.capacity_oversells_target} (Row-Locked)`}
        />
        <StatTile
          label="Avg Break Recovered"
          value={`${kpis.avg_break_time_recovered}m`}
          tone="orange"
          caption="vs 26m baseline"
        />
        <StatTile
          label="Failed-Handover Rate"
          value={`${kpis.failed_handover_rate}%`}
          caption="Auto-refunded safely"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="text-[18px] font-bold flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-swiggy-orange" />
            Ready-Before-Break % &amp; Break Time Saved (14 Days)
          </h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.daily_series}>
                <CartesianGrid strokeDasharray="3 3" stroke={SWIGGY_TOKENS.border} />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: SWIGGY_TOKENS.textSecondary }} />
                <YAxis tick={{ fontSize: 11, fill: SWIGGY_TOKENS.textSecondary }} />
                <Tooltip />
                <Legend />
                <ReferenceLine y={90} stroke={SWIGGY_CHART_COLORS[2]} strokeDasharray="4 4" />
                <Line
                  type="monotone"
                  dataKey="ready_before_break_rate"
                  name="Ready-Before-Break (%)"
                  stroke={SWIGGY_CHART_COLORS[2]}
                  strokeWidth={2.5}
                />
                <Line
                  type="monotone"
                  dataKey="avg_break_time_recovered"
                  name="Avg Recovered (min)"
                  stroke={SWIGGY_CHART_COLORS[0]}
                  strokeWidth={2.5}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="space-y-3">
          <h2 className="text-[18px] font-bold">Orders per Wave &amp; Daily Volume</h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.daily_series}>
                <CartesianGrid strokeDasharray="3 3" stroke={SWIGGY_TOKENS.border} />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: SWIGGY_TOKENS.textSecondary }} />
                <YAxis tick={{ fontSize: 11, fill: SWIGGY_TOKENS.textSecondary }} />
                <Tooltip />
                <Legend />
                <Bar
                  dataKey="total_orders"
                  name="Daily Orders"
                  fill={SWIGGY_CHART_COLORS[0]}
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <Card tone="grey" padding="lg" className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[20px] font-bold text-swiggy-text-primary flex items-center gap-2">
              <Calculator className="h-5 w-5 text-swiggy-orange" />
              Unit Economics Calculator (Wave vs Solo vs Eco Saver)
            </h2>
            <p className="text-[13px] text-swiggy-text-secondary">
              Default: Net revenue Rs.40 − Wave rider Rs.72/6 (Rs.12) − Payment/support Rs.3.50 − Incentive Rs.2.50 ={' '}
              <strong className="text-swiggy-text-primary">Rs.22.00 contribution/order</strong>.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setWaveSize(6);
              setCompletionRate(100);
              setNetRevenue(40);
              setWaveRiderPayout(72);
              setPaymentSupport(3.5);
              setIncentive(2.5);
            }}
          >
            Reset Defaults
          </Button>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-6 grid gap-3 sm:grid-cols-2">
            {[
              {
                label: `Wave Size: ${waveSize} orders`,
                min: 1,
                max: 12,
                step: 1,
                val: waveSize,
                set: setWaveSize,
              },
              {
                label: `Completion Rate: ${completionRate}%`,
                min: 50,
                max: 100,
                step: 1,
                val: completionRate,
                set: setCompletionRate,
              },
              {
                label: `Net Revenue / Order: ${formatRs(netRevenue)}`,
                min: 15,
                max: 80,
                step: 1,
                val: netRevenue,
                set: setNetRevenue,
              },
              {
                label: `Wave Rider Payout: ${formatRs(waveRiderPayout)}`,
                min: 30,
                max: 140,
                step: 2,
                val: waveRiderPayout,
                set: setWaveRiderPayout,
              },
              {
                label: `Payment / Support: ${formatRs(paymentSupport)}`,
                min: 0,
                max: 15,
                step: 0.5,
                val: paymentSupport,
                set: setPaymentSupport,
              },
              {
                label: `Campus Incentive: ${formatRs(incentive)}`,
                min: 0,
                max: 15,
                step: 0.5,
                val: incentive,
                set: setIncentive,
              },
            ].map((s) => (
              <label
                key={s.label}
                className="rounded-card bg-swiggy-white border border-swiggy-border p-3.5 block shadow-swiggy-card"
              >
                <div className="text-[12px] font-bold text-swiggy-text-primary mb-2 tabular-nums">
                  {s.label}
                </div>
                <input
                  type="range"
                  min={s.min}
                  max={s.max}
                  step={s.step}
                  value={s.val}
                  onChange={(e) => s.set(Number(e.target.value))}
                  className="w-full accent-swiggy-orange"
                />
              </label>
            ))}
          </div>

          <div className="lg:col-span-6 space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <StatTile
                label="Contribution / Order"
                value={formatRs(econ.contribution)}
                tone={econ.contribution >= 0 ? 'green' : 'red'}
                caption={`Rider: ${formatRs(econ.riderPerOrder)}/ord`}
              />
              <StatTile
                label="Break-Even / Wave"
                value={econ.breakEvenCeil !== null ? `${econ.breakEvenCeil} orders` : 'N/A'}
                caption={`Exact: ${econ.breakEvenExact !== null ? econ.breakEvenExact.toFixed(2) : '—'}`}
              />
              <StatTile
                label="Total Wave Profit"
                value={formatRs(econ.waveTotal)}
                tone="orange"
                caption="Per break wave"
              />
            </div>

            <Card padding="sm" className="space-y-2">
              <div className="text-[13px] font-bold text-swiggy-text-primary">
                Contribution per Order Comparison (Rs.)
              </div>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={econ.chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={SWIGGY_TOKENS.border} />
                    <XAxis dataKey="name" tick={{ fontSize: 10, fill: SWIGGY_TOKENS.textSecondary }} />
                    <YAxis tick={{ fontSize: 11, fill: SWIGGY_TOKENS.textSecondary }} />
                    <ReferenceLine y={0} stroke={SWIGGY_TOKENS.textPrimary} />
                    <Tooltip />
                    <Bar dataKey="value" name="Contribution (Rs.)" radius={[6, 6, 0, 0]}>
                      {econ.chartData.map((entry, idx) => (
                        <Cell
                          key={entry.name}
                          fill={
                            idx === 4
                              ? SWIGGY_TOKENS.orange
                              : entry.value < 0
                              ? SWIGGY_TOKENS.red
                              : SWIGGY_TOKENS.green
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="grid grid-cols-3 gap-2 text-[11px] text-swiggy-text-secondary">
                <div>
                  <strong>Normal Solo:</strong> -Rs.8.50 to +Rs.1.50
                </div>
                <div>
                  <strong>Eco Saver:</strong> +Rs.12.50 to +Rs.16.50
                </div>
                <div className="text-swiggy-orange font-bold">
                  BreakBite Wave: {formatRs(econ.contribution)}
                </div>
              </div>
            </Card>
          </div>
        </div>
      </Card>
    </div>
  );
}
