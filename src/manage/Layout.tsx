import { useState, type ReactNode } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useToast } from '../components/ui';
import { usePlatformInfo } from '../platform';
import { useStaff } from './session';

/*
 * The workspace shell: the project switcher, a sidebar that shows only what the member's permissions allow, and the page.
 * Hiding a link is a convenience; every endpoint behind it checks the permission on the server.
 */
interface Item {
  to: string;
  label: string;
  any: string[];
  end?: boolean;
}
const SECTIONS: { title: string; items: Item[] }[] = [
  {
    title: 'Overview',
    items: [
      { to: '/manage', label: 'Dashboard', any: ['dashboard.view'], end: true },
      { to: '/manage/applications', label: 'Applications', any: ['applications.view'] },
      { to: '/manage/progress', label: 'Form progress', any: ['progress.view'] },
      { to: '/manage/reports', label: 'Reports & analytics', any: ['reports.view'] },
    ],
  },
  {
    title: 'Build',
    items: [
      { to: '/manage/forms', label: 'Forms', any: ['forms.view'] },
      { to: '/manage/scheduling', label: 'Scheduling', any: ['forms.view'] },
      { to: '/manage/masters', label: 'Master data', any: ['masters.view'] },
      { to: '/manage/website', label: 'Website', any: ['branding.view', 'branding.edit'] },
      { to: '/manage/branding', label: 'Form branding', any: ['branding.view', 'branding.edit'] },
      { to: '/manage/dashboard-settings', label: 'Dashboard settings', any: ['applications.view'] },
      { to: '/manage/notifications', label: 'Notifications', any: ['notifications.view'] },
    ],
  },
  {
    title: 'Administration',
    items: [
      { to: '/manage/users', label: 'Users', any: ['users.view'] },
      { to: '/manage/roles', label: 'Roles & permissions', any: ['roles.view'] },
      { to: '/manage/activity', label: 'Activity log', any: ['audit.view'] },
      { to: '/manage/trash', label: 'Trash', any: ['applications.restore', 'applications.purge'] },
      { to: '/manage/exports', label: 'Exports', any: ['applications.export'] },
      { to: '/manage/settings', label: 'Settings', any: ['settings.view'] },
    ],
  },
];

export function WorkspaceLayout() {
  const brand = usePlatformInfo();
  const s = useStaff();
  const navigate = useNavigate();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const ctx = s.context!;
  const visible = (i: Item) => i.any.some((p) => s.can(p));
  return (
    <div className="shell">
      <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Workspace">
        <div className="brand">
          {brand.name}
        </div>
        <div className="project-switch">
          <div className="small" style={{ color: '#e6b98e' }}>Project</div>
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
            <div style={{ color: '#fff', fontWeight: 600 }}>{ctx.project.name}</div>
          )}
          <div className="small" style={{ color: '#e6b98e', marginTop: 4 }}>{ctx.roles.map((r) => r.name).join(', ')}</div>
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
      <div className="main">
        <header className="topbar">
          <div className="row">
            <button className="btn sm menu-toggle" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Menu">
              ☰
            </button>
            <strong>{ctx.project.name}</strong>
            <span className="badge">{ctx.project.code}</span>
          </div>
          <div className="row">
            <span className="small muted">{ctx.user.email}</span>
            <NavLink to="/manage/profile" className="btn sm ghost">
              Profile
            </NavLink>
            <button
              className="btn sm"
              onClick={async () => {
                await s.logout();
                navigate('/manage/login');
              }}
            >
              Sign out
            </button>
          </div>
        </header>
        <div className="content" key={s.generation}>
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
