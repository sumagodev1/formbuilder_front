import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../api';
import { useAddressFilters, UUID_RE } from '../components/activity';
import { check, emailProblem, nameProblem, passwordProblem } from '../components/checks';
import { Badge, CopyButton, Empty, ErrorBox, Field, Modal, Notice, PageHead, Pager, PasswordInput, Spinner, fmtDate, useAsync, useConfirm, useToast } from '../components/ui';
import {
  ActionMenu,
  ADMIN_STATUSES,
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
  useProjectOptions,
  when,
  type AdminRole,
  type MenuItem,
  type ProjectAdminDetail,
  type ProjectAdminRow,
} from './admin-shared';

/*
 * Project Admins (Super Admin): every Project Administrator of the platform, their accounts, admin roles, projects,
 * passwords, locks, sessions and two-factor authentication. Each action asks the server, which checks and records it.
 */

type Admin = Pick<ProjectAdminRow, 'id' | 'name' | 'email' | 'status' | 'locked' | 'must_change_password' | 'mfa_enabled' | 'admin_role_id' | 'active_sessions'>;

/* --------------------------------------------------------------------------------------------------- the actions */

type Dialog =
  | { kind: 'edit'; admin: Admin }
  | { kind: 'role'; admin: Admin }
  | { kind: 'status'; admin: Admin; status: 'INACTIVE' | 'SUSPENDED' }
  | { kind: 'lock'; admin: Admin }
  | { kind: 'password'; admin: Admin }
  | { kind: 'mfa'; admin: Admin }
  | { kind: 'project'; admin: Admin; current: string[] };

/*
 * The actions on one administrator, for a row menu or a page: the menu items and the dialogs they open. `done` runs after
 * a change (reload); `deleted` after the account is gone.
 */
export function useAdminActions(done: () => void, deleted?: () => void) {
  const toast = useToast();
  const [ask, confirmDialog] = useConfirm();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const close = () => setDialog(null);
  const after = (message: string) => {
    toast(message);
    done();
  };
  const post = async (admin: Admin, path: string, body?: unknown) => (await papi<unknown>(`/platform/project-admins/${admin.id}${path}`, { method: 'POST', body })).message;

  const items = (a: Admin, opts: { open?: boolean; projects?: string[] } = {}): MenuItem[] => [
    { label: 'Open', onClick: () => undefined, hidden: !opts.open },
    { label: 'Edit details', onClick: () => setDialog({ kind: 'edit', admin: a }) },
    { label: 'Change admin role', onClick: () => setDialog({ kind: 'role', admin: a }) },
    { label: 'Add to a project', onClick: () => setDialog({ kind: 'project', admin: a, current: opts.projects ?? [] }), hidden: !opts.projects },
    { label: 'Reset password', onClick: () => setDialog({ kind: 'password', admin: a }), hidden: a.status === 'INACTIVE' || a.status === 'SUSPENDED' },
    {
      label: a.must_change_password ? 'Stop requiring a new password' : 'Force password change',
      hidden: a.status === 'INVITED',
      onClick: () =>
        ask({
          title: a.must_change_password ? 'Stop requiring a new password' : 'Force password change',
          body: a.must_change_password
            ? `${a.name} can keep their current password.`
            : `${a.name} must choose a new password at the next sign-in. Sessions that are open now can only change the password until then.`,
          confirmLabel: a.must_change_password ? 'Stop requiring' : 'Require a new password',
          run: async () => after(await post(a, '/force-password-change', { required: !a.must_change_password })),
        }),
    },
    {
      label: 'Sign out of all devices',
      onClick: () =>
        ask({
          title: 'Sign out of all devices',
          body: `Every session of ${a.name} ends now, on every device. They can sign in again.`,
          confirmLabel: 'Sign out everywhere',
          danger: true,
          run: async () => after(await post(a, '/sign-out')),
        }),
    },
    {
      label: 'Revoke credentials',
      onClick: () =>
        ask({
          title: 'Revoke credentials',
          body: (
            <>
              <p>For {a.name}, this ends at once:</p>
              <ul className="small">
                <li>every open session, on every device;</li>
                <li>unused invitation and password reset links;</li>
                <li>a two-factor setup in progress.</li>
              </ul>
              <p className="small muted">The password and the authenticator app stay. To keep them out, also deactivate, suspend or lock the account.</p>
            </>
          ),
          confirmLabel: 'Revoke',
          danger: true,
          run: async () => after(await post(a, '/revoke-credentials')),
        }),
    },
    { label: 'Reset two-factor authentication', onClick: () => setDialog({ kind: 'mfa', admin: a }), hidden: !a.mfa_enabled },
    { label: 'Lock temporarily', onClick: () => setDialog({ kind: 'lock', admin: a }), hidden: a.locked },
    {
      label: 'Unlock',
      hidden: !a.locked,
      onClick: () => ask({ title: 'Unlock account', body: `${a.name} can sign in again at once.`, confirmLabel: 'Unlock', run: async () => after(await post(a, '/unlock')) }),
    },
    {
      label: 'Activate',
      hidden: a.status === 'ACTIVE' || a.status === 'INVITED',
      onClick: () =>
        ask({
          title: 'Activate account',
          body: `${a.name} can sign in again${a.status === 'SUSPENDED' ? '; the suspension ends' : ''}.`,
          confirmLabel: 'Activate',
          run: async () => after(await post(a, '/status', { status: 'ACTIVE' })),
        }),
    },
    { label: 'Deactivate', danger: true, hidden: a.status === 'INACTIVE', onClick: () => setDialog({ kind: 'status', admin: a, status: 'INACTIVE' }) },
    { label: 'Suspend', danger: true, hidden: a.status === 'SUSPENDED', onClick: () => setDialog({ kind: 'status', admin: a, status: 'SUSPENDED' }) },
    {
      label: 'Delete account',
      danger: true,
      onClick: () =>
        ask({
          title: 'Delete account',
          body: (
            <>
              <p>
                The account of <strong>{a.name}</strong> ({a.email}) and its access to every project are deleted permanently. What they did stays in the activity
                records.
              </p>
              <p className="small muted">Not possible while they are the only active administrator of a project or have applications assigned. Suspending keeps the account and blocks it.</p>
            </>
          ),
          confirmLabel: 'Delete permanently',
          danger: true,
          run: async () => {
            const r = await papi(`/platform/project-admins/${a.id}`, { method: 'DELETE' });
            toast(r.message);
            if (deleted) deleted();
            else done();
          },
        }),
    },
  ];

  const dialogs = (
    <>
      {confirmDialog}
      {dialog?.kind === 'edit' ? <EditAdminModal admin={dialog.admin} onClose={close} onSaved={(m) => { close(); after(m); }} /> : null}
      {dialog?.kind === 'role' ? <RoleModal admin={dialog.admin} onClose={close} onSaved={(m) => { close(); after(m); }} /> : null}
      {dialog?.kind === 'status' ? <StatusModal admin={dialog.admin} status={dialog.status} onClose={close} onSaved={(m, keepOpen) => { if (!keepOpen) close(); after(m); }} /> : null}
      {dialog?.kind === 'lock' ? <LockModal admin={dialog.admin} onClose={close} onSaved={(m) => { close(); after(m); }} /> : null}
      {dialog?.kind === 'password' ? <PasswordModal admin={dialog.admin} onClose={close} onSaved={(m) => { after(m); }} /> : null}
      {dialog?.kind === 'mfa' ? <ResetMfaModal admin={dialog.admin} onClose={close} onSaved={(m) => { close(); after(m); }} /> : null}
      {dialog?.kind === 'project' ? <AddProjectModal admin={dialog.admin} current={dialog.current} onClose={close} onSaved={(m) => { close(); after(m); }} /> : null}
    </>
  );
  return { items, dialogs };
}

