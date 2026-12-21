import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, defaultRouteForRole, useAuth } from './lib/auth';
import { ClockProvider } from './context/ClockContext';
import { CartProvider } from './context/CartContext';
import { Layout } from './components/Layout';
import { LoadingState, ToastProvider } from './components/ui';
import { UserRole } from './types';

// Keep landing page eager for zero-waterfall initial paint; lazy-load all other routes
import { LandingPage } from './pages/LandingPage';

const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const AuthCallbackPage = lazy(() => import('./pages/AuthCallbackPage').then((m) => ({ default: m.AuthCallbackPage })));
const CampusSetupPage = lazy(() => import('./pages/CampusSetupPage').then((m) => ({ default: m.CampusSetupPage })));
const StudentHomePage = lazy(() => import('./pages/StudentHomePage').then((m) => ({ default: m.StudentHomePage })));
const QuickPickMenuPage = lazy(() => import('./pages/QuickPickMenuPage').then((m) => ({ default: m.QuickPickMenuPage })));
const CartCheckoutPage = lazy(() => import('./pages/CartCheckoutPage').then((m) => ({ default: m.CartCheckoutPage })));
const OrderTrackingPage = lazy(() => import('./pages/OrderTrackingPage').then((m) => ({ default: m.OrderTrackingPage })));
const OrderHistoryPage = lazy(() => import('./pages/OrderHistoryPage').then((m) => ({ default: m.OrderHistoryPage })));
const PartnerAckPage = lazy(() => import('./pages/PartnerAckPage').then((m) => ({ default: m.PartnerAckPage })));
const PartnerSlotsPage = lazy(() => import('./pages/PartnerSlotsPage').then((m) => ({ default: m.PartnerSlotsPage })));
const GateVerifyPage = lazy(() => import('./pages/GateVerifyPage').then((m) => ({ default: m.GateVerifyPage })));
const AdminAnalyticsPage = lazy(() => import('./pages/AdminAnalyticsPage').then((m) => ({ default: m.AdminAnalyticsPage })));
const RecoveryStatusPage = lazy(() => import('./pages/RecoveryStatusPage').then((m) => ({ default: m.RecoveryStatusPage })));
const AboutPage = lazy(() => import('./pages/AboutPage').then((m) => ({ default: m.AboutPage })));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 5 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    },
  },
});

function ProtectedRoute({
  allowedRoles,
  loginPath = '/login',
  children,
}: {
  allowedRoles?: UserRole[];
  loginPath?: string;
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();
  if (loading) {
    return <LoadingState label="Opening BreakBite..." />;
  }
  if (!user) {
    return <Navigate to={loginPath} replace />;
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={defaultRouteForRole(user.role)} replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <ClockProvider>
          <CartProvider>
            <AuthProvider>
              <BrowserRouter>
                <Layout>
                  <Suspense fallback={<LoadingState label="Loading..." />}>
                    <Routes>
                      <Route path="/" element={<LandingPage />} />
                      <Route path="/login" element={<LoginPage portal="student" />} />
                      <Route path="/login/student" element={<LoginPage portal="student" />} />
                      <Route path="/login/partner" element={<LoginPage portal="partner" />} />
                      <Route path="/login/gatestaff" element={<LoginPage portal="gatestaff" />} />
                      <Route path="/login/admin" element={<LoginPage portal="admin" />} />
                      <Route path="/auth/callback" element={<AuthCallbackPage />} />

                      {/* Friendly alias redirects */}
                      <Route path="/student/login" element={<Navigate to="/login/student" replace />} />
                      <Route path="/partner/login" element={<Navigate to="/login/partner" replace />} />
                      <Route path="/gate/login" element={<Navigate to="/login/gatestaff" replace />} />
                      <Route path="/admin/login" element={<Navigate to="/login/admin" replace />} />

                      <Route path="/about" element={<AboutPage />} />

                      <Route
                        path="/student/setup"
                        element={
                          <ProtectedRoute allowedRoles={['STUDENT', 'ADMIN']} loginPath="/login/student">
                            <CampusSetupPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/student/home"
                        element={
                          <ProtectedRoute allowedRoles={['STUDENT', 'ADMIN']} loginPath="/login/student">
                            <StudentHomePage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/student/menu"
                        element={
                          <ProtectedRoute allowedRoles={['STUDENT', 'ADMIN']} loginPath="/login/student">
                            <QuickPickMenuPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/student/cart"
                        element={
                          <ProtectedRoute allowedRoles={['STUDENT', 'ADMIN']} loginPath="/login/student">
                            <CartCheckoutPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/student/orders/:id"
                        element={
                          <ProtectedRoute loginPath="/login/student">
                            <OrderTrackingPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/student/history"
                        element={
                          <ProtectedRoute allowedRoles={['STUDENT', 'ADMIN']} loginPath="/login/student">
                            <OrderHistoryPage />
                          </ProtectedRoute>
                        }
                      />

                      <Route
                        path="/partner/ack"
                        element={
                          <ProtectedRoute allowedRoles={['RESTAURANT', 'ADMIN']} loginPath="/login/partner">
                            <PartnerAckPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/partner/slots"
                        element={
                          <ProtectedRoute allowedRoles={['RESTAURANT', 'ADMIN']} loginPath="/login/partner">
                            <PartnerSlotsPage />
                          </ProtectedRoute>
                        }
                      />

                      <Route
                        path="/gate/verify"
                        element={
                          <ProtectedRoute allowedRoles={['GATE_STAFF', 'ADMIN']} loginPath="/login/gatestaff">
                            <GateVerifyPage />
                          </ProtectedRoute>
                        }
                      />

                      <Route
                        path="/admin/analytics"
                        element={
                          <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/login/admin">
                            <AdminAnalyticsPage />
                          </ProtectedRoute>
                        }
                      />

                      <Route
                        path="/recovery"
                        element={
                          <ProtectedRoute loginPath="/login">
                            <RecoveryStatusPage />
                          </ProtectedRoute>
                        }
                      />

                      <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes>
                  </Suspense>
                </Layout>
              </BrowserRouter>
            </AuthProvider>
          </CartProvider>
        </ClockProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

export default App;
