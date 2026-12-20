import React from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { User } from '../../types';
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
    <header className="sticky top-0 z-30 border-b border-swiggy-border bg-swiggy-white">
      {/* Row 1: Brand | Actions */}
      <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
        <div className="flex items-center gap-2.5 shrink-0">
          <Link to={homeRoute} className="shrink-0">
            <Logo size="sm" />
          </Link>
        </div>

        <div className="flex items-center gap-3 sm:gap-5 shrink-0">
          {!user && (
            <Link
              to="/about"
              className="text-[13px] sm:text-[14px] font-semibold text-swiggy-text-body hover:text-swiggy-orange whitespace-nowrap"
            >
              About
            </Link>
          )}

          {user ? (
            <div className="flex items-center gap-2">
              <div className="hidden md:block text-right leading-tight">
                <div className="text-[12px] font-bold text-swiggy-text-primary truncate max-w-[180px]">
                  {user.full_name}
                </div>
                <div className="text-[10px] font-semibold text-swiggy-text-secondary">{user.role}</div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={onLogout}
                aria-label="Sign out"
              >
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

      {/* Row 2: Full-width Primary Navigation (authenticated users) */}
      {user && (
        <nav
          aria-label="Primary Navigation"
          className="border-t border-swiggy-border bg-swiggy-bg-grey"
        >
          <div className="mx-auto flex max-w-[1200px] items-center overflow-x-auto px-3 sm:px-6 py-2 gap-1.5 sm:gap-2">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] sm:text-[13px] font-bold whitespace-nowrap ${
                    isActive
                      ? 'border-swiggy-orange bg-swiggy-orange text-swiggy-white'
                      : 'border-swiggy-border bg-swiggy-white text-swiggy-text-body hover:text-swiggy-orange hover:border-swiggy-orange'
                  }`
                }
              >
                {item.icon}
                {item.label}
              </NavLink>
            ))}
          </div>
        </nav>
      )}
    </header>
  );
}
