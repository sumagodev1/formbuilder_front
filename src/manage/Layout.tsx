import { Fragment, useCallback, useMemo, useRef, type ReactNode } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useToast } from '../components/ui';
import { personOf } from '../components/activity';
import { ConsoleFrame, type FeedItem, type FrameNavGroup, type SearchHit } from '../components/console/frame';
import { CIcon, type ConsoleIconName } from '../components/console/icons';
import { featureIncluded } from '../engine';
import { usePlatformInfo } from '../platform';
import { describeProjectActivity, type ProjectActivityRow } from './Activity';
import { sapi, type FormSummary } from './common';
import { useStaff, type ProjectContext } from './session';

/*
 * The workspace shell, in the frame it shares with the Super Admin console: the project, a sidebar that shows only what
 * the member's permissions allow, breadcrumbs, search, recent activity and the account menu, and the page.
 * Hiding a link is a convenience; every endpoint behind it checks the permission on the server.
 */
interface Item {
  to: string;
  label: string;
  icon: ConsoleIconName;
  any: string[];
  end?: boolean;
  /* Its module of subscription plans (every sidebar page has one): hidden when the project's plan leaves it out. */
  feature?: string;
}
export const SECTIONS: { title: string; items: Item[] }[] = [
  {
    title: 'Overview',
    items: [
      { to: '/manage', label: 'Dashboard', icon: 'grid', any: ['dashboard.view'], end: true, feature: 'dashboard' },
      { to: '/manage/applications', label: 'Applications', icon: 'inbox', any: ['applications.view'], feature: 'applications' },
      { to: '/manage/progress', label: 'Form progress', icon: 'trendingUp', any: ['progress.view'], feature: 'progress' },
      { to: '/manage/reports', label: 'Reports & analytics', icon: 'barChart', any: ['reports.view'], feature: 'reports' },
    ],
  },
  {
    title: 'Build',
    items: [
      { to: '/manage/forms', label: 'Forms', icon: 'fileText', any: ['forms.view'], feature: 'forms' },
      { to: '/manage/scheduling', label: 'Scheduling', icon: 'calendar', any: ['forms.view'], feature: 'scheduling' },
      { to: '/manage/masters', label: 'Master data', icon: 'database', any: ['masters.view'], feature: 'master_data' },
      { to: '/manage/website', label: 'Website', icon: 'globe', any: ['branding.view', 'branding.edit'], feature: 'website' },
      { to: '/manage/branding', label: 'Form branding', icon: 'palette', any: ['branding.view', 'branding.edit'], feature: 'branding' },
      { to: '/manage/dashboard-settings', label: 'Dashboard settings', icon: 'sliders', any: ['applications.view'], feature: 'dashboard_settings' },
      { to: '/manage/notifications', label: 'Notifications', icon: 'mail', any: ['notifications.view'], feature: 'notifications' },
    ],
  },
  {
    title: 'Administration',
    items: [
      { to: '/manage/users', label: 'Users', icon: 'users', any: ['users.view'], feature: 'users' },
      { to: '/manage/roles', label: 'Roles & permissions', icon: 'shield', any: ['roles.view'], feature: 'custom_roles' },
      { to: '/manage/activity', label: 'Activity log', icon: 'activity', any: ['audit.view'], feature: 'activity_log' },
      { to: '/manage/trash', label: 'Trash', icon: 'trash', any: ['applications.restore', 'applications.purge'], feature: 'trash' },
      { to: '/manage/exports', label: 'Exports', icon: 'download', any: ['applications.export'], feature: 'exports' },
      { to: '/manage/settings', label: 'Settings', icon: 'settings', any: ['settings.view'], feature: 'settings' },
    ],
  },
];

/* A sidebar link: a permission of the member, and a module of the project's plan (if it has a plan). */
export const navVisible = (i: Item, plan: ProjectContext['plan'], can: (permission: string) => boolean) =>
  i.any.some((p) => can(p)) && (!i.feature || featureIncluded(plan?.features, i.feature));

/* Where the workspace opens: the dashboard, else the first page of the sidebar the member may see. */
export const firstPage = (plan: ProjectContext['plan'], can: (permission: string) => boolean) =>
  SECTIONS.flatMap((s) => s.items).find((i) => navVisible(i, plan, can))?.to ?? null;

/* Pages that are not in the sidebar. */
const OTHER_PAGES: Record<string, string> = { profile: 'Profile', security: 'Security' };
const DETAILS: Record<string, string> = { forms: 'Form', applications: 'Application', masters: 'List' };

/* The breadcrumbs of a workspace page: the project, the section, and the item it shows. */
export function workspaceCrumbs(pathname: string, project: string): { label: string; to?: string }[] {
  const parts = pathname.replace(/^\/manage\/?/, '').split('/').filter(Boolean);
  const out: { label: string; to?: string }[] = [{ label: project, to: '/manage' }];
  const section = parts[0];
  if (!section) return [...out, { label: 'Dashboard' }];
  const label = SECTIONS.flatMap((s) => s.items).find((i) => i.to === `/manage/${section}`)?.label ?? OTHER_PAGES[section] ?? 'Dashboard';
  if (parts.length === 1) return [...out, { label }];
  return [...out, { label, to: `/manage/${section}` }, { label: DETAILS[section] ?? 'Details' }];
}

