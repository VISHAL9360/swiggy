import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, defaultRouteForRole, useAuth } from './lib/auth';
import { ClockProvider } from './context/ClockContext';
import { CartProvider } from './context/CartContext';
import { Layout } from './components/Layout';
import { LoadingState, ToastProvider } from './components/ui';
import { LandingLoginPage } from './pages/LandingLoginPage';
import { CampusSetupPage } from './pages/CampusSetupPage';
import { StudentHomePage } from './pages/StudentHomePage';
import { QuickPickMenuPage } from './pages/QuickPickMenuPage';
import { CartCheckoutPage } from './pages/CartCheckoutPage';
import { OrderTrackingPage } from './pages/OrderTrackingPage';
import { OrderHistoryPage } from './pages/OrderHistoryPage';
import { PartnerAckPage } from './pages/PartnerAckPage';
import { PartnerSlotsPage } from './pages/PartnerSlotsPage';
import { GateVerifyPage } from './pages/GateVerifyPage';
import { AdminAnalyticsPage } from './pages/AdminAnalyticsPage';
import { RecoveryStatusPage } from './pages/RecoveryStatusPage';
import { AboutPage } from './pages/AboutPage';
import { UserRole } from './types';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles?: UserRole[];
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();
  if (loading) {
    return <LoadingState label="Restoring BreakBite session..." />;
  }
  if (!user) {
    return <Navigate to="/" replace />;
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
                  <Routes>
                    <Route path="/" element={<LandingLoginPage />} />
                    <Route path="/about" element={<AboutPage />} />

                    <Route
                      path="/student/setup"
                      element={
                        <ProtectedRoute allowedRoles={['STUDENT', 'ADMIN']}>
                          <CampusSetupPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/student/home"
                      element={
                        <ProtectedRoute allowedRoles={['STUDENT', 'ADMIN']}>
                          <StudentHomePage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/student/menu"
                      element={
                        <ProtectedRoute allowedRoles={['STUDENT', 'ADMIN']}>
                          <QuickPickMenuPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/student/cart"
                      element={
                        <ProtectedRoute allowedRoles={['STUDENT', 'ADMIN']}>
                          <CartCheckoutPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/student/orders/:id"
                      element={
                        <ProtectedRoute>
                          <OrderTrackingPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/student/history"
                      element={
                        <ProtectedRoute allowedRoles={['STUDENT', 'ADMIN']}>
                          <OrderHistoryPage />
                        </ProtectedRoute>
                      }
                    />

                    <Route
                      path="/partner/ack"
                      element={
                        <ProtectedRoute allowedRoles={['RESTAURANT', 'ADMIN']}>
                          <PartnerAckPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/partner/slots"
                      element={
                        <ProtectedRoute allowedRoles={['RESTAURANT', 'ADMIN']}>
                          <PartnerSlotsPage />
                        </ProtectedRoute>
                      }
                    />

                    <Route
                      path="/gate/verify"
                      element={
                        <ProtectedRoute allowedRoles={['GATE_STAFF', 'ADMIN']}>
                          <GateVerifyPage />
                        </ProtectedRoute>
                      }
                    />

                    <Route
                      path="/admin/analytics"
                      element={
                        <ProtectedRoute allowedRoles={['ADMIN']}>
                          <AdminAnalyticsPage />
                        </ProtectedRoute>
                      }
                    />

                    <Route
                      path="/recovery"
                      element={
                        <ProtectedRoute>
                          <RecoveryStatusPage />
                        </ProtectedRoute>
                      }
                    />

                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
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
