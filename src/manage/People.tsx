import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Confirm, CopyButton, Empty, ErrorBox, Field, Modal, Notice, PageHead, PasswordInput, Spinner, fmtDate, useAsync, useConfirm, useToast } from '../components/ui';
import { Card } from './Layout';
import { PERMISSION_GROUPS, sapi, useForms } from './common';
import type { ListField } from './Applications';
import { useStaff } from './session';
import { Description, descriptionText } from '../components/Description';
import { DescriptionField } from '../components/DescriptionField';

interface Role {
  id: string;
  name: string;
  description: string | null;
  system_key: string | null;
  permissions: string[];
  field_access: Record<string, Record<string, string>>;
  record_scope: 'ALL' | 'ASSIGNED';
  form_ids: string[] | null;
  export_exclude: Record<string, string[]>;
  members: number;
}
interface Member {
  membership_id: string;
  user_id: string;
  name: string;
  email: string;
  user_status: string;
  status: string;
  last_login_at: string | null;
  mfa_enabled?: boolean;
  roles: { id: string; name: string; system_key: string | null }[];
}

/* A Project Administrator with every permission (not limited by an admin role of the Super Admin). */
const fullAdmin = (s: ReturnType<typeof useStaff>) => !!s.context?.isProjectAdmin && !s.context?.adminLimited;