/* The page stays mounted while only its tab changes (/manage/forms/:id/:tab), so unsaved work survives. */
const pageKeyOf = (pathname: string) => pathname.split('/').slice(0, 4).join('/');

const RAIL_KEY = 'forms.workspace.rail';

export function WorkspaceLayout() {
  const brand = usePlatformInfo();
  const s = useStaff();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const ctx = s.context!;
  const nav = useMemo<FrameNavGroup[]>(
    () =>
      SECTIONS.map((sec) => ({ title: sec.title, items: sec.items.filter((i) => navVisible(i, ctx.plan, s.can)).map(({ to, label, icon, end }) => ({ to, label, icon, end })) })).filter((g) => g.items.length),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ctx.plan, ctx.permissions],
  );

  /* Search: the project's forms (loaded when first searched, again after a switch of project), and the applications. */
  const forms = useRef<{ project: string; list: FormSummary[] } | null>(null);
  const projectId = ctx.project.id;
  const canForms = s.can('forms.view') && s.inPlan('forms');
  const canApplications = s.can('applications.view') && s.inPlan('applications');
  const find = useCallback(
    async (term: string): Promise<SearchHit[]> => {
      const hits: SearchHit[] = [];
      if (canForms) {
        if (forms.current?.project !== projectId) forms.current = { project: projectId, list: (await sapi<FormSummary[]>('/manage/forms')).data };
        const t = term.toLowerCase();
        for (const f of forms.current.list.filter((x) => x.name.toLowerCase().includes(t) || x.slug.toLowerCase().includes(t)).slice(0, 6))
          hits.push({ key: f.id, to: `/manage/forms/${f.id}`, label: f.name, meta: f.slug, icon: 'fileText', group: 'Forms' });
      }
      if (canApplications) hits.push({ key: `search:${term}`, to: `/manage/applications?search=${encodeURIComponent(term)}`, label: `Applications matching “${term}”`, icon: 'inbox', group: 'Applications' });
      return hits;
    },
    [canForms, canApplications, projectId],
  );
  /* Recent activity of the project, for those who may read its activity log. */
  const canAudit = s.can('audit.view') && s.inPlan('activity_log');
  const loadActivity = useCallback(
    async (): Promise<FeedItem[]> =>
      (await sapi<ProjectActivityRow[]>('/manage/audit', { query: { page: 1, limit: 6 } })).data.map((r) => ({
        id: r.id,
        who: r.actor_kind === 'CANDIDATE' ? 'An applicant' : r.actor_kind === 'SYSTEM' ? 'The system' : personOf(r.actor_label)?.name || (r.actor_kind === 'PLATFORM' ? 'A Super Admin' : 'Someone'),
        text: describeProjectActivity(r, { can: s.can }).text,
        when: r.created_at,
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ctx.permissions],
  );

  return (
    <ConsoleFrame
      sideLabel="Workspace"
      home="/manage"
      subtitle="Project workspace"
      theme={brand.workspaceTheme}
      railKey={RAIL_KEY}
      nav={nav}
      beforeNav={(rail) => <ProjectCard rail={rail} />}
      crumbs={workspaceCrumbs(pathname, ctx.project.name)}
      pageKey={pageKeyOf(pathname)}
      search={{ label: 'Search the workspace', inputLabel: canForms ? 'Search forms and pages' : 'Search pages', more: [{ to: '/manage/profile', label: 'Profile', icon: 'user' }], find }}
      bell={canAudit ? { label: 'Recent project activity', viewAll: '/manage/activity', load: loadActivity } : undefined}
      account={{ name: ctx.user.name, email: ctx.user.email, links: [{ to: '/manage/profile', label: 'Profile', icon: 'user' }] }}
      signOut={{
        body: 'You will need to sign in again to use the workspace. Anything you have not saved will be lost.',
        run: async () => {
          await s.logout();
          navigate('/manage/login');
        },
      }}
    >
      <Fragment key={s.generation}>
        <Outlet />
      </Fragment>
    </ConsoleFrame>
  );
}

/* The project being worked on: its name, code and the member's roles; a member of several projects switches here. */
function ProjectCard({ rail }: { rail: boolean }) {
  const s = useStaff();
  const navigate = useNavigate();
  const toast = useToast();
  const ctx = s.context!;
  const several = s.projects.length > 1;
  const roles = ctx.roles.map((r) => r.name).join(', ');
  return (
    <div className={`sa-project${several ? ' can-switch' : ''}`} title={rail ? `${ctx.project.name} (${ctx.project.code})` : undefined}>
      <span className={`sa-pav t${tintOf(ctx.project.id)}`} aria-hidden="true">
        {(ctx.project.name.trim().charAt(0) || '?').toUpperCase()}
      </span>
      <span className="sa-project-txt">
        <small>Project</small>
        <strong>{ctx.project.name}</strong>
        <span className="sa-project-meta">
          <span className="sa-project-code">{ctx.project.code}</span>
          {roles ? <span title={roles}>{roles}</span> : null}
        </span>
      </span>
      {several ? (
        <>
          <CIcon name="chevronDown" size={16} className="sa-project-chev" />
          <select
            className="sa-project-select"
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
        </>
      ) : null}
    </div>
  );
}

/* The same tint for a project as its tile in the Super Admin console. */
const tintOf = (id: string) => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 0) % 5;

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
