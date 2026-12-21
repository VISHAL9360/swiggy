import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, CheckCircle2, Layers, ShieldAlert, Users, XCircle } from 'lucide-react';
import { Badge, Button, Card } from '../components/ui';

const SURVEY_DATA = [
  { metric: 'Breaks ≤20m', pct: 90.9, count: '50/55' },
  { metric: 'Spend ≤₹100', pct: 89.1, count: '49/55' },
  { metric: 'Delay risk', pct: 70.9, count: '39/55' },
  { metric: 'Intent 4–5/5', pct: 69.1, count: '38/55' },
  { metric: 'Canteen base', pct: 60.0, count: '33/55' },
  { metric: 'Pickup deterrent', pct: 40.0, count: '22/55' },
  { metric: 'Break-timed vote', pct: 36.4, count: '20/55' },
  { metric: 'Skip food', pct: 30.9, count: '17/55' },
];

export function AboutPage() {
  return (
    <div className="space-y-8 pb-8 animate-fade-in-up">
      {/* Header */}
      <section className="rounded-card-lg bg-swiggy-navy text-white p-7 sm:p-10 space-y-4">
        <Badge tone="orange">Independent Concept Prototype · Team Neural Architects</Badge>
        <h1 className="text-[30px] sm:text-[40px] font-extrabold text-white leading-tight max-w-3xl">
          BreakBite 2.0 — Pre-checkout feasibility for short campus breaks.
        </h1>
        <p className="text-[15px] text-white/80 max-w-2xl leading-relaxed">
          Students have short breaks. Traditional food ordering may not reliably fit inside them.
          BreakBite evaluates food availability, P90 prep time, P90 route time, staging, safety
          margin, verified capacity, and an authorised handover path <strong>before</strong> offering
          a timed option. <em>Only promise a break window when every required operational step can be verified.</em>
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <Link to="/"><Button>Open Interactive Demo <ArrowRight className="h-4 w-4" /></Button></Link>
          <Link to="/recovery"><Button variant="ghost" className="!bg-white/10 !text-white !border-white/20">Mode A–D Ladder</Button></Link>
        </div>
      </section>

      {/* Honest Competitive Comparison vs Swiggy Ecosystem */}
      <section className="space-y-3">
        <div>
          <h2 className="text-[22px] font-extrabold text-swiggy-navy">Honest Swiggy Ecosystem Benchmark</h2>
          <p className="text-[13px] text-swiggy-text-secondary">
            Swiggy already offers Bolt (~10m hyperlocal), Eco Saver (batched discounts), ₹99 Store, Student Rewards, and Scheduled Ordering.
            BreakBite tests a narrower hypothesis: deterministic per-item feasibility gating tied to class-bell end times.
          </p>
        </div>

        <Card padding="none" className="overflow-x-auto">
          <table className="w-full text-left text-[12.5px]">
            <thead className="bg-swiggy-bg-grey border-b border-swiggy-border text-[11px] uppercase tracking-wider text-swiggy-text-secondary">
              <tr>
                <th className="px-4 py-3 font-extrabold">Capability</th>
                <th className="px-4 py-3 font-extrabold">Normal</th>
                <th className="px-4 py-3 font-extrabold">Bolt</th>
                <th className="px-4 py-3 font-extrabold">Eco Saver</th>
                <th className="px-4 py-3 font-extrabold">Scheduled</th>
                <th className="px-4 py-3 font-extrabold text-swiggy-orange">BreakBite 2.0</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-swiggy-border">
              {[
                ['Hard class-break start/end gate', false, false, false, 'Partial', true],
                ['Per-item Latest Safe Order Time', false, false, false, 'Slot only', true],
                ['P90 conservative visible breakdown', false, false, false, false, true],
                ['Thin-sample / missing-data withholding', false, 'Curated', false, false, true],
                ['5-factor min(…) capacity & hold', false, 'Queue', false, 'Slots', true],
                ['Low-price solo meals (≤₹100)', '99 Store', 'Partial', 'Yes w/ 99', 'Yes', 'Borrowed'],
                ['Batched last-mile efficiency', 'Auto', false, 'Yes (core)', 'Varies', 'To prove Δ'],
                ['Mode B default / approval gate', false, false, false, false, true],
              ].map(([label, ...vals]) => (
                <tr key={String(label)} className="hover:bg-swiggy-bg-grey/40">
                  <td className="px-4 py-3 font-bold text-swiggy-navy whitespace-nowrap">{label}</td>
                  {vals.map((v, idx) => (
                    <td key={idx} className="px-4 py-3">
                      {v === true ? (
                        <CheckCircle2 className="h-4 w-4 text-swiggy-green" />
                      ) : v === false ? (
                        <XCircle className="h-4 w-4 text-swiggy-text-muted" />
                      ) : (
                        <span className={`text-[11.5px] font-semibold ${idx === 4 ? 'text-swiggy-orange font-bold' : 'text-swiggy-text-secondary'}`}>
                          {v}
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </section>

      {/* Directional Primary Survey */}
      <section className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[18px] font-extrabold text-swiggy-navy flex items-center gap-2">
              <Users className="h-5 w-5 text-swiggy-orange" />
              Directional Survey (n=55 · Dec 4–7, 2026)
            </h2>
            <Badge tone="grey">Not Paid Demand</Badge>
          </div>
          <p className="text-[12px] text-swiggy-text-secondary">
            38 Sri Eshwar College · 17 other colleges · 54/55 in years 2–3. Self-reported directional sample only.
          </p>
          <div className="h-[260px] w-full min-w-0">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={SURVEY_DATA} layout="vertical" margin={{ left: 10, right: 20, top: 6, bottom: 6 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8E8EE" />
                <XAxis type="number" domain={[0, 100]} unit="%" tick={{ fontSize: 10.5 }} />
                <YAxis type="category" dataKey="metric" width={118} tick={{ fontSize: 11, fill: '#282C3F' }} />
                <Tooltip formatter={(val: any, _n: any, props: any) => [`${val}% (${props.payload.count})`, 'Share']} />
                <Bar isAnimationActive={false} dataKey="pct" fill="#FC8019" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="lg:col-span-5 space-y-4">
          <h2 className="text-[18px] font-extrabold text-swiggy-navy flex items-center gap-2">
            <Layers className="h-5 w-5 text-swiggy-orange" />
            Swiggy Food MCP Boundary
          </h2>
          <div className="space-y-3 text-[12.5px]">
            <div className="rounded-card bg-swiggy-green-tint border border-swiggy-green-border p-3">
              <div className="font-extrabold text-swiggy-green-dark">
                Documented Food MCP (<code>mcp.swiggy.com/food</code>)
              </div>
              <p className="text-swiggy-text-body mt-1">
                OAuth 2.1 + PKCE Streamable HTTP JSON-RPC 2.0: <code>get_addresses</code>, <code>search_restaurants</code>, <code>get_restaurant_menu</code>, <code>get_food_cart</code>, <code>fetch_food_coupons</code>, <code>apply_food_coupon</code>, <code>place_food_order</code>, <code>track_food_order</code>.
              </p>
            </div>
            <div className="rounded-card bg-swiggy-yellow-tint border border-swiggy-yellow-border p-3">
              <div className="font-extrabold text-swiggy-yellow-dark">Outside Food MCP (SIMULATED Here)</div>
              <p className="text-swiggy-text-body mt-1">
                Partner ACK, P50/P90 prep-time telemetry, 5-factor slot capacity confirmation, custom wave rider dispatch, and campus-gate QR/OTP handover.
              </p>
            </div>
            <div className="rounded-card bg-swiggy-bg-grey border border-swiggy-border p-3">
              <div className="font-extrabold text-swiggy-navy flex items-center gap-1.5">
                <ShieldAlert className="h-4 w-4 text-swiggy-orange" />
                Phased Validation Plan
              </div>
              <ul className="mt-1.5 space-y-1 text-swiggy-text-secondary list-disc list-inside">
                <li><strong>Weeks 1–2:</strong> 8–10 interviews, 3–5 timed breaks, written site approval, partner caps.</li>
                <li><strong>Weeks 3–4:</strong> 20–30 order controlled feasibility pilot; zero oversells; proposed ≥90% floor.</li>
                <li><strong>Weeks 5–8+:</strong> Scale only if matched windows prove net-new orders &amp; positive Δ contribution.</li>
              </ul>
            </div>
          </div>
        </Card>
      </section>
    </div>
  );
}
