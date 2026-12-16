import { useAuth } from '@clerk/react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell.js';
import { LoadingSkeleton } from './components/ui/States.js';
import { OrgProvider, useOrg } from './context/OrgContext.js';
import { DashboardPage } from './pages/DashboardPage.js';
import { LandingPage } from './pages/LandingPage.js';
import { NotFoundPage } from './pages/NotFoundPage.js';
import { OnboardingPage } from './pages/OnboardingPage.js';
import { ApplicationDetailPage } from './pages/applications/ApplicationDetailPage.js';
import { ApplicationsListPage } from './pages/applications/ApplicationsListPage.js';
import { SignInPage } from './pages/auth/SignInPage.js';
import { SignUpPage } from './pages/auth/SignUpPage.js';
import { SsoCallbackPage } from './pages/auth/SsoCallbackPage.js';
import { CandidateProfilePage } from './pages/candidates/CandidateProfilePage.js';
import { CandidatesListPage } from './pages/candidates/CandidatesListPage.js';
import { JobDetailPage } from './pages/jobs/JobDetailPage.js';
import { JobFormPage } from './pages/jobs/JobFormPage.js';
import { JobsListPage } from './pages/jobs/JobsListPage.js';
import { CareersPage } from './pages/public/CareersPage.js';
import { PublicJobDetailPage } from './pages/public/PublicJobDetailPage.js';
import { ScreeningDetailPage } from './pages/screening/ScreeningDetailPage.js';
import { AccountSettingsPage } from './pages/settings/AccountSettingsPage.js';
import { AuditLogsPage } from './pages/settings/AuditLogsPage.js';
import { OrgSettingsPage } from './pages/settings/OrgSettingsPage.js';
import { TeamPage } from './pages/settings/TeamPage.js';

function ProtectedAuthRoute() {
  const { isLoaded, isSignedIn } = useAuth();
  if (!isLoaded) {
    return (
      <div className="min-h-screen flex items-center justify-center p-8">
        <div className="w-full max-w-md">
          <LoadingSkeleton rows={4} />
        </div>
      </div>
    );
  }
  if (!isSignedIn) {
    return <Navigate to="/sign-in" replace />;
  }
  return <Outlet />;
}

function RequireOrganizationRoute() {
  const { activeOrg, isLoading } = useOrg();
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-8">
        <div className="w-full max-w-md">
          <LoadingSkeleton rows={4} />
        </div>
      </div>
    );
  }
  if (!activeOrg) {
    return <Navigate to="/onboarding" replace />;
  }
  return <Outlet />;
}

export default function App() {
  return (
    <OrgProvider>
      <BrowserRouter>
        <Routes>
          {/* Public routes */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/sign-in" element={<SignInPage />} />
          <Route path="/sign-up" element={<SignUpPage />} />
          <Route path="/sso-callback" element={<SsoCallbackPage />} />
          <Route path="/careers" element={<CareersPage />} />
          <Route path="/careers/:slug" element={<PublicJobDetailPage />} />

          {/* Authenticated routes */}
          <Route element={<ProtectedAuthRoute />}>
            <Route path="/onboarding" element={<OnboardingPage />} />

            <Route element={<RequireOrganizationRoute />}>
              <Route element={<AppShell />}>
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/jobs" element={<JobsListPage />} />
                <Route path="/jobs/new" element={<JobFormPage />} />
                <Route path="/jobs/:id" element={<JobDetailPage />} />
                <Route path="/jobs/:id/edit" element={<JobFormPage />} />
                <Route path="/applications" element={<ApplicationsListPage />} />
                <Route path="/applications/:id" element={<ApplicationDetailPage />} />
                <Route path="/screening/:id" element={<ScreeningDetailPage />} />
                <Route path="/candidates" element={<CandidatesListPage />} />
                <Route path="/candidates/:id" element={<CandidateProfilePage />} />
                <Route path="/team" element={<TeamPage />} />
                <Route path="/settings/organization" element={<OrgSettingsPage />} />
                <Route path="/audit-logs" element={<AuditLogsPage />} />
                <Route path="/settings/account" element={<AccountSettingsPage />} />
              </Route>
            </Route>
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </OrgProvider>
  );
}
