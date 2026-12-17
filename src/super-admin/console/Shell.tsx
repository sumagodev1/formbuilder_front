import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { api, keys, type Options } from '../../api';
import { BrandMark, Confirm, DialogHost, ErrorBox, Spinner, initialOf } from '../../components/ui';
import { isLightColour, usePlatformInfo } from '../../platform';
import { personOf } from '../../components/activity';
import { describeActivity, type ActivityRow } from '../Activity';
import { usePlatform } from '../SuperAdmin';
import { CIcon, type ConsoleIconName } from './icons';
import './console.css';

/*
 * The frame of the Super Admin console: a sidebar of grouped sections (it folds to icons on a wide screen and slides in
 * on a phone), a header with breadcrumbs, search (Ctrl K), recent activity and the account menu, and the page. Its
 * styles are scoped under .sa, so the project workspace that shares the same building blocks is not affected.
 */
const papi = <T,>(path: string, opts: Omit<Options, 'auth'> = {}) => api<T>(path, { ...opts, auth: keys.platform });

/* ------------------------------------------------------------------------------------------- navigation */

interface NavItem {
  to: string;
  label: string;
  icon: ConsoleIconName;
  end?: boolean;
}
export const NAV: { title: string; items: NavItem[] }[] = [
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
/* Pages reached from the account menu or a button rather than the sidebar; search finds them too. */
const MORE: NavItem[] = [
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

/* ------------------------------------------------------------------------------------------------ helpers */

/* Closes a menu on a click outside it or Escape. */
function useDismiss(ref: RefObject<HTMLElement>, open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [ref, open, close]);
}

export function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

const INTER_URL = 'https://fonts.googleapis.com/css2?family=Inter:wght@400..700&display=swap';
function loadInter() {
  if (document.getElementById('font-inter')) return;
  const link = document.createElement('link');
  link.id = 'font-inter';
  link.rel = 'stylesheet';
  link.href = INTER_URL;
  document.head.appendChild(link);
}

const RAIL_KEY = 'forms.console.rail';

/* --------------------------------------------------------------------------------------------- the frame */

export function ConsoleLayout() {
  const p = usePlatform();
  const brand = usePlatformInfo();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const stats = useStatsSource();
  const [rail, setRail] = useState(() => {
    try {
      return window.localStorage.getItem(RAIL_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [drawer, setDrawer] = useState(false);
  const [search, setSearch] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [host, setHost] = useState<HTMLElement | null>(null);

  useEffect(loadInter, []);
  useEffect(() => setDrawer(false), [pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearch((o) => !o);
      } else if (e.key === 'Escape') setDrawer(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (p.loading) return <Spinner />;
  /* Platform settings choose the sidebar: white, or in the sidebar colour (with dark text when that colour is light). */
  const coloured = brand.consoleTheme === 'COLOURED';
  if (!p.admin) return <Navigate to="/super-admin/login" replace />;

  const narrow = () => !!window.matchMedia?.('(max-width: 900px)').matches;
  const toggle = () => {
    if (narrow()) return setDrawer((d) => !d);
    setRail((r) => {
      try {
        window.localStorage.setItem(RAIL_KEY, r ? '0' : '1');
      } catch {
        /* private mode: the choice lasts for this page only */
      }
      return !r;
    });
  };
  return (
    <DialogHost.Provider value={host}>
      <StatsCtx.Provider value={stats}>
        <div className={`sa${rail ? ' is-rail' : ''}${drawer ? ' is-drawer' : ''}${coloured ? ` is-coloured${isLightColour(brand.sidebarColor) ? ' is-ink-dark' : ''}` : ''}`}>
          <aside className="sa-side" aria-label="Super Admin">
            <Link className="sa-brand" to="/super-admin" title={brand.name}>
              <BrandMark name={brand.name} />
              <span className="sa-brand-txt">
                <strong>{brand.name}</strong>
                <small>Super Admin console</small>
              </span>
            </Link>
            <nav className="sa-nav" aria-label="Sections">
              {NAV.map((g) => (
                <div className="sa-nav-group" key={g.title}>
                  <p className="sa-nav-title">{g.title}</p>
                  {g.items.map((item) => (
                    <NavLink key={item.to} to={item.to} end={item.end} className="sa-nav-link" title={rail ? item.label : undefined}>
                      <CIcon name={item.icon} size={19} />
                      <span className="sa-nav-label">{item.label}</span>
                    </NavLink>
                  ))}
                </div>
              ))}
            </nav>
            <div className="sa-side-foot">
              <AccountMenu name={p.admin.name} email={p.admin.email} placement="up" onSignOut={() => setSigningOut(true)} />
            </div>
          </aside>
          {drawer ? <div className="sa-scrim" onClick={() => setDrawer(false)} aria-hidden="true" /> : null}
          <div className="sa-main">
            <header className="sa-head">
              <button type="button" className="sa-iconbtn sa-toggle" onClick={toggle} aria-label={rail ? 'Expand the sidebar' : 'Collapse the sidebar'} aria-expanded={drawer || !rail} title="Menu">
                <CIcon name="menu" size={20} />
              </button>
              <Crumbs pathname={pathname} />
              <div className="sa-head-end">
                <button type="button" className="sa-search" onClick={() => setSearch(true)} aria-label="Search the console">
                  <CIcon name="search" size={17} />
                  <span className="sa-search-txt">Search anything…</span>
                  <kbd>{isMac() ? '⌘ K' : 'Ctrl K'}</kbd>
                </button>
                <ActivityBell />
                <AccountMenu name={p.admin.name} email={p.admin.email} placement="down" compact onSignOut={() => setSigningOut(true)} />
              </div>
            </header>
            <main className="sa-content" id="sa-main">
              <div className="sa-page" key={pathname}>
                <Outlet />
              </div>
            </main>
          </div>
          {search ? <SearchPalette onClose={() => setSearch(false)} /> : null}
          {signingOut ? (
            <Confirm
              title="Sign out"
              confirmLabel="Sign out"
              cancelLabel="Stay signed in"
              onConfirm={async () => {
                await p.signOut();
                navigate('/super-admin/login');
              }}
              onClose={() => setSigningOut(false)}
            >
              You will need to sign in again to use the console. Anything you have not saved will be lost.
            </Confirm>
          ) : null}
          <div ref={setHost} className="sa-dialogs" />
        </div>
      </StatsCtx.Provider>
    </DialogHost.Provider>
  );
}

function Crumbs({ pathname }: { pathname: string }) {
  const crumbs = crumbsOf(pathname);
  return (
    <nav className="sa-crumbs" aria-label="Breadcrumb">
      <ol>
        {crumbs.map((c, i) => (
          <li key={`${c.label}-${i}`}>
            {c.to && i < crumbs.length - 1 ? <Link to={c.to}>{c.label}</Link> : <span aria-current="page">{c.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/* ------------------------------------------------------------------------------------------ account menu */

function AccountMenu({ name, email, placement, compact, onSignOut }: { name: string; email: string; placement: 'up' | 'down'; compact?: boolean; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);
  const menuId = useId();
  return (
    <div className={`sa-account${compact ? ' is-compact' : ''}`} ref={ref}>
      <button type="button" className="sa-account-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" aria-controls={menuId} aria-label={compact ? `Account: ${name}` : undefined}>
        <span className="sa-avatar" aria-hidden="true">{initialOf(name || email)}</span>
        {compact ? null : (
          <>
            <span className="sa-account-txt">
              <strong>{name}</strong>
              <small>{email}</small>
            </span>
            <CIcon name={placement === 'up' ? 'chevronUp' : 'chevronDown'} size={16} className="sa-account-chev" />
          </>
        )}
      </button>
      {open ? (
        <div className={`sa-menu sa-menu-${placement}`} role="menu" id={menuId}>
          <div className="sa-menu-head">
            <strong>{name}</strong>
            <small>{email}</small>
          </div>
          <Link role="menuitem" className="sa-menu-item" to="/super-admin/security" onClick={close}>
            <CIcon name="keyRound" size={16} />
            My password
          </Link>
          <button
            type="button"
            role="menuitem"
            className="sa-menu-item is-danger"
            onClick={() => {
              close();
              onSignOut();
            }}
          >
            <CIcon name="logOut" size={16} />
            Sign out
          </button>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------------------------- recent activity */

function ActivityBell() {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<ActivityRow[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);
  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    setError(null);
    papi<ActivityRow[]>('/platform/audit', { query: { page: 1, limit: 6 } }).then(
      (r) => live && setRows(r.data),
      (e: unknown) => live && setError(e),
    );
    return () => {
      live = false;
    };
  }, [open]);
  return (
    <div className="sa-bell" ref={ref}>
      <button type="button" className="sa-iconbtn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog" aria-label="Recent platform activity" title="Recent activity">
        <CIcon name="bell" size={20} />
      </button>
      {open ? (
        <div className="sa-pop" role="dialog" aria-label="Recent platform activity">
          <div className="sa-pop-head">
            <strong>Recent activity</strong>
            <Link to="/super-admin/activity" onClick={close}>
              View all
            </Link>
          </div>
          {error ? (
            <div className="sa-pop-body">
              <ErrorBox error={error} />
            </div>
          ) : !rows ? (
            <div className="sa-pop-body">
              {[0, 1, 2].map((i) => (
                <div className="sa-feed-skel" key={i}>
                  <span className="sa-skel sa-skel-round" />
                  <span className="sa-skel" />
                </div>
              ))}
            </div>
          ) : !rows.length ? (
            <p className="sa-pop-empty">No activity yet.</p>
          ) : (
            <ul className="sa-feed">
              {rows.map((r) => {
                const who = personOf(r.actor_label)?.name || 'The platform';
                return (
                  <li key={r.id}>
                    <span className="sa-avatar sm" aria-hidden="true">{initialOf(who)}</span>
                    <span className="sa-feed-txt">
                      <b>{who}</b>
                      <span>{describeActivity(r).text}</span>
                      <small>
                        {timeAgo(r.created_at)}
                        {r.project_name ? ` · ${r.project_name}` : ''}
                      </small>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------- search */

interface Hit {
  key: string;
  to: string;
  label: string;
  meta?: string;
  icon: ConsoleIconName;
  group: 'Projects' | 'Pages';
}

function SearchPalette({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [projects, setProjects] = useState<{ id: string; name: string; code: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const before = useRef<HTMLElement | null>(typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null);

  useEffect(() => () => before.current?.focus?.(), []);
  useEffect(() => {
    const term = q.trim();
    if (!term) {
      setProjects([]);
      setLoading(false);
      return undefined;
    }
    setLoading(true);
    let live = true;
    const t = window.setTimeout(() => {
      papi<{ id: string; name: string; code: string }[]>('/platform/projects', { query: { page: 1, limit: 6, search: term } }).then(
        (r) => live && (setProjects(r.data), setLoading(false)),
        () => live && (setProjects([]), setLoading(false)),
      );
    }, 180);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [q]);

  const hits = useMemo<Hit[]>(() => {
    const term = q.trim().toLowerCase();
    const pages = [...NAV.flatMap((g) => g.items), ...MORE]
      .filter((p) => !term || p.label.toLowerCase().includes(term))
      .map<Hit>((p) => ({ key: p.to, to: p.to, label: p.label, icon: p.icon, group: 'Pages' }));
    const found = projects.map<Hit>((p) => ({ key: p.id, to: `/super-admin/projects/${p.id}`, label: p.name, meta: p.code, icon: 'folder', group: 'Projects' }));
    return [...found, ...pages];
  }, [q, projects]);
  useEffect(() => setActive(0), [q, projects]);

  const go = (h: Hit | undefined) => {
    if (!h) return;
    onClose();
    navigate(h.to);
  };
  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(hits.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      go(hits[active]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };
  useEffect(() => {
    boxRef.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [active]);

  let last: string | null = null;
  return (
    <div className="sa-cmd-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sa-cmd" role="dialog" aria-modal="true" aria-label="Search the console" ref={boxRef}>
        <div className="sa-cmd-input">
          <CIcon name="search" size={18} />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            placeholder="Search projects and pages…"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={hits[active] ? `${listId}-${active}` : undefined}
            aria-autocomplete="list"
            aria-label="Search projects and pages"
          />
          {loading ? <span className="sa-spin" aria-hidden="true" /> : <kbd>Esc</kbd>}
        </div>
        <ul className="sa-cmd-list" id={listId} role="listbox" aria-label="Results">
          {hits.map((h, i) => {
            const head = h.group !== last ? h.group : null;
            last = h.group;
            return (
              <li key={`${h.group}-${h.key}`} role="presentation">
                {head ? <p className="sa-cmd-group">{head}</p> : null}
                <div
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  data-i={i}
                  className={`sa-cmd-hit${i === active ? ' is-active' : ''}`}
                  onMouseMove={() => setActive(i)}
                  onClick={() => go(h)}
                >
                  <CIcon name={h.icon} size={17} />
                  <span className="sa-cmd-label">{h.label}</span>
                  {h.meta ? <span className="sa-cmd-meta">{h.meta}</span> : null}
                  <CIcon name="corner" size={15} className="sa-cmd-enter" />
                </div>
              </li>
            );
          })}
          {!hits.length && !loading ? <li className="sa-cmd-empty">Nothing matches “{q}”.</li> : null}
        </ul>
        <div className="sa-cmd-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> to move</span>
          <span><kbd>Enter</kbd> to open</span>
          <span><kbd>Esc</kbd> to close</span>
        </div>
      </div>
    </div>
  );
}

/* The ⋯ menu of a table row: links to what can be done with the row. */
export function RowMenu({ label, items }: { label: string; items: { label: string; to: string; icon: ConsoleIconName }[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);
  return (
    <div className="sa-rowmenu" ref={ref}>
      <button type="button" className="sa-iconbtn sm" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label={label}>
        <CIcon name="more" size={18} />
      </button>
      {open ? (
        <div className="sa-menu sa-menu-down sa-menu-end" role="menu">
          {items.map((item) => (
            <Link key={item.label} role="menuitem" className="sa-menu-item" to={item.to} onClick={close}>
              <CIcon name={item.icon} size={16} />
              {item.label}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* A section card of the console with a heading row (title, optional action). */
export function Panel({ title, action, className, children }: { title: ReactNode; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`sa-panel${className ? ` ${className}` : ''}`}>
      <header className="sa-panel-head">
        <h2>{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}
