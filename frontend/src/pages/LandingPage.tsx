import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChefHat,
  Clock,
  GraduationCap,
  QrCode,
  ShieldCheck,
  Timer,
  XCircle,
} from 'lucide-react';
import { API_BASE } from '../lib/api';
import { defaultRouteForRole, useAuth } from '../lib/auth';
import { Button, Card } from '../components/ui';

const CLOCK_OPTIONS = ['10:50', '10:58', '11:00', '11:02'] as const;

const PREVIEW_ITEMS = [
  { name: 'Crispy Veg Paneer Wrap', price: 79, prep: 6, route: 5, staging: 2, margin: 2, ready: true },
  { name: 'Slow-Dum Paneer Biryani', price: 99, prep: 19, route: 5, staging: 2, margin: 2, ready: true },
  { name: 'Loaded Masala Fries Cup', price: 59, prep: 7, route: 5, staging: 2, margin: 2, ready: false },
];

function checkWindow(nowHHMM: string, item: (typeof PREVIEW_ITEMS)[number]) {
  const total = item.prep + item.route + item.staging + item.margin;
  if (!item.ready) return { status: 'PENDING' as const, label: 'Timing pending', total };
  const [nh, nm] = nowHHMM.split(':').map(Number);
  const nowMin = nh * 60 + nm;
  const cutoffMin = 11 * 60 + 15 - total;
  const ch = String(Math.floor(cutoffMin / 60)).padStart(2, '0');
  const cm = String(cutoffMin % 60).padStart(2, '0');
  return {
    status: nowMin <= cutoffMin ? ('FIT' as const) : ('LATE' as const),
    label: nowMin <= cutoffMin ? `Order by ${ch}:${cm}` : `Missed ${ch}:${cm}`,
    total,
  };
}

const PORTALS = [
  {
    to: '/login/student',
    title: 'Student',
    domain: '@gmail.com',
    desc: 'Order meals that fit your class break window and track pickup live.',
    icon: GraduationCap,
    accent: 'bg-swiggy-orange-tint text-swiggy-orange border-swiggy-orange-soft',
    cta: 'Login / Create Account',
  },
  {
    to: '/login/partner',
    title: 'Partner',
    domain: 'Partner Email',
    desc: 'Accept break orders, manage menu items, and update slot capacity.',
    icon: ChefHat,
    accent: 'bg-amber-50 text-amber-700 border-amber-200',
    cta: 'Login / Create Account',
  },
  {
    to: '/login/gatestaff',
    title: 'Gate Staff',
    domain: 'Staff Email',
    desc: 'Scan QR codes or enter pickup PINs for quick student handovers.',
    icon: QrCode,
    accent: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    cta: 'Login / Create Account',
  },
  {
    to: '/login/admin',
    title: 'Admin',
    domain: 'Admin Email',
    desc: 'Monitor on-time delivery rates, slot usage, and campus availability.',
    icon: BarChart3,
    accent: 'bg-slate-100 text-swiggy-navy border-slate-200',
    cta: 'Login / Create Account',
  },
];

const HERO_FOODS = [
  { webp: '/images/paneer-wrap.webp', jpg: '/images/paneer-wrap.jpg', name: 'Paneer Wrap', meta: '₹79 · 6m prep' },
  { webp: '/images/masala-dosa.webp', jpg: '/images/masala-dosa.jpg', name: 'Mini Dosa Duo', meta: '₹65 · 5m prep' },
  { webp: '/images/filter-coffee-bun.webp', jpg: '/images/filter-coffee-bun.jpg', name: 'Coffee & Bun', meta: '₹49 · 4m prep' },
];

const prefetchLogin = () => {
  void import('./LoginPage');
};

