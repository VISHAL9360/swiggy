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
  emailHint: string;
  exampleEmail: string;
  strictGmailOnSignup: boolean;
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
    title: 'Student Portal',
    subtitle: 'Login or create a student account to order break-time meals.',
    emailHint: '@gmail.com (case-insensitive)',
    exampleEmail: 'vishal@gmail.com',
    strictGmailOnSignup: true,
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
    title: 'Partner Portal',
    subtitle: 'Login or create a partner kitchen account to manage break orders.',
    emailHint: 'Any partner email (case-insensitive)',
    exampleEmail: 'vishal@partner.co',
    strictGmailOnSignup: false,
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
    title: 'Gate Staff Portal',
    subtitle: 'Login or create a gate staff account for campus pickup verification.',
    emailHint: 'Any staff email (case-insensitive)',
    exampleEmail: 'vishal@gatestaff',
    strictGmailOnSignup: false,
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
    title: 'Admin Portal',
    subtitle: 'Login or create an admin account for operations and analytics.',
    emailHint: 'Any admin email (case-insensitive)',
    exampleEmail: 'vishal@admin.co',
    strictGmailOnSignup: false,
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

function isLiberalEmailValid(raw: string): boolean {
  const s = raw.trim().toLowerCase();
  if (!s || s.includes(' ')) return false;
  const parts = s.split('@');
  return parts.length === 2 && parts[0].length > 0 && parts[1].length > 0;
}

function normalizeE164Phone(raw: string): string {
  const cleaned = raw.replace(/[^\d+]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) return cleaned;
  if (/^\d{10}$/.test(cleaned)) return `+91${cleaned}`;
  if (/^91\d{10}$/.test(cleaned)) return `+${cleaned}`;
  return `+${cleaned}`;
}

function deriveName(email: string, fallback: string): string {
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
  return fallback;
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.27v3.1A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.27a12 12 0 0 0 0 10.8l4.01-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.6l4.01 3.1C6.23 6.86 8.88 4.75 12 4.75z"
      />
    </svg>
  );
}