/* A form in a dialog: a submit button, the error, and the server's field errors. */
function FormModal({ title, submit, busyLabel, onClose, onSubmit, children, danger }: { title: string; submit: string; busyLabel?: string; onClose: () => void; onSubmit: () => Promise<void>; children: (fields: Record<string, string>) => ReactNode; danger?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const fields = error instanceof ApiError ? error.fields() : {};
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await onSubmit();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={title}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="admin-dialog-form" className={`btn ${danger ? 'danger solid' : 'primary'}`} disabled={busy}>{busy ? (busyLabel ?? 'Saving…') : submit}</button>
        </>
      }
    >
      <form
        id="admin-dialog-form"
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        {children(fields)}
        <ErrorBox error={error} />
      </form>
    </Modal>
  );
}

function RoleSelect({ value, onChange, roles, id }: { value: string; onChange: (v: string) => void; roles: AdminRole[] | null; id?: string }) {
  return (
    <select id={id} className="inp" value={value} onChange={(e) => onChange(e.target.value)}>
      {/* Until the roles have loaded: the built-in Full access alone (a whole role, so it renders like the loaded one). */}
      {(roles ?? [{ id: null, name: 'Full access', description: null, permissions: [], admins: 0, system: true }]).map((r) => (
        <option key={r.id ?? 'full'} value={r.id ?? ''}>
          {r.name}{r.system ? ' (built in: every permission)' : ` (${r.permissions.length} permission${r.permissions.length === 1 ? '' : 's'})`}
        </option>
      ))}
    </select>
  );
}

function EditAdminModal({ admin, onClose, onSaved }: { admin: Admin; onClose: () => void; onSaved: (message: string) => void }) {
  const [v, setV] = useState({ name: admin.name, email: admin.email });
  return (
    <FormModal
      title={`Edit ${admin.name}`}
      submit="Save"
      onClose={onClose}
      onSubmit={async () => {
        check({ name: nameProblem(v.name), email: emailProblem(v.email) });
        const r = await papi(`/platform/project-admins/${admin.id}`, { method: 'PATCH', body: { name: v.name.trim(), email: v.email.trim().toLowerCase() } });
        onSaved(r.message);
      }}
    >
      {(fields) => (
        <>
          <Field label="Name" required error={fields.name}><input className="inp" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} maxLength={150} autoFocus /></Field>
          <Field label="E-mail" required error={fields.email} hint="Changing it cancels invitation and reset links sent to the old address.">
            <input className="inp" type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} />
          </Field>
        </>
      )}
    </FormModal>
  );
}

