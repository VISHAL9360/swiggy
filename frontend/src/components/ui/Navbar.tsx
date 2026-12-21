import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Clock, LogOut, ShoppingBag, ChevronDown } from 'lucide-react';
import { User } from '../../types';
import { CLOCK_PRESETS, useClock } from '../../context/ClockContext';
import { useCart } from '../../context/CartContext';
import { Logo } from './Logo';
import { Button } from './Button';

export interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
}

export function Navbar({
  user,
  navItems,
  homeRoute,
  onLogout,
}: {
  user: User | null;
  navItems: NavItem[];
  homeRoute: string;
  onLogout: () => void;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { simulatedTime, setSimulatedTime, isSimulated, clockLabel } = useClock();
  const { totalQty } = useCart();

  const [clockOpen, setClockOpen] = useState(false);
  const [customTime, setCustomTime] = useState(simulatedTime || '10:58');
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setClockOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const handleSignInClick = () => {
    window.dispatchEvent(new CustomEvent('breakbite:focus-signin'));
    if (location.pathname !== '/') {
      navigate('/#auth-card');
      return;
    }
    const card = document.getElementById('auth-card');
    card?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const emailInput = document.getElementById('login-email') as HTMLInputElement | null;
    emailInput?.focus();
  };

  return (
    <header className="sticky top-0 z-40 bg-swiggy-white shadow-swiggy-nav border-b border-swiggy-border">
      <div className="mx-auto flex h-[68px] max-w-[1260px] items-center justify-between gap-3 px-4 sm:px-6">
        {/* Left: Brand */}
        <div className="flex items-center gap-3 shrink-0">
          <Link to={homeRoute} className="shrink-0">
            <Logo size="sm" subtitle={!user} />
          </Link>
        </div>

        {/* Center: Clean single-row role nav (desktop) */}
        {user && (
          <nav aria-label="Primary Navigation" className="hidden md:flex items-center gap-0.5 shrink-0">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `shrink-0 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-[12.5px] font-bold whitespace-nowrap transition-colors ${
                    isActive
                      ? 'text-swiggy-orange bg-swiggy-orange-tint'
                      : 'text-swiggy-text-body hover:text-swiggy-orange hover:bg-swiggy-bg-grey'
                  }`
                }
              >
                {item.icon}
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>
        )}

        {/* Right: Demo Clock Switcher + Cart + User Actions */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Demo Clock Switcher */}
          <div className="relative" ref={popoverRef}>
            <button
              type="button"
              onClick={() => setClockOpen((o) => !o)}
              aria-expanded={clockOpen}
              aria-label="Toggle demo clock"
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-[12px] font-bold tabular-nums transition-colors ${
                isSimulated
                  ? 'border-swiggy-orange-soft bg-swiggy-orange-tint text-swiggy-orange'
                  : 'border-swiggy-green-border bg-swiggy-green-tint text-swiggy-green-dark'
              }`}
            >
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span>{clockLabel}</span>
              <ChevronDown className="h-3 w-3 opacity-80" />
            </button>

            {clockOpen && (
              <div className="absolute right-0 mt-2 w-64 rounded-card border border-swiggy-border bg-swiggy-white p-3 shadow-swiggy-hover z-50 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-swiggy-text-secondary">
                    BreakClock Time Context
                  </span>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-swiggy-bg-grey text-swiggy-text-secondary">
                    IST
                  </span>
                </div>
                <div className="space-y-1">
                  {CLOCK_PRESETS.map((preset) => {
                    const active = simulatedTime === preset.value;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setSimulatedTime(preset.value);
                          setClockOpen(false);
                        }}
                        className={`w-full flex items-center justify-between rounded-btn px-2.5 py-2 text-left text-[12px] transition-colors ${
                          active
                            ? 'bg-swiggy-orange-tint text-swiggy-orange font-bold border border-swiggy-orange-soft'
                            : 'hover:bg-swiggy-bg-grey text-swiggy-text-primary font-semibold'
                        }`}
                      >
                        <span className="tabular-nums">{preset.label}</span>
                        <span className="text-[10px] font-medium text-swiggy-text-secondary">
                          {preset.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (/^\d{2}:\d{2}$/.test(customTime)) {
                      setSimulatedTime(customTime);
                      setClockOpen(false);
                    }
                  }}
                  className="pt-2 border-t border-swiggy-border flex items-center gap-2"
                >
                  <input
                    type="time"
                    value={customTime}
                    onChange={(e) => setCustomTime(e.target.value)}
                    aria-label="Custom simulated time"
                    className="h-8 flex-1 rounded-btn border border-swiggy-border px-2 text-[12px] font-semibold tabular-nums"
                  />
                  <button
                    type="submit"
                    className="h-8 rounded-btn bg-swiggy-navy text-swiggy-white px-2.5 text-[11px] font-bold hover:bg-swiggy-orange"
                  >
                    Set
                  </button>
                </form>
              </div>
            )}
          </div>

          {!user && (
            <Link
              to="/about"
              className="hidden sm:inline-block text-[13px] font-bold text-swiggy-text-body hover:text-swiggy-orange px-2"
            >
              Research &amp; Spec
            </Link>
          )}

          {user?.role === 'STUDENT' && (
            <Link
              to="/student/cart"
              className="relative hidden md:inline-flex items-center gap-1.5 rounded-btn bg-swiggy-navy hover:bg-swiggy-orange text-swiggy-white px-3 py-2 text-[12px] font-bold"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              <span>Cart</span>
              {totalQty > 0 && (
                <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-swiggy-orange px-1.5 text-[10px] font-extrabold text-swiggy-white">
                  {totalQty}
                </span>
              )}
            </Link>
          )}

          {user ? (
            <div className="flex items-center gap-2 pl-2 border-l border-swiggy-border">
              <div className="hidden 2xl:block text-right leading-tight">
                <div className="text-[12px] font-bold text-swiggy-text-primary truncate max-w-[140px]">
                  {user.full_name}
                </div>
                <div className="text-[10px] font-bold text-swiggy-orange">{user.role}</div>
              </div>
              <Button variant="ghost" size="sm" onClick={onLogout} aria-label="Sign out">
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </Button>
            </div>
          ) : (
            <Button variant="primary" size="sm" onClick={handleSignInClick}>
              Sign In
            </Button>
          )}
        </div>
      </div>

      {/* Compact scrollable sub-nav for tablets/mobile non-student roles */}
      {user && user.role !== 'STUDENT' && (
        <nav
          aria-label="Mobile Role Navigation"
          className="md:hidden border-t border-swiggy-border bg-swiggy-bg-grey px-3 py-2 flex items-center gap-1.5 overflow-x-auto"
        >
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-bold whitespace-nowrap ${
                  isActive
                    ? 'border-swiggy-orange bg-swiggy-orange text-swiggy-white'
                    : 'border-swiggy-border bg-swiggy-white text-swiggy-text-body'
                }`
              }
            >
              {item.icon}
              {item.label}
            </NavLink>
          ))}
        </nav>
      )}
    </header>
  );
}
