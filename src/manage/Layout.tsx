import { useState, type ReactNode } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { daysLeftText } from '../components/plan-ui';
import { BrandMark, fmtDate, SignOutButton, UserChip, useToast } from '../components/ui';
import { featureIncluded } from '../engine';
import { usePlatformInfo } from '../platform';
import { useStaff, type ProjectContext } from './session';

/*
 * The workspace shell: the project switcher, a sidebar that shows only what the member's permissions allow, and the page.
 * Hiding a link is a convenience; every endpoint behind it checks the permission on the server.
 */
interface Item {
  to: string;
  label: string;
  any: string[];
  end?: boolean;
  /* Its module of subscription plans (every sidebar page has one): hidden when the project's plan leaves it out. */
  feature?: string;
  /* Shown only when the project has a plan. */
  withPlan?: boolean;
}
export const SECTIONS: { title: string; items: Item[] }[] = [
  {
    title: 'Overview',
    items: [
      { to: '/manage', label: 'Dashboard', any: ['dashboard.view'], end: true, feature: 'dashboard' },
      { to: '/manage/applications', label: 'Applications', any: ['applications.view'], feature: 'applications' },
      { to: '/manage/progress', label: 'Form progress', any: ['progress.view'], feature: 'progress' },
      { to: '/manage/reports', label: 'Reports & analytics', any: ['reports.view'], feature: 'reports' },
    ],
  },
  {
    title: 'Build',
    items: [
      { to: '/manage/forms', label: 'Forms', any: ['forms.view'], feature: 'forms' },
      { to: '/manage/scheduling', label: 'Scheduling', any: ['forms.view'], feature: 'scheduling' },
      { to: '/manage/masters', label: 'Master data', any: ['masters.view'], feature: 'master_data' },
      { to: '/manage/website', label: 'Website', any: ['branding.view', 'branding.edit'], feature: 'website' },
      { to: '/manage/branding', label: 'Form branding', any: ['branding.view', 'branding.edit'], feature: 'branding' },
      { to: '/manage/dashboard-settings', label: 'Dashboard settings', any: ['applications.view'], feature: 'dashboard_settings' },
      { to: '/manage/notifications', label: 'Notifications', any: ['notifications.view'], feature: 'notifications' },
    ],
  },
  {
    title: 'Administration',
    items: [
      { to: '/manage/users', label: 'Users', any: ['users.view'], feature: 'users' },
      { to: '/manage/roles', label: 'Roles & permissions', any: ['roles.view'], feature: 'custom_roles' },
      { to: '/manage/activity', label: 'Activity log', any: ['audit.view'], feature: 'activity_log' },
      { to: '/manage/trash', label: 'Trash', any: ['applications.restore', 'applications.purge'], feature: 'trash' },
      { to: '/manage/exports', label: 'Exports', any: ['applications.export'], feature: 'exports' },
      { to: '/manage/settings', label: 'Settings', any: ['settings.view'], feature: 'settings' },
      { to: '/manage/subscription', label: 'Subscription', any: ['settings.view'], withPlan: true },
    ],
  },
];

/* A sidebar link: a permission of the member, and a module of the project's plan (if it has a plan). */
export const navVisible = (i: Item, plan: ProjectContext['plan'], can: (permission: string) => boolean) =>
  i.any.some((p) => can(p)) && (!i.feature || featureIncluded(plan?.features, i.feature)) && (!i.withPlan || !!plan);

/* Where the workspace opens: the dashboard, else the first page of the sidebar the member may see. */
export const firstPage = (plan: ProjectContext['plan'], can: (permission: string) => boolean) =>
  SECTIONS.flatMap((s) => s.items).find((i) => navVisible(i, plan, can))?.to ?? null;

export function WorkspaceLayout() {
  const brand = usePlatformInfo();
  const s = useStaff();
  const navigate = useNavigate();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const ctx = s.context!;
  const visible = (i: Item) => navVisible(i, ctx.plan, s.can);
  /* The plan expires within 30 days: every member sees it. */
  const left = ctx.plan && ctx.project.expires_at ? Math.ceil((new Date(ctx.project.expires_at).getTime() - Date.now()) / 86_400_000) : null;
  return (
    <div className="shell">
      <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Workspace">
        <div className="brand">
          <BrandMark name={brand.name} />
          <span className="brand-name">{brand.name}</span>
        </div>
        <div className="project-switch">
          <div className="ps-label">Project</div>
          {s.projects.length > 1 ? (
            <select
              aria-label="Switch project"
              value={ctx.project.id}
              onChange={async (e) => {
                try {
                  await s.selectProject(e.target.value);
                  navigate('/manage');
                } catch (err) {
                  toast(err instanceof Error ? err.message : 'Could not switch', 'error');
                }
              }}
            >
              {s.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          ) : (
            <div className="ps-name">{ctx.project.name}</div>
          )}
          <div className="small ps-roles">{ctx.roles.map((r) => r.name).join(', ')}</div>
        </div>
        {SECTIONS.map((sec) => {
          const items = sec.items.filter(visible);
          if (!items.length) return null;
          return (
            <nav key={sec.title} aria-label={sec.title}>
              <div className="section">{sec.title}</div>
              {items.map((i) => (
                <NavLink key={i.to} to={i.to} end={i.end} onClick={() => setOpen(false)}>
                  {i.label}
                </NavLink>
              ))}
            </nav>
          );
        })}
      </aside>
      {open ? <div className="sidebar-backdrop" onClick={() => setOpen(false)} aria-hidden="true" /> : null}
      <div className="main">
        <header className="topbar">
          <div className="row">
            <button className="btn sm menu-toggle" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Menu">
              ☰
            </button>
            <strong className="topbar-title">{ctx.project.name}</strong>
            <span className="badge">{ctx.project.code}</span>
          </div>
          <div className="row">
            <UserChip name={ctx.user.name} email={ctx.user.email} />
            <NavLink to="/manage/profile" className="btn sm ghost">
              Profile
            </NavLink>
            <SignOutButton
              onSignOut={async () => {
                await s.logout();
                navigate('/manage/login');
              }}
            >
              You will need to sign in again to use the workspace. Anything you have not saved will be lost.
            </SignOutButton>
          </div>
        </header>
        <div className="content" key={s.generation}>
          {left !== null && left <= 30 ? (
            <div className="notice warn mb plan-banner" role="status">
              Your <strong>{ctx.plan!.name}</strong> subscription expires on <strong>{fmtDate(ctx.project.expires_at, false)}</strong> ({daysLeftText({ expired: false, daysLeft: left })}). Contact the platform administrator to renew it.
              {s.can('settings.view') ? <> <NavLink to="/manage/subscription">See the subscription</NavLink></> : null}
            </div>
          ) : null}
          <Outlet />
        </div>
      </div>
    </div>
  );
}

export function Card({ title, actions, children, flush }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; flush?: boolean }) {
  return (
    <section className={`card ${flush ? 'flush' : ''}`}>
      {title || actions ? (
        <div className="card-head" style={flush ? { padding: '14px 18px 0' } : undefined}>
          {title ? <h2>{title}</h2> : <span />}
          {actions ? <div className="row">{actions}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}