function RoleModal({ admin, onClose, onSaved }: { admin: Admin; onClose: () => void; onSaved: (message: string) => void }) {
  const roles = useAdminRoles();
  const [roleId, setRoleId] = useState(admin.admin_role_id ?? '');
  const chosen = roles.data?.find((r) => (r.id ?? '') === roleId);
  return (
    <FormModal
      title={`Admin role of ${admin.name}`}
      submit="Save role"
      onClose={onClose}
      onSubmit={async () => {
        await papi(`/platform/project-admins/${admin.id}`, { method: 'PATCH', body: { roleId: roleId || null } });
        onSaved('Admin role changed');
      }}
    >
      {(fields) => (
        <>
          <Field label="Admin role" error={fields.roleId} hint="Applies at once, in every project they administer, in sessions already open too.">
            <RoleSelect value={roleId} onChange={setRoleId} roles={roles.data} />
          </Field>
          {chosen && !chosen.system ? (
            <Notice tone="info">
              {admin.name} can do only what this role allows: {chosen.permissions.length} permission{chosen.permissions.length === 1 ? '' : 's'}. A limited administrator cannot make anyone a Project
              Administrator, nor change their own roles.
            </Notice>
          ) : null}
          <p className="small"><Link to="/super-admin/admin-roles">Manage admin roles</Link></p>
        </>
      )}
    </FormModal>
  );
}

/* `keepOpen`: the change left projects without an administrator, and the dialog stays to say which until it is closed. */
function StatusModal({ admin, status, onClose, onSaved }: { admin: Admin; status: 'INACTIVE' | 'SUSPENDED'; onClose: () => void; onSaved: (message: string, keepOpen: boolean) => void }) {
  const [reason, setReason] = useState('');
  const [left, setLeft] = useState<string[] | null>(null);
  const word = status === 'SUSPENDED' ? 'Suspend' : 'Deactivate';
  if (left)
    return (
      <Modal title={`${word}d`} onClose={onClose} actions={<button className="btn primary" onClick={onClose}>Close</button>}>
        <Notice tone="warn">These projects have no active Project Administrator now: <strong>{left.join(', ')}</strong>. Add one from the project's page.</Notice>
      </Modal>
    );
  return (
    <FormModal
      title={`${word} ${admin.name}`}
      submit={word}
      busyLabel="Working…"
      danger
      onClose={onClose}
      onSubmit={async () => {
        const r = await papi<{ withoutAdmin: string[] }>(`/platform/project-admins/${admin.id}/status`, { method: 'POST', body: { status, reason: reason.trim() || undefined } });
        if (r.data.withoutAdmin.length) setLeft(r.data.withoutAdmin);
        onSaved(r.message, r.data.withoutAdmin.length > 0);
      }}
    >
      {(fields) => (
        <>
          <p>
            {status === 'SUSPENDED'
              ? `${admin.name} is signed out everywhere and cannot sign in until a Super Admin activates the account again. Use it while something is being looked into.`
              : `${admin.name} is signed out everywhere and cannot sign in until the account is activated again.`}{' '}
            Unused invitation and reset links stop working.
          </p>
          <Field label="Reason" error={fields.reason} hint="Kept with the account and in the security log.">
            <textarea className="inp" rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </>
      )}
    </FormModal>
  );
}

const LOCK_HOURS: [number, string][] = [[1, '1 hour'], [4, '4 hours'], [24, '1 day'], [72, '3 days'], [168, '1 week'], [720, '30 days']];

function LockModal({ admin, onClose, onSaved }: { admin: Admin; onClose: () => void; onSaved: (message: string) => void }) {
  const [hours, setHours] = useState(24);
  const [reason, setReason] = useState('');
  return (
    <FormModal
      title={`Lock ${admin.name}`}
      submit="Lock account"
      busyLabel="Locking…"
      danger
      onClose={onClose}
      onSubmit={async () => {
        const r = await papi(`/platform/project-admins/${admin.id}/lock`, { method: 'POST', body: { hours, reason: reason.trim() || undefined } });
        onSaved(r.message);
      }}
    >
      {(fields) => (
        <>
          <p>{admin.name} is signed out everywhere and cannot sign in until the lock ends or you unlock the account. A password reset does not end it.</p>
          <Field label="Lock for" error={fields.hours}>
            <select className="inp" value={hours} onChange={(e) => setHours(Number(e.target.value))}>{LOCK_HOURS.map(([h, l]) => <option key={h} value={h}>{l}</option>)}</select>
          </Field>
          <Field label="Reason" error={fields.reason} hint="Kept with the account and in the security log. They only see that the account is locked.">
            <textarea className="inp" rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </>
      )}
    </FormModal>
  );
}

