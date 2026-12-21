import React from 'react';
import { useNavigate } from 'react-router-dom';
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

      <main
        className={`flex-1 mx-auto w-full max-w-[1260px] px-4 sm:px-6 flex flex-col ${
          !user ? 'py-6 sm:py-8' : isStudent ? 'py-6 pb-24 md:pb-10' : 'py-6 pb-10'
        }`}
      >
        {children}
      </main>

      {isStudent && <BottomTabs items={studentNav} />}
    </div>
  );
}