export function UsersPage() {
  const s = useStaff();
  const toast = useToast();
  const members = useAsync(async () => (await sapi<Member[]>('/manage/members')).data, []);
  const roles = useAsync(async () => (await sapi<Role[]>('/manage/roles')).data, []);
  const [inviting, setInviting] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [confirm, setConfirm] = useState<{ m: Member; action: 'deactivate' | 'activate' | 'remove' } | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [ask, askDialog] = useConfirm();
  const [resetting, setResetting] = useState<Member | null>(null);
  /* Security actions: never on oneself (the profile page) nor on a Project Administrator (the Super Admin). */
  const securable = (m: Member) => m.membership_id !== s.context?.membershipId && !m.roles.some((r) => r.system_key === 'project_admin') && m.status === 'ACTIVE';
  const resetPassword = (m: Member) =>
    ask({
      title: 'Send a password reset link',
      confirmLabel: 'Send link',
      body: `A one-time link to choose a new password goes to ${m.email}. Their open sessions end now.`,
      run: async () => {
        const r = await sapi<{ link: string | null }>(`/manage/members/${m.membership_id}/reset-password`, { method: 'POST' });
        if (r.data.link) setLink(r.data.link);
        toast(r.message);
      },
    });
  const signOut = (m: Member) =>
    ask({
      title: 'Sign out',
      confirmLabel: 'Sign out',
      danger: true,
      body: `${m.name} is signed out of this project on every device. Anything they have not saved is lost.`,
      run: async () => {
        toast((await sapi(`/manage/members/${m.membership_id}/sign-out`, { method: 'POST' })).message);
      },
    });
  const resend = (m: Member) =>
    ask({
      title: 'Send the invitation again',
      confirmLabel: 'Send again',
      body: `A new invitation goes to ${m.email}. The link of the previous invitation stops working.`,
      run: async () => {
        const r = await sapi<{ inviteUrl: string | null }>(`/manage/members/${m.membership_id}/resend`, { method: 'POST' });
        if (r.data.inviteUrl) setLink(r.data.inviteUrl);
        toast('Invitation sent again');
      },
    });
  return (
    <>
      <PageHead title="Users" sub="Members of this project. One person has one account for every project; removing them here does not affect their other projects." actions={<>{s.can('users.sessions') || s.can('audit.sign_ins') ? <Link className="btn" to="/manage/security">Sessions &amp; sign-ins</Link> : null}{s.can('users.invite') ? <button className="btn primary" onClick={() => setInviting(true)}>Invite member</button> : null}</>} />
      {link ? <Notice tone="info">E-mail is not configured on this server: share this one-time invitation link with the person directly: <code className="mono small" style={{ wordBreak: 'break-all' }}>{link}</code> <CopyButton text={link} /></Notice> : null}
      <ErrorBox error={members.error} />
      {!members.data ? <Spinner /> : !members.data.length ? <div className="card"><Empty title="No members" /></div> : (
        <div className="card flush table-wrap">
          <table className="table">
            <thead><tr><th>Name</th><th>Roles</th><th>Status</th><th>Last sign-in</th><th /></tr></thead>
            <tbody>
              {members.data.map((m) => (
                <tr key={m.membership_id}>
                  <td><strong>{m.name}</strong><div className="small muted">{m.email}</div></td>
                  <td><div className="chips">{m.roles.map((r) => <Badge key={r.id} tone={r.system_key ? 'indigo' : undefined}>{r.name}</Badge>)}</div></td>
                  <td>
                    {m.status !== 'ACTIVE' ? <Badge tone="red">Deactivated</Badge> : m.user_status === 'INVITED' ? <Badge tone="amber">Invited</Badge> : m.user_status === 'INACTIVE' || m.user_status === 'SUSPENDED' ? <Badge tone="red">Account disabled</Badge> : <Badge tone="green">Active</Badge>}
                    {m.mfa_enabled ? <div className="small muted mt">2FA enabled</div> : null}
                  </td>
                  <td className="small">{fmtDate(m.last_login_at)}</td>
                  <td>
                    <div className="row">
                      {s.can('users.edit') && m.membership_id !== s.context?.membershipId ? <button className="btn sm" onClick={() => setEditing(m)}>Roles</button> : null}
                      {s.can('users.invite') && m.user_status === 'INVITED' ? <button className="btn sm" onClick={() => resend(m)}>Resend invite</button> : null}
                      {s.can('users.deactivate') && m.membership_id !== s.context?.membershipId ? <button className="btn sm" onClick={() => setConfirm({ m, action: m.status === 'ACTIVE' ? 'deactivate' : 'activate' })}>{m.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}</button> : null}
                      {s.can('users.reset_password') && securable(m) && m.user_status === 'ACTIVE' ? <button className="btn sm" onClick={() => resetPassword(m)}>Reset password</button> : null}
                      {s.can('users.sessions') && securable(m) ? <button className="btn sm" onClick={() => signOut(m)}>Sign out</button> : null}
                      {s.can('users.two_factor') && securable(m) && m.mfa_enabled ? <button className="btn sm" onClick={() => setResetting(m)}>Reset 2FA</button> : null}
                      {s.can('users.remove') && m.membership_id !== s.context?.membershipId ? <button className="btn sm danger" onClick={() => setConfirm({ m, action: 'remove' })}>Remove</button> : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {inviting ? <InviteDialog roles={roles.data ?? []} onClose={() => setInviting(false)} onDone={(url) => { setInviting(false); setLink(url); members.reload(); toast('Member added'); }} /> : null}
      {editing ? <RolesDialog member={editing} roles={roles.data ?? []} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); members.reload(); roles.reload(); }} /> : null}
      {confirm ? (
        <Confirm
          title={confirm.action === 'remove' ? 'Remove member' : confirm.action === 'deactivate' ? 'Deactivate member' : 'Activate member'}
          danger={confirm.action !== 'activate'}
          confirmLabel={confirm.action === 'remove' ? 'Remove' : confirm.action === 'deactivate' ? 'Deactivate' : 'Activate'}
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            if (confirm.action === 'remove') await sapi(`/manage/members/${confirm.m.membership_id}`, { method: 'DELETE' });
            else await sapi(`/manage/members/${confirm.m.membership_id}/status`, { method: 'POST', body: { status: confirm.action === 'deactivate' ? 'INACTIVE' : 'ACTIVE' } });
            members.reload();
          }}
        >
          {confirm.action === 'remove' ? `${confirm.m.name} loses access to this project. Their account and other projects stay.` : confirm.action === 'deactivate' ? `${confirm.m.name} is signed out of this project at once and cannot use it until reactivated.` : `${confirm.m.name} can use this project again.`}
        </Confirm>
      ) : null}
      {resetting ? <ResetTwoFactorDialog member={resetting} onClose={() => setResetting(null)} onDone={(message) => { setResetting(null); toast(message); members.reload(); }} /> : null}
      {askDialog}
    </>
  );
}

/* Resetting a member's two-factor authentication, confirmed with one's own password. */
function ResetTwoFactorDialog({ member, onClose, onDone }: { member: Member; onClose: () => void; onDone: (message: string) => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      title={`Reset two-factor authentication of ${member.name}`}
      onClose={onClose}
      actions={
        <>
          <button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button
            className="btn danger solid"
            disabled={busy || !password}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                onDone((await sapi(`/manage/members/${member.membership_id}/reset-two-factor`, { method: 'POST', body: { password } })).message);
              } catch (e) {
                setError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Resetting…' : 'Reset 2FA'}
          </button>
        </>
      }
    >
      <div className="stack">
        <p>Only after you made sure it is really {member.name}: their authenticator secret and recovery codes are deleted and they are signed out. Possible only for members who work in this project alone.</p>
        <Field label="Your password" required hint="Confirms that it is you asking."><PasswordInput value={password} onChange={setPassword} autoComplete="current-password" /></Field>
        <ErrorBox error={error} />
      </div>
    </Modal>
  );
}

function InviteDialog({ roles, onClose, onDone }: { roles: Role[]; onClose: () => void; onDone: (url: string | null) => void }) {
  const s = useStaff();
  const [v, setV] = useState({ name: '', email: '', mode: 'invite' as 'invite' | 'password', password: '', roleIds: [] as string[] });
  const [error, setError] = useState<unknown>(null);
  const assignable = roles.filter((r) => fullAdmin(s) || (!r.system_key && r.permissions.every((p) => s.can(p))));
  return (
    <Modal title="Invite member" onClose={onClose} actions={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={async () => { setError(null); try { const r = await sapi<{ inviteUrl: string | null }>('/manage/members', { method: 'POST', body: { name: v.name, email: v.email, mode: v.mode, password: v.mode === 'password' ? v.password : undefined, roleIds: v.roleIds } }); onDone(r.data.inviteUrl); } catch (e) { setError(e); } }}>Add</button></>}>
      <div className="stack">
        <Field label="Name" required><input className="inp" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
        <Field label="E-mail" required hint="If the person already has an account (another project), this project is added to it."><input className="inp" type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></Field>
        <div className="row">
          <label className="check"><input type="radio" checked={v.mode === 'invite'} onChange={() => setV({ ...v, mode: 'invite' })} /> Send an invitation link</label>
          <label className="check"><input type="radio" checked={v.mode === 'password'} onChange={() => setV({ ...v, mode: 'password' })} /> Set a temporary password</label>
        </div>
        {v.mode === 'password' ? <Field label="Temporary password" hint="They must change it at first sign-in. Tell it to them yourself; it is never shown again."><PasswordInput value={v.password} onChange={(p) => setV({ ...v, password: p })} autoComplete="new-password" /></Field> : null}
        <div className="stack tight">
          <span className="label">Roles</span>
          {assignable.map((r) => <label key={r.id} className="check"><input type="checkbox" checked={v.roleIds.includes(r.id)} onChange={(e) => setV({ ...v, roleIds: e.target.checked ? [...v.roleIds, r.id] : v.roleIds.filter((x) => x !== r.id) })} /> {r.name} <span className="small muted">{descriptionText(r.description)}</span></label>)}
          {assignable.length < roles.length ? <p className="hint">Roles with permissions you do not have are not listed.</p> : null}
        </div>
        <ErrorBox error={error} />
      </div>
    </Modal>
  );
}

function RolesDialog({ member, roles, onClose, onSaved }: { member: Member; roles: Role[]; onClose: () => void; onSaved: () => void }) {
  const [ids, setIds] = useState(member.roles.map((r) => r.id));
  const [error, setError] = useState<unknown>(null);
  return (
    <Modal title={`Roles of ${member.name}`} onClose={onClose} actions={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={async () => { try { await sapi(`/manage/members/${member.membership_id}`, { method: 'PATCH', body: { roleIds: ids } }); onSaved(); } catch (e) { setError(e); } }}>Save</button></>}>
      <div className="stack tight">
        {roles.map((r) => <label key={r.id} className="check"><input type="checkbox" checked={ids.includes(r.id)} onChange={(e) => setIds(e.target.checked ? [...ids, r.id] : ids.filter((x) => x !== r.id))} /> {r.name}</label>)}
        <p className="hint">Changes apply to open sessions at once. The last Project Administrator keeps the role.</p>
        <ErrorBox error={error} />
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------------------------------------------- roles */

export function RolesPage() {
  const s = useStaff();
  const roles = useAsync(async () => (await sapi<Role[]>('/manage/roles')).data, []);
  const catalogue = useAsync(async () => (await sapi<{ key: string; module: string; action: string; description: string }[]>('/manage/permissions')).data, []);
  const [edit, setEdit] = useState<Role | 'new' | null>(null);
  const [del, setDel] = useState<Role | null>(null);
  if (!roles.data || !catalogue.data) return roles.error ? <ErrorBox error={roles.error} /> : <Spinner />;
  return (
    <>
      <PageHead title="Roles & permissions" sub="Roles are made of permissions from the catalogue: everything not allowed is denied. A member's permissions are the union of their roles." actions={s.can('roles.manage') ? <button className="btn primary" onClick={() => setEdit('new')}>New role</button> : null} />
      <div className="card flush table-wrap">
        <table className="table">
          <thead><tr><th>Role</th><th>Permissions</th><th>Records</th><th>Members</th><th /></tr></thead>
          <tbody>
            {roles.data.map((r) => (
              <tr key={r.id}>
                <td><strong>{r.name}</strong> {r.system_key ? <Badge tone="indigo">built-in</Badge> : null}<Description text={r.description} className="small muted" compact /></td>
                <td className="small">{r.system_key ? 'All' : `${r.permissions.length} of ${catalogue.data!.length}`}</td>
                <td>
                  {r.record_scope === 'ASSIGNED' ? <Badge tone="amber">Assigned only</Badge> : 'All'}
                  {r.form_ids ? <div className="small muted">{r.form_ids.length} form{r.form_ids.length === 1 ? '' : 's'} only</div> : null}
                </td>
                <td>{r.members}</td>
                <td><div className="row">{!r.system_key && s.can('roles.manage') ? <><button className="btn sm" onClick={() => setEdit(r)}>Edit</button><button className="btn sm danger" onClick={() => setDel(r)}>Delete</button></> : <button className="btn sm" onClick={() => setEdit(r)}>View</button>}</div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit ? <RoleEditor role={edit === 'new' ? null : edit} catalogue={catalogue.data} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); roles.reload(); }} /> : null}
      {del ? <Confirm title="Delete role" danger confirmLabel="Delete" onClose={() => setDel(null)} onConfirm={async () => { await sapi(`/manage/roles/${del.id}`, { method: 'DELETE' }); roles.reload(); }}>Delete “{del.name}”? A role that members have cannot be deleted.</Confirm> : null}
    </>
  );
}

const LEVELS = [
  ['', 'Default'],
  ['none', 'Hidden'],
  ['masked', 'Masked'],
  ['view', 'View'],
  ['edit', 'Edit'],
] as const;

function RoleEditor({ role, catalogue, onClose, onSaved }: { role: Role | null; catalogue: { key: string; module: string; action: string; description: string }[]; onClose: () => void; onSaved: () => void }) {
  const s = useStaff();
  const readOnly = !!role?.system_key || !s.can('roles.manage');
  const [name, setName] = useState(role?.name ?? '');
  const [description, setDescription] = useState(role?.description ?? '');
  const [perms, setPerms] = useState<string[]>(role?.permissions ?? []);
  const [scope, setScope] = useState<'ALL' | 'ASSIGNED'>(role?.record_scope ?? 'ALL');
  const [fieldAccess, setFieldAccess] = useState<Record<string, Record<string, string>>>(role?.field_access ?? {});
  const [formIds, setFormIds] = useState<string[] | null>(role?.form_ids ?? null);
  const [exportExclude, setExportExclude] = useState<Record<string, string[]>>(role?.export_exclude ?? {});
  const [error, setError] = useState<unknown>(null);
  const forms = useForms();
  const [formId, setFormId] = useState<string>('');
  const fid = formId || forms.data?.[0]?.id || '';
  const fields = useAsync(async () => (fid ? (await sapi<{ fields: ListField[] }>('/manage/dashboard-config', { query: { formId: fid } })).data.fields : []), [fid]);
  const modules = [...new Set(catalogue.map((p) => p.module))];
  const grantable = (k: string) => fullAdmin(s) || s.can(k);
  return (
    <Modal title={role ? (readOnly ? role.name : `Edit ${role.name}`) : 'New role'} wide onClose={onClose} actions={<><button className="btn" onClick={onClose}>Close</button>{!readOnly ? <button className="btn primary" onClick={async () => { setError(null); try { const body = { name, description: description || null, permissions: perms, recordScope: scope, formIds, exportExclude: Object.fromEntries(Object.entries(exportExclude).filter(([, keys]) => keys.length)), fieldAccess: Object.fromEntries(Object.entries(fieldAccess).map(([f, m]) => [f, Object.fromEntries(Object.entries(m).filter(([, l]) => l))])) }; if (role) await sapi(`/manage/roles/${role.id}`, { method: 'PUT', body }); else await sapi('/manage/roles', { method: 'POST', body }); onSaved(); } catch (e) { setError(e); } }}>Save</button> : null}</>}>
      <fieldset disabled={readOnly} className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="grid2">
          <Field label="Name" required><input className="inp" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <DescriptionField label="Description" max={500} value={description} onChange={setDescription} />
        </div>
        <Card title="Permissions">
          <div className="stack">
            {modules.map((m) => {
              const list = catalogue.filter((p) => p.module === m);
              return (
                <div key={m} className="row" style={{ alignItems: 'flex-start' }}>
                  <strong style={{ width: 160 }} className="small">{PERMISSION_GROUPS[m] ?? m}</strong>
                  <div className="chips grow">
                    {list.map((p) => (
                      <label key={p.key} className="check small" title={p.description} style={{ opacity: grantable(p.key) ? 1 : 0.5 }}>
                        <input type="checkbox" disabled={!grantable(p.key)} checked={role?.system_key ? true : perms.includes(p.key)} onChange={(e) => setPerms(e.target.checked ? [...perms, p.key] : perms.filter((x) => x !== p.key))} /> {p.action.replace('_', ' ')}
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          {!fullAdmin(s) ? <p className="hint mt">You can only grant permissions you have yourself.</p> : null}
        </Card>
        <Card title="Records">
          <div className="row">
            <label className="check"><input type="radio" checked={scope === 'ALL'} onChange={() => setScope('ALL')} /> Every application</label>
            <label className="check"><input type="radio" checked={scope === 'ASSIGNED'} onChange={() => setScope('ASSIGNED')} /> Only applications assigned to the member</label>
          </div>
        </Card>
        <Card title="Forms">
          <div className="row">
            <label className="check"><input type="radio" checked={formIds === null} onChange={() => setFormIds(null)} /> Applications of every form</label>
            <label className="check"><input type="radio" checked={formIds !== null} onChange={() => setFormIds(formIds ?? [])} /> Only these forms</label>
          </div>
          {formIds !== null ? (
            <div className="chips mt">
              {(forms.data ?? []).map((f) => (
                <label key={f.id} className="check small"><input type="checkbox" checked={formIds.includes(f.id)} onChange={(e) => setFormIds(e.target.checked ? [...formIds, f.id] : formIds.filter((x) => x !== f.id))} /> {f.name}</label>
              ))}
            </div>
          ) : null}
          <p className="hint mt">For other forms this role grants nothing about applications (lists, details, dashboards, reports, exports).</p>
        </Card>
        <Card title="Field access" actions={forms.data?.length ? <select className="inp" style={{ width: 220 }} value={fid} onChange={(e) => setFormId(e.target.value)} aria-label="Form">{forms.data.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select> : null}>
          <p className="small muted mb">Narrower than the permissions: Hidden fields never reach this role (also not in search, filters, charts or exports); masked ones show only a mask. Default = view (edit with “applications edit”); sensitive fields are masked without “view sensitive”.</p>
          {!fields.data ? <Spinner /> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Field</th><th>Access</th><th>Export</th></tr></thead>
                <tbody>
                  {fields.data.map((f) => {
                    const excluded = exportExclude[fid]?.includes(f.key) ?? false;
                    return (
                      <tr key={f.key}>
                        <td>{f.label} <span className="mono small muted">{f.key}</span></td>
                        <td>
                          <select className="inp" style={{ width: 140 }} value={fieldAccess[fid]?.[f.key] ?? ''} onChange={(e) => setFieldAccess({ ...fieldAccess, [fid]: { ...(fieldAccess[fid] ?? {}), [f.key]: e.target.value } })} aria-label={`Access to ${f.label}`}>
                            {LEVELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                          </select>
                        </td>
                        <td>
                          <label className="check small">
                            <input
                              type="checkbox"
                              checked={!excluded}
                              aria-label={`Export ${f.label}`}
                              onChange={(e) => {
                                const list = exportExclude[fid] ?? [];
                                setExportExclude({ ...exportExclude, [fid]: e.target.checked ? list.filter((k) => k !== f.key) : [...list, f.key] });
                              }}
                            />
                            allowed
                          </label>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <ErrorBox error={error} />
      </fieldset>
    </Modal>
  );
}