function PasswordModal({ admin, onClose, onSaved }: { admin: Admin; onClose: () => void; onSaved: (message: string) => void }) {
  const [mode, setMode] = useState<'link' | 'temporary'>('link');
  const [password, setPassword] = useState('');
  const [link, setLink] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  if (done)
    return (
      <Modal title="Password reset" onClose={onClose} actions={<button className="btn primary" onClick={onClose}>Done</button>}>
        {mode === 'link' ? (
          link ? (
            <Notice tone="warn">E-mail is not configured on this server. Give {admin.name} this one-time link: <code className="mono small" style={{ wordBreak: 'break-all' }}>{link}</code> <CopyButton text={link} /></Notice>
          ) : (
            <Notice tone="ok">A one-time link was e-mailed to {admin.email}. Their open sessions were signed out.</Notice>
          )
        ) : (
          <Notice tone="ok">The temporary password is set. Give it to {admin.name} in person or by phone: it is not shown again. They must choose their own at the next sign-in.</Notice>
        )}
      </Modal>
    );
  return (
    <FormModal
      title={`Reset the password of ${admin.name}`}
      submit={mode === 'link' ? 'Send reset link' : 'Set temporary password'}
      busyLabel="Working…"
      onClose={onClose}
      onSubmit={async () => {
        if (mode === 'temporary') check({ password: passwordProblem(password) });
        const r = await papi<{ link: string | null }>(`/platform/project-admins/${admin.id}/password`, { method: 'POST', body: mode === 'link' ? { mode } : { mode, password } });
        setLink(r.data.link);
        setDone(true);
        onSaved(r.message);
      }}
    >
      {(fields) => (
        <>
          <p className="small muted">Passwords are stored only as one-way hashes: nobody, a Super Admin included, can see the current one.</p>
          <div className="stack tight" role="radiogroup" aria-label="How">
            <label className="check"><input type="radio" checked={mode === 'link'} onChange={() => setMode('link')} /> <span><strong>E-mail a secure reset link</strong> (one-time, valid for a limited time). Their sessions end now.</span></label>
            <label className="check"><input type="radio" checked={mode === 'temporary'} onChange={() => setMode('temporary')} /> <span><strong>Set a temporary password</strong> they must change at the next sign-in. Their sessions end now.</span></label>
          </div>
          {mode === 'temporary' ? (
            <Field label="Temporary password" required error={fields.password} hint="At least 10 characters, with a letter and a digit">
              <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" />
            </Field>
          ) : null}
        </>
      )}
    </FormModal>
  );
}

function ResetMfaModal({ admin, onClose, onSaved }: { admin: Admin; onClose: () => void; onSaved: (message: string) => void }) {
  const [password, setPassword] = useState('');
  return (
    <FormModal
      title={`Reset two-factor authentication of ${admin.name}`}
      submit="Reset two-factor"
      busyLabel="Resetting…"
      danger
      onClose={onClose}
      onSubmit={async () => {
        check({ password: !password && 'Enter your password' });
        const r = await papi(`/platform/project-admins/${admin.id}/mfa/reset`, { method: 'POST', body: { password } });
        onSaved(r.message);
      }}
    >
      {(fields) => (
        <>
          <p>
            Use it when {admin.name} lost the phone with the authenticator app and their recovery codes, after you made sure it is really them. Their authenticator
            secret and recovery codes are deleted and they are signed out everywhere; they set it up again at the next sign-in when two-factor is required.
          </p>
          <Field label="Your password" required error={fields.password} hint="Confirms that it is you asking.">
            <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" />
          </Field>
        </>
      )}
    </FormModal>
  );
}

