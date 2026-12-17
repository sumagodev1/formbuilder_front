import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { BrandMark, Confirm, DialogHost, ErrorBox, initialOf } from '../ui';
import { isLightColour, usePlatformInfo } from '../../platform';
import { CIcon, type ConsoleIconName } from './icons';
import './console.css';

/*
 * The frame shared by the Super Admin console and the project workspace: a sidebar of grouped sections (it folds to icons
 * on a wide screen and slides in on a phone), a header with breadcrumbs, search (Ctrl K), recent activity and the
 * account menu, and the page. Its styles are scoped under .sa; the shared building blocks (cards, tables, buttons…)
 * take the console look inside it, and dialogs open inside it too (DialogHost) so they match.
 */

export interface FrameNavItem {
  to: string;
  label: string;
  icon: ConsoleIconName;
  end?: boolean;
}
export interface FrameNavGroup {
  title: string;
  items: FrameNavItem[];
}
export interface Crumb {
  label: string;
  to?: string;
}
export interface SearchHit {
  key: string;
  to: string;
  label: string;
  meta?: string;
  icon: ConsoleIconName;
  group: string;
}
export interface FeedItem {
  id: string | number;
  who: string;
  text: ReactNode;
  when: string;
  where?: string | null;
}
export interface FrameSearch {
  /* The header button and the dialog: "Search the console". */
  label: string;
  /* The input: "Search projects and pages". */
  inputLabel: string;
  /* Pages to offer besides the sidebar's (reached from a menu or a button). */
  more?: FrameNavItem[];
  /* Things found by the term (projects, forms…), listed before the pages. */
  find?: (term: string) => Promise<SearchHit[]>;
}
export interface FrameBell {
  /* "Recent platform activity". */
  label: string;
  viewAll: string;
  load: () => Promise<FeedItem[]>;
}

/* ------------------------------------------------------------------------------------------------ helpers */

