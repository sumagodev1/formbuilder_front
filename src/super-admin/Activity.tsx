import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api, keys, type Options } from '../api';
import { ActivityTable, B, DateRange, DAY, dayStart, detailLines, fieldNames, humanize, listOf, personOf, textOf, useAddressFilters, UUID_RE, Who, type Described, type Tone } from '../components/activity';
import { Empty, ErrorBox, PageHead, Pager, Spinner, fmtDate, useAsync } from '../components/ui';
import { usePlatform, useSubscriptions } from './SuperAdmin';
import { describeSecurity } from './admin-shared';

/*
 * Platform activity: what Super Admins did, as sentences ("Deactivated the administrator Asha in Seminar on AWS"), by
 * day, with who did it and from where. The server records an action code and its details; this page words them.
 */

const papi = <T,>(path: string, opts: Omit<Options, 'auth'> = {}) => api<T>(path, { ...opts, auth: keys.platform });

export interface ActivityRow {
  id: number;
  project_id: string | null;
  project_name: string | null;
  actor_id: string | null;
  actor_label: string | null;
  action: string;
  resource: string;
  resource_id: string | null;
  details: Record<string, unknown> | null;
  ip: string | null;
  user_agent: string | null;
  created_at: string;
  /* The Super Admin, administrator or plan the action concerns, by its name now. */
  target_name: string | null;
  target_email: string | null;
  /* A new project's first administrator; the plan a project had before. */
  admin_name: string | null;
  admin_email: string | null;
  plan_before_name: string | null;
}

/* The kinds the list filters by: the same keys as the server's. */
export const ACTIVITY_KINDS: [string, string][] = [
  ['signins', 'Sign-ins and passwords'],
  ['failed', 'Failed sign-ins'],
  ['projects', 'Projects'],
  ['project_admins', 'Project administrators'],
  ['plans', 'Subscription plans'],
  ['super_admins', 'Super Admins'],
  ['settings', 'Platform settings'],
  ['people', 'People'],
];

/* The names the forms give the fields, for "Changed: …". */
const PROJECT_FIELDS: Record<string, string> = {
  name: 'Name',
  description: 'Description',
  status: 'Status',
  timezone: 'Time zone',
  slug: 'Public path',
  maxSubmissions: 'Submission limit',
  maxUsers: 'User limit',
  maxStorageMb: 'Storage limit',
  maxForms: 'Form limit',
  planId: 'Plan',
  expiresAt: 'Expiry',
  expiresLocal: 'Expiry',
};
const SETTINGS_FIELDS: Record<string, string> = {
  name: 'Platform name',
  tagline: 'Tagline',
  primaryColor: 'Main colour',
  accentColor: 'Accent colour',
  sidebarColor: 'Sidebar colour',
  consoleTheme: 'Console theme',
  workspaceTheme: 'Workspace theme',
  supportEmail: 'Support e-mail',
  supportPhone: 'Support phone',
  landingHeadline: 'Landing page headline',
  landingText: 'Landing page text',
  loginNote: 'Note on the sign-in pages',
};
const PLAN_FIELDS: Record<string, string> = {
  name: 'Name',
  description: 'Description',
  price: 'Price',
  currency: 'Currency',
  billingPeriod: 'Billing period',
  durationDays: 'Duration',
  maxForms: 'Form limit',
  maxSubmissions: 'Submission limit',
  maxUsers: 'User limit',
  maxStorageMb: 'Storage limit',
  features: 'Modules',
  reminderDays: 'Reminders',
  highlights: 'Highlights',
  status: 'Status',
};
const FAILED_SIGN_IN: Record<string, string> = {
  WRONG_PASSWORD: 'Wrong password',
  INACTIVE: 'The account is deactivated',
  LOCKED: 'The account is locked after too many failed attempts',
};

const text = textOf;
const names = listOf;
const labels = fieldNames;
const expiry = (v: unknown) => (text(v) ? fmtDate(v as string) : 'no expiry');
const count = (n: unknown, one: string, many: string) => (typeof n === 'number' ? `${n} ${n === 1 ? one : many}` : null);
const FILE_FORMATS: Record<string, string> = { CSV: 'CSV', XLSX: 'Excel' };
const projects = (n: unknown) => (typeof n === 'number' ? `${n} ${n === 1 ? 'project has' : 'projects have'} this plan` : null);

/* A name, and the e-mail address beside it when there is one. */
const Person = ({ name, email, gone }: { name: string | null; email: string | null; gone: string }) =>
  name ? <><B>{name}</B>{email ? <span className="muted"> ({email})</span> : null}</> : <>{gone}</>;

