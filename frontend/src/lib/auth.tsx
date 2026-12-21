import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiFetch } from './api';
import { User } from '../types';

interface AuthContextValue {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string, expectedRole?: string) => Promise<User>;
  register: (payload: {
    email: string;
    password: string;
    full_name: string;
    phone?: string;
    role?: string;
  }) => Promise<User>;
  verifyOtpLogin: (phone: string, otp: string) => Promise<User>;
  exchangeSupabaseToken: (accessToken: string, role?: string) => Promise<User>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('breakbite_token'));
  const [user, setUser] = useState<User | null>(() => {
    const raw = localStorage.getItem('breakbite_user');
    try {
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState<boolean>(() => {
    const hasToken = !!localStorage.getItem('breakbite_token');
    const hasUser = !!localStorage.getItem('breakbite_user');
    // Render optimistically from cache when both exist; revalidate /me silently in background
    return hasToken && !hasUser;
  });

  const persistAuth = (accessToken: string, userObj: User) => {
    localStorage.setItem('breakbite_token', accessToken);
    localStorage.setItem('breakbite_user', JSON.stringify(userObj));
    setToken(accessToken);
    setUser(userObj);
  };

  const logout = () => {
    localStorage.removeItem('breakbite_token');
    localStorage.removeItem('breakbite_user');
    setToken(null);
    setUser(null);
  };

  const refreshUser = async () => {
    if (!localStorage.getItem('breakbite_token')) {
      setLoading(false);
      return;
    }
    try {
      const me = await apiFetch<User>('/api/v1/auth/me');
      localStorage.setItem('breakbite_user', JSON.stringify(me));
      setUser(me);
    } catch {
      logout();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  const login = async (email: string, password: string, expectedRole?: string) => {
    const res = await apiFetch<{ access_token: string; user: User }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email,
        password,
        ...(expectedRole ? { expected_role: expectedRole } : {}),
      }),
    });
    persistAuth(res.access_token, res.user);
    return res.user;
  };

  const register = async (payload: {
    email: string;
    password: string;
    full_name: string;
    phone?: string;
    role?: string;
  }) => {
    const res = await apiFetch<{ access_token: string; user: User }>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    persistAuth(res.access_token, res.user);
    return res.user;
  };

  const verifyOtpLogin = async (phone: string, otp: string) => {
    const res = await apiFetch<{ access_token: string; user: User }>('/api/v1/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify({ phone, otp }),
    });
    persistAuth(res.access_token, res.user);
    return res.user;
  };

  const exchangeSupabaseToken = async (accessToken: string, role?: string) => {
    const res = await apiFetch<{ access_token: string; user: User }>('/api/v1/auth/supabase/exchange', {
      method: 'POST',
      body: JSON.stringify({ access_token: accessToken, role: role || 'STUDENT' }),
    });
    persistAuth(res.access_token, res.user);
    return res.user;
  };

  return (
    <AuthContext.Provider
      value={{ user, token, loading, login, register, verifyOtpLogin, exchangeSupabaseToken, logout, refreshUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}

export function defaultRouteForRole(role: string): string {
  switch (role) {
    case 'RESTAURANT':
      return '/partner/ack';
    case 'GATE_STAFF':
      return '/gate/verify';
    case 'ADMIN':
      return '/admin/analytics';
    default:
      return '/student/home';
  }
}
