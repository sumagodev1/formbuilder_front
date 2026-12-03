import { lazy, Suspense } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { Spinner, ToastProvider } from './components/ui';
import ApplicationsPage, { ApplicationDetailPage } from './manage/Applications';
import { AcceptInvitePage, ChangePasswordPage, ForgotPasswordPage, LoginPage, ResetPasswordPage, SelectProjectPage } from './manage/AuthPages';
import DashboardPage from './manage/Dashboard';
import { BrandingPage, DashboardSettingsPage, MasterListPage, MastersPage, NotificationsPage, SettingsPage } from './manage/Data';
import FormsPage, { FormDetailPage } from './manage/Forms';
import SchedulingPage from './manage/Scheduling';
import { ActivityPage, ExportsPage, ProgressPage, ReportsPage } from './manage/Insights';
import { WorkspaceLayout } from './manage/Layout';
import { RolesPage, UsersPage } from './manage/People';
import { RequireStaff, StaffProvider } from './manage/session';
import FormPage from './public/FormPage';
import { PlatformInfoProvider, usePlatformInfo } from './platform';

/*
 * One deployment, three parts:
 *   /                       the platform's landing page
 *   /super-admin/…          Platform Super Admin console
 *   /manage/…               the common workspace of every project's staff
 *   /:projectSlug[/:formSlug]  a project's public forms (resolved by the server; unknown paths show "not found")
 * The server (Nginx) serves index.html for every path that is not /api, so a refresh of any of these works.
 */
/* The website builder and the public website renderer load only when they are opened. */
const WebsitePage = lazy(() => import('./manage/Website'));
const ProjectHome = lazy(() => import('./public/ProjectHome'));
const SuperAdminApp = lazy(() => import('./super-admin/SuperAdminApp'));
const lazyPage = (el: JSX.Element) => <Suspense fallback={<Spinner />}>{el}</Suspense>;

const guard = (permission: string | string[], element: JSX.Element) => <RequireStaff permission={permission}>{element}</RequireStaff>;

export default function App() {
  return (
    <PlatformInfoProvider>
    <ToastProvider>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route
          path="/super-admin/*"
          element={lazyPage(<SuperAdminApp />)}
        />
        <Route
          path="/manage/*"
          element={
            <StaffProvider>
              <Routes>
                <Route path="login" element={<LoginPage />} />
                <Route path="select-project" element={<SelectProjectPage />} />
                <Route path="change-password" element={<ChangePasswordPage />} />
                <Route path="accept-invite" element={<AcceptInvitePage />} />
                <Route path="forgot-password" element={<ForgotPasswordPage />} />
                <Route path="reset-password" element={<ResetPasswordPage />} />
                <Route element={<RequireStaff><WorkspaceLayout /></RequireStaff>}>
                  <Route index element={guard('dashboard.view', <DashboardPage />)} />
                  <Route path="forms" element={guard('forms.view', <FormsPage />)} />
                  <Route path="forms/:id/:tab?" element={guard('forms.view', <FormDetailPage />)} />
                  <Route path="scheduling" element={guard('forms.view', <SchedulingPage />)} />
                  <Route path="applications" element={guard('applications.view', <ApplicationsPage />)} />
                  <Route path="applications/:id" element={guard('applications.view', <ApplicationDetailPage />)} />
                  <Route path="progress" element={guard('progress.view', <ProgressPage />)} />
                  <Route path="reports" element={guard('reports.view', <ReportsPage />)} />
                  <Route path="masters" element={guard('masters.view', <MastersPage />)} />
                  <Route path="masters/:id" element={guard('masters.view', <MasterListPage />)} />
                  <Route path="website" element={guard(['branding.view', 'branding.edit'], lazyPage(<WebsitePage />))} />
                  <Route path="branding" element={guard(['branding.view', 'branding.edit'], <BrandingPage />)} />
                  <Route path="dashboard-settings" element={guard('applications.view', <DashboardSettingsPage />)} />
                  <Route path="notifications" element={guard('notifications.view', <NotificationsPage />)} />
                  <Route path="users" element={guard('users.view', <UsersPage />)} />
                  <Route path="roles" element={guard('roles.view', <RolesPage />)} />
                  <Route path="activity" element={guard('audit.view', <ActivityPage />)} />
                  <Route path="trash" element={guard(['applications.restore', 'applications.purge'], <ApplicationsPage trash />)} />
                  <Route path="exports" element={guard('applications.export', <ExportsPage />)} />
                  <Route path="settings" element={guard('settings.view', <SettingsPage />)} />
                  <Route path="profile" element={<ChangePasswordPage inWorkspace />} />
                  <Route path="*" element={<Navigate to="/manage" replace />} />
                </Route>
              </Routes>
            </StaffProvider>
          }
        />
        <Route path="/:projectSlug" element={lazyPage(<ProjectHome />)} />
        <Route path="/:projectSlug/:formSlug" element={<FormPage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </ToastProvider>
    </PlatformInfoProvider>
  );
}

function Landing() {
  const info = usePlatformInfo();
  return (
    <div style={{ minHeight: '100vh', background: 'radial-gradient(circle at 15% 0%, var(--primary-100) 0, transparent 45%), var(--page-bg)' }}>
      <header className="topbar" style={{ position: 'static' }}>
        <strong>{info.name}</strong>
        <div className="row">
          <Link className="btn" to="/manage/login">Staff sign-in</Link>
        </div>
      </header>
      <section className="landing-hero">
        <h1>{info.landingHeadline || info.tagline}</h1>
        <p>{info.landingText || 'One platform for every programme: internships, scholarships, recruitment, training, admissions, surveys and feedback. Each project gets its own forms, branding, schedule, users, permissions and dashboards.'}</p>
        <div className="row" style={{ justifyContent: 'center', marginTop: 22 }}>
          <Link className="btn primary" to="/manage/login">Sign in to your workspace</Link>
        </div>
      </section>
      <section className="feature-grid">
        {[
          ['Dynamic form builder', 'Pages, sections, 25 field types, conditional logic, calculations, master data and versioned publishing.'],
          ['Your own public address', 'Every project and form is reachable at a clean path such as /internshipprogram or /internshipprogram/feedback.'],
          ['Schedules and caps', 'Opening and closing times in your time zone, pause and maintenance messages, targets and hard caps.'],
          ['Secure by design', 'Strict project isolation, custom roles with field-level access, masked sensitive data and a full activity log.'],
          ['Live dashboards', 'Configurable columns, filters, cards and charts from real data, with CSV and Excel exports.'],
          ['Candidate friendly', 'Autosave, resume later, file uploads, progress tracking and an acknowledgement on submission.'],
        ].map(([t, d]) => (
          <div key={t} className="card">
            <h3>{t}</h3>
            <p className="muted mt">{d}</p>
          </div>
        ))}
      </section>
    </div>
  );
}

function NotFound() {
  return (
    <div className="auth-page">
      <div className="auth-card card center">
        <h1>Page not found</h1>
        <p className="muted mt">Check the address you were given.</p>
        <Link className="btn mt" to="/">Home</Link>
      </div>
    </div>
  );
}
