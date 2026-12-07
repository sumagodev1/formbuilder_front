import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, NavLink, Outlet, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError, keys, onUnauthorized, saved, type Options } from '../api';
import { check, emailProblem, nameProblem, passwordProblem, phoneProblem } from '../components/checks';
import { Badge, Confirm, CopyButton, Empty, ErrorBox, Field, Modal, Notice, PageHead, Pager, PasswordInput, Spinner, fmtBytes, fmtDate, useAsync, useToast, timeZones } from '../components/ui';
import { AuthFrame } from '../manage/AuthPages';
import { mixColour, PLATFORM_DEFAULTS, usePlatformInfo, useReloadPlatformInfo } from '../platform';
import type { Subscription } from '../components/plan-ui';
import { SubscriptionCard, SubscriptionFields, subscriptionProblems, type SubscriptionValue } from './Plans';

/*
 * The Platform Super Admin console (/super-admin): its own sign-in, token and session, never a project membership.
 * It manages projects and their first administrators and shows aggregate numbers only — no candidate answers.
 */
const papi = <T,>(path: string, opts: Omit<Options, 'auth'> = {}) => api<T>(path, { ...opts, auth: keys.platform });

interface Admin {
  id: string;
  name: string;
  email: string;
}
interface PlatformState {
  admin: Admin | null;
  loading: boolean;
  /* A message for the sign-in page after the session ended on purpose (password changed). */
  notice: string | null;
  reload: () => Promise<void>;
  signOut: () => Promise<void>;
  /* The server already ended the session: forget the token here and show `notice` on the sign-in page. */
  endSession: (notice: string) => void;
  clearNotice: () => void;
}
const Ctx = createContext<PlatformState>({ admin: null, loading: true, notice: null, reload: async () => undefined, signOut: async () => undefined, endSession: () => undefined, clearNotice: () => undefined });
export const usePlatform = () => useContext(Ctx);

export function PlatformProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<Admin | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const reload = useCallback(async () => {
    if (!saved.get(keys.platform)) {
      setAdmin(null);
      setLoading(false);
      return;
    }
    try {
      setAdmin((await papi<Admin>('/platform/auth/me')).data);
    } catch {
      setAdmin(null);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    onUnauthorized(keys.platform, () => setAdmin(null));
    void reload();
    return () => onUnauthorized(keys.platform, null);
  }, [reload]);
  const signOut = useCallback(async () => {
    await papi('/platform/auth/logout', { method: 'POST' }).catch(() => undefined);
    saved.clear(keys.platform);
    setAdmin(null);
  }, []);
  const endSession = useCallback((message: string) => {
    saved.clear(keys.platform);
    setNotice(message);
    setAdmin(null);
  }, []);
  const clearNotice = useCallback(() => setNotice(null), []);
  return <Ctx.Provider value={{ admin, loading, notice, reload, signOut, endSession, clearNotice }}>{children}</Ctx.Provider>;
}

export function PlatformLogin() {
  const p = usePlatform();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  if (p.loading) return <Spinner />;
  if (p.admin) return <Navigate to="/super-admin" replace />;
  return (
    <AuthFrame title="Platform administration" sub="Super Admin sign-in. Project staff sign in at /manage.">
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            const r = await api<{ token: string }>('/platform/auth/login', { method: 'POST', body: { email, password } });
            saved.set(keys.platform, r.data.token);
            p.clearNotice();
            await p.reload();
            navigate('/super-admin');
          } catch (err) {
            setError(err);
          } finally {
            setBusy(false);
          }
        }}
      >
        {p.notice ? <Notice tone="ok">{p.notice}</Notice> : null}
        <Field label="Email" required><input className="inp" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus /></Field>
        <Field label="Password" required><PasswordInput value={password} onChange={setPassword} autoComplete="current-password" /></Field>
        <ErrorBox error={error} />
        <button className="btn primary block" disabled={busy}>{busy ? 'Checking…' : 'Sign in'}</button>
      </form>
    </AuthFrame>
  );
}

export function PlatformLayout() {
  const p = usePlatform();
  const brand = usePlatformInfo();
  const navigate = useNavigate();
  if (p.loading) return <Spinner />;
  if (!p.admin) return <Navigate to="/super-admin/login" replace />;
  return (
    <div className="shell">
      <aside className="sidebar" aria-label="Platform">
        <div className="brand">{brand.name}</div>
        <nav>
          <NavLink to="/super-admin" end>Dashboard</NavLink>
          <NavLink to="/super-admin/projects">Projects</NavLink>
          <NavLink to="/super-admin/plans">Subscription plans</NavLink>
          <NavLink to="/super-admin/admins">Super Admins</NavLink>
          <NavLink to="/super-admin/activity">Platform activity</NavLink>
          <NavLink to="/super-admin/settings">Platform settings</NavLink>
          <NavLink to="/super-admin/security">My password</NavLink>
        </nav>
      </aside>
      <div className="main">
        <header className="topbar">
          <strong>Platform administration</strong>
          <div className="row">
            <span className="small muted">{p.admin.email}</span>
            <button className="btn sm" onClick={async () => { await p.signOut(); navigate('/super-admin/login'); }}>Sign out</button>
          </div>
        </header>
        <div className="content"><Outlet /></div>
      </div>
    </div>
  );
}

