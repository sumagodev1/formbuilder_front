import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { ErrorBox, PageHead, fmtDate } from '../../components/ui';
import { ProjectStatusBadge } from '../Plans';
import { platformCards } from '../SuperAdmin';
import { CIcon, type ConsoleIconName } from './icons';
import { ProjectAvatar } from './ProjectAvatar';
import { Panel, RowMenu, useConsoleStats, type DashboardData, type TopProject } from './Shell';

/*
 * The platform overview: four grouped totals, submissions per project, the status of the projects and the projects
 * with the most submissions. Every number comes from /platform/dashboard; candidate answers are never loaded here.
 */
export function ConsoleDashboard() {
  const { data, error, refresh } = useConsoleStats();
  useEffect(() => {
    void refresh();
  }, [refresh]);
  return (
    <>
      <PageHead
        title="Platform overview"
        sub="Aggregate usage across projects. Candidate answers stay private."
        actions={
          <Link className="btn primary" to="/super-admin/projects/new">
            <CIcon name="plus" size={17} />
            New project
          </Link>
        }
      />
      {error && !data ? <ErrorBox error={error} /> : null}
      {data ? <Overview data={data} /> : error ? null : <OverviewSkeleton />}
    </>
  );
}

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const css = (v: Record<string, string | number>) => v as CSSProperties;
const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

function Overview({ data }: { data: DashboardData }) {
  const n = (key: string) => Number(data.totals[key] ?? 0);
  /* Where each total leads: the same links the dashboard always had (tested in frontend.test). */
  const to = Object.fromEntries(platformCards(data.totals).map(([label, , link]) => [label, link]));
  const draftForms = data.totals.draft_forms;
  const top = data.topProjects.map((p) => ({ ...p, submissions: Number(p.submissions), drafts: Number(p.drafts) }));
  return (
    <>
      <div className="sa-stats">
        <StatCard
          title="Total projects"
          value={n('projects')}
          icon="folder"
          tone="info"
          to="/super-admin/projects"
          notes={[
            { tone: 'ok', text: `${n('active_projects').toLocaleString()} active`, to: to['Active projects'] },
            { tone: 'muted', text: `${n('inactive_projects').toLocaleString()} inactive / expired`, to: to['Inactive / expired'] },
          ]}
        />
        <StatCard
          title="Published forms"
          value={n('published_forms')}
          icon="file"
          tone="ok"
          to="/super-admin/projects"
          notes={draftForms === undefined ? [] : [{ tone: 'muted', text: plural(Number(draftForms), 'draft form', 'draft forms') }]}
        />
        <StatCard
          title="Submissions"
          value={n('submissions')}
          icon="download"
          tone="brand"
          to="/super-admin/projects"
          notes={[
            { tone: 'muted', text: `${n('submissions_7d').toLocaleString()} in the last 7 days` },
            { tone: 'muted', text: `${n('drafts').toLocaleString()} in progress`, title: 'Applications candidates have started but not submitted' },
          ]}
        />
        <StatCard
          title="Active plans"
          value={n('plans')}
          icon="clock"
          tone="warn"
          to={to['Active plans']!}
          notes={[{ tone: 'warn', text: `${n('expiring_30d').toLocaleString()} expiring within 30 days`, to: to['Plans expiring in 30 days'], title: 'Projects whose subscription ends within 30 days' }]}
        />
      </div>
      <div className="sa-charts">
        <Panel title="Submissions by project">
          <SubmissionBars rows={top} />
        </Panel>
        <Panel title="Project status">
          <StatusDonut active={n('active_projects')} inactive={n('inactive_projects')} staff={n('staff_users')} activeTo={to['Active projects']!} inactiveTo={to['Inactive / expired']!} />
        </Panel>
      </div>
      <Panel
        title="Projects by submissions"
        className="sa-table-panel"
        action={
          <Link className="sa-more" to="/super-admin/projects">
            View all projects <CIcon name="arrowRight" size={15} />
          </Link>
        }
      >
        <ProjectsTable rows={top} />
      </Panel>
    </>
  );
}

/* ------------------------------------------------------------------------------------------ the totals */

type Tone = 'ok' | 'warn' | 'muted' | 'info' | 'brand';
interface Note {
  tone: Tone;
  text: string;
  to?: string;
  title?: string;
}

