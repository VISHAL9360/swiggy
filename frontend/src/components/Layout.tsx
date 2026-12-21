import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  CalendarClock,
  ChefHat,
  History,
  Home,
  Info,
  QrCode,
  ShieldAlert,
  ShoppingBag,
  Sliders,
  UtensilsCrossed,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { BottomTabs, Navbar, NavItem } from './ui';

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const studentNav: NavItem[] = [
    { to: '/student/home', label: 'Home', icon: <Home className="h-4 w-4" /> },
    { to: '/student/menu', label: 'Quick-Pick', icon: <UtensilsCrossed className="h-4 w-4" /> },
    { to: '/student/cart', label: 'Cart', icon: <ShoppingBag className="h-4 w-4" /> },
    { to: '/student/history', label: 'Orders', icon: <History className="h-4 w-4" /> },
    { to: '/student/setup', label: 'Breaks', icon: <CalendarClock className="h-4 w-4" /> },
  ];

  const studentDesktopNav: NavItem[] = [
    { to: '/student/home', label: 'Home', icon: <Home className="h-4 w-4" /> },
    { to: '/student/menu', label: 'Quick-Pick', icon: <UtensilsCrossed className="h-4 w-4" /> },
    { to: '/student/history', label: 'Orders', icon: <History className="h-4 w-4" /> },
    { to: '/student/setup', label: 'Timetable', icon: <CalendarClock className="h-4 w-4" /> },
  ];

  const partnerNav: NavItem[] = [
    { to: '/partner/ack', label: 'ACK Console', icon: <ChefHat className="h-4 w-4" /> },
    { to: '/partner/slots', label: 'Slots & SKUs', icon: <Sliders className="h-4 w-4" /> },
  ];

  const gateNav: NavItem[] = [
    { to: '/gate/verify', label: 'Handover', icon: <QrCode className="h-4 w-4" /> },
  ];

  const adminNav: NavItem[] = [
    { to: '/admin/analytics', label: 'Analytics', icon: <BarChart3 className="h-4 w-4" /> },
    { to: '/partner/ack', label: 'Partner', icon: <ChefHat className="h-4 w-4" /> },
    { to: '/partner/slots', label: 'Slots', icon: <Sliders className="h-4 w-4" /> },
    { to: '/gate/verify', label: 'Gate', icon: <QrCode className="h-4 w-4" /> },
  ];

  const sharedNav: NavItem[] = [
    { to: '/recovery', label: 'Recovery', icon: <ShieldAlert className="h-4 w-4" /> },
    { to: '/about', label: 'Research', icon: <Info className="h-4 w-4" /> },
  ];

  let roleNav: NavItem[] = [];
  if (user?.role === 'STUDENT') roleNav = studentDesktopNav;
  else if (user?.role === 'RESTAURANT') roleNav = partnerNav;
  else if (user?.role === 'GATE_STAFF') roleNav = gateNav;
  else if (user?.role === 'ADMIN') roleNav = adminNav;

  const isStudent = user?.role === 'STUDENT';
  const homeRoute = user ? roleNav[0]?.to || '/' : '/';

  return (
    <div className="min-h-screen flex flex-col bg-swiggy-bg-grey text-swiggy-text-body">
      <Navbar
        user={user}
        navItems={[...roleNav, ...sharedNav]}
        homeRoute={homeRoute}
        onLogout={handleLogout}
      />

      {/* Transparent concept-prototype micro banner */}
      <div className="bg-swiggy-navy text-white/90 text-[11px] font-medium">
        <div className="mx-auto max-w-[1260px] px-4 sm:px-6 py-1.5 flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong className="text-swiggy-orange">PROTOTYPE NOTICE:</strong> BreakBite 2.0 concept demo — not an official Swiggy production app. MCP, Partner ACK &amp; QR handover are <strong className="text-amber-300">SIMULATED</strong>.
          </span>
          <span className="hidden sm:inline text-white/75">
            Default launch mode: <strong className="text-white">Mode B</strong> (awaiting written campus approval for Mode A)
          </span>
        </div>
      </div>

      <main
        className={`flex-1 mx-auto w-full max-w-[1260px] px-4 sm:px-6 flex flex-col ${
          !user ? 'py-6 sm:py-8' : isStudent ? 'py-6 pb-24 md:pb-10' : 'py-6 pb-10'
        }`}
      >
        {children}
      </main>

      <footer className="hidden md:block border-t border-swiggy-border bg-swiggy-white mt-auto">
        <div className="mx-auto max-w-[1260px] px-6 py-5 flex flex-wrap items-center justify-between gap-3 text-[12px] text-swiggy-text-secondary">
          <div>
            <strong className="text-swiggy-text-primary">BreakBite 2.0</strong> · Smart Break-Time Food Access · Team Neural Architects
          </div>
          <div className="flex items-center gap-4">
            <Link to="/about" className="hover:text-swiggy-orange font-semibold">Research &amp; Spec</Link>
            <Link to="/recovery" className="hover:text-swiggy-orange font-semibold">Mode A–D Ladder</Link>
            <span className="text-swiggy-text-muted">Only promise a break window when every step can be verified.</span>
          </div>
        </div>
      </footer>

      {isStudent && <BottomTabs items={studentNav} />}
    </div>
  );
}