export function PlatformDashboard() {
  const d = useAsync(async () => (await papi<{ totals: Record<string, number>; topProjects: { id: string; name: string; code: string; status: string; submissions: number; drafts: number; last_activity: string | null }[] }>('/platform/dashboard')).data, []);
  if (!d.data) return d.error ? <ErrorBox error={d.error} /> : <Spinner />;
  const t = d.data.totals;
  const cards: [string, number][] = [
    ['Projects', t.projects!],
    ['Active projects', t.active_projects!],
    ['Inactive / expired', t.inactive_projects!],
    ['Published forms', t.published_forms!],
    ['Submissions', t.submissions!],
    ['Submissions (7 days)', t.submissions_7d!],
    ['Drafts', t.drafts!],
    ['Staff users', t.staff_users!],
    ['Active plans', t.plans!],
    ['Plans expiring in 30 days', t.expiring_30d!],
  ];
  return (
    <>
      <PageHead title="Platform dashboard" sub="Aggregate usage across projects. Candidate answers are never shown here." actions={<Link className="btn primary" to="/super-admin/projects/new">New project</Link>} />
      <div className="stats mb">{cards.map(([l, v]) => <div key={l} className="stat"><div className="label">{l}</div><div className="value">{v}</div></div>)}</div>
      <div className="card flush table-wrap">
        <div className="card-head" style={{ padding: '14px 18px 0' }}><h2>Projects by submissions</h2></div>
        <table className="table">
          <thead><tr><th>Project</th><th>Status</th><th>Submissions</th><th>Drafts</th><th>Last activity</th></tr></thead>
          <tbody>{d.data.topProjects.map((p) => <tr key={p.id}><td><Link to={`/super-admin/projects/${p.id}`}>{p.name}</Link> <span className="small muted">{p.code}</span></td><td><StatusBadge status={p.status} /></td><td>{p.submissions}</td><td>{p.drafts}</td><td className="small">{fmtDate(p.last_activity)}</td></tr>)}</tbody>
        </table>
      </div>
    </>
  );
}

const StatusBadge = ({ status, expired }: { status: string; expired?: boolean }) => <Badge tone={expired ? 'red' : status === 'ACTIVE' ? 'green' : status === 'INACTIVE' ? 'amber' : undefined}>{expired ? 'Expired' : status.toLowerCase()}</Badge>;

interface ProjectRow {
  id: string;
  code: string;
  name: string;
  slug: string;
  status: string;
  expired: boolean;
  expires_at: string | null;
  plan_id: string | null;
  plan_name: string | null;
  plan_status: string | null;
  stats: { forms: number; published_forms: number; members: number; submitted: number; drafts: number } | null;
}

