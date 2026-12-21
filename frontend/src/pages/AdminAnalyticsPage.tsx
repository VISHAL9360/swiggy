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
import { AlertTriangle, Calculator, Info, ShieldCheck, TrendingUp, Users } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatRs } from '../lib/format';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingState,
  StatTile,
} from '../components/ui';

interface AdminAnalyticsResponse {
  is_simulated_data: boolean;
  data_notice: string;
  kpis: {
    orders_per_wave: number;
    active_orders_count: number;
    ready_before_break_rate: number;
    ready_before_break_target: number;
    ready_before_break_target_label: string;
    capacity_oversells: number;
    capacity_oversells_target: number;
    median_minutes_recovered: number;
    p90_minutes_recovered: number;
    avg_break_time_recovered: number;
    failed_handover_rate: number;
    missed_handovers_count: number;
    total_orders: number;
    net_new_orders: number;
    shifted_orders: number;
    eligible_items_count: number;
    suppressed_items_count: number;
    suppressed_breakdown: {
      slow_prep_15m_plus: number;
      thin_sample: number;
      missing_telemetry: number;
    };
    partner_utilization_pct: number;
    gmv_total: number;
    net_revenue_assumed_total: number;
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
  survey_findings: {
    sample_size: number;
    survey_period: string;
    campus_split: string;
    year_split: string;
    caveat: string;
    metrics: Array<{ label: string; count: string; pct: number }>;
  };
}

export function AdminAnalyticsPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-analytics'],
    queryFn: () => apiFetch<AdminAnalyticsResponse>('/api/v1/admin/analytics'),
  });

  // Illustrative Assumption Inputs (Proposal Slide 04 & 05)
  const [waveSize, setWaveSize] = useState(6);
  const [completionRate, setCompletionRate] = useState(100);
  const [grossOrderValue, setGrossOrderValue] = useState(79);
  const [netRevenue, setNetRevenue] = useState(40);
  const [waveRiderPayout, setWaveRiderPayout] = useState(72);
  const [paymentSupport, setPaymentSupport] = useState(3.5);
  const [incentive, setIncentive] = useState(2.5);
  const [netNewShare, setNetNewShare] = useState(100);
  const [pilotSetupCost, setPilotSetupCost] = useState(20000);
  const [pilotTotalOrders, setPilotTotalOrders] = useState(70);

  const econ = useMemo(() => {
    const effectiveOrders = Math.max(0.5, waveSize * (completionRate / 100));
    const riderPerOrder = waveRiderPayout / effectiveOrders;
    const allInCost = riderPerOrder + paymentSupport + incentive;
    const netNewContribution = netRevenue - allInCost;
    const shiftedDelta = netNewContribution - 22; // vs illustrative Rs.22 baseline
    const netNewRatio = netNewShare / 100;
    const blendedIncremental = netNewRatio * netNewContribution + (1 - netNewRatio) * shiftedDelta;
    const waveContribution = netNewContribution * effectiveOrders;

    const netNewPilotCount = Math.round(pilotTotalOrders * netNewRatio);
    const shiftedPilotCount = pilotTotalOrders - netNewPilotCount;
    const setupPerOrder = pilotSetupCost / Math.max(1, pilotTotalOrders);
    const pilotImpactAfterSetup =
      netNewPilotCount * netNewContribution + shiftedPilotCount * shiftedDelta - pilotSetupCost;

    const marginBeforeRider = netRevenue - paymentSupport - incentive;
    const breakEvenExact = marginBeforeRider > 0 ? waveRiderPayout / marginBeforeRider : null;
    const breakEvenCeil = breakEvenExact !== null ? Math.ceil(breakEvenExact) : null;

    return {
      riderPerOrder,
      allInCost,
      netNewContribution,
      shiftedDelta,
      blendedIncremental,
      waveContribution,
      netNewPilotCount,
      shiftedPilotCount,
      setupPerOrder,
      pilotImpactAfterSetup,
      breakEvenExact,
      breakEvenCeil,
      chartData: [
        { name: 'Solo Low', value: -8.5 },
        { name: 'Solo High', value: 1.5 },
        { name: 'Eco Low', value: 12.5 },
        { name: 'Eco High', value: 16.5 },
        { name: 'BB New', value: Number(netNewContribution.toFixed(2)) },
        { name: 'BB Blend', value: Number(blendedIncremental.toFixed(2)) },
      ],
    };
  }, [
    waveSize,
    completionRate,
    netRevenue,
    waveRiderPayout,
    paymentSupport,
    incentive,
    netNewShare,
    pilotSetupCost,
    pilotTotalOrders,
  ]);

  if (isLoading) return <LoadingState label="Aggregating pilot telemetry & assumptions..." />;
  if (error || !data) {
    return (
      <EmptyState
        title="Admin analytics unavailable"
        description={(error as any)?.message || 'Sign in as ADMIN to inspect ops & economics.'}
      />
    );
  }

  const { kpis, survey_findings } = data;

  return (
    <div className="space-y-6 animate-fade-in-up">
      {/* Header + Simulated Notice */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-[28px] sm:text-[32px] font-extrabold text-swiggy-navy">
            Ops &amp; Pilot Analytics
          </h1>
          <Badge tone="yellow">SIMULATED DEMO DATA</Badge>
        </div>
        <div className="rounded-card border border-swiggy-yellow-border bg-swiggy-yellow-tint px-4 py-2.5 text-[12px] text-swiggy-yellow-dark flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            <strong>Important:</strong> {data.data_notice} The <strong>≥90% ready-before-break rate</strong> is a{' '}
            <strong>proposed pre-pilot ops threshold</strong>, not an achieved live result.
          </span>
        </div>
      </div>

      {/* Primary Operational KPI Grid */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Active / Total Orders"
          value={`${kpis.active_orders_count} / ${kpis.total_orders}`}
          caption={`Net-New: ${kpis.net_new_orders} · Shifted: ${kpis.shifted_orders} (tagged)`}
        />
        <StatTile
          label="Ready-Before-Break (SIM)"
          value={`${kpis.ready_before_break_rate}%`}
          tone="green"
          caption={`Proposed floor ≥${kpis.ready_before_break_target}% (not achieved)`}
        />
        <StatTile
          label="Minutes Recovered (Med / P90)"
          value={`${kpis.median_minutes_recovered}m / ${kpis.p90_minutes_recovered}m`}
          tone="orange"
          caption="Reported as median & P90 (never blended avg only)"
        />
        <StatTile
          label="Capacity Oversells"
          value={kpis.capacity_oversells}
          tone="green"
          icon={<ShieldCheck className="h-4 w-4 text-swiggy-green" />}
          caption={`Target: 0 · Partner util: ${kpis.partner_utilization_pct}%`}
        />
      </div>

      {/* Secondary Metrics Row: GMV vs Revenue, Suppressions, Missed Handovers */}
      <div className="grid gap-3.5 sm:grid-cols-3">
        <Card padding="sm" className="space-y-1">
          <div className="text-[11px] font-bold uppercase text-swiggy-text-secondary">
            GMV vs Assumed Net Revenue (SIM)
          </div>
          <div className="flex items-baseline justify-between gap-2 tabular-nums">
            <div>
              <span className="text-[20px] font-extrabold text-swiggy-navy">{formatRs(kpis.gmv_total)}</span>
              <span className="ml-1.5 text-[11px] text-swiggy-text-secondary">Gross Order Value</span>
            </div>
            <div className="text-right">
              <span className="text-[16px] font-extrabold text-swiggy-orange">{formatRs(kpis.net_revenue_assumed_total)}</span>
              <span className="block text-[10px] text-swiggy-text-muted">Assumed net (@ ₹40/ord)</span>
            </div>
          </div>
          <p className="text-[11px] text-swiggy-text-secondary">GMV is never equated to platform revenue.</p>
        </Card>

        <Card padding="sm" className="space-y-1">
          <div className="text-[11px] font-bold uppercase text-swiggy-text-secondary">
            Feasibility Failures &amp; Suppressed Items
          </div>
          <div className="text-[20px] font-extrabold text-swiggy-navy tabular-nums">
            {kpis.suppressed_items_count} suppressed · {kpis.eligible_items_count} eligible
          </div>
          <p className="text-[11px] text-swiggy-text-secondary tabular-nums">
            Slow ≥15m: {kpis.suppressed_breakdown.slow_prep_15m_plus} · Thin sample: {kpis.suppressed_breakdown.thin_sample} · Missing data: {kpis.suppressed_breakdown.missing_telemetry}
          </p>
        </Card>

        <Card padding="sm" className="space-y-1">
          <div className="text-[11px] font-bold uppercase text-swiggy-text-secondary">
            Missed Handovers / Refunds (SIM)
          </div>
          <div className="text-[20px] font-extrabold text-swiggy-navy tabular-nums">
            {kpis.missed_handovers_count} ({kpis.failed_handover_rate}%)
          </div>
          <p className="text-[11px] text-swiggy-text-secondary">
            Orders per wave (active): <strong>{kpis.orders_per_wave}</strong> · Every miss logged.
          </p>
        </Card>
      </div>

      {/* 14-day Trend Charts */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="text-[16px] font-extrabold text-swiggy-navy flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-swiggy-orange" />
            Ready-Before-Break % vs Proposed ≥90% Threshold (SIM)
          </h2>
          <div className="h-[240px] w-full min-w-0">
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={data.daily_series} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8E8EE" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#686B78' }} tickFormatter={(d) => String(d).slice(5)} />
                <YAxis tick={{ fontSize: 11, fill: '#686B78' }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <ReferenceLine y={90} stroke="#1BA672" strokeDasharray="5 5" label={{ value: '90% proposed floor', position: 'insideTopRight', fontSize: 10, fill: '#065F46' }} />
                <Line isAnimationActive={false} type="monotone" dataKey="ready_before_break_rate" name="Ready-Before-Break % (SIM)" stroke="#1BA672" strokeWidth={2.5} dot={{ r: 3 }} />
                <Line isAnimationActive={false} type="monotone" dataKey="avg_break_time_recovered" name="Minutes Recovered (SIM)" stroke="#FC8019" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="space-y-3">
          <h2 className="text-[16px] font-extrabold text-swiggy-navy">Simulated Daily Wave Volume</h2>
          <div className="h-[240px] w-full min-w-0">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data.daily_series} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8E8EE" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#686B78' }} tickFormatter={(d) => String(d).slice(5)} />
                <YAxis tick={{ fontSize: 11, fill: '#686B78' }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar isAnimationActive={false} dataKey="total_orders" name="Simulated Orders" fill="#FC8019" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Transparent Unit Economics & Pilot Budget Simulator */}
      <Card padding="lg" className="space-y-5 border-swiggy-orange-soft bg-swiggy-white">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Calculator className="h-5 w-5 text-swiggy-orange" />
              <h2 className="text-[20px] font-extrabold text-swiggy-navy">
                Modelled Unit Economics &amp; Pilot Impact Simulator
              </h2>
              <Badge tone="yellow">ILLUSTRATIVE ASSUMPTIONS</Badge>
            </div>
            <p className="text-[12.5px] text-swiggy-text-secondary mt-1">
              Proposal illustrative case: ₹40 contribution base − ₹12 rider (₹72 ÷ 6) − ₹3.50 support/refunds − ₹2.50 incentive ={' '}
              <strong>~₹22 modelled net-new contribution</strong>; <strong>~₹0 delta if merely shifted</strong>. NOT actual Swiggy earnings.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setWaveSize(6);
              setCompletionRate(100);
              setGrossOrderValue(79);
              setNetRevenue(40);
              setWaveRiderPayout(72);
              setPaymentSupport(3.5);
              setIncentive(2.5);
              setNetNewShare(100);
              setPilotSetupCost(20000);
              setPilotTotalOrders(70);
            }}
          >
            Reset Proposal Defaults
          </Button>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-6 grid gap-3 sm:grid-cols-2">
            {[
              { label: `Wave Size: ${waveSize} orders`, min: 1, max: 12, step: 1, val: waveSize, set: setWaveSize },
              { label: `Wave Completion: ${completionRate}%`, min: 50, max: 100, step: 1, val: completionRate, set: setCompletionRate },
              { label: `GMV / Order (separate): ${formatRs(grossOrderValue)}`, min: 40, max: 150, step: 1, val: grossOrderValue, set: setGrossOrderValue },
              { label: `Assumed Net Rev / Ord: ${formatRs(netRevenue)}`, min: 15, max: 80, step: 1, val: netRevenue, set: setNetRevenue },
              { label: `Wave Rider Payout: ${formatRs(waveRiderPayout)}`, min: 30, max: 140, step: 2, val: waveRiderPayout, set: setWaveRiderPayout },
              { label: `Support / Refunds: ${formatRs(paymentSupport)}`, min: 0, max: 15, step: 0.5, val: paymentSupport, set: setPaymentSupport },
              { label: `Launch Incentive: ${formatRs(incentive)}`, min: 0, max: 15, step: 0.5, val: incentive, set: setIncentive },
              { label: `Net-New Share: ${netNewShare}% (vs Shifted)`, min: 0, max: 100, step: 5, val: netNewShare, set: setNetNewShare },
              { label: `Pilot Setup Cost: ${formatRs(pilotSetupCost)}`, min: 15000, max: 25000, step: 1000, val: pilotSetupCost, set: setPilotSetupCost },
              { label: `Pilot Orders (est.): ${pilotTotalOrders}`, min: 20, max: 120, step: 5, val: pilotTotalOrders, set: setPilotTotalOrders },
            ].map((s) => (
              <label key={s.label} className="rounded-card bg-swiggy-bg-grey border border-swiggy-border p-3 block">
                <div className="text-[11.5px] font-bold text-swiggy-navy mb-1.5 tabular-nums">{s.label}</div>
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
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <StatTile
                label="Net-New Contrib."
                value={formatRs(econ.netNewContribution)}
                tone={econ.netNewContribution >= 0 ? 'green' : 'red'}
                caption={`All-in cost: ${formatRs(econ.allInCost)}/ord`}
              />
              <StatTile
                label="Blended Delta / Ord"
                value={formatRs(econ.blendedIncremental)}
                tone="orange"
                caption={`Shifted Δ: ${formatRs(econ.shiftedDelta)}`}
              />
              <StatTile
                label="Break-Even / Wave"
                value={econ.breakEvenCeil !== null ? `${econ.breakEvenCeil} ord` : 'N/A'}
                caption={`Exact: ${econ.breakEvenExact !== null ? econ.breakEvenExact.toFixed(2) : '—'}`}
              />
            </div>

            <Card padding="sm" tone="grey" className="space-y-2">
              <div className="text-[12.5px] font-extrabold text-swiggy-navy">
                Modelled Contribution vs Benchmarks (₹/order — illustrative)
              </div>
              <div className="h-[200px] w-full min-w-0">
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={econ.chartData} margin={{ top: 8, right: 12, left: 0, bottom: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E8E8EE" />
                    <XAxis dataKey="name" tick={{ fontSize: 9.5, fill: '#686B78' }} interval={0} />
                    <YAxis tick={{ fontSize: 10.5, fill: '#686B78' }} />
                    <ReferenceLine y={0} stroke="#282C3F" />
                    <Tooltip />
                    <Bar isAnimationActive={false} dataKey="value" name="Modelled ₹/ord" radius={[6, 6, 0, 0]}>
                      {econ.chartData.map((entry, idx) => (
                        <Cell
                          key={entry.name}
                          fill={idx === 4 ? '#FC8019' : idx === 5 ? '#282C3F' : entry.value < 0 ? '#D43D40' : '#1BA672'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            {/* Pilot Setup Cost Separated */}
            <div className="rounded-card border border-swiggy-border bg-swiggy-orange-tint/50 p-3.5 text-[12px] space-y-1.5">
              <div className="font-extrabold text-swiggy-navy flex items-center gap-1.5">
                <Info className="h-4 w-4 text-swiggy-orange" />
                Pilot Setup Budget (SEPARATE from per-order economics)
              </div>
              <p className="text-swiggy-text-body tabular-nums">
                Team planning estimate <strong>₹15,000–₹25,000</strong> (one-time QR/signage, hosting, launch incentive) spread over{' '}
                <strong>{pilotTotalOrders}</strong> pilot orders ≈ <strong>{formatRs(econ.setupPerOrder)}/order</strong>. Student ≤₹100 meal price is unaffected.
              </p>
              <p className="text-swiggy-text-secondary tabular-nums">
                Pilot impact = ({econ.netNewPilotCount} net-new × {formatRs(econ.netNewContribution)}) + ({econ.shiftedPilotCount} shifted × {formatRs(econ.shiftedDelta)}) − {formatRs(pilotSetupCost)} ={' '}
                <strong className={econ.pilotImpactAfterSetup >= 0 ? 'text-swiggy-green-dark' : 'text-swiggy-red-dark'}>
                  {formatRs(econ.pilotImpactAfterSetup)}
                </strong>
              </p>
            </div>
          </div>
        </div>
      </Card>

      {/* Directional Primary Survey Evidence */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[18px] font-extrabold text-swiggy-navy flex items-center gap-2">
              <Users className="h-5 w-5 text-swiggy-orange" />
              Directional Survey Context (n={survey_findings.sample_size} · {survey_findings.survey_period})
            </h2>
            <p className="text-[12px] text-swiggy-text-secondary">
              {survey_findings.campus_split} · {survey_findings.year_split} — {survey_findings.caveat}
            </p>
          </div>
          <Badge tone="grey">DIRECTIONAL</Badge>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {survey_findings.metrics.map((m) => (
            <div key={m.label} className="rounded-card border border-swiggy-border bg-swiggy-bg-grey p-3">
              <div className="flex items-baseline justify-between gap-2 tabular-nums">
                <span className="text-[20px] font-extrabold text-swiggy-orange">{m.pct}%</span>
                <span className="text-[11px] font-bold text-swiggy-text-secondary">{m.count}</span>
              </div>
              <div className="text-[12px] font-semibold text-swiggy-navy mt-1">{m.label}</div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