function AddProjectModal({ admin, current, onClose, onSaved }: { admin: Admin; current: string[]; onClose: () => void; onSaved: (message: string) => void }) {
  const projects = useProjectOptions();
  const options = (projects.data ?? []).filter((p) => !current.includes(p.id));
  const [projectId, setProjectId] = useState('');
  return (
    <FormModal
      title={`Add ${admin.name} to a project`}
      submit="Add as Project Administrator"
      onClose={onClose}
      onSubmit={async () => {
        check({ projectId: !projectId && 'Choose a project' });
        const r = await papi(`/platform/project-admins/${admin.id}/projects`, { method: 'POST', body: { projectId } });
        onSaved(r.message);
      }}
    >
      {(fields) => (
        <Field label="Project" required error={fields.projectId}>
          <select className="inp" value={projectId} onChange={(e) => setProjectId(e.target.value)} autoFocus>
            <option value="">{projects.data ? (options.length ? 'Choose a project' : 'No other project') : 'Loading…'}</option>
            {options.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
          </select>
        </Field>
      )}
    </FormModal>
  );
}

/* ---------------------------------------------------------------------------------------------------- create */

function NewAdminModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const roles = useAdminRoles();
  const projects = useProjectOptions();
  const [v, setV] = useState({ name: '', email: '', mode: 'invite' as 'invite' | 'password', password: '', roleId: '', projectIds: [] as string[] });
  const [find, setFind] = useState('');
  const [result, setResult] = useState<{ userId: string; existingUser: boolean; inviteUrl: string | null } | null>(null);
  const toggle = (id: string) => setV({ ...v, projectIds: v.projectIds.includes(id) ? v.projectIds.filter((x) => x !== id) : [...v.projectIds, id] });
  const shown = (projects.data ?? []).filter((p) => !find || `${p.name} ${p.code}`.toLowerCase().includes(find.toLowerCase()));
  if (result)
    return (
      <Modal title="Project Admin created" onClose={() => onCreated(result.userId)} actions={<button className="btn primary" onClick={() => onCreated(result.userId)}>Open the account</button>}>
        <div className="stack">
          {result.existingUser ? (
            <Notice tone="info">{v.email} already had an account: it is now a Project Administrator of the chosen projects and was told by e-mail.</Notice>
          ) : v.mode === 'password' ? (
            <Notice tone="ok">{v.name} signs in at /manage with the temporary password you chose, and must change it at once.</Notice>
          ) : (
            <Notice tone="ok">An invitation was e-mailed to {v.email}.</Notice>
          )}
          {result.inviteUrl ? <Notice tone="warn">E-mail is not configured on this server. Share this one-time invitation link: <code className="mono small" style={{ wordBreak: 'break-all' }}>{result.inviteUrl}</code> <CopyButton text={result.inviteUrl} /></Notice> : null}
        </div>
      </Modal>
    );
  return (
    <FormModal
      title="New Project Admin"
      submit="Create"
      busyLabel="Creating…"
      onClose={onClose}
      onSubmit={async () => {
        check({
          name: nameProblem(v.name),
          email: emailProblem(v.email),
          projectIds: !v.projectIds.length && 'Choose at least one project',
          password: v.mode === 'password' ? passwordProblem(v.password) : null,
        });
        const r = await papi<{ userId: string; existingUser: boolean; inviteUrl: string | null }>('/platform/project-admins', {
          method: 'POST',
          body: { name: v.name.trim(), email: v.email.trim().toLowerCase(), mode: v.mode, ...(v.mode === 'password' ? { password: v.password } : {}), projectIds: v.projectIds, roleId: v.roleId || null },
        });
        setResult(r.data);
      }}
    >
      {(fields) => (
        <>
          <div className="grid2">
            <Field label="Name" required error={fields.name}><input className="inp" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} maxLength={150} autoFocus /></Field>
            <Field label="E-mail" required error={fields.email} hint="An existing account with this address is linked, not duplicated.">
              <input className="inp" type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} />
            </Field>
          </div>
          <Field label="Admin role" error={fields.roleId} hint="What they may do in their projects. Full access: everything, as before admin roles.">
            <RoleSelect value={v.roleId} onChange={(x) => setV({ ...v, roleId: x })} roles={roles.data} />
          </Field>
          <fieldset className="fieldset">
            <legend>Projects <span className="req">*</span> <span className="small muted">({v.projectIds.length} chosen)</span></legend>
            <input className="inp mb" type="search" placeholder="Find a project" value={find} onChange={(e) => setFind(e.target.value)} aria-label="Find a project" />
            <div className="pick-list" role="group" aria-label="Projects">
              {!projects.data ? <Spinner /> : shown.length ? shown.map((p) => (
                <label key={p.id} className="check">
                  <input type="checkbox" checked={v.projectIds.includes(p.id)} onChange={() => toggle(p.id)} /> <span><span className="mono small">{p.code}</span> {p.name}{p.status !== 'ACTIVE' ? <span className="muted"> ({p.status.toLowerCase()})</span> : null}</span>
                </label>
              )) : <p className="small muted">No project matches.</p>}
            </div>
            {fields.projectIds ? <span className="err" role="alert">{fields.projectIds}</span> : null}
          </fieldset>
          <div className="stack tight" role="radiogroup" aria-label="First sign-in">
            <label className="check"><input type="radio" checked={v.mode === 'invite'} onChange={() => setV({ ...v, mode: 'invite' })} /> <span>E-mail an invitation: they choose their own password</span></label>
            <label className="check"><input type="radio" checked={v.mode === 'password'} onChange={() => setV({ ...v, mode: 'password' })} /> <span>Set a temporary password they must change at the first sign-in</span></label>
          </div>
          {v.mode === 'password' ? (
            <Field label="Temporary password" required error={fields.password} hint="At least 10 characters, with a letter and a digit">
              <PasswordInput value={v.password} onChange={(x) => setV({ ...v, password: x })} autoComplete="new-password" />
            </Field>
          ) : null}
        </>
      )}
    </FormModal>
  );
}

/* --------------------------------------------------------------------------------------------------------- list */

interface Overview {
  accounts: { admins: number; active: number; invited: number; inactive: number; suspended: number; locked: number; mfa_enabled: number; must_change_password: number };
}

const SORTS: [string, string, string][] = [
  ['name', 'ASC', 'Name'],
  ['last_login_at', 'DESC', 'Last sign-in'],
  ['created_at', 'DESC', 'Newest'],
];

/* The projects of an administrator, the first ones by name. */
function ProjectsCell({ projects }: { projects: ProjectAdminRow['projects'] }) {
  const admin = projects.filter((p) => p.admin);
  if (!admin.length) return <span className="muted">—</span>;
  return (
    <span className="small" title={admin.map((p) => `${p.code} ${p.name}${p.status !== 'ACTIVE' ? ' (access removed)' : ''}`).join('\n')}>
      {admin.slice(0, 2).map((p, i) => (
        <span key={p.id}>
          {i ? ', ' : ''}
          <Link to={`/super-admin/projects/${p.id}`} className={p.status !== 'ACTIVE' ? 'muted strike' : undefined}>{p.name}</Link>
        </span>
      ))}
      {admin.length > 2 ? <span className="muted"> +{admin.length - 2}</span> : null}
    </span>
  );
}

