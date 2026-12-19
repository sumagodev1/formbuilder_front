import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ErrorBox, PageHead, fmtDate } from '../../components/ui';
import { CIcon } from '../../components/console/icons';
import { BarList, Donut, PanelEmpty, plural, StatCard } from '../../components/console/widgets';
import { ProjectStatusBadge } from '../Plans';
import { platformCards, useSubscriptions } from '../SuperAdmin';
import { ProjectAvatar } from './ProjectAvatar';
import { Panel, RowMenu, useConsoleStats, type DashboardData, type TopProject } from './Shell';

/*
 * The platform overview: four grouped totals, submissions per project, the status of the projects and the projects
 * with the most submissions. Every number comes from /platform/dashboard; candidate answers are never loaded here.
 * Without subscriptions there are no plans to count and nothing expires: no plans card, and projects are just inactive.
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

function Overview({ data }: { data: DashboardData }) {
  const subscriptions = useSubscriptions();
  const n = (key: string) => Number(data.totals[key] ?? 0);
  /* Where each total leads: the same links the dashboard always had (tested in frontend.test). */
  const to = Object.fromEntries(platformCards(data.totals, subscriptions).map(([label, , link]) => [label, link]));
  const inactiveTo = to[subscriptions ? 'Inactive / expired' : 'Inactive projects']!;
  const draftForms = data.totals.draft_forms;
  const top = data.topProjects.map((p) => ({ ...p, submissions: Number(p.submissions), drafts: Number(p.drafts) }));
  return (
    <>
      <div className={`sa-stats${subscriptions ? '' : ' n3'}`}>
        <StatCard
          title="Total projects"
          value={n('projects')}
          icon="folder"
          tone="info"
          to="/super-admin/projects"
          notes={[
            { tone: 'ok', text: `${n('active_projects').toLocaleString()} active`, to: to['Active projects'] },
            { tone: 'muted', text: `${n('inactive_projects').toLocaleString()} ${subscriptions ? 'inactive / expired' : 'inactive'}`, to: inactiveTo },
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
        {subscriptions ? (
          <StatCard
            title="Active plans"
            value={n('plans')}
            icon="clock"
            tone="warn"
            to={to['Active plans']!}
            notes={[{ tone: 'warn', text: `${n('expiring_30d').toLocaleString()} expiring within 30 days`, to: to['Plans expiring in 30 days'], title: 'Projects whose subscription ends within 30 days' }]}
          />
        ) : null}
      </div>
      <div className="sa-charts">
        <Panel title="Submissions by project">
          <SubmissionBars rows={top} />
        </Panel>
        <Panel title="Project status">
          <StatusDonut active={n('active_projects')} inactive={n('inactive_projects')} staff={n('staff_users')} activeTo={to['Active projects']!} inactiveTo={inactiveTo} />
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

/* --------------------------------------------------------------------------------------------- charts */

function SubmissionBars({ rows }: { rows: TopProject[] }) {
  const shown = rows.filter((r) => r.submissions > 0).slice(0, 6);
  if (!shown.length)
    return (
      <PanelEmpty icon="inbox" title="No submissions yet">
        <small>Projects appear here once candidates submit applications.</small>
      </PanelEmpty>
    );
  return (
    <BarList
      label="Submitted applications per project"
      items={shown.map((r) => ({
        key: r.id,
        label: r.name,
        value: r.submissions,
        to: `/super-admin/projects/${r.id}`,
        ariaLabel: `${r.name}: ${plural(r.submissions, 'submission', 'submissions')}, ${plural(r.drafts, 'draft', 'drafts')}`,
        tip: [plural(r.submissions, 'submission', 'submissions'), plural(r.drafts, 'draft in progress', 'drafts in progress')],
      }))}
    />
  );
}

function StatusDonut({ active, inactive, staff, activeTo, inactiveTo }: { active: number; inactive: number; staff: number; activeTo: string; inactiveTo: string }) {
  const subscriptions = useSubscriptions();
  return (
    <Donut
      ariaLabel={`${active + inactive} projects: ${active} active, ${inactive} ${subscriptions ? 'inactive or expired' : 'inactive'}`}
      unit={['Project', 'Projects']}
      segments={[
        { key: 'active', label: 'Active', short: 'Active', long: 'Active', value: active, tone: 'on', to: activeTo },
        { key: 'inactive', label: subscriptions ? 'Inactive / expired' : 'Inactive', short: 'Inactive', long: subscriptions ? 'Inactive or expired' : 'Inactive', value: inactive, tone: 'off', to: inactiveTo },
      ]}
      extra={
        <li className="sa-legend-extra" title="Active staff accounts across all projects">
          <CIcon name="users" size={16} />
          <span>Staff users</span>
          <b>{staff.toLocaleString()}</b>
        </li>
      }
    />
  );
}

/* ---------------------------------------------------------------------------------------------- table */

function ProjectsTable({ rows }: { rows: TopProject[] }) {
  if (!rows.length)
    return (
      <PanelEmpty icon="folder" title="No projects yet">
        <Link className="btn sm primary" to="/super-admin/projects/new">
          <CIcon name="plus" size={15} /> New project
        </Link>
      </PanelEmpty>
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
  const subscriptions = useSubscriptions();
  return (
    <div aria-busy="true" aria-label="Loading the overview">
      <div className={`sa-stats${subscriptions ? '' : ' n3'}`}>
        {(subscriptions ? [0, 1, 2, 3] : [0, 1, 2]).map((i) => (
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