export function describeActivity(r: ActivityRow): Described {
  const d = r.details ?? {};
  const project = r.project_id && r.project_name ? <Link to={`/super-admin/projects/${r.project_id}`}>{r.project_name}</Link> : <B>{r.project_name ?? 'a deleted project'}</B>;
  const person = <Person name={r.target_name} email={r.target_email} gone="an account that no longer exists" />;
  const plan = <B>{r.target_name ?? text(d.name) ?? 'a deleted plan'}</B>;
  const changed = names(d.changed);
  const notes: ReactNode[] = [];
  const say = (tag: string, tone: Tone, sentence: ReactNode): Described => ({ tag, tone, text: sentence, notes: notes.filter(Boolean) });
  /* Fields that changed besides the one the sentence names. */
  const alsoChanged = (...named: string[]) => {
    const rest = changed.filter((f) => !named.includes(f));
    if (rest.length) notes.push(`Also changed: ${labels(rest, PROJECT_FIELDS)}`);
  };
  const expiryNote = () => {
    if ('expiresAt' in d || 'expiresBefore' in d) notes.push(`Expiry: ${expiry(d.expiresBefore)} → ${expiry(d.expiresAt)}`);
  };

  switch (r.action) {
    case 'platform.login':
      return say('Sign-in', 'green', 'Signed in');
    case 'platform.login_failed':
      if (text(d.reason) && FAILED_SIGN_IN[d.reason as string]) notes.push(FAILED_SIGN_IN[d.reason as string]);
      return say('Failed sign-in', 'red', r.target_name ? <>Failed sign-in to the account of {person}</> : 'Failed sign-in with an e-mail address that has no account');
    case 'platform.password_changed':
      notes.push('Every session of the account was signed out');
      return say('Password', 'blue', 'Changed their password');
    case 'platform.settings_changed': {
      const fields = names(d.fields);
      notes.push(fields.length ? `Changed: ${labels(fields, SETTINGS_FIELDS)}` : 'Saved without changes');
      return say('Settings', 'indigo', 'Changed the platform settings');
    }
    case 'platform.admin_created':
      return say('Super Admin', 'green', <>Added {person} as a Super Admin</>);
    case 'platform.admin_active':
      return say('Super Admin', 'green', <>Activated the Super Admin {person}</>);
    case 'platform.admin_inactive':
      notes.push('Their sessions were signed out');
      return say('Super Admin', 'red', <>Deactivated the Super Admin {person}</>);

    case 'project.created':
      notes.push([text(d.code) && `Code ${d.code as string}`, text(d.slug) && `Public path /${d.slug as string}`, `Plan: ${text(d.plan) ?? 'none'}`].filter(Boolean).join(' · '));
      if (r.admin_name)
        notes.push(<>Administrator: {r.admin_name}{r.admin_email ? ` (${r.admin_email})` : ''}, {d.existingUser ? 'an existing account' : d.adminMode === 'password' ? 'a new account with a temporary password' : 'invited by e-mail'}</>);
      return say('Project', 'green', <>Created the project {project}</>);
    case 'project.updated':
      notes.push(changed.length ? `Changed: ${labels(changed, PROJECT_FIELDS)}` : 'Saved without changes');
      expiryNote();
      return say('Project', 'blue', <>Changed the project {project}</>);
    case 'project.active':
      if (d.statusBefore === 'ARCHIVED') notes.push('It was archived');
      alsoChanged('status');
      return say('Project', 'green', <>Activated the project {project}</>);
    case 'project.inactive':
      alsoChanged('status');
      return say('Project', 'amber', <>Deactivated the project {project}</>);
    case 'project.archived':
      alsoChanged('status');
      return say('Project', 'red', <>Archived the project {project}</>);
    case 'project.plan_changed':
      notes.push(`Plan: ${r.plan_before_name ?? (text(d.planBefore) ? 'a deleted plan' : 'none')} → ${text(d.plan) ?? 'none'}`);
      expiryNote();
      alsoChanged('planId', 'expiresAt', 'expiresLocal');
      return say('Plan', 'indigo', <>Changed the plan of {project}</>);
    case 'project.subscription_renewed':
      notes.push(`Expiry: ${expiry(d.from)} → ${expiry(d.to)}`);
      return say('Subscription', 'green', <>Renewed the subscription of {project}</>);
    case 'project.deleted':
      if (text(d.code)) notes.push(`Code ${d.code as string}`);
      return say('Project', 'red', text(d.name) ? <>Deleted the project <B>{d.name as string}</B></> : 'Deleted a project');

    case 'project.admin_added':
      notes.push(d.existingUser ? 'An existing account' : d.mode === 'password' ? 'A new account with a temporary password' : 'Invited by e-mail');
      return say('Project admin', 'green', <>Added {person} as an administrator of {project}</>);
    case 'project.admin_credentials_reset':
      if (d.kind === 'INVITE') return say('Project admin', 'blue', <>Sent {person} a new invitation to {project}</>);
      notes.push('Their open sessions were signed out');
      return say('Project admin', 'blue', <>Sent {person}, an administrator of {project}, a password reset link</>);
    case 'project.admin_activated':
      return say('Project admin', 'green', <>Activated the administrator {person} in {project}</>);
    case 'project.admin_deactivated':
      return say('Project admin', 'red', <>Deactivated the administrator {person} in {project}</>);

    case 'plan.created':
      return say('Plan', 'green', <>Created the plan {plan}</>);
    case 'plan.updated':
      if (text(d.nameBefore)) notes.push(`Renamed from ${d.nameBefore as string}`);
      notes.push(changed.length ? `Changed: ${labels(changed, PLAN_FIELDS)}` : 'Saved without changes');
      notes.push(projects(d.projects));
      return say('Plan', 'blue', <>Changed the plan {plan}</>);
    case 'plan.activated':
      return say('Plan', 'green', <>Activated the plan {plan}</>);
    case 'plan.deactivated':
      notes.push(projects(d.projects));
      return say('Plan', 'amber', <>Deactivated the plan {plan}</>);
    case 'plan.cancelled':
      notes.push(projects(d.projects));
      return say('Plan', 'red', <>Cancelled the plan {plan}</>);
    case 'plan.reordered':
      return say('Plan', undefined, 'Changed the order of the plans');
    case 'plan.deleted':
      return say('Plan', 'red', <>Deleted the plan {plan}</>);

    case 'people.exported':
      notes.push(
        [
          FILE_FORMATS[text(d.format) ?? ''] ?? text(d.format),
          d.by === 'applications' ? 'One row per application' : 'One row per person',
          count(d.columns, 'column', 'columns'),
        ].filter(Boolean).join(' · '),
      );
      notes.push(
        [
          typeof d.projects === 'number' && d.projects > 0 ? count(d.projects, 'project', 'projects') : 'All projects',
          typeof d.filters === 'number' && d.filters > 0 ? count(d.filters, 'filter', 'filters') : 'no filters',
        ].join(' · '),
      );
      return say('People', 'blue', <>Downloaded <B>{count(d.rows, 'row', 'rows') ?? 'the list'}</B> of People</>);
    case 'people.settings_updated': {
      const quick = names(d.quickFilters);
      const columns = names(d.columns);
      notes.push([count(d.fields, 'field', 'fields'), count(d.filters, 'filter', 'filters')].filter(Boolean).join(' · '));
      if (quick.length) notes.push(`Quick filters: ${quick.join(', ')}`);
      if (columns.length) notes.push(`Columns: ${columns.join(', ')}`);
      if (typeof d.autoFields === 'boolean') notes.push(d.autoFields ? 'New form fields are added automatically' : 'New form fields are not added automatically');
      return say('People', 'indigo', 'Changed the People settings');
    }
    case 'people.settings_reset':
      return say('People', 'amber', 'Reset the People settings to the fields of the forms');
    case 'people.view_created':
      return say('People', 'green', <>Saved the view <B>{text(d.name) ?? 'without a name'}</B></>);
    case 'people.view_updated':
      if (text(d.from) && d.from !== d.name) notes.push(`Renamed from ${d.from as string}`);
      return say('People', 'indigo', <>Changed the saved view <B>{text(d.name) ?? 'without a name'}</B></>);
    case 'people.view_deleted':
      return say('People', 'red', <>Deleted the saved view <B>{text(d.name) ?? 'without a name'}</B></>);
    case 'people.merged':
      if (typeof d.applications === 'number') notes.push(`${count(d.applications, 'application', 'applications')} moved`);
      return say('People', 'amber', <>Merged <B>{text(d.from) ?? 'a person'}</B> into <B>{text(d.into) ?? 'a person'}</B></>);
    case 'people.marked_distinct':
      return say('People', 'indigo', <>Marked <B>{text(d.person) ?? 'a person'}</B> and <B>{text(d.other) ?? 'a person'}</B> as different people</>);
    case 'people.separated':
      return say('People', 'amber', <>Moved application <B>{text(d.application) ?? 'without a number'}</B> from <B>{text(d.from) ?? 'a person'}</B> to a new person <B>{text(d.to) ?? ''}</B></>);
    case 'document.opened':
      if (d.from === 'people') return say('People', undefined, <>Opened a document of an applicant in {project}</>);
      notes.push(...detailLines(d));
      return say('Document', undefined, <>Opened a document{r.project_id ? <> in {project}</> : null}</>);

    default:
      /* Project Admin Management: worded as in the security log. */
      if (/^(project\.admin_|project\.admins_|admin_role\.|platform\.security_settings)/.test(r.action)) {
        const sec = describeSecurity({ action: r.action, details: r.details, project_name: r.project_name });
        notes.push(...sec.notes);
        const tag = r.action.startsWith('admin_role.') ? 'Admin role' : r.action.startsWith('platform.') ? 'Security' : 'Project admin';
        return say(tag, sec.failed ? 'red' : 'indigo', r.resource === 'user' && r.target_name ? <>{sec.label}: {person}</> : sec.label);
      }
      /* An action this page does not know yet: its name and details in words, never as code. */
      notes.push(...detailLines(d));
      return say(humanize(r.action.split('.')[0] ?? r.action), undefined, <>{humanize(r.action)}{r.project_id ? <> in {project}</> : null}</>);
  }
}

