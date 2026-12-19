import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError } from '../api';
import { DateRange, DAY, dayStart, useAddressFilters, UUID_RE } from '../components/activity';
import { check } from '../components/checks';
import { Badge, Confirm, Empty, ErrorBox, Field, Notice, PageHead, Pager, Progress, Spinner, fmtDate, useAsync, useConfirm, useToast } from '../components/ui';
import {
  ActionMenu,
  AdminStatus,
  AUTH_METHOD,
  describeSecurity,
  DeviceCell,
  MfaBadge,
  papi,
  performer,
  SessionStatus,
  Stat,
  useAdminRoles,
  when,
  type AdminRole,
  type PermissionDef,
  type ProjectAdminRow,
  type SecurityEvent,
  type SessionRow,
} from './admin-shared';
import { useAdminActions } from './ProjectAdmins';
import { DescriptionField } from '../components/DescriptionField';

/*
 * Project Admin Management, second half: admin roles and their permissions, access, sessions (with Logout All), the
 * security and two-factor settings, and the security log. The server enforces all of it; the pages show and ask.
 */

/* ------------------------------------------------------------------------------------------- roles & permissions */

/* The words of the matrix: a module per row, its actions as boxes. */
const MODULES: Record<string, string> = {
  dashboard: 'Dashboard',
  forms: 'Forms',
  progress: 'Form progress',
  masters: 'Master data',
  branding: 'Branding & website',
  dashboard_settings: 'Dashboard settings',
  notifications: 'Notifications',
  settings: 'Project settings',
  users: 'Users',
  roles: 'Roles',
  applications: 'Applications',
  documents: 'Documents',
  reports: 'Reports & analytics',
  audit: 'Activity & sign-ins',
};
const ACTIONS: Record<string, string> = {
  view: 'View',
  create: 'Create',
  edit: 'Edit',
  publish: 'Publish',
  activate: 'Open / close',
  delete: 'Delete',
  view_sensitive: 'See sensitive answers',
  change_status: 'Change status',
  assign: 'Assign',
  export: 'Export',
  restore: 'Restore',
  purge: 'Delete permanently',
  invite: 'Invite',
  deactivate: 'Deactivate',
  remove: 'Remove',
  reset_password: 'Reset passwords',
  sessions: 'Sign members out',
  two_factor: 'Reset 2FA',
  manage: 'Manage',
  sign_ins: 'Sign-in history',
};
const moduleName = (m: string) => MODULES[m] ?? m.replace(/_/g, ' ');
const actionName = (a: string) => ACTIONS[a] ?? a.replace(/_/g, ' ');

/* A checkbox that can show "some of them". */
function TriCheck({ checked, some, onChange, label, disabled }: { checked: boolean; some: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = some && !checked;
  }, [some, checked]);
  return <input ref={ref} type="checkbox" checked={checked} disabled={disabled} aria-label={label} onChange={(e) => onChange(e.target.checked)} />;
}