export function PlatformProjects() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const list = useAsync(async () => await papi<ProjectRow[]>('/platform/projects', { query: { page, limit: 25, search: search || undefined, status: status || undefined } }), [page, search, status]);
  return (
    <>
      <PageHead title="Projects" actions={<Link className="btn primary" to="/super-admin/projects/new">New project</Link>} />
      <div className="card mb row">
        <input className="inp" style={{ width: 280 }} type="search" placeholder="Search name, code or path" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <select className="inp" style={{ width: 160 }} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Status"><option value="">Any status</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option><option value="ARCHIVED">Archived</option></select>
      </div>
      <ErrorBox error={list.error} />
      {!list.data ? <Spinner /> : !list.data.data.length ? <div className="card"><Empty title="No projects" /></div> : (
        <div className="card flush">
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Project</th><th>Path</th><th>Status</th><th>Forms</th><th>Members</th><th>Submissions</th><th>Plan / expiry</th></tr></thead>
              <tbody>
                {list.data.data.map((p) => (
                  <tr key={p.id}>
                    <td><Link to={`/super-admin/projects/${p.id}`}><strong>{p.name}</strong></Link><div className="small muted">{p.code}</div></td>
                    <td className="mono small">/{p.slug}</td>
                    <td><StatusBadge status={p.status} expired={p.expired} /></td>
                    <td>{p.stats?.published_forms ?? 0} / {p.stats?.forms ?? 0}</td>
                    <td>{p.stats?.members ?? 0}</td>
                    <td>{p.stats?.submitted ?? 0}</td>
                    <td className="small">{p.plan_name ?? 'No plan'}{p.plan_status && p.plan_status !== 'ACTIVE' ? ` (${p.plan_status.toLowerCase()})` : ''} · {p.expires_at ? fmtDate(p.expires_at, false) : 'no expiry'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {list.data.meta ? <Pager meta={list.data.meta} onPage={setPage} /> : null}
        </div>
      )}
    </>
  );
}

export function PlatformNewProject() {
  const [v, setV] = useState({ name: '', code: '', slug: '', description: '', status: 'ACTIVE', timezone: 'Asia/Kolkata', adminName: '', adminEmail: '', mode: 'invite', password: '' });
  const [sub, setSub] = useState<SubscriptionValue>({ planId: '', maxForms: '', maxSubmissions: '', maxUsers: '', maxStorageMb: '', expiresLocal: '' });
  const [slugTouched, setSlugTouched] = useState(false);
  const [result, setResult] = useState<{ id: string; slug: string; admin: { existingUser: boolean; inviteUrl: string | null } } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (slugTouched || !v.name) return;
    const t = setTimeout(() => void papi<{ slug: string }>('/platform/slug-suggestion', { query: { name: v.name } }).then((r) => setV((x) => ({ ...x, slug: r.data.slug }))).catch(() => undefined), 300);
    return () => clearTimeout(t);
  }, [v.name, slugTouched]);
  const set = (k: keyof typeof v, x: string) => setV({ ...v, [k]: x });
  const fields = error instanceof ApiError ? error.fields() : {};
  const num = (x: string) => (x ? Number(x) : null);
  if (result)
    return (
      <div className="card" style={{ maxWidth: 640 }}>
        <h2>Project created</h2>
        <p className="mt">Public address: <code>{window.location.origin}/{result.slug}</code></p>
        {result.admin.existingUser ? <Notice tone="info">The administrator already had an account: this project was added to it. They were told by e-mail.</Notice> : v.mode === 'password' ? <Notice tone="info">The administrator signs in at /manage with the temporary password you chose and must change it at once.</Notice> : <Notice tone="ok">An invitation was e-mailed to {v.adminEmail}.</Notice>}
        {result.admin.inviteUrl ? <Notice tone="warn">E-mail is not configured on this server. Share this one-time invitation link: <code className="mono small" style={{ wordBreak: 'break-all' }}>{result.admin.inviteUrl}</code> <CopyButton text={result.admin.inviteUrl} /></Notice> : null}
        <div className="row mt"><Link className="btn primary" to={`/super-admin/projects/${result.id}`}>Open project</Link><Link className="btn" to="/super-admin/projects">All projects</Link></div>
      </div>
    );
  return (
    <form
      className="stack"
      style={{ maxWidth: 900 }}
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          /* Every rule the page can check itself at once (the server's wording); the server checks all of it again. */
          check({
            name: !v.name.trim() && 'Project name is required',
            code: !/^[A-Z][A-Z0-9-]{1,19}$/.test(v.code.trim().toUpperCase()) && 'Code: 2–20 capital letters, digits or hyphens, starting with a letter',
            ...subscriptionProblems(sub, v.timezone),
            'admin.name': nameProblem(v.adminName),
            'admin.email': emailProblem(v.adminEmail),
            'admin.password': v.mode === 'password' && passwordProblem(v.password),
          });
          const r = await papi<{ id: string; slug: string; admin: { existingUser: boolean; inviteUrl: string | null } }>('/platform/projects', {
            method: 'POST',
            body: {
              name: v.name,
              code: v.code,
              slug: v.slug || undefined,
              description: v.description || null,
              status: v.status,
              timezone: v.timezone,
              planId: sub.planId || null,
              maxForms: num(sub.maxForms),
              maxSubmissions: num(sub.maxSubmissions),
              maxUsers: num(sub.maxUsers),
              maxStorageMb: num(sub.maxStorageMb),
              /* Wall-clock time in the project's time zone; the server converts it, as for form schedules. */
              expiresLocal: sub.expiresLocal || null,
              admin: { name: v.adminName, email: v.adminEmail, mode: v.mode, password: v.mode === 'password' ? v.password : undefined },
            },
          });
          setResult(r.data);
        } catch (err) {
          setError(err);
        } finally {
          setBusy(false);
        }
      }}
    >
      <PageHead title="New project" sub="A project is a tenant: its own forms, users, roles, branding and data." />
      <div className="card">
        <div className="grid2">
          <Field label="Project name" required error={fields.name}><input className="inp" value={v.name} onChange={(e) => set('name', e.target.value)} autoFocus /></Field>
          <Field label="Code" required error={fields.code} hint="Short identifier, e.g. INT26"><input className="inp mono" value={v.code} onChange={(e) => set('code', e.target.value.toUpperCase())} /></Field>
          <Field label="Public path" error={fields.slug} hint={`${window.location.origin}/${v.slug || 'path'}`}><input className="inp mono" value={v.slug} onChange={(e) => { setSlugTouched(true); set('slug', e.target.value.toLowerCase()); }} /></Field>
          <Field label="Time zone" error={fields.timezone}><select className="inp" value={v.timezone} onChange={(e) => set('timezone', e.target.value)}>{timeZones(v.timezone).map((z) => <option key={z}>{z}</option>)}</select></Field>
          <Field label="Description" className="w-full" error={fields.description}><textarea className="inp" value={v.description} onChange={(e) => set('description', e.target.value)} /></Field>
          <Field label="Status" error={fields.status}><select className="inp" value={v.status} onChange={(e) => set('status', e.target.value)}><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option></select></Field>
        </div>
      </div>
      <div className="card">
        <h3 className="mb">Subscription and limits (optional)</h3>
        <SubscriptionFields value={sub} onChange={(x) => setSub((o) => ({ ...o, ...x }))} timezone={v.timezone} fields={fields} />
      </div>
      <div className="card">
        <h3 className="mb">First administrator</h3>
        <div className="grid2">
          <Field label="Name" required error={fields['admin.name']}><input className="inp" value={v.adminName} onChange={(e) => set('adminName', e.target.value)} /></Field>
          <Field label="E-mail" required error={fields['admin.email']} hint="An existing account gets this project added; accounts are never merged."><input className="inp" type="email" value={v.adminEmail} onChange={(e) => set('adminEmail', e.target.value)} /></Field>
        </div>
        <div className="row mt">
          <label className="check"><input type="radio" checked={v.mode === 'invite'} onChange={() => set('mode', 'invite')} /> E-mail a secure invitation</label>
          <label className="check"><input type="radio" checked={v.mode === 'password'} onChange={() => set('mode', 'password')} /> Set a temporary password (must be changed)</label>
        </div>
        {v.mode === 'password' ? <Field label="Temporary password" error={fields['admin.password']} hint="At least 10 characters, with a letter and a digit"><PasswordInput value={v.password} onChange={(x) => set('password', x)} autoComplete="new-password" /></Field> : null}
      </div>
      <ErrorBox error={error} inline={NEW_PROJECT_FIELDS} />
      <div className="row end"><Link className="btn" to="/super-admin/projects">Cancel</Link><button className="btn primary" disabled={busy}>{busy ? 'Creating…' : 'Create project'}</button></div>
    </form>
  );
}

