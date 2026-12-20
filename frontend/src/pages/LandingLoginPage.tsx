import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Clock, QrCode, UtensilsCrossed } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { defaultRouteForRole, useAuth } from '../lib/auth';
import { Button, Card, Input, useToast } from '../components/ui';

type AuthTab = 'signin' | 'signup';

const STEPS = [
  {
    number: 1,
    icon: Clock,
    text: 'Save your break timings',
  },
  {
    number: 2,
    icon: UtensilsCrossed,
    text: 'Pick food that will be ready in time',
  },
  {
    number: 3,
    icon: QrCode,
    text: 'Show your QR at the gate and collect',
  },
];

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

    if (location.hash === '#auth-card') {
      focusSignIn();
    }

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
      setOtpNotice('Verification OTP sent to your phone.');
      showToast({ title: 'OTP sent to your phone', tone: 'info' });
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
    <div className="my-auto w-full py-2">
      <section className="grid gap-8 lg:gap-12 lg:grid-cols-12 items-center">
        {/* Left on desktop, second on mobile */}
        <div className="order-2 lg:order-1 lg:col-span-7 space-y-5">
          <div className="space-y-3">
            <h1 className="text-[32px] lg:text-[40px] font-bold tracking-tight text-swiggy-text-primary leading-[1.15]">
              Order when you&apos;re hungry,{' '}
              <span className="text-swiggy-orange">before the bell</span>
            </h1>

            <p className="text-[15px] sm:text-[16px] text-swiggy-text-body max-w-xl leading-relaxed">
              Food that reaches you before your next class starts. Pick it, pay for it, collect it
              at the gate.
            </p>
          </div>

          <ol className="space-y-3 pt-1">
            {STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <li key={step.number} className="flex items-center gap-3.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-btn bg-swiggy-orange-tint text-swiggy-orange shrink-0">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="text-[15px] font-semibold text-swiggy-text-primary">
                    <span className="text-swiggy-orange font-bold mr-1.5">{step.number}.</span>
                    {step.text}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>

        {/* Right on desktop, first on mobile */}
        <div id="auth-card" className="order-1 lg:order-2 lg:col-span-5">
          <Card padding="lg" className="space-y-5">
            <div className="flex rounded-btn bg-swiggy-bg-grey p-1" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'signin'}
                onClick={() => {
                  setTab('signin');
                  setError(null);
                }}
                className={`flex-1 rounded-[6px] py-2.5 text-[14px] font-bold transition-colors ${
                  tab === 'signin'
                    ? 'bg-swiggy-white text-swiggy-orange shadow-swiggy-card'
                    : 'text-swiggy-text-secondary hover:text-swiggy-text-primary'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'signup'}
                onClick={() => {
                  setTab('signup');
                  setUsePhoneOtp(false);
                  setError(null);
                }}
                className={`flex-1 rounded-[6px] py-2.5 text-[14px] font-bold transition-colors ${
                  tab === 'signup'
                    ? 'bg-swiggy-white text-swiggy-orange shadow-swiggy-card'
                    : 'text-swiggy-text-secondary hover:text-swiggy-text-primary'
                }`}
              >
                Sign Up
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-btn border border-swiggy-red-border bg-swiggy-red-tint px-3.5 py-2.5 text-[13px] font-semibold text-swiggy-red-dark"
              >
                {error}
              </div>
            )}

            {tab === 'signin' && !usePhoneOtp && (
              <form onSubmit={handleLogin} className="space-y-4">
                <Input
                  id="login-email"
                  label="College Email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@college.edu"
                />
                <Input
                  id="login-password"
                  label="Password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                />
                <Button type="submit" fullWidth disabled={busy}>
                  {busy ? 'Signing in...' : 'Continue'}
                </Button>
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setUsePhoneOtp(true);
                      setError(null);
                    }}
                    className="text-[13px] font-semibold text-swiggy-text-secondary hover:text-swiggy-orange underline underline-offset-4"
                  >
                    Use phone OTP instead
                  </button>
                </div>
              </form>
            )}

            {tab === 'signin' && usePhoneOtp && (
              <form onSubmit={handleOtpSubmit} className="space-y-4">
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <Input
                      id="otp-phone"
                      label="Phone Number"
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                    />
                  </div>
                  <Button type="button" variant="secondary" onClick={handleRequestOtp} disabled={busy}>
                    Send OTP
                  </Button>
                </div>

                {otpNotice && (
                  <div className="rounded-btn bg-swiggy-orange-tint border border-swiggy-orange-soft px-3 py-2 text-[12px] font-medium text-swiggy-text-primary">
                    {otpNotice}
                  </div>
                )}

                <Input
                  id="otp-code"
                  label={`OTP ${otpRequested ? '(Sent)' : ''}`}
                  type="text"
                  required
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  placeholder="Enter 6-digit OTP"
                  className="font-mono tracking-widest"
                />

                <Button type="submit" fullWidth disabled={busy}>
                  {busy ? 'Verifying...' : 'Continue'}
                </Button>

                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setUsePhoneOtp(false);
                      setError(null);
                    }}
                    className="text-[13px] font-semibold text-swiggy-text-secondary hover:text-swiggy-orange underline underline-offset-4"
                  >
                    Use college email instead
                  </button>
                </div>
              </form>
            )}

            {tab === 'signup' && (
              <form onSubmit={handleRegister} className="space-y-4">
                <Input
                  id="reg-email"
                  label="College Email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@college.edu"
                />
                <Input
                  id="reg-password"
                  label="Password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a password (min 6 characters)"
                />
                <Button type="submit" fullWidth disabled={busy}>
                  {busy ? 'Creating account...' : 'Continue'}
                </Button>
              </form>
            )}
          </Card>
        </div>
      </section>
    </div>
  );
}