export function PlatformActivity() {
  const me = usePlatform().admin?.id ?? null;
  /* Without subscriptions there is no plan filter (past plan changes stay in the list). */
  const subscriptions = useSubscriptions();
  const kinds = subscriptions ? ACTIVITY_KINDS : ACTIVITY_KINDS.filter(([k]) => k !== 'plans');
  const f = useAddressFilters<'search' | 'kind' | 'adminId' | 'from' | 'to'>();
  const { page } = f;
  const search = f.pick('search');
  const kind = f.pick('kind', (v) => kinds.some(([k]) => k === v));
  const adminId = f.pick('adminId', (v) => UUID_RE.test(v));
  const from = f.pick('from', (v) => DAY.test(v));
  const to = f.pick('to', (v) => DAY.test(v));
  const filtered = !!(search || kind || adminId || from || to);

  const admins = useAsync(async () => (await papi<{ id: string; name: string; email: string; status: string }[]>('/platform/admins')).data, []);
  const list = useAsync(
    async () =>
      await papi<ActivityRow[]>('/platform/audit', {
        query: { page, limit: 50, kind: kind || undefined, adminId: adminId || undefined, search: search || undefined, from: from ? dayStart(from) : undefined, to: to ? dayStart(to, 1) : undefined },
      }),
    [page, kind, adminId, search, from, to],
  );

  return (
    <>
      <PageHead title="Platform activity" sub={`What Super Admins did on the platform: sign-ins, projects, administrators, ${subscriptions ? 'plans and settings' : 'settings and people'}. Newest first.`} />
      <div className="card mb row">
        <input className="inp" style={{ width: 300 }} type="search" placeholder={subscriptions ? 'Search person, project, plan or IP' : 'Search person, project or IP'} value={search} onChange={(e) => f.update({ search: e.target.value })} aria-label="Search" />
        <select className="inp" style={{ width: 200 }} value={kind} onChange={(e) => f.update({ kind: e.target.value })} aria-label="Kind of activity">
          <option value="">Every kind of activity</option>
          {kinds.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <select className="inp" style={{ width: 200 }} value={adminId} onChange={(e) => f.update({ adminId: e.target.value })} aria-label="Super Admin">
          <option value="">Every Super Admin</option>
          {admins.data?.map((a) => <option key={a.id} value={a.id}>{a.name}{a.id === me ? ' (you)' : ''}{a.status !== 'ACTIVE' ? ' (deactivated)' : ''}</option>)}
          {adminId && !admins.data?.some((a) => a.id === adminId) ? <option value={adminId}>{admins.data ? 'Unknown Super Admin' : 'Loading…'}</option> : null}
        </select>
        <DateRange from={from} to={to} onChange={(key, value) => f.update({ [key]: value })} />
        {filtered ? <button type="button" className="btn ghost sm" onClick={f.clear}>Clear filters</button> : null}
      </div>
      <ErrorBox error={list.error} />
      {!list.data ? (list.error ? null : <Spinner />) : !list.data.data.length ? (
        <div className="card">
          {filtered ? <Empty title="No activity matches these filters"><button type="button" className="btn sm" onClick={f.clear}>Clear filters</button></Empty> : <Empty title="No activity yet" />}
        </div>
      ) : (
        <div className="card flush">
          <div className="table-wrap">
            <ActivityTable
              rows={list.data.data}
              describe={describeActivity}
              who={(r) => {
                const p = personOf(r.actor_label);
                return p ? <Who name={p.name} sub={p.email} you={!!r.actor_id && r.actor_id === me} /> : <span className="muted">Not signed in</span>;
              }}
            />
          </div>
          {list.data.meta ? <Pager meta={list.data.meta} onPage={f.setPage} /> : null}
        </div>
      )}
    </>
  );
}