export function LandingPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [clock, setClock] = useState<(typeof CLOCK_OPTIONS)[number]>('10:58');

  useEffect(() => {
    if (user) {
      navigate(defaultRouteForRole(user.role), { replace: true });
    }
  }, [user, navigate]);

  // Wake backend silently in background so login responds immediately
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    fetch(`${API_BASE}/health`, { method: 'GET', signal: controller.signal, mode: 'cors' }).catch(() => {});
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, []);

  return (
    <div className="space-y-12 pb-10">
      {/* Hero */}
      <section className="grid gap-8 lg:grid-cols-12 items-center pt-2">
        <div className="lg:col-span-6 space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full bg-swiggy-orange-tint border border-swiggy-orange-soft px-3.5 py-1.5 text-[12px] font-bold text-swiggy-orange">
            <Timer className="h-3.5 w-3.5" />
            Smart break-time campus food delivery
          </div>

          <div className="space-y-3">
            <h1 className="text-[36px] sm:text-[48px] font-extrabold tracking-tight text-swiggy-navy leading-[1.08]">
              Short breaks. Food{' '}
              <span className="text-swiggy-orange">ready before class.</span>
            </h1>
            <p className="text-[16px] text-swiggy-text-body max-w-xl leading-relaxed">
              Choose your break window and only see dishes that can be cooked, delivered, and
              handed over before the bell rings.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link to="/login" onMouseEnter={prefetchLogin} onFocus={prefetchLogin}>
              <Button className="min-w-[148px] h-12 px-6 text-[15px]">
                Login
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link to="/login/student?tab=signup" onMouseEnter={prefetchLogin} onFocus={prefetchLogin}>
              <Button variant="secondary" className="min-w-[168px] h-12 px-6 text-[15px]">
                Create Account
              </Button>
            </Link>
          </div>

          <div className="flex flex-wrap gap-x-6 gap-y-2 pt-1 text-[13px] font-semibold text-swiggy-text-secondary">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-swiggy-green" />
              Meals under ₹100
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-swiggy-orange" />
              Exact cutoff times
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-swiggy-green" />
              Fast QR &amp; PIN pickup
            </span>
          </div>
        </div>

        <div className="lg:col-span-6 space-y-4">
          {/* Lightweight WebP food showcase */}
          <div className="grid grid-cols-3 gap-3">
            {HERO_FOODS.map((food) => (
              <div
                key={food.name}
                className="overflow-hidden rounded-card border border-swiggy-border bg-swiggy-white shadow-swiggy-card"
              >
                <picture>
                  <source srcSet={food.webp} type="image/webp" />
                  <img
                    src={food.jpg}
                    alt={food.name}
                    width={320}
                    height={224}
                    decoding="async"
                    fetchPriority="high"
                    className="h-28 sm:h-36 w-full object-cover"
                  />
                </picture>
                <div className="p-2.5">
                  <div className="text-[12px] sm:text-[13px] font-bold text-swiggy-navy truncate">
                    {food.name}
                  </div>
                  <div className="text-[11px] font-semibold text-swiggy-orange tabular-nums">
                    {food.meta}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Instant Zero-API BreakClock Preview */}
          <Card padding="md" className="border-swiggy-orange-soft bg-swiggy-white space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[14.5px] font-extrabold text-swiggy-navy flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-swiggy-orange" />
                  BreakClock Check · 11:15 AM Break
                </h2>
                <p className="text-[11.5px] text-swiggy-text-secondary">
                  Tap a time to preview what arrives before class starts.
                </p>
              </div>
              <div className="inline-flex rounded-btn bg-swiggy-bg-grey p-1 border border-swiggy-border">
                {CLOCK_OPTIONS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setClock(t)}
                    className={`rounded-[7px] px-2.5 py-1 text-[11.5px] font-bold tabular-nums ${
                      clock === t
                        ? 'bg-swiggy-orange text-white shadow-sm'
                        : 'text-swiggy-text-secondary hover:text-swiggy-navy'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              {PREVIEW_ITEMS.map((item) => {
                const res = checkWindow(clock, item);
                return (
                  <div
                    key={item.name}
                    className={`flex items-center justify-between gap-3 rounded-btn border px-3 py-2 text-[12.5px] ${
                      res.status === 'FIT'
                        ? 'border-swiggy-green-border bg-swiggy-green-tint/70'
                        : res.status === 'PENDING'
                        ? 'border-swiggy-yellow-border bg-swiggy-yellow-tint/70'
                        : 'border-swiggy-red-border bg-swiggy-red-tint/60'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {res.status === 'FIT' ? (
                        <CheckCircle2 className="h-4 w-4 text-swiggy-green shrink-0" />
                      ) : res.status === 'PENDING' ? (
                        <AlertTriangle className="h-4 w-4 text-swiggy-yellow shrink-0" />
                      ) : (
                        <XCircle className="h-4 w-4 text-swiggy-red shrink-0" />
                      )}
                      <span className="font-bold text-swiggy-navy truncate">{item.name}</span>
                      <span className="hidden sm:inline text-swiggy-text-secondary tabular-nums">
                        ₹{item.price} · {res.total}m
                      </span>
                    </div>
                    <span
                      className={`shrink-0 text-[11px] font-extrabold tabular-nums ${
                        res.status === 'FIT'
                          ? 'text-swiggy-green-dark'
                          : res.status === 'PENDING'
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
      </section>

      {/* Dedicated Role Login Portals */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-[22px] sm:text-[25px] font-extrabold text-swiggy-navy">
              Dedicated Login Portals
            </h2>
            <p className="text-[13.5px] text-swiggy-text-secondary">
              Select your role to open its login page.
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PORTALS.map((portal) => {
            const Icon = portal.icon;
            return (
              <Link
                key={portal.to}
                to={portal.to}
                onMouseEnter={prefetchLogin}
                onFocus={prefetchLogin}
                className="group block rounded-card border border-swiggy-border bg-swiggy-white p-5 shadow-swiggy-card hover:border-swiggy-orange hover:shadow-swiggy-hover transition-all"
              >
                <div className="flex items-center justify-between mb-3.5">
                  <span className={`inline-flex h-11 w-11 items-center justify-center rounded-btn border ${portal.accent}`}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-swiggy-bg-grey text-swiggy-text-secondary border border-swiggy-border">
                    {portal.domain}
                  </span>
                </div>
                <h3 className="text-[17px] font-extrabold text-swiggy-navy">{portal.title}</h3>
                <p className="text-[12.5px] text-swiggy-text-secondary mt-1 min-h-[38px]">
                  {portal.desc}
                </p>
                <div className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-bold text-swiggy-orange group-hover:translate-x-0.5 transition-transform">
                  {portal.cta}
                  <ArrowRight className="h-3.5 w-3.5" />
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
export default LandingPage;