function StatCard({ title, value, icon, tone, to, notes }: { title: string; value: number; icon: ConsoleIconName; tone: Tone; to: string; notes: Note[] }) {
  return (
    <article className="sa-stat">
      <div className="sa-stat-top">
        <Link className="sa-stat-title" to={to}>
          {title}
        </Link>
        <span className={`sa-stat-icon t-${tone}`} aria-hidden="true">
          <CIcon name={icon} size={21} />
        </span>
      </div>
      <p className="sa-stat-value">
        <CountUp value={value} />
      </p>
      {notes.length ? (
        <ul className="sa-stat-notes">
          {notes.map((note) => (
            <li key={note.text} title={note.title}>
              <i className={`sa-dot t-${note.tone}`} aria-hidden="true" />
              {note.to ? <Link to={note.to}>{note.text}</Link> : note.text}
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}

/* Counts up to the number when it first appears (at once with reduced motion); screen readers get the number. */
export function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(() => (reducedMotion() ? value : 0));
  const from = useRef(reducedMotion() ? value : 0);
  useEffect(() => {
    if (reducedMotion() || typeof requestAnimationFrame !== 'function') {
      setShown(value);
      from.current = value;
      return undefined;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / 750);
      const eased = 1 - Math.pow(1 - k, 3);
      setShown(Math.round(a + (value - a) * eased));
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return (
    <>
      <span className="sr-only">{value.toLocaleString()}</span>
      <span aria-hidden="true">{shown.toLocaleString()}</span>
    </>
  );
}

/* --------------------------------------------------------------------------------------------- charts */

function SubmissionBars({ rows }: { rows: TopProject[] }) {
  const shown = rows.filter((r) => r.submissions > 0).slice(0, 6);
  if (!shown.length)
    return (
      <div className="sa-empty">
        <CIcon name="inbox" size={26} />
        <p>No submissions yet</p>
        <small>Projects appear here once candidates submit applications.</small>
      </div>
    );
  const max = Math.max(1, ...shown.map((r) => r.submissions));
  return (
    <ul className="sa-bars" aria-label="Submitted applications per project">
      {shown.map((r, i) => (
        <li key={r.id}>
          <Link className="sa-bar" to={`/super-admin/projects/${r.id}`} aria-label={`${r.name}: ${plural(r.submissions, 'submission', 'submissions')}, ${plural(r.drafts, 'draft', 'drafts')}`}>
            <span className="sa-bar-name" title={r.name}>
              {r.name}
            </span>
            <span className="sa-bar-track">
              <span className="sa-bar-fill" style={css({ width: `${Math.max(3, (r.submissions / max) * 100)}%`, animationDelay: `${i * 70}ms` })} />
              <span className="sa-bar-tip" style={css({ left: `${Math.max(3, (r.submissions / max) * 100)}%` })} role="tooltip">
                <b>{r.name}</b>
                <span>{plural(r.submissions, 'submission', 'submissions')}</span>
                <span>{plural(r.drafts, 'draft in progress', 'drafts in progress')}</span>
              </span>
            </span>
            <span className="sa-bar-val">{r.submissions.toLocaleString()}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function StatusDonut({ active, inactive, staff, activeTo, inactiveTo }: { active: number; inactive: number; staff: number; activeTo: string; inactiveTo: string }) {
  const [hover, setHover] = useState<'active' | 'inactive' | null>(null);
  const total = active + inactive;
  const r = 46;
  const c = 2 * Math.PI * r;
  /* A small gap between the two arcs when both exist. */
  const gap = active && inactive ? 3 : 0;
  const a = total ? (active / total) * c : 0;
  const b = total ? (inactive / total) * c : 0;
  const pct = (x: number) => (total ? Math.round((x / total) * 100) : 0);
  const leave = useCallback(() => setHover(null), []);
  return (
    <div className="sa-donut-wrap">
      <div className="sa-donut" role="img" aria-label={`${total} projects: ${active} active, ${inactive} inactive or expired`}>
        <svg viewBox="0 0 120 120" width="100%" height="100%" aria-hidden="true">
          <circle className="sa-donut-base" cx="60" cy="60" r={r} />
          {b > 0 ? (
            <circle className={`sa-arc t-off${hover === 'active' ? ' is-dim' : ''}`} cx="60" cy="60" r={r} strokeDasharray={`${Math.max(0, b - gap)} ${c}`} strokeDashoffset={-(a + gap / 2)} onMouseEnter={() => setHover('inactive')} onMouseLeave={leave}>
              <title>{`Inactive or expired: ${inactive} (${pct(inactive)}%)`}</title>
            </circle>
          ) : null}
          {a > 0 ? (
            <circle className={`sa-arc t-on${hover === 'inactive' ? ' is-dim' : ''}`} cx="60" cy="60" r={r} strokeDasharray={`${Math.max(0, a - gap)} ${c}`} strokeDashoffset={-gap / 2} onMouseEnter={() => setHover('active')} onMouseLeave={leave}>
              <title>{`Active: ${active} (${pct(active)}%)`}</title>
            </circle>
          ) : null}
        </svg>
        <span className="sa-donut-mid">
          <strong>{hover === 'active' ? active : hover === 'inactive' ? inactive : total}</strong>
          <small>{hover === 'active' ? 'Active' : hover === 'inactive' ? 'Inactive' : total === 1 ? 'Project' : 'Projects'}</small>
        </span>
      </div>
      <ul className="sa-legend">
        <LegendItem tone="on" label="Active" value={active} pct={pct(active)} to={activeTo} onHover={(on) => setHover(on ? 'active' : null)} />
        <LegendItem tone="off" label="Inactive / expired" value={inactive} pct={pct(inactive)} to={inactiveTo} onHover={(on) => setHover(on ? 'inactive' : null)} />
        <li className="sa-legend-extra" title="Active staff accounts across all projects">
          <CIcon name="users" size={16} />
          <span>Staff users</span>
          <b>{staff.toLocaleString()}</b>
        </li>
      </ul>
    </div>
  );
}

function LegendItem({ tone, label, value, pct, to, onHover }: { tone: 'on' | 'off'; label: string; value: number; pct: number; to: string; onHover: (on: boolean) => void }) {
  return (
    <li>
      <Link to={to} title={`${label}: ${value.toLocaleString()} (${pct}%)`} onMouseEnter={() => onHover(true)} onMouseLeave={() => onHover(false)} onFocus={() => onHover(true)} onBlur={() => onHover(false)}>
        <i className={`sa-dot lg t-${tone}`} aria-hidden="true" />
        <span>{label}</span>
        <b>{value.toLocaleString()}</b>
      </Link>
    </li>
  );
}

/* ---------------------------------------------------------------------------------------------- table */

function ProjectsTable({ rows }: { rows: TopProject[] }) {
  if (!rows.length)
    return (
      <div className="sa-empty">
        <CIcon name="folder" size={26} />
        <p>No projects yet</p>
        <Link className="btn sm primary" to="/super-admin/projects/new">
          <CIcon name="plus" size={15} /> New project
        </Link>
      </div>
    );
  return (
    <div className="sa-table-wrap">
      <table className="sa-table">
        <thead>
          <tr>
            <th>Project</th>
            <th className="sa-col-opt">Status</th>
            <th className="num">Submissions</th>
            <th className="num sa-col-opt">Drafts</th>
            <th className="sa-col-opt">Last activity</th>
            <th className="end">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id}>
              <td>
                <Link className="sa-proj" to={`/super-admin/projects/${p.id}`}>
                  <ProjectAvatar name={p.name} seed={p.id} />
                  <span className="sa-proj-name">{p.name}</span>
                  <span className="sa-proj-code">{p.code}</span>
                </Link>
                <span className="sa-cell-status">
                  <ProjectStatusBadge status={p.status} expired={p.expired} />
                </span>
              </td>
              <td className="sa-col-opt">
                <ProjectStatusBadge status={p.status} expired={p.expired} />
              </td>
              <td className="num">{p.submissions.toLocaleString()}</td>
              <td className="num sa-col-opt">{p.drafts.toLocaleString()}</td>
              <td className="sa-when sa-col-opt">{p.last_activity ? fmtDate(p.last_activity) : '—'}</td>
              <td className="end">
                <RowMenu
                  label={`Actions: ${p.name}`}
                  items={[
                    { label: 'View project', to: `/super-admin/projects/${p.id}`, icon: 'external' },
                    { label: 'Find in projects list', to: `/super-admin/projects?search=${encodeURIComponent(p.code)}`, icon: 'search' },
                  ]}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------------------------------------------------- skeleton */

function OverviewSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the overview">
      <div className="sa-stats">
        {[0, 1, 2, 3].map((i) => (
          <div className="sa-stat is-skel" key={i}>
            <span className="sa-skel w40" />
            <span className="sa-skel h32 w25" />
            <span className="sa-skel w60" />
          </div>
        ))}
      </div>
      <div className="sa-charts">
        {[0, 1].map((i) => (
          <div className="sa-panel is-skel" key={i}>
            <span className="sa-skel w40" />
            <span className="sa-skel h120" />
          </div>
        ))}
      </div>
      <div className="sa-panel is-skel">
        <span className="sa-skel w30" />
        {[0, 1, 2, 3].map((i) => (
          <span className="sa-skel h36" key={i} />
        ))}
      </div>
    </div>
  );
}

