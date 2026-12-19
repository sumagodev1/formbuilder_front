import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { api, keys, type Options } from '../../api';
import { Spinner } from '../../components/ui';
import { usePlatformInfo } from '../../platform';
import { personOf } from '../../components/activity';
import { ConsoleFrame, type FeedItem, type FrameNavItem, type SearchHit } from '../../components/console/frame';
import { describeActivity, type ActivityRow } from '../Activity';
import { usePlatform, useSubscriptions } from '../SuperAdmin';

/*
 * The Super Admin console: its sections, breadcrumbs, search (projects and pages), recent platform activity and the
 * account menu, in the frame it shares with the project workspace (components/console/frame).
 */
const papi = <T,>(path: string, opts: Omit<Options, 'auth'> = {}) => api<T>(path, { ...opts, auth: keys.platform });

/* ------------------------------------------------------------------------------------------- navigation */

export const NAV: { title: string; items: FrameNavItem[] }[] = [
  {
    title: 'Workspace',
    items: [
      { to: '/super-admin', label: 'Dashboard', icon: 'grid', end: true },
      { to: '/super-admin/projects', label: 'Projects', icon: 'folder' },
      { to: '/super-admin/plans', label: 'Subscription plans', icon: 'card' },
      { to: '/super-admin/people', label: 'People', icon: 'users' },
    ],
  },
  {
    title: 'Administration',
    items: [
      { to: '/super-admin/project-admins', label: 'Project admins', icon: 'userCheck' },
      { to: '/super-admin/admin-roles', label: 'Roles & permissions', icon: 'shield' },
      { to: '/super-admin/access', label: 'Access management', icon: 'key' },
      { to: '/super-admin/sessions', label: 'Sessions', icon: 'layers' },
      { to: '/super-admin/admin-security', label: 'Security & 2FA', icon: 'lock' },
      { to: '/super-admin/security-log', label: 'Audit log', icon: 'fileText' },
    ],
  },
  {
    title: 'Platform',
    items: [
      { to: '/super-admin/admins', label: 'Super admins', icon: 'crown' },
      { to: '/super-admin/activity', label: 'Platform activity', icon: 'activity' },
      { to: '/super-admin/settings', label: 'Platform settings', icon: 'settings' },
    ],
  },
];
/* Without subscriptions the plans are in no menu, nor in the search (it offers the pages of the menu). */
const NAV_WITHOUT_PLANS = NAV.map((g) => ({ ...g, items: g.items.filter((i) => i.to !== '/super-admin/plans') }));
/* Pages reached from the account menu or a button rather than the sidebar; search finds them too. */
const MORE: FrameNavItem[] = [
  { to: '/super-admin/security', label: 'My password', icon: 'keyRound' },
  { to: '/super-admin/projects/new', label: 'New project', icon: 'plus' },
  { to: '/super-admin/people/settings', label: 'People settings', icon: 'settings' },
];

const SECTIONS: Record<string, string> = {
  projects: 'Projects',
  plans: 'Subscription plans',
  people: 'People',
  'project-admins': 'Project admins',
  'admin-roles': 'Roles & permissions',
  access: 'Access management',
  sessions: 'Sessions',
  'admin-security': 'Security & 2FA',
  'security-log': 'Audit log',
  admins: 'Super admins',
  activity: 'Platform activity',
  settings: 'Platform settings',
  security: 'My password',
};
const DETAILS: Record<string, (segment: string) => string> = {
  projects: (s) => (s === 'new' ? 'New project' : 'Project details'),
  plans: (s) => (s === 'new' ? 'New plan' : 'Edit plan'),
  people: (s) => (s === 'settings' ? 'Settings' : 'Person'),
  'project-admins': () => 'Administrator',
};

