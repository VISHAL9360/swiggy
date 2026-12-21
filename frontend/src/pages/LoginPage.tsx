import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChefHat,
  Eye,
  EyeOff,
  GraduationCap,
  Info,
  Mail,
  Phone,
  QrCode,
  ShieldCheck,
} from 'lucide-react';
import { apiFetch, API_BASE } from '../lib/api';
import { defaultRouteForRole, useAuth } from '../lib/auth';
import { UserRole } from '../types';
import { Button, Card, Input, useToast } from '../components/ui';

export type PortalSlug = 'student' | 'partner' | 'gatestaff' | 'admin';

interface PortalConfig {
  slug: PortalSlug;
  role: UserRole;
  label: string;
  title: string;
  subtitle: string;
  domain: string;
  exampleEmail: string;
  allowSignup: boolean;
  allowPhoneOtp: boolean;
  panelBg: string;
  badgeStyle: string;
  icon: React.ComponentType<{ className?: string }>;
  highlights: string[];
}

const PORTAL_CONFIGS: Record<PortalSlug, PortalConfig> = {
  student: {
    slug: 'student',
    role: 'STUDENT',
    label: 'Student',
    title: 'Student Login',
    subtitle: 'Login with your Gmail account or create a new student account.',
    domain: '@gmail.com',
    exampleEmail: 'vishal@gmail.com',
    allowSignup: true,
    allowPhoneOtp: true,
    panelBg: 'bg-gradient-to-br from-[#FC8019] to-[#E5600B] text-white',
    badgeStyle: 'bg-white/20 text-white border-white/30',
    icon: GraduationCap,
    highlights: [
      'Filter meals that finish before your class bell',
      'Clear prices under ₹100 with zero hidden fees',
      'Instant QR & 6-digit PIN pickup tracking',
    ],
  },
  partner: {
    slug: 'partner',
    role: 'RESTAURANT',
    label: 'Partner',
    title: 'Partner Login',
    subtitle: 'Kitchen console access for registered restaurant partners.',
    domain: '@partner.co',
    exampleEmail: 'vishal@partner.co',
    allowSignup: false,
    allowPhoneOtp: false,
    panelBg: 'bg-gradient-to-br from-[#92400E] to-[#451A03] text-white',
    badgeStyle: 'bg-white/15 text-amber-100 border-white/25',
    icon: ChefHat,
    highlights: [
      'Confirm incoming campus break wave batches',
      'Adjust slot capacity limits in real time',
      'Update menu items and preparation timings',
    ],
  },
  gatestaff: {
    slug: 'gatestaff',
    role: 'GATE_STAFF',
    label: 'Gate Staff',
    title: 'Gate Staff Login',
    subtitle: 'Handover scanner access for approved campus pickup points.',
    domain: '@gatestaff.co',
    exampleEmail: 'vishal@gatestaff.co',
    allowSignup: false,
    allowPhoneOtp: false,
    panelBg: 'bg-gradient-to-br from-[#065F46] to-[#022C22] text-white',
    badgeStyle: 'bg-white/15 text-emerald-100 border-white/25',
    icon: QrCode,
    highlights: [
      'Scan student QR codes in one tap',
      'Verify 6-digit pickup PINs securely',
      'Track staged orders awaiting collection',
    ],
  },
  admin: {
    slug: 'admin',
    role: 'ADMIN',
    label: 'Admin',
    title: 'Admin Login',
    subtitle: 'Operations dashboard access for authorized BreakBite admins.',
    domain: '@admin.co',
    exampleEmail: 'vishal@admin.co',
    allowSignup: false,
    allowPhoneOtp: false,
    panelBg: 'bg-gradient-to-br from-[#282C3F] to-[#11131C] text-white',
    badgeStyle: 'bg-white/15 text-slate-100 border-white/25',
    icon: BarChart3,
    highlights: [
      'Monitor on-time delivery rates & capacity',
      'Review unit economics and wave volume',
      'Control campus pickup availability levels',
    ],
  },
};

const PORTAL_LIST: PortalConfig[] = [
  PORTAL_CONFIGS.student,
  PORTAL_CONFIGS.partner,
  PORTAL_CONFIGS.gatestaff,
  PORTAL_CONFIGS.admin,
];

function deriveName(email: string): string {
  const local = (email.split('@')[0] || '')
    .replace(/[._-]+/g, ' ')
    .replace(/\d+/g, ' ')
    .trim();
  if (local.length >= 2) {
    return local
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(' ')
      .slice(0, 120);
  }
  return 'Campus Student';
}