export function PlatformProjectAdmins() {
  const navigate = useNavigate();
  const f = useAddressFilters<'search' | 'status' | 'roleId' | 'projectId' | 'mfa' | 'sort'>();
  const { page } = f;
  const search = f.pick('search');
  const status = f.pick('status', (v) => ADMIN_STATUSES.some(([s]) => s === v));
  const roleId = f.pick('roleId', (v) => v === 'full' || UUID_RE.test(v));
  const projectId = f.pick('projectId', (v) => UUID_RE.test(v));
  const mfa = f.pick('mfa', (v) => v === 'on' || v === 'off');
  const sort = SORTS.find(([k]) => k === f.pick('sort')) ?? SORTS[0]!;
  const filtered = !!(search || status || roleId || projectId || mfa);
  const [creating, setCreating] = useState(false);
  const roles = useAdminRoles();
  const projects = useProjectOptions();
  const overview = useAsync(async () => (await papi<Overview>('/platform/security-settings')).data, []);
  const list = useAsync(
    async () =>
      await papi<ProjectAdminRow[]>('/platform/project-admins', {
        query: { page, limit: 25, search: search || undefined, status: status || undefined, roleId: roleId || undefined, projectId: projectId || undefined, mfa: mfa || undefined, sortBy: sort[0], sortOrder: sort[1] },
      }),
    [page, search, status, roleId, projectId, mfa, sort[0]],
  );
  const reload = () => {
    list.reload();
    overview.reload();
  };
  const actions = useAdminActions(reload);
  const a = overview.data?.accounts;
  return (
    <>
      <PageHead
        title="Project Admins"
        sub="Every Project Administrator of the platform: accounts, admin roles, projects, sign-ins and two-factor authentication."
        actions={<button className="btn primary" onClick={() => setCreating(true)}>New Project Admin</button>}
      />
      {a ? (
        <div className="stats mb">
          <Stat label="Project Admins" value={a.admins} onClick={() => f.clear()} active={!filtered} />
          <Stat label="Active" value={a.active} onClick={() => f.update({ status: status === 'ACTIVE' ? '' : 'ACTIVE' })} active={status === 'ACTIVE'} tone="green" />
          <Stat label="Invited" value={a.invited} onClick={() => f.update({ status: status === 'INVITED' ? '' : 'INVITED' })} active={status === 'INVITED'} />
          <Stat label="Deactivated / suspended" value={a.inactive + a.suspended} onClick={() => f.update({ status: status === 'SUSPENDED' ? '' : 'SUSPENDED' })} active={status === 'SUSPENDED'} tone={a.suspended ? 'red' : undefined} />
          <Stat label="Locked" value={a.locked} onClick={() => f.update({ status: status === 'LOCKED' ? '' : 'LOCKED' })} active={status === 'LOCKED'} tone={a.locked ? 'red' : undefined} />
          <Stat label="Without 2FA" value={a.admins - a.mfa_enabled} onClick={() => f.update({ mfa: mfa === 'off' ? '' : 'off' })} active={mfa === 'off'} tone={a.admins - a.mfa_enabled ? 'amber' : 'green'} />
        </div>
      ) : null}
      <div className="card mb row filters">
        <input className="inp" style={{ width: 260 }} type="search" placeholder="Search name, e-mail or project" value={search} onChange={(e) => f.update({ search: e.target.value })} aria-label="Search" />
        <select className="inp" style={{ width: 150 }} value={status} onChange={(e) => f.update({ status: e.target.value })} aria-label="Status">
          <option value="">Any status</option>
          {ADMIN_STATUSES.map(([s, l]) => <option key={s} value={s}>{l}</option>)}
        </select>
        <select className="inp" style={{ width: 180 }} value={roleId} onChange={(e) => f.update({ roleId: e.target.value })} aria-label="Admin role">
          <option value="">Any admin role</option>
          {roles.data?.map((r) => <option key={r.id ?? 'full'} value={r.id ?? 'full'}>{r.name}</option>)}
        </select>
        <select className="inp" style={{ width: 200 }} value={projectId} onChange={(e) => f.update({ projectId: e.target.value })} aria-label="Project">
          <option value="">Any project</option>
          {projects.data?.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
        </select>
        <select className="inp" style={{ width: 150 }} value={mfa} onChange={(e) => f.update({ mfa: e.target.value })} aria-label="Two-factor authentication">
          <option value="">2FA: any</option>
          <option value="on">2FA enabled</option>
          <option value="off">2FA disabled</option>
        </select>
        <select className="inp" style={{ width: 150 }} value={sort[0]} onChange={(e) => f.update({ sort: e.target.value === 'name' ? '' : e.target.value })} aria-label="Sort by">
          {SORTS.map(([k, , l]) => <option key={k} value={k}>Sort: {l}</option>)}
        </select>
        {filtered ? <button type="button" className="btn ghost sm" onClick={f.clear}>Clear filters</button> : null}
      </div>
      <ErrorBox error={list.error} />
      {!list.data ? (list.error ? null : <Spinner />) : !list.data.data.length ? (
        <div className="card">
          {filtered ? <Empty title="No Project Admin matches these filters"><button type="button" className="btn sm" onClick={f.clear}>Clear filters</button></Empty> : <Empty title="No Project Admins yet"><button className="btn primary sm" onClick={() => setCreating(true)}>New Project Admin</button></Empty>}
        </div>
      ) : (
        <div className="card flush">
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Administrator</th><th>Projects</th><th>Admin role</th><th>Status</th><th>Two-factor</th><th>Last sign-in</th><th>Sessions</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {list.data.data.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link to={`/super-admin/project-admins/${r.id}`}><strong>{r.name}</strong></Link>
                      <div className="small muted">{r.email}</div>
                    </td>
                    <td><ProjectsCell projects={r.projects} /></td>
                    <td>{r.admin_role_id ? r.admin_role_name : <span className="muted">Full access</span>}</td>
                    <td><AdminStatus admin={r} /></td>
                    <td><MfaBadge on={r.mfa_enabled} /></td>
                    <td className="small">{r.last_login_at ? fmtDate(r.last_login_at) : <span className="muted">Never</span>}</td>
                    <td>{r.active_sessions || <span className="muted">0</span>}</td>
                    <td className="right"><ActionMenu name={r.name} items={[{ label: 'Open', onClick: () => navigate(`/super-admin/project-admins/${r.id}`) }, ...actions.items(r)]} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {list.data.meta ? <Pager meta={list.data.meta} onPage={f.setPage} /> : null}
        </div>
      )}
      {actions.dialogs}
      {creating ? <NewAdminModal onClose={() => setCreating(false)} onCreated={(id) => navigate(`/super-admin/project-admins/${id}`)} /> : null}
    </>
  );
}

/* ------------------------------------------------------------------------------------------------------- detail */

export function PlatformProjectAdmin() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [ask, confirmDialog] = useConfirm();
  const d = useAsync(async () => (await papi<ProjectAdminDetail>(`/platform/project-admins/${id}`)).data, [id]);
  const actions = useAdminActions(d.reload, () => navigate('/super-admin/project-admins'));
  if (!d.data) return d.error ? <><p className="mb"><Link to="/super-admin/project-admins">← Project Admins</Link></p><ErrorBox error={d.error} /></> : <Spinner />;
  const a = d.data;
  const live = a.sessions.filter((s) => s.status === 'ACTIVE' || s.status === 'IDLE');
  const run = (title: string, body: ReactNode, path: string, label: string, payload?: unknown) =>
    ask({ title, body, confirmLabel: label, danger: true, run: async () => { const r = await papi(path, { method: 'POST', body: payload }); toast(r.message); d.reload(); } });
  const items = actions.items(a, { projects: a.projects.filter((p) => p.admin).map((p) => p.id) });
  const pick = (label: string) => items.find((i) => i.label === label && !i.hidden);
  const button = (label: string, text = label, cls = 'btn sm') => {
    const i = pick(label);
    return i ? <button type="button" className={i.danger ? `${cls} danger` : cls} onClick={i.onClick}>{text}</button> : null;
  };
  return (
    <>
      <p className="mb small"><Link to="/super-admin/project-admins">← Project Admins</Link></p>
      <PageHead
        title={<span className="row" style={{ gap: 10 }}>{a.name} <AdminStatus admin={a} compact /></span>}
        sub={a.email}
        actions={<>{button('Edit details', 'Edit', 'btn')}<ActionMenu label="More actions" items={items} /></>}
      />
      {a.status === 'SUSPENDED' || a.status === 'INACTIVE' ? (
        <div className="mb"><Notice tone={a.status === 'SUSPENDED' ? 'error' : 'warn'}>This account is {a.status === 'SUSPENDED' ? 'suspended' : 'deactivated'}: it cannot sign in.{a.status_reason ? ` Reason: ${a.status_reason}` : ''}</Notice></div>
      ) : null}
      {a.locked ? <div className="mb"><Notice tone="error">Locked until {fmtDate(a.locked_until)}{a.lock_reason ? ` · ${a.lock_reason}` : ''}. {button('Unlock', 'Unlock now', 'btn sm')}</Notice></div> : null}
      <div className="grid2 mb" style={{ alignItems: 'start' }}>
        <div className="card">
          <div className="card-head"><h2>Account</h2>{button('Change admin role', 'Change role')}</div>
          <dl className="kv">
            <dt>Admin role</dt>
            <dd>{a.admin_role_id ? <Link to="/super-admin/admin-roles">{a.admin_role_name}</Link> : <>Full access <span className="small muted">(every permission)</span></>}</dd>
            <dt>Status</dt>
            <dd><AdminStatus admin={a} /></dd>
            <dt>Last sign-in</dt>
            <dd>{a.last_login_at ? fmtDate(a.last_login_at) : 'Never'}</dd>
            <dt>Password</dt>
            <dd>{a.password_changed_at ? `Changed ${fmtDate(a.password_changed_at)}` : a.status === 'INVITED' ? 'Not set: the invitation is not accepted yet' : '—'}{a.must_change_password ? <div className="small"><Badge tone="amber">Must be changed at the next sign-in</Badge></div> : null}</dd>
            <dt>Failed sign-ins</dt>
            <dd>{a.failed_logins ? `${a.failed_logins} in a row` : 'None since the last sign-in'}</dd>
            <dt>Created</dt>
            <dd>{fmtDate(a.created_at)}</dd>
          </dl>
        </div>
        <div className="card">
          <div className="card-head"><h2>Security</h2></div>
          <dl className="kv">
            <dt>Two-factor</dt>
            <dd>
              <MfaBadge on={a.mfa_enabled} />
              {a.mfa_enabled ? <div className="small muted">Since {fmtDate(a.mfa_enabled_at)} · {a.recovery_codes_left} recovery code{a.recovery_codes_left === 1 ? '' : 's'} left</div> : <div className="small muted">Google Authenticator or another authenticator app; they turn it on from their profile.</div>}
            </dd>
            <dt>Open sessions</dt>
            <dd>{live.length}</dd>
          </dl>
          <div className="row mt">
            {button('Reset password')}
            {button('Force password change')}
            {button('Stop requiring a new password')}
            {button('Sign out of all devices')}
            {button('Revoke credentials')}
            {button('Reset two-factor authentication', 'Reset 2FA')}
            {button('Lock temporarily', 'Lock')}
          </div>
        </div>
      </div>

      <div className="card flush mb">
        <div className="card-head pad"><h2>Projects</h2>{button('Add to a project')}</div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Code</th><th>Project</th><th>Access</th><th>Other active admins</th><th>Since</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {a.projects.map((p) => (
                <tr key={p.id}>
                  <td className="mono small">{p.code}</td>
                  <td><Link to={`/super-admin/projects/${p.id}`}>{p.name}</Link>{p.project_status !== 'ACTIVE' ? <span className="small muted"> ({p.project_status.toLowerCase()})</span> : null}</td>
                  <td>{p.admin ? 'Project Administrator' : 'Member (another role)'} {p.status !== 'ACTIVE' ? <Badge tone="amber">Access removed</Badge> : null}</td>
                  <td>{p.other_admins || <Badge tone="amber">None</Badge>}</td>
                  <td className="small">{fmtDate(p.created_at, false)}</td>
                  <td className="right">
                    {p.admin ? (
                      <ProjectAccessButton projectId={p.id} userId={a.id} name={a.name} project={p.name} active={p.status === 'ACTIVE'} sole={p.other_admins === 0} onDone={d.reload} />
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card flush mb">
        <div className="card-head pad"><h2>Sessions</h2>{live.length ? button('Sign out of all devices', 'Sign out everywhere') : null}</div>
        {a.sessions.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Device</th><th>Project</th><th>Signed in</th><th>Last activity</th><th>Method</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {a.sessions.map((s) => (
                  <tr key={s.id}>
                    <td><DeviceCell device={s.device} ip={s.ip} /></td>
                    <td className="small">{s.project_name ?? '—'}</td>
                    <td className="small">{fmtDate(s.created_at)}</td>
                    <td className="small">{fmtDate(s.last_seen_at)}</td>
                    <td className="small">{AUTH_METHOD[s.auth_method ?? ''] ?? '—'}</td>
                    <td><SessionStatus s={s} /></td>
                    <td className="right">
                      {s.status === 'ACTIVE' || s.status === 'IDLE' ? (
                        <button className="btn sm" onClick={() => run('End session', `This session of ${a.name} (${s.device.browser} on ${s.device.os}) ends now.`, `/platform/sessions/${s.id}/revoke`, 'End session')}>End</button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="pad"><p className="muted">No sessions yet.</p></div>}
      </div>

      <div className="card">
        <div className="card-head"><h2>Recent security events</h2><Link className="btn sm" to={`/super-admin/security-log?userId=${a.id}&scope=all`}>Full history</Link></div>
        {a.events.length ? (
          <ul className="timeline">
            {a.events.map((e) => {
              const what = describeSecurity(e);
              const who = performer(e);
              return (
                <li key={e.id}>
                  <span className="small muted">{when(e.created_at)}</span>
                  <span>
                    {what.failed ? <Badge tone="red">Failed</Badge> : null} {what.label}
                    <span className="small muted"> · {who.name}{e.actor_kind === 'PLATFORM' ? ' (Super Admin)' : ''}{e.project_name ? ` · ${e.project_name}` : ''}</span>
                    {what.notes.length ? <div className="small muted">{what.notes.join(' · ')}</div> : null}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : <p className="muted">Nothing recorded yet.</p>}
      </div>
      {actions.dialogs}
      {confirmDialog}
    </>
  );
}

/* Remove or restore an administrator's access to one project (the project's own control, here too). */
function ProjectAccessButton({ projectId, userId, name, project, active, sole, onDone }: { projectId: string; userId: string; name: string; project: string; active: boolean; sole: boolean; onDone: () => void }) {
  const toast = useToast();
  const [ask, dialog] = useConfirm();
  return (
    <>
      <button
        type="button"
        className={`btn sm ${active ? 'danger' : ''}`}
        disabled={active && sole}
        title={active && sole ? `The only active administrator of ${project}: add another one first` : undefined}
        onClick={() =>
          ask({
            title: active ? 'Remove project access' : 'Restore project access',
            body: active ? `${name} can no longer work in ${project} and is signed out of it at once. The account and its other projects stay.` : `${name} can work in ${project} again.`,
            confirmLabel: active ? 'Remove access' : 'Restore access',
            danger: active,
            run: async () => {
              await papi(`/platform/projects/${projectId}/admins/${userId}`, { method: 'PATCH', body: { status: active ? 'INACTIVE' : 'ACTIVE' } });
              toast(active ? 'Project access removed' : 'Project access restored');
              onDone();
            },
          })
        }
      >
        {active ? 'Remove access' : 'Restore access'}
      </button>
      {dialog}
    </>
  );
}