export function crumbsOf(pathname: string): { label: string; to?: string }[] {
  const parts = pathname.replace(/^\/super-admin\/?/, '').split('/').filter(Boolean);
  const out: { label: string; to?: string }[] = [{ label: 'Platform', to: '/super-admin' }];
  const section = parts[0];
  if (!section) return [...out, { label: 'Dashboard' }];
  const label = SECTIONS[section] ?? 'Dashboard';
  if (parts.length === 1) return [...out, { label }];
  return [...out, { label, to: `/super-admin/${section}` }, { label: DETAILS[section]?.(parts[1]!) ?? 'Details' }];
}

/* ------------------------------------------------------------------------------- the dashboard's numbers */

export interface TopProject {
  id: string;
  name: string;
  code: string;
  status: string;
  expired: boolean;
  submissions: number;
  drafts: number;
  last_activity: string | null;
}
export interface DashboardData {
  totals: Record<string, number>;
  topProjects: TopProject[];
}
interface Stats {
  data: DashboardData | null;
  error: unknown;
  refresh: () => Promise<void>;
}
const StatsCtx = createContext<Stats>({ data: null, error: null, refresh: async () => undefined });
/* The platform totals, kept by the console between pages and refreshed by the dashboard each time it is opened. */
export const useConsoleStats = () => useContext(StatsCtx);

function useStatsSource(): Stats {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<unknown>(null);
  const inflight = useRef<Promise<void> | null>(null);
  const refresh = useCallback(() => {
    /* The console and the dashboard ask at the same moment when the dashboard is the first page: one request. */
    if (inflight.current) return inflight.current;
    const run = papi<DashboardData>('/platform/dashboard')
      .then(
        (r) => {
          setData(r.data);
          setError(null);
        },
        (e: unknown) => setError(e),
      )
      .finally(() => {
        inflight.current = null;
      });
    inflight.current = run;
    return run;
  }, []);
  return useMemo(() => ({ data, error, refresh }), [data, error, refresh]);
}

/* --------------------------------------------------------------------------------------------- the frame */

export { Panel, RowMenu, timeAgo } from '../../components/console/frame';

const RAIL_KEY = 'forms.console.rail';

const findProjects = async (term: string): Promise<SearchHit[]> =>
  (await papi<{ id: string; name: string; code: string }[]>('/platform/projects', { query: { page: 1, limit: 6, search: term } })).data.map((p) => ({
    key: p.id,
    to: `/super-admin/projects/${p.id}`,
    label: p.name,
    meta: p.code,
    icon: 'folder',
    group: 'Projects',
  }));

const loadActivity = async (): Promise<FeedItem[]> =>
  (await papi<ActivityRow[]>('/platform/audit', { query: { page: 1, limit: 6 } })).data.map((r) => ({
    id: r.id,
    who: personOf(r.actor_label)?.name || 'The platform',
    text: describeActivity(r).text,
    when: r.created_at,
    where: r.project_name,
  }));

export function ConsoleLayout() {
  const p = usePlatform();
  const subscriptions = useSubscriptions();
  const brand = usePlatformInfo();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const stats = useStatsSource();
  if (p.loading) return <Spinner />;
  if (!p.admin) return <Navigate to="/super-admin/login" replace />;
  return (
    <StatsCtx.Provider value={stats}>
      <ConsoleFrame
        sideLabel="Super Admin"
        home="/super-admin"
        subtitle="Super Admin console"
        theme={brand.consoleTheme}
        railKey={RAIL_KEY}
        nav={subscriptions ? NAV : NAV_WITHOUT_PLANS}
        crumbs={crumbsOf(pathname)}
        search={{ label: 'Search the console', inputLabel: 'Search projects and pages', more: MORE, find: findProjects }}
        bell={{ label: 'Recent platform activity', viewAll: '/super-admin/activity', load: loadActivity }}
        account={{ name: p.admin.name, email: p.admin.email, links: [{ to: '/super-admin/security', label: 'My password', icon: 'keyRound' }] }}
        signOut={{
          body: 'You will need to sign in again to use the console. Anything you have not saved will be lost.',
          run: async () => {
            await p.signOut();
            navigate('/super-admin/login');
          },
        }}
      >
        <Outlet />
      </ConsoleFrame>
    </StatsCtx.Provider>
  );
}