export function LoginPage({ portal }: { portal: PortalSlug }) {
  const cfg = PORTAL_CONFIGS[portal];
  const Icon = cfg.icon;
  const { user, login, register, verifyOtpLogin } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab = cfg.allowSignup && searchParams.get('tab') === 'signup' ? 'signup' : 'login';
  const [tab, setTab] = useState<'login' | 'signup'>(initialTab);
  const [method, setMethod] = useState<'email' | 'phone'>('email');

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [phone, setPhone] = useState('+91');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpStatus, setOtpStatus] = useState<{ checked: boolean; configured: boolean; provider: string }>({
    checked: false,
    configured: false,
    provider: 'none',
  });

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user) {
      navigate(defaultRouteForRole(user.role), { replace: true });
    }
  }, [user, navigate]);

  // Reset form state smoothly when switching portals
  useEffect(() => {
    const requestedSignup = cfg.allowSignup && searchParams.get('tab') === 'signup';
    setTab(requestedSignup ? 'signup' : 'login');
    setMethod('email');
    setError(null);
    setOtpSent(false);
    setOtp('');
    setPassword('');
    setEmail('');
  }, [portal, cfg.allowSignup, searchParams]);

  // Warm backend silently on mount
  useEffect(() => {
    fetch(`${API_BASE}/health`, { method: 'GET', mode: 'cors' }).catch(() => {});
  }, []);

  // Check whether live SMS OTP gateway is configured when student opens Phone OTP
  useEffect(() => {
    if (!cfg.allowPhoneOtp || method !== 'phone' || otpStatus.checked) return;
    apiFetch<{ configured: boolean; provider: string }>('/api/v1/auth/otp/status')
      .then((res) => setOtpStatus({ checked: true, configured: res.configured, provider: res.provider }))
      .catch(() => setOtpStatus({ checked: true, configured: false, provider: 'none' }));
  }, [cfg.allowPhoneOtp, method, otpStatus.checked]);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const t = window.setTimeout(() => setOtpCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [otpCooldown]);

  const emailTrimmed = email.trim().toLowerCase();
  const domainValid = useMemo(() => {
    if (!emailTrimmed) return null;
    return emailTrimmed.endsWith(cfg.domain) && emailTrimmed.length > cfg.domain.length;
  }, [emailTrimmed, cfg.domain]);

  const switchTab = (next: 'login' | 'signup') => {
    setTab(next);
    setMethod('email');
    setError(null);
    if (cfg.allowSignup) {
      setSearchParams(next === 'signup' ? { tab: 'signup' } : {}, { replace: true });
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!domainValid) {
      setError(`${cfg.label} accounts must use a ${cfg.domain} email (example: ${cfg.exampleEmail}).`);
      return;
    }
    setBusy(true);
    try {
      const loggedIn = await login(emailTrimmed, password, cfg.role);
      showToast({ title: `Welcome back, ${loggedIn.full_name}`, tone: 'success' });
      navigate(defaultRouteForRole(loggedIn.role));
    } catch (err: any) {
      setError(err?.message || 'Login failed. Please check your email and password.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!domainValid) {
      setError(`Students must register using a @gmail.com email (example: ${cfg.exampleEmail}).`);
      return;
    }
    setBusy(true);
    try {
      const created = await register({
        email: emailTrimmed,
        password,
        full_name: fullName.trim() || deriveName(emailTrimmed),
        phone: phone.trim().length >= 10 ? phone.trim() : undefined,
        role: 'STUDENT',
      });
      showToast({ title: `Account created. Welcome, ${created.full_name}!`, tone: 'success' });
      navigate(defaultRouteForRole(created.role));
    } catch (err: any) {
      setError(err?.message || 'Could not create account.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendOtp = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ resend_after_seconds?: number; message?: string }>('/api/v1/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({ phone: phone.trim() }),
      });
      setOtpSent(true);
      setOtpCooldown(res.resend_after_seconds || 30);
      showToast({ title: res.message || 'Verification code sent via SMS.', tone: 'success' });
    } catch (err: any) {
      setError(err?.message || 'Could not send OTP.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const loggedIn = await verifyOtpLogin(phone.trim(), otp.trim());
      showToast({ title: `Welcome, ${loggedIn.full_name}`, tone: 'success' });
      navigate(defaultRouteForRole(loggedIn.role));
    } catch (err: any) {
      setError(err?.message || 'Invalid or expired OTP.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto w-full space-y-5 pb-8">
      {/* Top Bar: Back + Role Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-[13px] font-bold text-swiggy-text-secondary hover:text-swiggy-orange"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Home
        </Link>

        <nav aria-label="Role login portals" className="inline-flex flex-wrap gap-1 rounded-btn bg-swiggy-white border border-swiggy-border p-1 shadow-swiggy-card">
          {PORTAL_LIST.map((p) => {
            const active = p.slug === portal;
            return (
              <Link
                key={p.slug}
                to={`/login/${p.slug}`}
                className={`rounded-[7px] px-3 py-1.5 text-[12.5px] font-bold transition-colors ${
                  active
                    ? 'bg-swiggy-orange text-white'
                    : 'text-swiggy-text-body hover:bg-swiggy-bg-grey hover:text-swiggy-navy'
                }`}
              >
                {p.label}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Main Split Card */}
      <div className="grid gap-0 lg:grid-cols-12 overflow-hidden rounded-card-lg border border-swiggy-border bg-swiggy-white shadow-swiggy-hover">
        {/* Left Role Brand Panel */}
        <div className={`lg:col-span-5 p-7 sm:p-9 flex flex-col justify-between gap-8 ${cfg.panelBg}`}>
          <div className="space-y-5">
            <div className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[12px] font-bold ${cfg.badgeStyle}`}>
              <Icon className="h-4 w-4" />
              {cfg.label} Portal
            </div>

            <div className="space-y-2.5">
              <h1 className="text-[28px] sm:text-[32px] font-extrabold text-white leading-tight">
                {cfg.title}
              </h1>
              <p className="text-[14px] text-white/85 leading-relaxed">
                {cfg.subtitle}
              </p>
            </div>

            <div className="rounded-btn bg-black/15 border border-white/15 px-3.5 py-2.5 text-[12.5px] text-white/95">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-white/70">
                Required Email Domain
              </div>
              <div className="font-mono font-bold mt-0.5">{cfg.domain} (e.g., {cfg.exampleEmail})</div>
            </div>

            <ul className="space-y-2.5 text-[13px] text-white/90">
              {cfg.highlights.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-white" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex items-center gap-2 text-[12px] text-white/75 pt-4 border-t border-white/15">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            Protected role-based access
          </div>
        </div>

        {/* Right Auth Form */}
        <div className="lg:col-span-7 p-6 sm:p-9 flex flex-col justify-center">
          <div className="w-full max-w-md mx-auto space-y-5">
            {cfg.allowSignup ? (
              <div className="flex rounded-btn bg-swiggy-bg-grey p-1 border border-swiggy-border" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'login'}
                  onClick={() => switchTab('login')}
                  className={`flex-1 rounded-[7px] py-2.5 text-[13.5px] font-bold ${
                    tab === 'login'
                      ? 'bg-swiggy-white text-swiggy-orange shadow-swiggy-card'
                      : 'text-swiggy-text-secondary hover:text-swiggy-navy'
                  }`}
                >
                  Login
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'signup'}
                  onClick={() => switchTab('signup')}
                  className={`flex-1 rounded-[7px] py-2.5 text-[13.5px] font-bold ${
                    tab === 'signup'
                      ? 'bg-swiggy-white text-swiggy-orange shadow-swiggy-card'
                      : 'text-swiggy-text-secondary hover:text-swiggy-navy'
                  }`}
                >
                  Create Account
                </button>
              </div>
            ) : (
              <div className="space-y-1">
                <h2 className="text-[22px] font-extrabold text-swiggy-navy">Login to {cfg.label}</h2>
                <p className="text-[13px] text-swiggy-text-secondary">
                  Use your authorized <strong className="font-mono">{cfg.domain}</strong> credentials.
                </p>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-btn border border-swiggy-red-border bg-swiggy-red-tint px-3.5 py-2.5 text-[12.5px] font-semibold text-swiggy-red-dark"
              >
                {error}
              </div>
            )}

            {/* Login with Email */}
            {tab === 'login' && method === 'email' && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="space-y-1.5">
                  <Input
                    id="login-email"
                    label={`${cfg.label} Email`}
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => { setEmail(e.target.value); setError(null); }}
                    placeholder={cfg.exampleEmail}
                  />
                  {domainValid === true && (
                    <p className="text-[11.5px] font-semibold text-swiggy-green-dark flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Valid {cfg.domain} email
                    </p>
                  )}
                  {domainValid === false && (
                    <p className="text-[11.5px] font-semibold text-swiggy-red-dark">
                      Must end with <span className="font-mono">{cfg.domain}</span> (e.g., {cfg.exampleEmail})
                    </p>
                  )}
                </div>

                <div className="relative">
                  <Input
                    id="login-password"
                    label="Password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-[34px] text-swiggy-text-muted hover:text-swiggy-navy"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                <Button type="submit" fullWidth className="h-12 text-[15px]" disabled={busy}>
                  {busy ? 'Logging in...' : 'Login'}
                  <ArrowRight className="h-4 w-4" />
                </Button>

                {cfg.allowPhoneOtp && (
                  <div className="pt-1 text-center">
                    <button
                      type="button"
                      onClick={() => { setMethod('phone'); setError(null); }}
                      className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-swiggy-text-secondary hover:text-swiggy-orange underline underline-offset-4"
                    >
                      <Phone className="h-3.5 w-3.5" />
                      Login with Phone OTP
                    </button>
                  </div>
                )}
              </form>
            )}

            {/* Real SMS OTP Login (Student only) */}
            {tab === 'login' && method === 'phone' && cfg.allowPhoneOtp && (
              <div className="space-y-4">
                {otpStatus.checked && !otpStatus.configured && (
                  <Card tone="tint" padding="sm" className="border-swiggy-orange-soft text-[12.5px] space-y-1.5">
                    <div className="font-bold text-swiggy-navy flex items-center gap-1.5">
                      <Info className="h-4 w-4 text-swiggy-orange shrink-0" />
                      SMS gateway not connected yet
                    </div>
                    <p className="text-swiggy-text-body leading-relaxed">
                      Real phone OTP requires an SMS provider (<strong>Supabase Phone Auth</strong>,{' '}
                      <strong>MSG91</strong>, <strong>Firebase</strong>, or <strong>Twilio Verify</strong>)
                      connected to this server. Please login with your <span className="font-mono">@gmail.com</span> email for now.
                    </p>
                  </Card>
                )}

                <form onSubmit={handleVerifyOtp} className="space-y-3.5">
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <Input
                        id="otp-phone"
                        label="Mobile Number"
                        type="tel"
                        autoComplete="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+919876543210"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busy || otpCooldown > 0 || (otpStatus.checked && !otpStatus.configured)}
                      onClick={handleSendOtp}
                    >
                      {otpCooldown > 0 ? `Resend (${otpCooldown}s)` : 'Send OTP'}
                    </Button>
                  </div>

                  {otpSent && (
                    <>
                      <Input
                        id="otp-code"
                        label="6-Digit SMS Code"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={otp}
                        onChange={(e) => setOtp(e.target.value)}
                        placeholder="Enter SMS code"
                        className="font-mono tracking-[0.25em]"
                      />
                      <Button type="submit" fullWidth className="h-12 text-[15px]" disabled={busy}>
                        {busy ? 'Verifying...' : 'Verify & Login'}
                      </Button>
                    </>
                  )}
                </form>

                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => { setMethod('email'); setError(null); }}
                    className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-swiggy-text-secondary hover:text-swiggy-orange underline underline-offset-4"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    Use email &amp; password instead
                  </button>
                </div>
              </div>
            )}

            {/* Create Account (Student only, @gmail.com) */}
            {tab === 'signup' && cfg.allowSignup && (
              <form onSubmit={handleCreateAccount} className="space-y-3.5">
                <Input
                  id="reg-name"
                  label="Full Name"
                  type="text"
                  autoComplete="name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Vishal"
                />
                <div className="space-y-1">
                  <Input
                    id="reg-email"
                    label="Gmail Address"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => { setEmail(e.target.value); setError(null); }}
                    placeholder="vishal@gmail.com"
                  />
                  {domainValid === false && (
                    <p className="text-[11.5px] font-semibold text-swiggy-red-dark">
                      Students must use a <span className="font-mono">@gmail.com</span> email address.
                    </p>
                  )}
                </div>
                <Input
                  id="reg-phone"
                  label="Phone Number (Optional)"
                  type="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+919876543210"
                />
                <div className="relative">
                  <Input
                    id="reg-password"
                    label="Password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-[34px] text-swiggy-text-muted hover:text-swiggy-navy"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <Button type="submit" fullWidth className="h-12 text-[15px]" disabled={busy}>
                  {busy ? 'Creating account...' : 'Create Account'}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>
            )}

            {!cfg.allowSignup && (
              <p className="text-[12px] text-swiggy-text-secondary border-t border-swiggy-border pt-4">
                {cfg.label} accounts are created by BreakBite campus operations. Looking for student ordering?{' '}
                <Link to="/login/student" className="font-bold text-swiggy-orange hover:underline">
                  Student Login
                </Link>
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
export default LoginPage;