/* The fields of the new-project page that show their own errors (the summary does not repeat them). */
const NEW_PROJECT_FIELDS = ['name', 'code', 'slug', 'timezone', 'description', 'status', 'planId', 'maxForms', 'maxSubmissions', 'maxUsers', 'maxStorageMb', 'expiresLocal', 'admin.name', 'admin.email', 'admin.password'];

interface ProjectDetail extends ProjectRow {
  description: string | null;
  timezone: string;
  /* The expiry as wall-clock time YYYY-MM-DDTHH:MM of the project's time zone. */
  expires_local: string | null;
  max_submissions: number | null;
  max_users: number | null;
  max_storage_mb: number | null;
  max_forms: number | null;
  storage_bytes: number;
  created_at: string;
  subscription: Subscription & { reminders: { expires_at: string; days_before: number; sent_at: string; recipients: number }[] };
  stats: ProjectRow['stats'] & { candidates: number };
  admins: { user_id: string; name: string; email: string; user_status: string; membership_status: string; last_login_at: string | null }[];
  aliases: { slug: string; is_primary: boolean }[];
}

export function PlatformProject() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const d = useAsync(async () => (await papi<ProjectDetail>(`/platform/projects/${id}`)).data, [id]);
  const [edit, setEdit] = useState(false);
  const [addAdmin, setAddAdmin] = useState(false);
  const [confirm, setConfirm] = useState<null | { title: string; body: string; danger?: boolean; run: () => Promise<void> }>(null);
  const [link, setLink] = useState<string | null>(null);
  if (!d.data) return d.error ? <ErrorBox error={d.error} /> : <Spinner />;
  const p = d.data;
  const setStatus = (status: string, body: string) => setConfirm({ title: `Set ${status.toLowerCase()}`, body, danger: status !== 'ACTIVE', run: async () => { const r = await papi<ProjectDetail>(`/platform/projects/${p.id}`, { method: 'PATCH', body: { status } }); d.setData(r.data); toast('Saved'); } });
  return (
    <>
      <PageHead
        title={<span className="row">{p.name} <StatusBadge status={p.status} expired={p.expired} /></span>}
        sub={<span className="mono">{p.code} · /{p.slug}</span>}
        actions={
          <>
            <button className="btn" onClick={() => setEdit(true)}>Edit</button>
            {p.status !== 'ACTIVE' ? <button className="btn" onClick={() => setStatus('ACTIVE', 'Staff and public forms work again.')}>Activate</button> : null}
            {p.status === 'ACTIVE' ? <button className="btn" onClick={() => setStatus('INACTIVE', 'Public forms stop accepting submissions and staff lose workspace access at once, also in open sessions. Data is kept.')}>Deactivate</button> : null}
            {p.status !== 'ARCHIVED' ? <button className="btn" onClick={() => setStatus('ARCHIVED', 'Archived projects are closed like inactive ones and kept for the record.')}>Archive</button> : null}
            <button className="btn danger" onClick={() => setConfirm({ title: 'Delete project', danger: true, body: 'Only an empty project can be deleted permanently. A project with forms, members or applications is refused — deactivate or archive it instead.', run: async () => { await papi(`/platform/projects/${p.id}`, { method: 'DELETE' }); navigate('/super-admin/projects'); } })}>Delete</button>
          </>
        }
      />
      {link ? <Notice tone="warn">E-mail is not configured on this server. Share this one-time link with the administrator: <code className="mono small" style={{ wordBreak: 'break-all' }}>{link}</code> <CopyButton text={link} /></Notice> : null}
      <div className="stats mb">
        {[['Forms', p.stats.forms], ['Published', p.stats.published_forms], ['Members', p.stats.members], ['Candidates', p.stats.candidates], ['Submitted', p.stats.submitted], ['Drafts', p.stats.drafts]].map(([l, v]) => <div key={l as string} className="stat"><div className="label">{l}</div><div className="value">{v}</div></div>)}
      </div>
      <div className="grid2" style={{ alignItems: 'start' }}>
        <div className="card">
          <h2 className="mb">Details</h2>
          <dl className="kv">
            <dt>Description</dt><dd>{p.description ?? '—'}</dd>
            <dt>Time zone</dt><dd>{p.timezone}</dd>
            <dt>Plan</dt><dd>{p.subscription.plan?.name ?? 'No plan'}</dd>
            <dt>Expires</dt><dd>{p.expires_at ? `${fmtDate(p.expires_at)}${p.expired ? ' (expired)' : ''}` : 'Never'}</dd>
            <dt>Storage used</dt><dd>{fmtBytes(p.storage_bytes)}</dd>
            <dt>Paths</dt><dd className="mono small">{p.aliases.map((a) => `/${a.slug}${a.is_primary ? '' : ' (old)'}`).join(', ')}</dd>
            <dt>Created</dt><dd>{fmtDate(p.created_at)}</dd>
          </dl>
        </div>
        <div className="card">
          <div className="card-head"><h2>Project administrators</h2><button className="btn sm" onClick={() => setAddAdmin(true)}>Add administrator</button></div>
          <div className="stack">
            {p.admins.map((a) => (
              <div key={a.user_id} className="row between">
                <div>
                  {/* The administrator's own membership of this project, not the project's status. */}
                  <div className="row" style={{ gap: 8 }}><strong>{a.name}</strong>{a.membership_status !== 'ACTIVE' ? <Badge tone="red">Deactivated</Badge> : null}</div>
                  <div className="small muted">{a.email} · {a.user_status === 'INVITED' ? 'invited' : `last sign-in ${fmtDate(a.last_login_at)}`}</div>
                </div>
                <div className="row">
                <button className="btn sm" onClick={() => setConfirm({ title: a.user_status === 'INVITED' ? 'Send the invitation again' : 'Reset credentials', body: a.user_status === 'INVITED' ? `A new invitation link goes to ${a.email}; the old one stops working.` : `A one-time reset link goes to ${a.email}. Their open sessions end now. No password is shown.`, run: async () => { const r = await papi<{ link: string | null }>(`/platform/projects/${p.id}/admins/${a.user_id}/reset`, { method: 'POST' }); setLink(r.data.link); toast('Sent'); } })}>{a.user_status === 'INVITED' ? 'Resend invite' : 'Reset credentials'}</button>
                {a.membership_status === 'ACTIVE' ? (
                  <button className="btn sm" onClick={() => setConfirm({ title: 'Deactivate administrator', danger: true, body: `${a.name} loses access to this project at once, also in open sessions. The project must keep at least one active administrator.`, run: async () => { const r = await papi<ProjectDetail>(`/platform/projects/${p.id}/admins/${a.user_id}`, { method: 'PATCH', body: { status: 'INACTIVE' } }); d.setData(r.data); toast('Saved'); } })}>Deactivate</button>
                ) : (
                  <button className="btn sm" onClick={() => setConfirm({ title: 'Activate administrator', body: `${a.name} can sign in to this project again.`, run: async () => { const r = await papi<ProjectDetail>(`/platform/projects/${p.id}/admins/${a.user_id}`, { method: 'PATCH', body: { status: 'ACTIVE' } }); d.setData(r.data); toast('Saved'); } })}>Activate</button>
                )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="mt"><SubscriptionCard projectId={p.id} timezone={p.timezone} subscription={p.subscription} onChanged={(x) => d.setData(x as ProjectDetail)} onEdit={() => setEdit(true)} /></div>
      {edit ? <EditProject p={p} onClose={() => setEdit(false)} onSaved={(x) => { setEdit(false); d.setData(x); toast('Saved'); }} /> : null}
      {addAdmin ? <AddAdmin projectId={p.id} onClose={() => setAddAdmin(false)} onDone={(url) => { setAddAdmin(false); setLink(url); d.reload(); }} /> : null}
      {confirm ? <Confirm title={confirm.title} danger={confirm.danger} confirmLabel={confirm.title} onConfirm={confirm.run} onClose={() => setConfirm(null)}>{confirm.body}</Confirm> : null}
    </>
  );
}

function EditProject({ p, onClose, onSaved }: { p: ProjectDetail; onClose: () => void; onSaved: (x: ProjectDetail) => void }) {
  /* The expiry is edited as wall-clock time of the project's time zone (as the server gives it). */
  const initialExpiry = p.expires_local ?? '';
  const [v, setV] = useState({ name: p.name, slug: p.slug, description: p.description ?? '' });
  const initialPlan = p.subscription.plan?.id ?? '';
  const [sub, setSub] = useState<SubscriptionValue>({ planId: initialPlan, maxForms: p.max_forms?.toString() ?? '', maxSubmissions: p.max_submissions?.toString() ?? '', maxUsers: p.max_users?.toString() ?? '', maxStorageMb: p.max_storage_mb?.toString() ?? '', expiresLocal: initialExpiry });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const num = (x: string) => (x ? Number(x) : null);
  const fields = error instanceof ApiError ? error.fields() : {};
  const set = (k: keyof typeof v, x: string) => setV((o) => ({ ...o, [k]: x }));
  const expiryChanged = sub.expiresLocal !== initialExpiry;
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      /* Only a changed expiry must be in the future: an expired project can still be edited in its other fields. */
      check(subscriptionProblems(sub, p.timezone, expiryChanged));
      const r = await papi<ProjectDetail>(`/platform/projects/${p.id}`, {
        method: 'PATCH',
        body: {
          name: v.name,
          slug: v.slug,
          description: v.description || null,
          planId: sub.planId || null,
          maxForms: num(sub.maxForms),
          maxSubmissions: num(sub.maxSubmissions),
          maxUsers: num(sub.maxUsers),
          maxStorageMb: num(sub.maxStorageMb),
          ...(expiryChanged ? { expiresLocal: sub.expiresLocal || null } : {}),
        },
      });
      onSaved(r.data);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Edit project" wide onClose={onClose} actions={<><button className="btn" onClick={onClose} disabled={busy}>Cancel</button><button className="btn primary" onClick={() => void save()} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></>}>
      <div className="stack">
        <div className="grid2">
          <Field label="Name" required error={fields.name}><input className="inp" value={v.name} onChange={(e) => set('name', e.target.value)} /></Field>
          <Field label="Public path" error={fields.slug} hint="The old path stays as a redirect of this project."><input className="inp mono" value={v.slug} onChange={(e) => set('slug', e.target.value.toLowerCase())} /></Field>
          <Field label="Description" className="w-full" error={fields.description}><textarea className="inp" value={v.description} onChange={(e) => set('description', e.target.value)} /></Field>
        </div>
        <h3>Subscription and limits</h3>
        <SubscriptionFields value={sub} onChange={(x) => setSub((o) => ({ ...o, ...x }))} timezone={p.timezone} fields={fields} currentPlanId={initialPlan || null} />
        <ErrorBox error={error} inline={EDIT_PROJECT_FIELDS} />
      </div>
    </Modal>
  );
}
const EDIT_PROJECT_FIELDS = ['name', 'slug', 'description', 'planId', 'maxForms', 'maxSubmissions', 'maxUsers', 'maxStorageMb', 'expiresLocal'];

function AddAdmin({ projectId, onClose, onDone }: { projectId: string; onClose: () => void; onDone: (url: string | null) => void }) {
  const [v, setV] = useState({ name: '', email: '', mode: 'invite', password: '' });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const fields = error instanceof ApiError ? error.fields() : {};
  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      check({ name: nameProblem(v.name), email: emailProblem(v.email), password: v.mode === 'password' && passwordProblem(v.password) });
      const r = await papi<{ inviteUrl: string | null }>(`/platform/projects/${projectId}/admins`, { method: 'POST', body: { name: v.name, email: v.email, mode: v.mode, password: v.mode === 'password' ? v.password : undefined } });
      onDone(r.data.inviteUrl);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Add project administrator" onClose={onClose} actions={<><button className="btn" onClick={onClose} disabled={busy}>Cancel</button><button className="btn primary" onClick={() => void add()} disabled={busy}>{busy ? 'Adding…' : 'Add'}</button></>}>
      <div className="stack">
        <Field label="Name" required error={fields.name}><input className="inp" value={v.name} maxLength={150} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
        <Field label="E-mail" required error={fields.email}><input className="inp" type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></Field>
        <div className="row">
          <label className="check"><input type="radio" checked={v.mode === 'invite'} onChange={() => setV({ ...v, mode: 'invite' })} /> Invitation</label>
          <label className="check"><input type="radio" checked={v.mode === 'password'} onChange={() => setV({ ...v, mode: 'password' })} /> Temporary password</label>
        </div>
        {v.mode === 'password' ? <Field label="Temporary password" required error={fields.password} hint="At least 10 characters, with a letter and a digit"><PasswordInput value={v.password} onChange={(x) => setV({ ...v, password: x })} autoComplete="new-password" /></Field> : null}
        <ErrorBox error={error} inline={['name', 'email', 'password', 'mode']} />
      </div>
    </Modal>
  );
}

export function PlatformAdmins() {
  const p = usePlatform();
  const list = useAsync(async () => (await papi<{ id: string; name: string; email: string; status: string; last_login_at: string | null }[]>('/platform/admins')).data, []);
  const [adding, setAdding] = useState(false);
  /* Errors of the list's own actions (activate/deactivate); the dialog keeps its errors inside it. */
  const [error, setError] = useState<unknown>(null);
  return (
    <>
      <PageHead title="Super Admins" actions={<button className="btn primary" onClick={() => setAdding(true)}>Add Super Admin</button>} />
      <ErrorBox error={list.error} />
      <ErrorBox error={error} />
      {!list.data ? <Spinner /> : (
        <div className="card flush table-wrap">
          <table className="table">
            <thead><tr><th>Name</th><th>Status</th><th>Last sign-in</th><th /></tr></thead>
            <tbody>
              {list.data.map((a) => (
                <tr key={a.id}>
                  <td><strong>{a.name}</strong><div className="small muted">{a.email}</div></td>
                  <td><Badge tone={a.status === 'ACTIVE' ? 'green' : 'red'}>{a.status.toLowerCase()}</Badge></td>
                  <td className="small">{fmtDate(a.last_login_at)}</td>
                  <td>{a.id !== p.admin?.id ? <button className="btn sm" onClick={async () => { setError(null); try { await papi(`/platform/admins/${a.id}`, { method: 'PATCH', body: { status: a.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' } }); list.reload(); } catch (e) { setError(e); } }}>{a.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}</button> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {adding ? <AddSuperAdmin onClose={() => setAdding(false)} onDone={() => { setAdding(false); list.reload(); }} /> : null}
    </>
  );
}

/* A new Super Admin. Every error stays in the dialog, below its field; the dialog and what was typed stay until it works. */
function AddSuperAdmin({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [v, setV] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const fields = error instanceof ApiError ? error.fields() : {};
  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      check({ name: !v.name.trim() && 'Name is required', email: emailProblem(v.email), password: passwordProblem(v.password) });
      await papi('/platform/admins', { method: 'POST', body: v });
      toast('Super Admin added');
      onDone();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Add Super Admin" onClose={onClose} actions={<><button className="btn" onClick={onClose} disabled={busy}>Cancel</button><button className="btn primary" onClick={() => void add()} disabled={busy}>{busy ? 'Adding…' : 'Add'}</button></>}>
      <div className="stack">
        <Notice tone="warn">Super Admins manage every project. Give this access only to platform operators.</Notice>
        <Field label="Name" required error={fields.name}><input className="inp" value={v.name} maxLength={150} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
        <Field label="E-mail" required error={fields.email}><input className="inp" type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></Field>
        <Field label="Password" required error={fields.password} hint="At least 10 characters, with a letter and a digit"><PasswordInput value={v.password} onChange={(x) => setV({ ...v, password: x })} autoComplete="new-password" /></Field>
        <ErrorBox error={error} inline={['name', 'email', 'password']} />
      </div>
    </Modal>
  );
}

export function PlatformActivity() {
  const [page, setPage] = useState(1);
  const list = useAsync(async () => await papi<{ id: number; project_name: string | null; actor_label: string | null; action: string; resource: string; details: unknown; ip: string | null; created_at: string }[]>('/platform/audit', { query: { page, limit: 50 } }), [page]);
  return (
    <>
      <PageHead title="Platform activity" sub="Actions of Super Admins." />
      {!list.data ? <Spinner /> : (
        <div className="card flush">
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Project</th><th>Details</th></tr></thead>
              <tbody>{list.data.data.map((l) => <tr key={l.id}><td className="small">{fmtDate(l.created_at)}</td><td className="small">{l.actor_label}<div className="muted">{l.ip}</div></td><td><Badge>{l.action}</Badge></td><td>{l.project_name ?? '—'}</td><td className="small mono">{l.details ? JSON.stringify(l.details) : ''}</td></tr>)}</tbody>
            </table>
          </div>
          {list.data.meta ? <Pager meta={list.data.meta} onPage={setPage} /> : null}
        </div>
      )}
    </>
  );
}

export function PlatformSecurity() {
  const p = usePlatform();
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const fields = error instanceof ApiError ? error.fields() : {};
  return (
    <>
      <PageHead title="My password" sub="Changing it signs you out everywhere, here too: then sign in with the new password." />
      <div className="grid2" style={{ alignItems: 'start' }}>
        <form
          className="card stack"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              check({ currentPassword: !pw.currentPassword && 'Enter your current password', newPassword: passwordProblem(pw.newPassword) });
              await papi('/platform/auth/password', { method: 'POST', body: pw });
              /* The server ended every session, this one too: forget the token and go to the sign-in page. */
              p.endSession('Password changed successfully. Please sign in with your new password.');
            } catch (err) {
              /* A failed change ends nothing: the session stays. */
              setError(err);
              setBusy(false);
            }
          }}
        >
          <h2>Password</h2>
          <Field label="Current password" required error={fields.currentPassword}><PasswordInput value={pw.currentPassword} onChange={(x) => setPw({ ...pw, currentPassword: x })} autoComplete="current-password" /></Field>
          <Field label="New password" required error={fields.newPassword} hint="At least 10 characters, with a letter and a digit"><PasswordInput value={pw.newPassword} onChange={(x) => setPw({ ...pw, newPassword: x })} autoComplete="new-password" /></Field>
          <ErrorBox error={error} inline={['currentPassword', 'newPassword']} />
          <button className="btn primary" style={{ alignSelf: 'flex-start' }} disabled={busy}>{busy ? 'Changing…' : 'Change password'}</button>
        </form>
      </div>
    </>
  );
}

/* ----------------------------------------------------------------------------------------- platform settings */

export function PlatformSettingsPage() {
  const toast = useToast();
  const info = usePlatformInfo();
  const reloadInfo = useReloadPlatformInfo();
  const [v, setV] = useState<Record<string, string>>({});
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const fields = error instanceof ApiError ? error.fields() : {};
  useEffect(() => {
    setV(Object.fromEntries(Object.entries(info).map(([k, x]) => [k, x ?? ''])) as Record<string, string>);
  }, [info]);
  const set = (k: string, x: string) => setV((o) => ({ ...o, [k]: x }));
  const colour = (k: 'primaryColor' | 'accentColor' | 'sidebarColor', label: string) => (
    <Field label={label} error={fields[k]}>
      <div className="row">
        <input type="color" value={/^#[0-9a-f]{6}$/i.test(v[k] ?? '') ? v[k] : PLATFORM_DEFAULTS[k]} onChange={(e) => set(k, e.target.value)} aria-label={label} />
        <input className="inp mono" style={{ width: 110 }} value={v[k] ?? ''} maxLength={7} onChange={(e) => set(k, e.target.value)} />
      </div>
    </Field>
  );
  const valid = (k: 'primaryColor' | 'accentColor' | 'sidebarColor') => (/^#[0-9a-f]{6}$/i.test(v[k] ?? '') ? v[k]! : PLATFORM_DEFAULTS[k]);
  const preview = { primary: valid('primaryColor'), accent: valid('accentColor'), sidebar: valid('sidebarColor') };
  return (
    <>
      <PageHead
        title="Platform settings"
        sub="How the platform presents itself to project staff, Super Admins and visitors of the landing page. Projects keep their own branding for their forms and websites."
        actions={
          <button
            className="btn primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                /* The support phone is optional; when given it must be a phone number (as phone fields accept them). */
                check({ supportPhone: phoneProblem(v.supportPhone ?? '', 'Enter a valid support phone number') });
                await papi('/platform/settings', {
                  method: 'PUT',
                  body: {
                    name: v.name,
                    tagline: v.tagline || null,
                    primaryColor: v.primaryColor,
                    accentColor: v.accentColor,
                    sidebarColor: v.sidebarColor,
                    supportEmail: v.supportEmail || null,
                    supportPhone: v.supportPhone || null,
                    landingHeadline: v.landingHeadline || null,
                    landingText: v.landingText || null,
                    loginNote: v.loginNote || null,
                  },
                });
                await reloadInfo();
                toast('Platform settings saved');
              } catch (e) {
                setError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Saving…' : 'Save settings'}
          </button>
        }
      />
      <ErrorBox error={error} inline={SETTINGS_FIELDS} />
      <div className="grid" style={{ alignItems: 'start' }}>
        <div className="stack" style={{ gridColumn: 'span 4' }}>
          <div className="card stack">
            <h2>Name</h2>
            <div className="grid2">
              <Field label="Platform name" required error={fields.name}>
                <input className="inp" value={v.name ?? ''} maxLength={80} onChange={(e) => set('name', e.target.value)} />
              </Field>
              <Field label="Tagline" error={fields.tagline}>
                <input className="inp" value={v.tagline ?? ''} maxLength={160} onChange={(e) => set('tagline', e.target.value)} />
              </Field>
            </div>
          </div>
          <div className="card stack">
            <h2>Colours of the workspace and console</h2>
            <div className="grid3">
              {colour('primaryColor', 'Main colour (buttons, active items)')}
              {colour('accentColor', 'Accent colour (lines, highlights)')}
              {colour('sidebarColor', 'Sidebar colour')}
            </div>
            <div className="row">
              <button type="button" className="btn sm" onClick={() => setV((o) => ({ ...o, primaryColor: PLATFORM_DEFAULTS.primaryColor, accentColor: PLATFORM_DEFAULTS.accentColor, sidebarColor: PLATFORM_DEFAULTS.sidebarColor }))}>
                Back to the orange palette
              </button>
            </div>
          </div>
          <div className="card stack">
            <h2>Support and texts</h2>
            <div className="grid2">
              <Field label="Support e-mail" error={fields.supportEmail}>
                <input className="inp" type="email" value={v.supportEmail ?? ''} onChange={(e) => set('supportEmail', e.target.value)} />
              </Field>
              <Field label="Support phone" error={fields.supportPhone} hint="Optional. With country code if needed, e.g. +91 20 1234 5678">
                <input className="inp" type="tel" inputMode="tel" value={v.supportPhone ?? ''} maxLength={30} onChange={(e) => set('supportPhone', e.target.value)} />
              </Field>
            </div>
            <Field label="Landing page headline" hint="Empty: the tagline" error={fields.landingHeadline}>
              <input className="inp" value={v.landingHeadline ?? ''} maxLength={160} onChange={(e) => set('landingHeadline', e.target.value)} />
            </Field>
            <Field label="Landing page text" error={fields.landingText}>
              <textarea className="inp" rows={3} value={v.landingText ?? ''} maxLength={600} onChange={(e) => set('landingText', e.target.value)} />
            </Field>
            <Field label="Note on the sign-in pages" hint="For example who to contact for an account" error={fields.loginNote}>
              <textarea className="inp" rows={2} value={v.loginNote ?? ''} maxLength={300} onChange={(e) => set('loginNote', e.target.value)} />
            </Field>
          </div>
        </div>
        <div className="card" style={{ gridColumn: 'span 2', position: 'sticky', top: 70 }}>
          <h2 className="mb">Preview</h2>
          <div className="platform-preview">
            <div className="pp-side" style={{ background: `linear-gradient(180deg, ${preview.sidebar}, ${mixColour(preview.sidebar, preview.primary, 0.55)})`, borderRight: `3px solid ${preview.accent}` }}>
              <div className="pp-brand">
                {v.name || PLATFORM_DEFAULTS.name}
              </div>
              <div className="pp-item active" style={{ background: preview.primary }}>
                Dashboard
              </div>
              <div className="pp-item">Applications</div>
              <div className="pp-item">Forms</div>
            </div>
            <div className="pp-main" style={{ borderTop: `3px solid ${preview.accent}` }}>
              <strong>Dashboard</strong>
              <button type="button" className="btn sm" style={{ background: preview.primary, borderColor: preview.primary, color: '#fff' }}>
                New form
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

/* The settings fields that show their own errors. */
const SETTINGS_FIELDS = ['name', 'tagline', 'primaryColor', 'accentColor', 'sidebarColor', 'supportEmail', 'supportPhone', 'landingHeadline', 'landingText', 'loginNote'];
