import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChefHat,
  Clock,
  Lock,
  QrCode,
  ShieldCheck,
  Timer,
  Users,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { defaultRouteForRole, useAuth } from '../lib/auth';
import { useClock } from '../context/ClockContext';
import { Button, Card, Input, useToast } from '../components/ui';

type AuthTab = 'signin' | 'signup';

const DEMO_ACCOUNTS = [
  { label: 'Student', name: 'Ananya K.', email: 'ananya@sece.ac.in', icon: Users, color: 'text-swiggy-orange bg-swiggy-orange-tint' },
  { label: 'Partner', name: 'Spice Express', email: 'spice@partner.breakbite.in', icon: ChefHat, color: 'text-amber-700 bg-amber-50' },
  { label: 'Gate Staff', name: 'Senthil K.', email: 'gate@sece.ac.in', icon: QrCode, color: 'text-emerald-700 bg-emerald-50' },
  { label: 'Admin Ops', name: 'Analytics', email: 'admin@breakbite.in', icon: BarChart3, color: 'text-slate-700 bg-slate-100' },
];

const SIM_TIMES = ['10:50', '10:58', '11:00', '11:02'] as const;

const SIM_ITEMS = [
  { name: 'Crispy Veg Paneer Wrap', price: 79, prep: 6, route: 5, staging: 2, margin: 2, samples: 5, img: '/images/paneer-wrap.jpg' },
  { name: 'Slow-Dum Paneer Biryani', price: 99, prep: 19, route: 5, staging: 2, margin: 2, samples: 5, img: '/images/biryani-bowl.jpg' },
  { name: 'Loaded Masala Fries Cup', price: 59, prep: 7, route: 5, staging: 2, margin: 2, samples: 2, img: null },
];

function evalLocalDemo(nowHHMM: string, item: (typeof SIM_ITEMS)[number]) {
  if (item.samples < 5) return { status: 'THIN', label: `Withheld (${item.samples}/5 samples)`, total: item.prep + item.route + item.staging + item.margin };
  const [nh, nm] = nowHHMM.split(':').map(Number);
  const nowMin = nh * 60 + nm;
  const targetMin = 11 * 60 + 15; // 11:15 AM
  const total = item.prep + item.route + item.staging + item.margin;
  const cutoffMin = targetMin - total;
  const ch = String(Math.floor(cutoffMin / 60)).padStart(2, '0');
  const cm = String(cutoffMin % 60).padStart(2, '0');
  return {
    status: nowMin <= cutoffMin ? 'FEASIBLE' : 'HIDDEN',
    label: nowMin <= cutoffMin ? `Feasible · Cutoff ${ch}:${cm}` : `Hidden · Missed ${ch}:${cm}`,
    total,
  };
}

function deriveDisplayName(collegeEmail: string): string {
  const local = (collegeEmail.split('@')[0] || '')
    .replace(/[._-]+/g, ' ')
    .replace(/\d+/g, ' ')
    .trim();
  if (local.length >= 2) {
    return local
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
      .join(' ')
      .slice(0, 120);
  }
  return 'Campus Student';
}