/* Closes a menu on a click outside it or Escape. */
export function useDismiss(ref: RefObject<HTMLElement>, open: boolean, close: () => void) {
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

/* ---------------------------------------------------------------------------------------------- the frame */

export interface FrameProps {
  /* The sidebar's name for screen readers: "Super Admin", "Workspace". */
  sideLabel: string;
  home: string;
  subtitle: string;
  /* Platform settings: a white sidebar, or one in the sidebar colour. */
  theme: 'LIGHT' | 'COLOURED';
  /* Where the folded state of the sidebar is remembered. */
  railKey: string;
  nav: FrameNavGroup[];
  /* Above the sections (the workspace's project); told whether the sidebar is folded. */
  beforeNav?: (rail: boolean) => ReactNode;
  crumbs: Crumb[];
  search: FrameSearch;
  bell?: FrameBell;
  account: { name: string; email: string; links: FrameNavItem[] };
  signOut: { body: ReactNode; run: () => Promise<void> };
  /* The page is mounted again (and fades in) when this changes: the address by default. */
  pageKey?: string;
  children: ReactNode;
}

export function ConsoleFrame({ sideLabel, home, subtitle, theme, railKey, nav, beforeNav, crumbs, search, bell, account, signOut, pageKey, children }: FrameProps) {
  const brand = usePlatformInfo();
  const { pathname } = useLocation();
  const [rail, setRail] = useState(() => {
    try {
      return window.localStorage.getItem(railKey) === '1';
    } catch {
      return false;
    }
  });
  const [drawer, setDrawer] = useState(false);
  const [searching, setSearching] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [host, setHost] = useState<HTMLElement | null>(null);

  useEffect(loadInter, []);
  useEffect(() => setDrawer(false), [pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearching((o) => !o);
      } else if (e.key === 'Escape') setDrawer(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /* The coloured sidebar has dark text when its colour is light. */
  const coloured = theme === 'COLOURED';
  const narrow = () => !!window.matchMedia?.('(max-width: 900px)').matches;
  const toggle = () => {
    if (narrow()) return setDrawer((d) => !d);
    setRail((r) => {
      try {
        window.localStorage.setItem(railKey, r ? '0' : '1');
      } catch {
        /* private mode: the choice lasts for this page only */
      }
      return !r;
    });
  };
  return (
    <DialogHost.Provider value={host}>
      <div className={`sa${rail ? ' is-rail' : ''}${drawer ? ' is-drawer' : ''}${coloured ? ` is-coloured${isLightColour(brand.sidebarColor) ? ' is-ink-dark' : ''}` : ''}`}>
        <aside className="sa-side" aria-label={sideLabel}>
          <Link className="sa-brand" to={home} title={brand.name}>
            <BrandMark name={brand.name} />
            <span className="sa-brand-txt">
              <strong>{brand.name}</strong>
              <small>{subtitle}</small>
            </span>
          </Link>
          {beforeNav?.(rail)}
          <nav className="sa-nav" aria-label="Sections">
            {nav.map((g) => (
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
            <AccountMenu {...account} placement="up" onSignOut={() => setSigningOut(true)} />
          </div>
        </aside>
        {drawer ? <div className="sa-scrim" onClick={() => setDrawer(false)} aria-hidden="true" /> : null}
        <div className="sa-main">
          <header className="sa-head">
            <button type="button" className="sa-iconbtn sa-toggle" onClick={toggle} aria-label={rail ? 'Expand the sidebar' : 'Collapse the sidebar'} aria-expanded={drawer || !rail} title="Menu">
              <CIcon name="menu" size={20} />
            </button>
            <Crumbs crumbs={crumbs} />
            <div className="sa-head-end">
              <button type="button" className="sa-search" onClick={() => setSearching(true)} aria-label={search.label}>
                <CIcon name="search" size={17} />
                <span className="sa-search-txt">Search anything…</span>
                <kbd>{isMac() ? '⌘ K' : 'Ctrl K'}</kbd>
              </button>
              {bell ? <ActivityBell {...bell} /> : null}
              <AccountMenu {...account} placement="down" compact onSignOut={() => setSigningOut(true)} />
            </div>
          </header>
          <main className="sa-content" id="sa-main">
            <div className="sa-page" key={pageKey ?? pathname}>
              {children}
            </div>
          </main>
        </div>
        {searching ? <SearchPalette {...search} pages={[...nav.flatMap((g) => g.items), ...(search.more ?? [])]} onClose={() => setSearching(false)} /> : null}
        {signingOut ? (
          <Confirm title="Sign out" confirmLabel="Sign out" cancelLabel="Stay signed in" onConfirm={signOut.run} onClose={() => setSigningOut(false)}>
            {signOut.body}
          </Confirm>
        ) : null}
        <div ref={setHost} className="sa-dialogs" />
      </div>
    </DialogHost.Provider>
  );
}

function Crumbs({ crumbs }: { crumbs: Crumb[] }) {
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

function AccountMenu({ name, email, links, placement, compact, onSignOut }: { name: string; email: string; links: FrameNavItem[]; placement: 'up' | 'down'; compact?: boolean; onSignOut: () => void }) {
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
          {links.map((l) => (
            <Link key={l.to} role="menuitem" className="sa-menu-item" to={l.to} onClick={close}>
              <CIcon name={l.icon} size={16} />
              {l.label}
            </Link>
          ))}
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

function ActivityBell({ label, viewAll, load }: FrameBell) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<FeedItem[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);
  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    setError(null);
    load().then(
      (r) => live && setRows(r),
      (e: unknown) => live && setError(e),
    );
    return () => {
      live = false;
    };
  }, [open, load]);
  return (
    <div className="sa-bell" ref={ref}>
      <button type="button" className="sa-iconbtn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog" aria-label={label} title="Recent activity">
        <CIcon name="bell" size={20} />
      </button>
      {open ? (
        <div className="sa-pop" role="dialog" aria-label={label}>
          <div className="sa-pop-head">
            <strong>Recent activity</strong>
            <Link to={viewAll} onClick={close}>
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
              {rows.map((r) => (
                <li key={r.id}>
                  <span className="sa-avatar sm" aria-hidden="true">{initialOf(r.who)}</span>
                  <span className="sa-feed-txt">
                    <b>{r.who}</b>
                    <span>{r.text}</span>
                    <small>
                      {timeAgo(r.when)}
                      {r.where ? ` · ${r.where}` : ''}
                    </small>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------- search */

function SearchPalette({ label, inputLabel, find, pages, onClose }: FrameSearch & { pages: FrameNavItem[]; onClose: () => void }) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const before = useRef<HTMLElement | null>(typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null);

  useEffect(() => () => before.current?.focus?.(), []);
  useEffect(() => {
    const term = q.trim();
    if (!term || !find) {
      setFound([]);
      setLoading(false);
      return undefined;
    }
    setLoading(true);
    let live = true;
    const t = window.setTimeout(() => {
      find(term).then(
        (r) => live && (setFound(r), setLoading(false)),
        () => live && (setFound([]), setLoading(false)),
      );
    }, 180);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [q, find]);

  const hits = useMemo<SearchHit[]>(() => {
    const term = q.trim().toLowerCase();
    const matching = pages.filter((p) => !term || p.label.toLowerCase().includes(term)).map<SearchHit>((p) => ({ key: p.to, to: p.to, label: p.label, icon: p.icon, group: 'Pages' }));
    return [...found, ...matching];
  }, [q, found, pages]);
  useEffect(() => setActive(0), [q, found]);

  const go = (h: SearchHit | undefined) => {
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
      <div className="sa-cmd" role="dialog" aria-modal="true" aria-label={label} ref={boxRef}>
        <div className="sa-cmd-input">
          <CIcon name="search" size={18} />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            placeholder={`${inputLabel}…`}
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={hits[active] ? `${listId}-${active}` : undefined}
            aria-autocomplete="list"
            aria-label={inputLabel}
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

/* ------------------------------------------------------------------------------------------ page parts */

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

/* A section card with a heading row (title, optional action). */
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