function PermissionMatrix({ catalogue, value, onChange, readOnly }: { catalogue: { groups: { key: string; title: string }[]; permissions: PermissionDef[] }; value: Set<string>; onChange: (next: Set<string>) => void; readOnly?: boolean }) {
  const set = (keys: string[], on: boolean) => {
    const next = new Set(value);
    for (const k of keys) if (on) next.add(k); else next.delete(k);
    onChange(next);
  };
  return (
    <div className="perm-matrix">
      {catalogue.groups.map((g) => {
        const inGroup = catalogue.permissions.filter((p) => p.group === g.key);
        if (!inGroup.length) return null;
        const modules = [...new Set(inGroup.map((p) => p.module))];
        const on = inGroup.filter((p) => value.has(p.key)).length;
        return (
          <section key={g.key} className="perm-group" aria-label={g.title}>
            <header>
              <label className="check">
                <TriCheck checked={on === inGroup.length} some={on > 0} disabled={readOnly} label={`All of ${g.title}`} onChange={(x) => set(inGroup.map((p) => p.key), x)} />
                <strong>{g.title}</strong>
              </label>
              <span className="small muted">{on} of {inGroup.length}</span>
            </header>
            <table className="table">
              <tbody>
                {modules.map((m) => {
                  const ps = inGroup.filter((p) => p.module === m);
                  const mOn = ps.filter((p) => value.has(p.key)).length;
                  return (
                    <tr key={m}>
                      <th scope="row">
                        <label className="check">
                          <TriCheck checked={mOn === ps.length} some={mOn > 0} disabled={readOnly} label={`All of ${moduleName(m)}`} onChange={(x) => set(ps.map((p) => p.key), x)} />
                          {moduleName(m)}
                        </label>
                      </th>
                      <td>
                        <div className="perm-actions">
                          {ps.map((p) => (
                            <label key={p.key} className={`perm-chip ${value.has(p.key) ? 'on' : ''}`} title={p.description}>
                              <input type="checkbox" checked={value.has(p.key)} disabled={readOnly} onChange={(e) => set([p.key], e.target.checked)} />
                              {actionName(p.action)}
                            </label>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        );
      })}
    </div>
  );
}

export function PlatformAdminRoles() {
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const roles = useAdminRoles();
  const catalogue = useAsync(async () => (await papi<{ groups: { key: string; title: string }[]; permissions: PermissionDef[] }>('/platform/admin-permissions')).data, []);
  /* The role open in the editor: an id, "full" for Full access, "new" for a new one. */
  const open = params.get('role') ?? 'full';
  const setOpen = (k: string) => setParams((p) => { p.set('role', k); return p; }, { replace: true });
  const role: AdminRole | null = open === 'new' ? null : roles.data?.find((r) => (r.id ?? 'full') === open) ?? null;
  const [draft, setDraft] = useState({ name: '', description: '', permissions: new Set<string>() });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  useEffect(() => {
    setError(null);
    if (open === 'new') setDraft({ name: '', description: '', permissions: new Set() });
    else if (role) setDraft({ name: role.name, description: role.description ?? '', permissions: new Set(role.permissions) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, role?.id, role?.updated_at, roles.data]);
  const fields = error instanceof ApiError ? error.fields() : {};
  const readOnly = !!role?.system;
  const total = catalogue.data?.permissions.length ?? 0;
  const changed = !role || role.system ? open === 'new' : draft.name !== role.name || draft.description !== (role.description ?? '') || draft.permissions.size !== role.permissions.length || role.permissions.some((p) => !draft.permissions.has(p));

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      check({ name: !draft.name.trim() && 'Enter a name', permissions: !draft.permissions.size && 'Choose at least one permission' });
      const body = { name: draft.name.trim(), description: draft.description.trim() || undefined, permissions: [...draft.permissions] };
      if (open === 'new') {
        const r = await papi<{ id: string }>('/platform/admin-roles', { method: 'POST', body });
        toast(r.message);
        roles.reload();
        setOpen(r.data.id);
      } else {
        const r = await papi(`/platform/admin-roles/${role!.id}`, { method: 'PUT', body });
        toast(r.message);
        roles.reload();
      }
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHead
        title="Roles & Permissions"
        sub="Admin roles decide what a Project Administrator may do in their projects. Full access is built in; a custom role limits them to the permissions you tick — in the workspace and in the API."
        actions={<button className="btn primary" onClick={() => setOpen('new')}>New admin role</button>}
      />
      <ErrorBox error={roles.error ?? catalogue.error} />
      {!roles.data || !catalogue.data ? (roles.error || catalogue.error ? null : <Spinner />) : (
        <div className="split">
          <nav className="card flush role-list" aria-label="Admin roles">
            {roles.data.map((r) => (
              <button key={r.id ?? 'full'} type="button" className={`role-item ${(r.id ?? 'full') === open ? 'active' : ''}`} onClick={() => setOpen(r.id ?? 'full')} aria-current={(r.id ?? 'full') === open}>
                <span className="row between">
                  <strong>{r.name}</strong>
                  {r.system ? <Badge tone="indigo">Built in</Badge> : null}
                </span>
                <span className="small muted">
                  {r.system ? 'Every permission' : `${r.permissions.length} of ${total} permissions`} · {r.admins} admin{r.admins === 1 ? '' : 's'}
                </span>
              </button>
            ))}
            {open === 'new' ? <div className="role-item active"><strong>New admin role</strong><span className="small muted">Not saved yet</span></div> : null}
          </nav>
          <div className="card stack">
            {open !== 'new' && !role ? (
              <Empty title="This role no longer exists"><button className="btn sm" onClick={() => setOpen('full')}>Show Full access</button></Empty>
            ) : (
              <>
                <div className="card-head">
                  <h2>{open === 'new' ? 'New admin role' : role!.name}</h2>
                  {role && !role.system ? (
                    <div className="row">
                      <Link className="btn sm" to={`/super-admin/project-admins?roleId=${role.id}`}>{role.admins} administrator{role.admins === 1 ? '' : 's'}</Link>
                      <button type="button" className="btn sm danger" disabled={role.admins > 0} title={role.admins ? 'Give its administrators another role first' : undefined} onClick={() => setDeleting(true)}>Delete</button>
                    </div>
                  ) : role?.system ? <Link className="btn sm" to="/super-admin/project-admins?roleId=full">{role.admins} administrator{role.admins === 1 ? '' : 's'}</Link> : null}
                </div>
                {readOnly ? <Notice tone="info">Full access is every permission of the workspace, as every Project Administrator had before admin roles. It cannot be changed: create a role to limit someone.</Notice> : null}
                {!readOnly ? (
                  <div className="grid2">
                    <Field label="Name" required error={fields.name}><input className="inp" value={draft.name} maxLength={80} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
                    <DescriptionField label="Description" error={fields.description} max={500} value={draft.description} onChange={(x) => setDraft((d) => ({ ...d, description: x }))} placeholder="Who it is for" />
                  </div>
                ) : null}
                <div className="row between">
                  <strong>Permissions <span className="small muted">({readOnly ? total : draft.permissions.size} of {total})</span></strong>
                  {!readOnly ? (
                    <span className="row">
                      <button type="button" className="btn sm" onClick={() => setDraft({ ...draft, permissions: new Set(catalogue.data!.permissions.map((p) => p.key)) })}>Select all</button>
                      <button type="button" className="btn sm" onClick={() => setDraft({ ...draft, permissions: new Set() })}>Clear all</button>
                    </span>
                  ) : null}
                </div>
                {fields.permissions ? <span className="err" role="alert">{fields.permissions}</span> : null}
                <PermissionMatrix catalogue={catalogue.data} value={readOnly ? new Set(catalogue.data.permissions.map((p) => p.key)) : draft.permissions} onChange={(p) => setDraft({ ...draft, permissions: p })} readOnly={readOnly} />
                {!readOnly ? (
                  <>
                    <Notice tone="info">
                      Changes apply at once to every administrator with this role, in sessions already open too. A limited administrator cannot make anyone a Project Administrator or
                      change their own roles. Creating and deleting projects stays with Super Admins.
                    </Notice>
                    <ErrorBox error={error} />
                    <div className="row end">
                      {open === 'new' ? <button type="button" className="btn" onClick={() => setOpen('full')}>Cancel</button> : null}
                      <button type="button" className="btn primary" disabled={busy || !changed} onClick={() => void save()}>{busy ? 'Saving…' : open === 'new' ? 'Create role' : 'Save changes'}</button>
                    </div>
                  </>
                ) : null}
              </>
            )}
          </div>
        </div>
      )}
      {deleting && role?.id ? (
        <Confirm
          title="Delete admin role"
          confirmLabel="Delete"
          danger
          onClose={() => setDeleting(false)}
          onConfirm={async () => {
            const r = await papi(`/platform/admin-roles/${role.id}`, { method: 'DELETE' });
            toast(r.message);
            roles.reload();
            setOpen('full');
            navigate('/super-admin/admin-roles?role=full', { replace: true });
          }}
        >
          The role <strong>{role.name}</strong> is deleted. No administrator has it.
        </Confirm>
      ) : null}
    </>
  );
}

/* --------------------------------------------------------------------------------------------- access management */

const ATTENTION: [string, string][] = [
  ['LOCKED', 'Locked'],
  ['SUSPENDED', 'Suspended'],
  ['INACTIVE', 'Deactivated'],
  ['password', 'New password required'],
  ['no2fa', 'Without 2FA'],
];

export function PlatformAccess() {
  const toast = useToast();
  const [ask, confirmDialog] = useConfirm();
  const f = useAddressFilters<'search' | 'show'>();
  const { page } = f;
  const search = f.pick('search');
  const show = f.pick('show', (v) => ATTENTION.some(([k]) => k === v));
  const roles = useAdminRoles();
  const list = useAsync(
    async () =>
      await papi<ProjectAdminRow[]>('/platform/project-admins', {
        query: {
          page,
          limit: 25,
          search: search || undefined,
          status: ['LOCKED', 'SUSPENDED', 'INACTIVE'].includes(show) ? show : undefined,
          mfa: show === 'no2fa' ? 'off' : undefined,
          passwordChange: show === 'password' ? 'required' : undefined,
        },
      }),
    [page, search, show],
  );
  const actions = useAdminActions(list.reload);
  const changeRole = (a: ProjectAdminRow, roleId: string) => {
    const to = roles.data?.find((r) => (r.id ?? '') === roleId);
    ask({
      title: 'Change admin role',
      body: <>{a.name} gets the role <strong>{to?.name ?? 'Full access'}</strong>: {to?.system ? 'every permission' : `${to?.permissions.length ?? 0} permissions`}, at once and in every project they administer.</>,
      confirmLabel: 'Change role',
      run: async () => {
        await papi(`/platform/project-admins/${a.id}`, { method: 'PATCH', body: { roleId: roleId || null } });
        toast('Admin role changed');
        list.reload();
        roles.reload();
      },
    });
  };
  const toggleProject = (a: ProjectAdminRow, p: ProjectAdminRow['projects'][number]) =>
    ask({
      title: p.status === 'ACTIVE' ? 'Remove project access' : 'Restore project access',
      body: p.status === 'ACTIVE' ? `${a.name} can no longer work in ${p.name} and is signed out of it at once.` : `${a.name} can work in ${p.name} again.`,
      confirmLabel: p.status === 'ACTIVE' ? 'Remove access' : 'Restore access',
      danger: p.status === 'ACTIVE',
      run: async () => {
        await papi(`/platform/projects/${p.id}/admins/${a.id}`, { method: 'PATCH', body: { status: p.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' } });
        toast(p.status === 'ACTIVE' ? 'Project access removed' : 'Project access restored');
        list.reload();
      },
    });
  return (
    <>
      <PageHead title="Access Management" sub="Who may do what, where: each Project Administrator's admin role, project access, sign-in state and password requirement. Changes apply at once." />
      <div className="card mb row filters">
        <input className="inp" style={{ width: 260 }} type="search" placeholder="Search name, e-mail or project" value={search} onChange={(e) => f.update({ search: e.target.value })} aria-label="Search" />
        <div className="row" role="group" aria-label="Show">
          <button type="button" className={`btn sm ${!show ? 'primary' : ''}`} aria-pressed={!show} onClick={() => f.update({ show: '' })}>Everyone</button>
          {ATTENTION.map(([k, l]) => <button key={k} type="button" className={`btn sm ${show === k ? 'primary' : ''}`} aria-pressed={show === k} onClick={() => f.update({ show: show === k ? '' : k })}>{l}</button>)}
        </div>
      </div>
      <ErrorBox error={list.error} />
      {!list.data ? (list.error ? null : <Spinner />) : !list.data.data.length ? (
        <div className="card"><Empty title={show || search ? 'Nobody matches' : 'No Project Admins yet'}>{show || search ? <button className="btn sm" onClick={f.clear}>Show everyone</button> : <Link className="btn sm primary" to="/super-admin/project-admins">Project Admins</Link>}</Empty></div>
      ) : (
        <div className="card flush">
          <div className="table-wrap">
            <table className="table access-table">
              <thead><tr><th>Administrator</th><th>Admin role</th><th>Project access</th><th>Account</th><th>Password</th><th>Two-factor</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {list.data.data.map((a) => (
                  <tr key={a.id}>
                    <td><Link to={`/super-admin/project-admins/${a.id}`}><strong>{a.name}</strong></Link><div className="small muted">{a.email}</div></td>
                    <td>
                      <select className="inp" style={{ minWidth: 150 }} value={a.admin_role_id ?? ''} onChange={(e) => changeRole(a, e.target.value)} aria-label={`Admin role of ${a.name}`}>
                        {(roles.data ?? [{ id: null, name: a.admin_role_name } as AdminRole]).map((r) => <option key={r.id ?? 'full'} value={r.id ?? ''}>{r.name}</option>)}
                      </select>
                    </td>
                    <td>
                      <div className="access-chips">
                        {a.projects.filter((p) => p.admin).map((p) => (
                          <button key={p.id} type="button" className={`access-chip ${p.status === 'ACTIVE' ? 'on' : ''}`} role="switch" aria-checked={p.status === 'ACTIVE'} title={p.status === 'ACTIVE' ? `Remove access to ${p.name}` : `Restore access to ${p.name}`} onClick={() => toggleProject(a, p)}>
                            <span className="mono">{p.code}</span> {p.name}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td>
                      <AdminStatus admin={a} compact />
                      {a.locked ? <div className="small muted">until {fmtDate(a.locked_until)}</div> : null}
                    </td>
                    <td>
                      {a.status === 'INVITED' ? <span className="small muted">Invitation pending</span> : (
                        <button
                          type="button"
                          className="switch"
                          role="switch"
                          aria-checked={a.must_change_password}
                          aria-label={`${a.name}: new password required at the next sign-in`}
                          onClick={() => actions.items(a).find((i) => i.label === (a.must_change_password ? 'Stop requiring a new password' : 'Force password change'))?.onClick()}
                        >
                          <span className="track" aria-hidden="true" />
                          {a.must_change_password ? 'Change required' : 'No change required'}
                        </button>
                      )}
                    </td>
                    <td><MfaBadge on={a.mfa_enabled} /></td>
                    <td className="right"><ActionMenuFor items={actions.items(a)} name={a.name} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {list.data.meta ? <Pager meta={list.data.meta} onPage={f.setPage} /> : null}
        </div>
      )}
      {actions.dialogs}
      {confirmDialog}
    </>
  );
}

/* The access page's row menu: the account and credential actions only. */
function ActionMenuFor({ items, name }: { items: ReturnType<ReturnType<typeof useAdminActions>['items']>; name: string }) {
  const keep = ['Activate', 'Deactivate', 'Suspend', 'Lock temporarily', 'Unlock', 'Reset password', 'Sign out of all devices', 'Revoke credentials', 'Reset two-factor authentication'];
  return <ActionMenu name={name} items={items.filter((i) => keep.includes(i.label))} />;
}

/* ------------------------------------------------------------------------------------------- session management */

interface SessionsPage {
  sessions: SessionRow[];
  summary: { sessions: number; admins: number };
}

export function PlatformSessions() {
  const toast = useToast();
  const [ask, confirmDialog] = useConfirm();
  const f = useAddressFilters<'search' | 'status' | 'userId'>();
  const { page } = f;
  const search = f.pick('search');
  const status = f.pick('status', (v) => v === 'ended' || v === 'all') || 'active';
  const userId = f.pick('userId', (v) => UUID_RE.test(v));
  const [logoutAll, setLogoutAll] = useState(false);
  const list = useAsync(
    async () => await papi<SessionsPage>('/platform/sessions', { query: { page, limit: 25, status, search: search || undefined, userId: userId || undefined } }),
    [page, status, search, userId],
  );
  const summary = list.data?.data.summary;
  const end = (s: SessionRow) =>
    ask({
      title: 'End session',
      body: <>The session of <strong>{s.name}</strong> on {s.device.browser} ({s.device.os}{s.ip ? `, ${s.ip}` : ''}) ends now. Their other sessions go on.</>,
      confirmLabel: 'End session',
      danger: true,
      run: async () => {
        toast((await papi(`/platform/sessions/${s.id}/revoke`, { method: 'POST' })).message);
        list.reload();
      },
    });
  const signOut = (s: SessionRow) =>
    ask({
      title: 'Sign out of all devices',
      body: <>Every session of <strong>{s.name}</strong> ends now, on every device.</>,
      confirmLabel: 'Sign out everywhere',
      danger: true,
      run: async () => {
        toast((await papi(`/platform/project-admins/${s.user_id}/sign-out`, { method: 'POST' })).message);
        list.reload();
      },
    });
  return (
    <>
      <PageHead
        title="Session Management"
        sub="Where Project Administrators are signed in. Ending a session takes effect on its next request: the server refuses it, whatever the browser still holds."
        actions={<button className="btn danger solid" disabled={!summary?.sessions} onClick={() => setLogoutAll(true)}>Logout all Project Admins</button>}
      />
      <div className="stats mb">
        <Stat label="Open sessions" value={summary?.sessions ?? '…'} />
        <Stat label="Administrators signed in" value={summary?.admins ?? '…'} />
      </div>
      <div className="tabs" role="tablist" aria-label="Sessions">
        {([['active', 'Open'], ['ended', 'Ended (30 days)'], ['all', 'All']] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={status === k} className={status === k ? 'active' : ''} onClick={() => f.update({ status: k === 'active' ? '' : k })}>{l}</button>
        ))}
      </div>
      <div className="card mb row filters">
        <input className="inp" style={{ width: 300 }} type="search" placeholder="Search administrator, IP or project" value={search} onChange={(e) => f.update({ search: e.target.value })} aria-label="Search" />
        {userId ? <span className="badge indigo">One administrator<button type="button" className="chip-x" aria-label="Remove filter: one administrator" onClick={() => f.update({ userId: '' })}>×</button></span> : null}
        {search || userId ? <button type="button" className="btn ghost sm" onClick={() => f.update({ search: '', userId: '' })}>Clear filters</button> : null}
      </div>
      <ErrorBox error={list.error} />
      {!list.data ? (list.error ? null : <Spinner />) : !list.data.data.sessions.length ? (
        <div className="card"><Empty title={status === 'active' ? 'No Project Administrator is signed in' : 'No sessions'} /></div>
      ) : (
        <div className="card flush">
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Administrator</th><th>Device</th><th>Project</th><th>Signed in</th><th>Last activity</th><th>Method</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {list.data.data.sessions.map((s) => (
                  <tr key={s.id}>
                    <td><Link to={`/super-admin/project-admins/${s.user_id}`}><strong>{s.name}</strong></Link><div className="small muted">{s.email}</div></td>
                    <td><DeviceCell device={s.device} ip={s.ip} /></td>
                    <td className="small">{s.project_name ?? '—'}</td>
                    <td className="small">{fmtDate(s.created_at)}</td>
                    <td className="small">{fmtDate(s.last_seen_at)}</td>
                    <td className="small">{AUTH_METHOD[s.auth_method ?? ''] ?? '—'}</td>
                    <td><SessionStatus s={s} /></td>
                    <td className="right nowrap">
                      {s.status === 'ACTIVE' || s.status === 'IDLE' ? (
                        <span className="row end" style={{ flexWrap: 'nowrap' }}>
                          <button type="button" className="btn sm" onClick={() => end(s)}>End</button>
                          <button type="button" className="btn sm danger" onClick={() => signOut(s)} title="Every device">All devices</button>
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {list.data.meta ? <Pager meta={list.data.meta} onPage={f.setPage} /> : null}
        </div>
      )}
      {logoutAll ? (
        <Confirm
          title="Logout all Project Admins"
          confirmLabel="Logout all"
          danger
          onClose={() => setLogoutAll(false)}
          onConfirm={async () => {
            const r = await papi<{ sessions: number; admins: number }>('/platform/sessions/revoke-all', { method: 'POST', body: { confirm: true } });
            toast(r.message);
            list.reload();
          }}
        >
          <p>
            Every open session of every Project Administrator ends now
            {summary ? <> — <strong>{summary.admins} administrator{summary.admins === 1 ? '' : 's'}</strong>, {summary.sessions} session{summary.sessions === 1 ? '' : 's'}</> : null}. Anything
            they have not saved is lost.
          </p>
          <p className="small muted mt">They can sign in again at once. To keep someone out, deactivate, suspend or lock their account. Project members who are not administrators, and Super Admins, stay signed in.</p>
        </Confirm>
      ) : null}
      {confirmDialog}
    </>
  );
}

/* ------------------------------------------------------------------------------------------ security & 2FA settings */

interface SecurityOverview {
  requireAdminMfa: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
  accounts: { admins: number; mfa_enabled: number; active: number; invited: number; inactive: number; suspended: number; locked: number; must_change_password: number };
  sessions: { sessions: number; admins: number };
  failedSignIns24h: number;
  policy: { sessionHours: number; lockoutAttempts: number; lockoutMinutes: number; resetLinkMinutes: number; invitationHours: number; codeStepMinutes: number };
}

export function PlatformAdminSecurity() {
  const toast = useToast();
  const d = useAsync(async () => (await papi<SecurityOverview>('/platform/security-settings')).data, []);
  const [asking, setAsking] = useState<boolean | null>(null);
  const [alsoLogout, setAlsoLogout] = useState(false);
  if (!d.data) return d.error ? <ErrorBox error={d.error} /> : <Spinner />;
  const s = d.data;
  const without = s.accounts.admins - s.accounts.mfa_enabled;
  const pct = s.accounts.admins ? Math.round((s.accounts.mfa_enabled / s.accounts.admins) * 100) : 0;
  const hours = (h: number) => (h % 24 === 0 ? `${h / 24} day${h === 24 ? '' : 's'}` : `${h} hour${h === 1 ? '' : 's'}`);
  return (
    <>
      <PageHead title="Security & 2FA Settings" sub="Two-factor authentication for Project Administrators, and the security policies in force on the platform." />
      <div className="grid2 mb" style={{ alignItems: 'start' }}>
        <div className="card stack">
          <div className="card-head"><h2>Two-factor authentication</h2>{s.requireAdminMfa ? <Badge tone="green">Required</Badge> : <Badge>Optional</Badge>}</div>
          <p className="small muted">
            Google Authenticator and other authenticator apps (Microsoft Authenticator, Authy, 1Password…): after the password, a 6-digit code that changes every 30 seconds (TOTP,
            RFC 6238). Each account also gets 10 single-use recovery codes.
          </p>
          <div className="row between setting-row">
            <span>
              <strong>Require it for every Project Administrator</strong>
              <div className="small muted">Those without it set it up right after their password, at their next sign-in. Members who are not administrators may still turn it on themselves.</div>
            </span>
            <button type="button" className="switch" role="switch" aria-checked={s.requireAdminMfa} aria-label="Require two-factor authentication for Project Administrators" onClick={() => { setAlsoLogout(false); setAsking(!s.requireAdminMfa); }}>
              <span className="track" aria-hidden="true" />
              {s.requireAdminMfa ? 'On' : 'Off'}
            </button>
          </div>
          {s.updatedAt ? <p className="small muted">Last changed {fmtDate(s.updatedAt)}{s.updatedBy ? ` by ${s.updatedBy}` : ''}.</p> : null}
          <div>
            <div className="row between small"><span>{s.accounts.mfa_enabled} of {s.accounts.admins} administrators use it</span>{without ? <Link to="/super-admin/project-admins?mfa=off">{without} without it</Link> : null}</div>
            <Progress value={pct} />
          </div>
        </div>
        <div className="card">
          <div className="card-head"><h2>Accounts</h2><Link className="btn sm" to="/super-admin/access">Access Management</Link></div>
          <div className="stats compact">
            <Link className="stat" to="/super-admin/project-admins?status=ACTIVE"><div className="label">Active</div><div className="value">{s.accounts.active}</div></Link>
            <Link className="stat" to="/super-admin/project-admins?status=INVITED"><div className="label">Invited</div><div className="value">{s.accounts.invited}</div></Link>
            <Link className="stat" to="/super-admin/access?show=INACTIVE"><div className="label">Deactivated</div><div className="value">{s.accounts.inactive}</div></Link>
            <Link className="stat" to="/super-admin/access?show=SUSPENDED"><div className="label">Suspended</div><div className="value">{s.accounts.suspended}</div></Link>
            <Link className="stat" to="/super-admin/access?show=LOCKED"><div className="label">Locked</div><div className={`value ${s.accounts.locked ? 'tone-red' : ''}`}>{s.accounts.locked}</div></Link>
            <Link className="stat" to="/super-admin/access?show=password"><div className="label">New password required</div><div className="value">{s.accounts.must_change_password}</div></Link>
            <Link className="stat" to="/super-admin/sessions"><div className="label">Open sessions</div><div className="value">{s.sessions.sessions}</div></Link>
            <Link className="stat" to="/super-admin/security-log?kind=failed"><div className="label">Failed sign-ins (24 h)</div><div className={`value ${s.failedSignIns24h ? 'tone-amber' : ''}`}>{s.failedSignIns24h}</div></Link>
          </div>
        </div>
      </div>
      <div className="card">
        <div className="card-head"><h2>Policies in force</h2></div>
        <dl className="kv">
          <dt>Passwords</dt>
          <dd>At least 10 characters with a letter and a digit. Stored only as bcrypt hashes: nobody can read them, Super Admins included.</dd>
          <dt>Sessions</dt>
          <dd>End after {hours(s.policy.sessionHours)}, on sign-out, and at once when the password changes, the account is deactivated, suspended or locked, or project access is removed. Every request checks its session on the server.</dd>
          <dt>Failed sign-ins</dt>
          <dd>After {s.policy.lockoutAttempts} failed attempts in a row the account is locked for {s.policy.lockoutMinutes} minutes. Wrong two-factor codes count too.</dd>
          <dt>Reset links</dt>
          <dd>One-time, valid for {s.policy.resetLinkMinutes} minutes; invitations for {hours(s.policy.invitationHours)}. Only a hash of each link is stored.</dd>
          <dt>Two-factor codes</dt>
          <dd>Asked after the password; {s.policy.codeStepMinutes} minutes to enter it. Each code works once. Authenticator secrets are stored encrypted (AES-256-GCM); recovery codes only as hashes.</dd>
          <dt>Super Admins</dt>
          <dd>Sign in to this console separately; none of these settings applies to them.</dd>
        </dl>
      </div>
      {asking !== null ? (
        <Confirm
          title={asking ? 'Require two-factor authentication' : 'Stop requiring two-factor authentication'}
          confirmLabel={asking ? 'Require it' : 'Stop requiring'}
          danger={!asking}
          onClose={() => setAsking(null)}
          onConfirm={async () => {
            const r = await papi<SecurityOverview>('/platform/security-settings', { method: 'PUT', body: { requireAdminMfa: asking } });
            d.setData(r.data);
            toast(r.message);
            if (asking && alsoLogout) {
              const all = await papi('/platform/sessions/revoke-all', { method: 'POST', body: { confirm: true } });
              toast(all.message);
              d.reload();
            }
          }}
        >
          {asking ? (
            <>
              <p>
                {without ? <><strong>{without} administrator{without === 1 ? '' : 's'}</strong> without it will</> : 'Every administrator already uses it; new ones will'} set it up with an authenticator app at
                the next sign-in. Sessions open now go on until they end.
              </p>
              <label className="check mt"><input type="checkbox" checked={alsoLogout} onChange={(e) => setAlsoLogout(e.target.checked)} /> <span>Also sign every Project Administrator out now, so it applies at once</span></label>
            </>
          ) : (
            <p>Administrators may turn two-factor authentication off again. Those who use it keep it.</p>
          )}
        </Confirm>
      ) : null}
    </>
  );
}

/* ----------------------------------------------------------------------------------------------- security log */

const LOG_KINDS: [string, string][] = [
  ['signins', 'Sign-ins and sign-outs'],
  ['failed', 'Failed sign-ins'],
  ['accounts', 'Accounts'],
  ['roles', 'Roles and permissions'],
  ['passwords', 'Passwords'],
  ['sessions', 'Sessions and forced sign-outs'],
  ['two_factor', 'Two-factor authentication'],
  ['settings', 'Security settings'],
];

export function PlatformSecurityLog() {
  const f = useAddressFilters<'search' | 'kind' | 'status' | 'scope' | 'userId' | 'from' | 'to'>();
  const { page } = f;
  const search = f.pick('search');
  const kind = f.pick('kind', (v) => LOG_KINDS.some(([k]) => k === v));
  const status = f.pick('status', (v) => v === 'success' || v === 'failed');
  const scope = f.pick('scope', (v) => v === 'all');
  const userId = f.pick('userId', (v) => UUID_RE.test(v));
  const from = f.pick('from', (v) => DAY.test(v));
  const to = f.pick('to', (v) => DAY.test(v));
  const filtered = !!(search || kind || status || scope || userId || from || to);
  const list = useAsync(
    async () =>
      await papi<SecurityEvent[]>('/platform/security-log', {
        query: {
          page,
          limit: 50,
          search: search || undefined,
          kind: kind || undefined,
          status: status || undefined,
          scope: scope || undefined,
          userId: userId || undefined,
          from: from ? dayStart(from) : undefined,
          to: to ? dayStart(to, 1) : undefined,
        },
      }),
    [page, search, kind, status, scope, userId, from, to],
  );
  const rows = useMemo(() => list.data?.data.map((e) => ({ e, what: describeSecurity(e), who: performer(e) })) ?? [], [list.data]);
  return (
    <>
      <PageHead title="Security Audit Log" sub="Sign-ins, failed attempts, accounts, roles, passwords, sessions and two-factor events of Project Administrators. Newest first; records cannot be changed." />
      <div className="card mb row filters">
        <input className="inp" style={{ width: 260 }} type="search" placeholder="Search person, IP or project" value={search} onChange={(e) => f.update({ search: e.target.value })} aria-label="Search" />
        <select className="inp" style={{ width: 210 }} value={kind} onChange={(e) => f.update({ kind: e.target.value })} aria-label="Kind of event">
          <option value="">Every kind of event</option>
          {LOG_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select className="inp" style={{ width: 140 }} value={status} onChange={(e) => f.update({ status: e.target.value })} aria-label="Status">
          <option value="">Any status</option>
          <option value="success">Succeeded</option>
          <option value="failed">Failed</option>
        </select>
        <select className="inp" style={{ width: 190 }} value={scope} onChange={(e) => f.update({ scope: e.target.value })} aria-label="Accounts">
          <option value="">Project Administrators</option>
          <option value="all">Every staff account</option>
        </select>
        <DateRange from={from} to={to} onChange={(key, value) => f.update({ [key]: value })} />
        {userId ? <span className="badge indigo">One account<button type="button" className="chip-x" aria-label="Remove filter: one account" onClick={() => f.update({ userId: '' })}>×</button></span> : null}
        {filtered ? <button type="button" className="btn ghost sm" onClick={f.clear}>Clear filters</button> : null}
      </div>
      <ErrorBox error={list.error} />
      {!list.data ? (list.error ? null : <Spinner />) : !rows.length ? (
        <div className="card">{filtered ? <Empty title="No event matches these filters"><button className="btn sm" onClick={f.clear}>Clear filters</button></Empty> : <Empty title="No security events yet" />}</div>
      ) : (
        <div className="card flush">
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Date &amp; time</th><th>Performed by</th><th>Affected user</th><th>Action</th><th>Status</th><th>Where from</th></tr></thead>
              <tbody>
                {rows.map(({ e, what, who }) => (
                  <tr key={e.id}>
                    <td className="small nowrap">{when(e.created_at)}</td>
                    <td className="small"><strong>{who.name}</strong>{who.sub ? <div className="muted">{who.sub}</div> : null}</td>
                    <td className="small">
                      {e.user_id ? <><Link to={`/super-admin/project-admins/${e.user_id}`}>{e.user_name}</Link><div className="muted">{e.user_email}</div></> : textOrDash(e)}
                    </td>
                    <td>
                      {what.label}
                      {e.project_name ? <span className="small muted"> · {e.project_name}</span> : null}
                      {what.notes.length ? <div className="small muted">{what.notes.join(' · ')}</div> : null}
                    </td>
                    <td>{what.failed ? <Badge tone="red">Failed</Badge> : <Badge tone="green">Success</Badge>}</td>
                    <td className="small">{e.ip ?? '—'}{e.device && e.device.browser !== 'Unknown' ? <div className="muted">{e.device.browser} on {e.device.os}</div> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {list.data.meta ? <Pager meta={list.data.meta} onPage={f.setPage} /> : null}
        </div>
      )}
    </>
  );
}

/* The account an event is about when it no longer exists (deleted) or is not an account (a setting, Logout all). */
function textOrDash(e: SecurityEvent) {
  const d = e.details ?? {};
  if (typeof d.email === 'string') return <span className="muted">{typeof d.name === 'string' ? `${d.name} ` : ''}({d.email}, deleted)</span>;
  if (e.action === 'project.admins_signed_out_all') return 'Every Project Admin';
  return <span className="muted">—</span>;
}
