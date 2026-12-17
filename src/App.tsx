import React from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { AuthProvider, useAuth } from './lib/authContext';
import { requiresFirstLoginPasswordSetup } from './services/helpers';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Button, ErrorBanner, Panel } from './components/ui/primitives';
import { SspLogo } from './components/SspLogo';

// Public Pages
import { HomePage } from './pages/public/HomePage';
import { AboutPage } from './pages/public/AboutPage';
import { ContactPage } from './pages/public/ContactPage';
import { PublicClubsPage } from './pages/public/PublicClubsPage';
import { PublicEventsPage } from './pages/public/PublicEventsPage';
import { EventDetailsPage } from './pages/public/EventDetailsPage';
import { VerifyCertificatePage } from './pages/public/VerifyCertificatePage';
import { LoginPage } from './pages/public/LoginPage';

// Portal Pages
import { DashboardPage } from './pages/portal/DashboardPage';
import { ForcePasswordChangePage } from './pages/portal/ForcePasswordChangePage';
import { UsersPage } from './pages/portal/UsersPage';
import { ClubsPage } from './pages/portal/ClubsPage';
import { ClubDetailPage } from './pages/portal/ClubDetailPage';
import { EventsPage } from './pages/portal/EventsPage';
import { AttendancePage } from './pages/portal/AttendancePage';
import { ActivityProfilePage } from './pages/portal/ActivityProfilePage';
import { CertificatesPage } from './pages/portal/CertificatesPage';
import { AnnouncementsPage } from './pages/portal/AnnouncementsPage';
import { AnalyticsPage } from './pages/portal/AnalyticsPage';
import { AuditLogsPage } from './pages/portal/AuditLogsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 15_000,
    },
  },
});

function ProtectedRoute({
  children,
  requireAdmin = false,
  requireAnalytics = false,
}: {
  children: React.ReactNode;
  requireAdmin?: boolean;
  requireAnalytics?: boolean;
}) {
  const { authReady, firebaseUser, me, meError, refreshMe, signOut } = useAuth();

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF8F5] p-6">
        <div className="flex items-center gap-3 px-5 py-3.5 rounded-2xl bg-white border border-[#E7E5EC] shadow-xs text-sm font-medium text-[#241F5D]">
          <SspLogo className="w-8 h-8" />
          <span>Verifying SSP session...</span>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <Navigate to="/login" replace />;
  }

  if (meError || !me) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF8F5] p-6">
        <Panel className="max-w-lg w-full p-6 sm:p-8 space-y-4">
          <h1 className="text-lg font-bold text-[#241F5D]">Unable to Open Campus Portal</h1>
          <ErrorBanner
            message={meError ?? 'Your SSP profile could not be loaded.'}
            onRetry={() => void refreshMe()}
          />
          <div className="flex items-center justify-between pt-2">
            <Link to="/" className="text-xs font-medium text-[#52525B] hover:text-[#241F5D] hover:underline">
              Return to Public Site
            </Link>
            <Button size="sm" variant="outline" onClick={() => void signOut()}>
              Sign Out
            </Button>
          </div>
        </Panel>
      </div>
    );
  }

  if (requiresFirstLoginPasswordSetup(me.profile)) {
    return <Navigate to="/first-login-password" replace />;
  }

  if (requireAdmin && me.profile.role !== 'admin') {
    return <Navigate to="/portal" replace />;
  }

  if (requireAnalytics) {
    const canView =
      me.profile.role === 'admin' ||
      me.profile.role === 'teacher' ||
      me.workspaces.some((w) => w.permissions.includes('view_reports'));
    if (!canView) {
      return <Navigate to="/portal" replace />;
    }
  }

  return <>{children}</>;
}

function FirstLoginPasswordRoute() {
  const { authReady, firebaseUser, me, meError, refreshMe, signOut } = useAuth();

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF8F5] p-6">
        <div className="flex items-center gap-3 px-5 py-3.5 rounded-2xl bg-white border border-[#E7E5EC] shadow-xs text-sm font-medium text-[#241F5D]">
          <SspLogo className="w-8 h-8" />
          <span>Verifying SSP session...</span>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <Navigate to="/login" replace />;
  }

  if (meError || !me) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF8F5] p-6">
        <Panel className="max-w-lg w-full p-6 sm:p-8 space-y-4">
          <h1 className="text-lg font-bold text-[#241F5D]">Unable to Open Password Setup</h1>
          <ErrorBanner
            message={meError ?? 'Your SSP profile could not be loaded.'}
            onRetry={() => void refreshMe()}
          />
          <div className="flex items-center justify-between pt-2">
            <Link to="/login" className="text-xs font-medium text-[#52525B] hover:text-[#241F5D] hover:underline">
              Back to Sign In
            </Link>
            <Button size="sm" variant="outline" onClick={() => void signOut()}>
              Sign Out
            </Button>
          </div>
        </Panel>
      </div>
    );
  }

  if (!requiresFirstLoginPasswordSetup(me.profile)) {
    return <Navigate to="/portal" replace />;
  }

  return <ForcePasswordChangePage />;
}

function NotFoundPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#FAF8F5] p-6">
      <Panel className="max-w-md w-full p-8 text-center space-y-4">
        <SspLogo className="w-12 h-12 mx-auto" />
        <h1 className="text-xl font-bold text-[#241F5D]">Page Not Found</h1>
        <p className="text-sm text-[#52525B]">
          The requested SSP Campus Portal route does not exist.
        </p>
        <div className="flex justify-center gap-3 pt-2">
          <Link to="/">
            <Button variant="outline">Public Home</Button>
          </Link>
          <Link to="/portal">
            <Button>Go to Portal</Button>
          </Link>
        </div>
      </Panel>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              {/* Public Routes */}
              <Route path="/" element={<HomePage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/contact" element={<ContactPage />} />
              <Route path="/clubs" element={<PublicClubsPage />} />
              <Route path="/events" element={<PublicEventsPage />} />
              <Route path="/events/:eventId" element={<EventDetailsPage />} />
              <Route path="/verify" element={<VerifyCertificatePage />} />
              <Route path="/verify/:certificateNumber" element={<VerifyCertificatePage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/first-login-password" element={<FirstLoginPasswordRoute />} />

              {/* Authenticated Portal Routes */}
              <Route
                path="/portal"
                element={
                  <ProtectedRoute>
                    <DashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/portal/users"
                element={
                  <ProtectedRoute requireAdmin>
                    <UsersPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/portal/clubs"
                element={
                  <ProtectedRoute>
                    <ClubsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/portal/clubs/:clubId"
                element={
                  <ProtectedRoute>
                    <ClubDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/portal/events"
                element={
                  <ProtectedRoute>
                    <EventsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/portal/attendance"
                element={
                  <ProtectedRoute>
                    <AttendancePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/portal/activity-profile"
                element={
                  <ProtectedRoute>
                    <ActivityProfilePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/portal/certificates"
                element={
                  <ProtectedRoute>
                    <CertificatesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/portal/announcements"
                element={
                  <ProtectedRoute>
                    <AnnouncementsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/portal/analytics"
                element={
                  <ProtectedRoute requireAnalytics>
                    <AnalyticsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/portal/audit-logs"
                element={
                  <ProtectedRoute requireAdmin>
                    <AuditLogsPage />
                  </ProtectedRoute>
                }
              />

              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </BrowserRouter>
          <Toaster position="top-right" richColors />
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