export function LandingLoginPage() {
  const { user, login, register, verifyOtpLogin } = useAuth();
  const { setSimulatedTime } = useClock();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [tab, setTab] = useState<AuthTab>('signin');
  const [usePhoneOtp, setUsePhoneOtp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [otpRequested, setOtpRequested] = useState(false);
  const [otpNotice, setOtpNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [demoClock, setDemoClock] = useState<(typeof SIM_TIMES)[number]>('10:58');

  useEffect(() => {
    if (user) {
      navigate(defaultRouteForRole(user.role), { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    const focusSignIn = () => {
      setTab('signin');
      setUsePhoneOtp(false);
      setError(null);
      window.requestAnimationFrame(() => {
        const card = document.getElementById('auth-card');
        card?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const input = document.getElementById('login-email') as HTMLInputElement | null;
        input?.focus();
      });
    };
    if (location.hash === '#auth-card') focusSignIn();
    window.addEventListener('breakbite:focus-signin', focusSignIn);
    return () => window.removeEventListener('breakbite:focus-signin', focusSignIn);
  }, [location.hash]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const loggedIn = await login(email, password);
      showToast({ title: `Welcome back, ${loggedIn.full_name}`, tone: 'success' });
      navigate(defaultRouteForRole(loggedIn.role));
    } catch (err: any) {
      setError(err?.message || 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  };

  const quickDemoLogin = async (demoEmail: string) => {
    setError(null);
    setEmail(demoEmail);
    setPassword('BreakBite@123');
    setTab('signin');
    setUsePhoneOtp(false);
    setBusy(true);
    try {
      setSimulatedTime('10:58');
      const loggedIn = await login(demoEmail, 'BreakBite@123');
      showToast({ title: `Signed in as ${loggedIn.role}`, description: loggedIn.full_name, tone: 'success' });
      navigate(defaultRouteForRole(loggedIn.role));
    } catch (err: any) {
      setError(err?.message || 'Quick demo sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const created = await register({
        email,
        password,
        full_name: deriveDisplayName(email),
        role: 'STUDENT',
      });
      showToast({ title: 'Account created', tone: 'success' });
      navigate(defaultRouteForRole(created.role));
    } catch (err: any) {
      setError(err?.message || 'Sign up failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestOtp = async () => {
    setError(null);
    setBusy(true);
    try {
      await apiFetch<{ message: string }>('/api/v1/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({ phone }),
      });
      setOtpRequested(true);
      setOtpNotice('SIMULATED OTP generated: 123456 (no real SMS sent).');
      showToast({ title: 'Simulated OTP ready (123456)', tone: 'info' });
    } catch (err: any) {
      setError(err?.message || 'OTP request failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const loggedIn = await verifyOtpLogin(phone, otp);
      navigate(defaultRouteForRole(loggedIn.role));
    } catch (err: any) {
      setError(err?.message || 'OTP verification failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-10 pb-8 animate-fade-in-up">
      {/* Hero Split */}
      <section className="grid gap-8 lg:grid-cols-12 items-start">
        {/* Left: Product Pitch + Live Food Visuals + Interactive BreakClock */}
        <div className="order-2 lg:order-1 lg:col-span-7 space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full bg-swiggy-orange-tint border border-swiggy-orange-soft px-3 py-1 text-[12px] font-bold text-swiggy-orange">
            <Timer className="h-3.5 w-3.5" />
            Pre-checkout feasibility layer — not another ETA
          </div>

          <div className="space-y-3">
            <h1 className="text-[34px] sm:text-[44px] font-extrabold tracking-tight text-swiggy-navy leading-[1.1]">
              Short breaks. Food access{' '}
              <span className="text-swiggy-orange">verified before checkout.</span>
            </h1>
            <p className="text-[15.5px] sm:text-[16.5px] text-swiggy-text-body max-w-2xl leading-relaxed">
              Only promise a break window when P90 prep, route, staging, safety margin, capacity,
              and an approved handover path all clear the bell at once.
            </p>
          </div>

          {/* Appetizing local food showcase strip */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { src: '/images/paneer-wrap.jpg', name: 'Paneer Wrap', meta: '₹79 · 6m P90' },
              { src: '/images/masala-dosa.jpg', name: 'Mini Dosa Duo', meta: '₹65 · 5m P90' },
              { src: '/images/filter-coffee-bun.jpg', name: 'Coffee & Bun', meta: '₹49 · 4m P90' },
            ].map((food) => (
              <div
                key={food.name}
                className="group relative overflow-hidden rounded-card border border-swiggy-border bg-swiggy-white shadow-swiggy-card"
              >
                <img
                  src={food.src}
                  alt={food.name}
                  className="h-28 sm:h-36 w-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <div className="p-2.5 flex flex-col">
                  <span className="text-[12px] sm:text-[13px] font-bold text-swiggy-navy truncate">
                    {food.name}
                  </span>
                  <span className="text-[11px] font-semibold text-swiggy-orange tabular-nums">
                    {food.meta}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Live Interactive BreakClock Mini-Simulator */}
          <Card padding="md" className="border-swiggy-orange-soft bg-swiggy-white space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-extrabold text-swiggy-navy flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-swiggy-orange" />
                  Try BreakClock Live · Target Handover 11:15 AM
                </h2>
                <p className="text-[11.5px] text-swiggy-text-secondary">
                  Illustrative scenario (deterministic, zero LLM): 6m prep + 5m route + 2m staging + 2m safety = 15m required.
                </p>
              </div>
              <div className="inline-flex rounded-btn bg-swiggy-bg-grey p-1 border border-swiggy-border">
                {SIM_TIMES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setDemoClock(t)}
                    className={`rounded-[7px] px-2.5 py-1 text-[11.5px] font-bold tabular-nums transition-colors ${
                      demoClock === t
                        ? 'bg-swiggy-orange text-white shadow-sm'
                        : 'text-swiggy-text-secondary hover:text-swiggy-navy'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              {SIM_ITEMS.map((item) => {
                const res = evalLocalDemo(demoClock, item);
                return (
                  <div
                    key={item.name}
                    className={`flex items-center justify-between gap-3 rounded-btn border px-3 py-2 text-[12.5px] ${
                      res.status === 'FEASIBLE'
                        ? 'border-swiggy-green-border bg-swiggy-green-tint/70'
                        : res.status === 'THIN'
                        ? 'border-swiggy-yellow-border bg-swiggy-yellow-tint/70'
                        : 'border-swiggy-red-border bg-swiggy-red-tint/60'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {res.status === 'FEASIBLE' ? (
                        <CheckCircle2 className="h-4 w-4 text-swiggy-green shrink-0" />
                      ) : res.status === 'THIN' ? (
                        <AlertTriangle className="h-4 w-4 text-swiggy-yellow shrink-0" />
                      ) : (
                        <XCircle className="h-4 w-4 text-swiggy-red shrink-0" />
                      )}
                      <span className="font-bold text-swiggy-navy truncate">{item.name}</span>
                      <span className="hidden sm:inline text-swiggy-text-secondary tabular-nums">
                        ₹{item.price} · {res.total}m total
                      </span>
                    </div>
                    <span
                      className={`shrink-0 text-[11px] font-extrabold tabular-nums ${
                        res.status === 'FEASIBLE'
                          ? 'text-swiggy-green-dark'
                          : res.status === 'THIN'
                          ? 'text-swiggy-yellow-dark'
                          : 'text-swiggy-red-dark'
                      }`}
                    >
                      {res.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>

        {/* Right: Auth Card + 1-Click Demo Role Launchers */}
        <div id="auth-card" className="order-1 lg:order-2 lg:col-span-5 space-y-4">
          <Card padding="lg" className="space-y-5 shadow-swiggy-hover border-swiggy-border">
            <div className="flex rounded-btn bg-swiggy-bg-grey p-1" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'signin'}
                onClick={() => { setTab('signin'); setError(null); }}
                className={`flex-1 rounded-[7px] py-2.5 text-[13.5px] font-bold transition-colors ${
                  tab === 'signin'
                    ? 'bg-swiggy-white text-swiggy-orange shadow-swiggy-card'
                    : 'text-swiggy-text-secondary hover:text-swiggy-navy'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'signup'}
                onClick={() => { setTab('signup'); setUsePhoneOtp(false); setError(null); }}
                className={`flex-1 rounded-[7px] py-2.5 text-[13.5px] font-bold transition-colors ${
                  tab === 'signup'
                    ? 'bg-swiggy-white text-swiggy-orange shadow-swiggy-card'
                    : 'text-swiggy-text-secondary hover:text-swiggy-navy'
                }`}
              >
                Create Account
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-btn border border-swiggy-red-border bg-swiggy-red-tint px-3.5 py-2.5 text-[12.5px] font-semibold text-swiggy-red-dark"
              >
                {error}
              </div>
            )}

            {tab === 'signin' && !usePhoneOtp && (
              <form onSubmit={handleLogin} className="space-y-3.5">
                <Input
                  id="login-email"
                  label="Email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ananya@sece.ac.in"
                />
                <Input
                  id="login-password"
                  label="Password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="BreakBite@123"
                />
                <Button type="submit" fullWidth disabled={busy}>
                  {busy ? 'Signing in...' : 'Continue to BreakBite'}
                  <ArrowRight className="h-4 w-4" />
                </Button>
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => { setUsePhoneOtp(true); setError(null); }}
                    className="text-[12.5px] font-semibold text-swiggy-text-secondary hover:text-swiggy-orange underline underline-offset-4"
                  >
                    Use simulated phone OTP instead
                  </button>
                </div>
              </form>
            )}

            {tab === 'signin' && usePhoneOtp && (
              <form onSubmit={handleOtpSubmit} className="space-y-3.5">
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <Input
                      id="otp-phone"
                      label="Phone Number"
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+919876543210"
                    />
                  </div>
                  <Button type="button" variant="secondary" onClick={handleRequestOtp} disabled={busy}>
                    Send OTP
                  </Button>
                </div>
                {otpNotice && (
                  <div className="rounded-btn bg-swiggy-orange-tint border border-swiggy-orange-soft px-3 py-2 text-[11.5px] font-semibold text-swiggy-navy">
                    {otpNotice}
                  </div>
                )}
                <Input
                  id="otp-code"
                  label={`OTP ${otpRequested ? '(Simulated)' : ''}`}
                  type="text"
                  required
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  placeholder="123456"
                  className="font-mono tracking-widest"
                />
                <Button type="submit" fullWidth disabled={busy}>
                  {busy ? 'Verifying...' : 'Verify & Continue'}
                </Button>
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => { setUsePhoneOtp(false); setError(null); }}
                    className="text-[12.5px] font-semibold text-swiggy-text-secondary hover:text-swiggy-orange underline underline-offset-4"
                  >
                    Use email &amp; password instead
                  </button>
                </div>
              </form>
            )}

            {tab === 'signup' && (
              <form onSubmit={handleRegister} className="space-y-3.5">
                <Input
                  id="reg-email"
                  label="College Email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@sece.ac.in"
                />
                <Input
                  id="reg-password"
                  label="Password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 6 characters"
                />
                <Button type="submit" fullWidth disabled={busy}>
                  {busy ? 'Creating account...' : 'Create Student Account'}
                </Button>
              </form>
            )}

            {/* Quick-Launch Demo Roles */}
            <div className="pt-4 border-t border-swiggy-border space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-swiggy-text-secondary">
                <span>1-Click Prototype Demo Access</span>
                <span className="font-mono lowercase text-[10px] text-swiggy-text-muted">demo accounts</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {DEMO_ACCOUNTS.map((acct) => {
                  const Icon = acct.icon;
                  return (
                    <button
                      key={acct.email}
                      type="button"
                      disabled={busy}
                      onClick={() => quickDemoLogin(acct.email)}
                      className="flex items-center gap-2 rounded-btn border border-swiggy-border bg-swiggy-white hover:border-swiggy-orange hover:bg-swiggy-orange-tint/40 p-2.5 text-left transition-colors"
                    >
                      <span className={`flex h-8 w-8 items-center justify-center rounded-lg shrink-0 ${acct.color}`}>
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 leading-tight">
                        <span className="block text-[12px] font-bold text-swiggy-navy">{acct.label}</span>
                        <span className="block text-[10.5px] text-swiggy-text-secondary truncate">{acct.name}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </Card>
        </div>
      </section>

      {/* Four Guardrail Modules */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-[22px] font-extrabold text-swiggy-navy">Four Deterministic Guardrails</h2>
            <p className="text-[13.5px] text-swiggy-text-secondary">
              Every promise clears time, sample confidence, capacity, and fulfilment permission first.
            </p>
          </div>
          <Link to="/about" className="text-[13px] font-bold text-swiggy-orange hover:underline inline-flex items-center gap-1">
            Read research &amp; MCP audit <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { num: '01', title: 'Break-Pulse', icon: Timer, desc: 'Student-set break windows with optional Early Reserve & last-minute Quick-Pick. No forced pre-order.' },
            { num: '02', title: 'BreakClock', icon: Clock, desc: 'Deterministic P90 cutoff per item (no LLM). Thin-sample or missing telemetry items are withheld.' },
            { num: '03', title: 'Auto-Slot', icon: Lock, desc: 'min(Kitchen, Route, Pickup, Time, Safety) minus live holds. Zero overselling under parallel load.' },
            { num: '04', title: 'Wave Pickup', icon: ShieldCheck, desc: 'Mode B default until written campus approval unlocks Mode A. MCP timeouts become UNKNOWN.' },
          ].map((m) => {
            const Icon = m.icon;
            return (
              <Card key={m.title} padding="md" className="food-card-hover space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-btn bg-swiggy-orange-tint text-swiggy-orange">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="text-[11px] font-extrabold font-mono text-swiggy-text-muted">{m.num}</span>
                </div>
                <h3 className="text-[16px] font-extrabold text-swiggy-navy">{m.title}</h3>
                <p className="text-[12.5px] text-swiggy-text-secondary leading-relaxed">{m.desc}</p>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Directional Survey Evidence Strip */}
      <section className="rounded-card-lg bg-swiggy-navy text-white p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="inline-block rounded-full bg-swiggy-orange/20 text-swiggy-orange-soft text-[11px] font-bold px-2.5 py-0.5 mb-2">
              Directional Primary Research · n=55 · Dec 4–7, 2026
            </span>
            <h2 className="text-[20px] sm:text-[22px] font-extrabold text-white">
              38 Sri Eshwar College · 17 other colleges · 54/55 in years 2–3
            </h2>
          </div>
          <span className="text-[11.5px] text-white/70 max-w-xs">
            Self-reported directional sample — shapes what to test, <strong>not</strong> proof of paid demand or a completed pilot.
          </span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { stat: '90.9%', count: '50/55', label: 'Have breaks ≤ 20 min' },
            { stat: '89.1%', count: '49/55', label: 'Prefer spend ≤ ₹100/meal' },
            { stat: '70.9%', count: '39/55', label: 'Cite delay / class-timing risk' },
            { stat: '40.0%', count: '22/55', label: 'Pickup location top deterrent' },
          ].map((k) => (
            <div key={k.label} className="rounded-card bg-white/10 border border-white/10 p-4">
              <div className="text-[26px] font-extrabold tabular-nums text-swiggy-orange">{k.stat}</div>
              <div className="text-[12.5px] font-bold text-white mt-0.5">{k.label}</div>
              <div className="text-[11px] text-white/65 tabular-nums">{k.count} respondents</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