export function LoginPage({ portal }: { portal: PortalSlug }) {
  const cfg = PORTAL_CONFIGS[portal];
  const Icon = cfg.icon;
  const { user, login, register, verifyOtpLogin, exchangeSupabaseToken } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab = searchParams.get('tab') === 'signup' ? 'signup' : 'login';
  const [tab, setTab] = useState<'login' | 'signup'>(initialTab);
  const [method, setMethod] = useState<'email' | 'phone'>('email');

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [phone, setPhone] = useState('+91');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpChannel, setOtpChannel] = useState<'backend' | 'supabase'>('supabase');
  const [otpCooldown, setOtpCooldown] = useState(0);

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  useEffect(() => {
    if (user) {
      navigate(defaultRouteForRole(user.role), { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    const requestedSignup = searchParams.get('tab') === 'signup';
    setTab(requestedSignup ? 'signup' : 'login');
    setMethod('email');
    setError(null);
    setOtpSent(false);
    setOtp('');
    setPassword('');
    setEmail('');
  }, [portal, searchParams]);

  useEffect(() => {
    fetch(`${API_BASE}/health`, { method: 'GET', mode: 'cors' }).catch(() => {});
  }, []);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const t = window.setTimeout(() => setOtpCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [otpCooldown]);

  const emailNormalized = email.trim().toLowerCase();
  const basicEmailValid = useMemo(() => {
    if (!emailNormalized) return null;
    return isLiberalEmailValid(emailNormalized);
  }, [emailNormalized]);

  const studentSignupDomainOk = useMemo(() => {
    if (!cfg.strictGmailOnSignup || tab !== 'signup' || !emailNormalized) return true;
    return emailNormalized.endsWith('@gmail.com') && emailNormalized.length > '@gmail.com'.length;
  }, [cfg.strictGmailOnSignup, tab, emailNormalized]);

  const switchTab = (next: 'login' | 'signup') => {
    setTab(next);
    setMethod('email');
    setError(null);
    setSearchParams(next === 'signup' ? { tab: 'signup' } : {}, { replace: true });
  };

  const handleGoogleContinue = async () => {
    setError(null);
    setGoogleBusy(true);
    try {
      const { getSupabaseAuthClient, isSupabaseAuthConfigured } = await import('../lib/supabaseAuth');
      const client = getSupabaseAuthClient();
      if (!client || !isSupabaseAuthConfigured) {
        throw new Error('Google login is not configured yet (Supabase URL/key missing).');
      }
      sessionStorage.setItem('bb_oauth_role', cfg.role);
      const { error: oauthErr } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback?role=${encodeURIComponent(cfg.role)}`,
          queryParams: { prompt: 'select_account' },
        },
      });
      if (oauthErr) throw oauthErr;
    } catch (err: any) {
      setGoogleBusy(false);
      const msg = String(err?.message || 'Could not start Google login.');
      if (msg.toLowerCase().includes('provider is not enabled') || msg.toLowerCase().includes('unsupported provider')) {
        setError(
          'Google provider is not enabled yet in Supabase. Turn ON Google under Supabase Dashboard → Authentication → Providers → Google.',
        );
      } else {
        setError(msg);
      }
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isLiberalEmailValid(emailNormalized)) {
      setError(`Please enter a valid email address (e.g., ${cfg.exampleEmail}).`);
      return;
    }
    setBusy(true);
    try {
      const loggedIn = await login(emailNormalized, password, cfg.role);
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
    if (!isLiberalEmailValid(emailNormalized)) {
      setError(`Please enter a valid email address (e.g., ${cfg.exampleEmail}).`);
      return;
    }
    if (cfg.strictGmailOnSignup && !emailNormalized.endsWith('@gmail.com')) {
      setError('Student accounts must use a @gmail.com email address (case-insensitive).');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setBusy(true);
    try {
      const created = await register({
        email: emailNormalized,
        password,
        full_name: fullName.trim() || deriveName(emailNormalized, `${cfg.label} User`),
        phone: normalizeE164Phone(phone).length >= 12 ? normalizeE164Phone(phone) : undefined,
        role: cfg.role,
      });
      showToast({ title: `${cfg.label} account created! Welcome, ${created.full_name}.`, tone: 'success' });
      navigate(defaultRouteForRole(created.role));
    } catch (err: any) {
      setError(err?.message || 'Could not create account.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendOtp = async () => {
    setError(null);
    const e164 = normalizeE164Phone(phone);
    if (!/^\+\d{10,15}$/.test(e164)) {
      setError('Enter a valid mobile number (e.g., 9876543210 or +919876543210).');
      return;
    }
    setPhone(e164);
    setBusy(true);
    try {
      // 1. Prefer backend Twilio/MSG91 provider if configured on Render
      let useBackend = false;
      try {
        const st = await apiFetch<{ configured: boolean; resend_cooldown_seconds?: number }>('/api/v1/auth/otp/status');
        if (st.configured) {
          useBackend = true;
          const res = await apiFetch<{ resend_after_seconds?: number; message?: string }>('/api/v1/auth/otp/request', {
            method: 'POST',
            body: JSON.stringify({ phone: e164 }),
          });
          setOtpChannel('backend');
          setOtpSent(true);
          setOtpCooldown(res.resend_after_seconds || 30);
          showToast({ title: res.message || 'SMS OTP sent to your phone.', tone: 'success' });
          return;
        }
      } catch {
        // Fall through cleanly to Supabase Auth Phone OTP
      }

      if (!useBackend) {
        const { getSupabaseAuthClient, isSupabaseAuthConfigured } = await import('../lib/supabaseAuth');
        const client = getSupabaseAuthClient();
        if (!client || !isSupabaseAuthConfigured) {
          throw new Error('SMS OTP is not configured yet. Connect Twilio/MSG91 on Render or enable Phone Auth in Supabase.');
        }
        const { error: sbErr } = await client.auth.signInWithOtp({ phone: e164 });
        if (sbErr) throw sbErr;
        setOtpChannel('supabase');
        setOtpSent(true);
        setOtpCooldown(30);
        showToast({ title: `SMS code sent to ${e164}`, tone: 'success' });
      }
    } catch (err: any) {
      const msg = String(err?.message || 'Could not send SMS OTP.');
      if (
        msg.toLowerCase().includes('phone provider') ||
        msg.toLowerCase().includes('unsupported phone') ||
        msg.toLowerCase().includes('phone logins are disabled')
      ) {
        setError(
          'SMS OTP is not enabled yet in Supabase. Enable Phone under Supabase Dashboard → Authentication → Providers → Phone and connect Twilio/MessageBird (or set OTP_PROVIDER=twilio / msg91 on Render).',
        );
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const e164 = normalizeE164Phone(phone);
    const code = otp.trim();
    if (code.length < 4) {
      setError('Enter the 6-digit SMS code sent to your phone.');
      return;
    }
    setBusy(true);
    try {
      if (otpChannel === 'backend') {
        const loggedIn = await verifyOtpLogin(e164, code);
        showToast({ title: `Welcome, ${loggedIn.full_name}`, tone: 'success' });
        navigate(defaultRouteForRole(loggedIn.role));
      } else {
        const { getSupabaseAuthClient } = await import('../lib/supabaseAuth');
        const client = getSupabaseAuthClient();
        if (!client) throw new Error('Supabase Auth client unavailable.');
        const { data, error: vErr } = await client.auth.verifyOtp({
          phone: e164,
          token: code,
          type: 'sms',
        });
        if (vErr) throw vErr;
        const accessToken = data.session?.access_token;
        if (!accessToken) throw new Error('OTP verified but no session returned. Please retry.');
        const loggedIn = await exchangeSupabaseToken(accessToken, cfg.role);
        await client.auth.signOut({ scope: 'local' }).catch(() => {});
        showToast({ title: `Welcome, ${loggedIn.full_name}!`, tone: 'success' });
        navigate(defaultRouteForRole(loggedIn.role));
      }
    } catch (err: any) {
      setError(err?.message || 'Invalid or expired SMS OTP.');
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

        <nav
          aria-label="Role login portals"
          className="inline-flex flex-wrap gap-1 rounded-btn bg-swiggy-white border border-swiggy-border p-1 shadow-swiggy-card"
        >
          {PORTAL_LIST.map((p) => {
            const active = p.slug === portal;
            return (
              <Link
                key={p.slug}
                to={`/login/${p.slug}${tab === 'signup' ? '?tab=signup' : ''}`}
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
                Email Format
              </div>
              <div className="font-mono font-bold mt-0.5">{cfg.emailHint}</div>
              <div className="text-[11.5px] text-white/75 mt-0.5">Example: {cfg.exampleEmail}</div>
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
            Google, SMS OTP &amp; email authentication
          </div>
        </div>

        {/* Right Auth Form */}
        <div className="lg:col-span-7 p-6 sm:p-9 flex flex-col justify-center">
          <div className="w-full max-w-md mx-auto space-y-4">
            {/* Every role gets separate Login and Create Account tabs */}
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

            {/* Continue with Google + Mobile OTP Quick Buttons */}
            <div className="grid gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={busy || googleBusy}
                onClick={handleGoogleContinue}
                className="flex h-11 items-center justify-center gap-2.5 rounded-btn border border-swiggy-border bg-swiggy-white px-3 text-[13px] font-bold text-swiggy-navy hover:border-swiggy-orange hover:bg-swiggy-bg-grey disabled:opacity-60"
              >
                <GoogleIcon />
                <span>{googleBusy ? 'Opening...' : 'Continue with Google'}</span>
              </button>

              <button
                type="button"
                disabled={busy || googleBusy}
                onClick={() => {
                  setMethod(method === 'phone' ? 'email' : 'phone');
                  setTab('login');
                  setError(null);
                }}
                className={`flex h-11 items-center justify-center gap-2 rounded-btn border px-3 text-[13px] font-bold disabled:opacity-60 ${
                  method === 'phone'
                    ? 'border-swiggy-orange bg-swiggy-orange-tint text-swiggy-orange'
                    : 'border-swiggy-border bg-swiggy-white text-swiggy-navy hover:border-swiggy-orange hover:bg-swiggy-bg-grey'
                }`}
              >
                {method === 'phone' ? (
                  <>
                    <Mail className="h-4 w-4" />
                    <span>Use Email</span>
                  </>
                ) : (
                  <>
                    <Phone className="h-4 w-4" />
                    <span>Mobile SMS OTP</span>
                  </>
                )}
              </button>
            </div>

            <div className="relative flex items-center py-0.5">
              <div className="flex-grow border-t border-swiggy-border" />
              <span className="mx-3 text-[11px] font-bold uppercase tracking-wider text-swiggy-text-muted">
                {method === 'phone' ? 'or enter mobile number' : 'or use email'}
              </span>
              <div className="flex-grow border-t border-swiggy-border" />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-btn border border-swiggy-red-border bg-swiggy-red-tint px-3.5 py-2.5 text-[12.5px] font-semibold text-swiggy-red-dark leading-relaxed"
              >
                {error}
              </div>
            )}

            {/* Login with Email */}
            {tab === 'login' && method === 'email' && (
              <form onSubmit={handleLogin} noValidate className="space-y-4">
                <div className="space-y-1.5">
                  <Input
                    id="login-email"
                    label={`${cfg.label} Email`}
                    type="text"
                    inputMode="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    required
                    value={email}
                    onChange={(e) => { setEmail(e.target.value); setError(null); }}
                    placeholder={cfg.exampleEmail}
                  />
                  {basicEmailValid === false && (
                    <p className="text-[11.5px] font-semibold text-swiggy-red-dark">
                      Enter a valid email containing &ldquo;@&rdquo; (e.g., {cfg.exampleEmail}).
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
                  {busy ? 'Logging in...' : `${cfg.label} Login`}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>
            )}

            {/* Real Mobile SMS OTP Login (Supabase Phone Auth / Twilio / MSG91) */}
            {method === 'phone' && (
              <form onSubmit={handleVerifyOtp} className="space-y-3.5">
                <Card tone="grey" padding="sm" className="text-[12px] text-swiggy-text-secondary">
                  Enter your mobile number (e.g., <strong className="font-mono">+919876543210</strong> or 10 digits)
                  to receive a real SMS verification code.
                </Card>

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
                    disabled={busy || otpCooldown > 0}
                    onClick={handleSendOtp}
                  >
                    {busy && !otpSent
                      ? 'Sending...'
                      : otpCooldown > 0
                      ? `Resend (${otpCooldown}s)`
                      : otpSent
                      ? 'Resend OTP'
                      : 'Send OTP'}
                  </Button>
                </div>

                {otpSent && (
                  <>
                    <Input
                      id="otp-code"
                      label="6-Digit SMS Code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      required
                      value={otp}
                      onChange={(e) => setOtp(e.target.value)}
                      placeholder="Enter SMS code"
                      className="font-mono tracking-[0.25em]"
                    />
                    <Button type="submit" fullWidth className="h-12 text-[15px]" disabled={busy}>
                      {busy ? 'Verifying...' : `Verify & Login as ${cfg.label}`}
                    </Button>
                  </>
                )}
              </form>
            )}

            {/* Create Account — available separately on EVERY role portal */}
            {tab === 'signup' && method === 'email' && (
              <form onSubmit={handleCreateAccount} noValidate className="space-y-3.5">
                <Input
                  id="reg-name"
                  label="Full Name"
                  type="text"
                  autoComplete="name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={`Vishal (${cfg.label})`}
                />
                <div className="space-y-1">
                  <Input
                    id="reg-email"
                    label={`${cfg.label} Email`}
                    type="text"
                    inputMode="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    required
                    value={email}
                    onChange={(e) => { setEmail(e.target.value); setError(null); }}
                    placeholder={cfg.exampleEmail}
                  />
                  {basicEmailValid === false && (
                    <p className="text-[11.5px] font-semibold text-swiggy-red-dark">
                      Enter a valid email containing &ldquo;@&rdquo; (e.g., {cfg.exampleEmail}).
                    </p>
                  )}
                  {basicEmailValid && !studentSignupDomainOk && (
                    <p className="text-[11.5px] font-semibold text-swiggy-red-dark">
                      Student accounts must use a <span className="font-mono">@gmail.com</span> email (case-insensitive).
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
                  {busy ? 'Creating account...' : `Create ${cfg.label} Account`}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
export default LoginPage;
