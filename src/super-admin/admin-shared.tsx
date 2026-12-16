import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { api, keys, type Options } from '../api';
import { textOf } from '../components/activity';
import { Badge, useAsync } from '../components/ui';

/*
 * What the Project Admin Management pages share: the API of the console, the shapes it answers with, status badges,
 * the row action menu and the wording of security events. The server enforces every rule; these pages only show it.
 */
export const papi = <T,>(path: string, opts: Omit<Options, 'auth'> = {}) => api<T>(path, { ...opts, auth: keys.platform });

export interface AdminProjectRef {
  id: string;
  name: string;
  code: string;
  /* The membership in the project: ACTIVE or INACTIVE. */
  status: string;
  projectStatus: string;
  /* Holds the Project Administrator role there (else only another role). */
  admin: boolean;
}
export interface ProjectAdminRow {
  id: string;
  name: string;
  email: string;
  status: 'ACTIVE' | 'INVITED' | 'INACTIVE' | 'SUSPENDED';
  status_reason: string | null;
  must_change_password: boolean;
  last_login_at: string | null;
  created_at: string;
  password_changed_at: string | null;
  locked: boolean;
  locked_until: string | null;
  lock_reason: string | null;
  failed_logins: number;
  mfa_enabled: boolean;
  mfa_enabled_at: string | null;
  admin_role_id: string | null;
  admin_role_name: string;
  active_sessions: number;
  projects: AdminProjectRef[];
}
export interface Device {
  browser: string;
  os: string;
  type: 'Desktop' | 'Mobile' | 'Tablet' | 'Unknown';
}
export interface SessionRow {
  id: string;
  user_id?: string;
  name?: string;
  email?: string;
  project_id: string | null;
  project_name: string | null;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  revoked_at: string | null;
  revoke_reason: string | null;
  ip: string | null;
  user_agent: string | null;
  device: Device;
  auth_method: string | null;
  status: 'ACTIVE' | 'IDLE' | 'EXPIRED' | 'ENDED';
}
export interface SecurityEvent {
  id: number;
  created_at: string;
  action: string;
  actor_kind: string;
  actor_id?: string | null;
  actor_label: string | null;
  project_id?: string | null;
  project_name: string | null;
  details: Record<string, unknown> | null;
  ip: string | null;
  user_agent?: string | null;
  device?: Device;
  user_id?: string | null;
  user_name?: string | null;
  user_email?: string | null;
  failed?: boolean;
}
export interface ProjectAdminDetail extends Omit<ProjectAdminRow, 'projects'> {
  projects: { id: string; name: string; code: string; project_status: string; membership_id: string; status: string; created_at: string; admin: boolean; other_admins: number }[];
  sessions: SessionRow[];
  events: SecurityEvent[];
  recovery_codes_left: number;
}
export interface AdminRole {
  /* null: the built-in Full access. */
  id: string | null;
  name: string;
  description: string | null;
  permissions: string[];
  admins: number;
  system: boolean;
  updated_at?: string;
}
export interface PermissionDef {
  key: string;
  module: string;
  action: string;
  description: string;
  group: string;
}

export const useAdminRoles = () => useAsync(async () => (await papi<AdminRole[]>('/platform/admin-roles')).data, []);
export const useProjectOptions = () =>
  useAsync(async () => (await papi<{ id: string; name: string; code: string; status: string }[]>('/platform/projects', { query: { limit: 100, sortBy: 'name', sortOrder: 'ASC' } })).data, []);

/* --------------------------------------------------------------------------------------------------------- badges */

export const ADMIN_STATUSES: [ProjectAdminRow['status'] | 'LOCKED', string][] = [
  ['ACTIVE', 'Active'],
  ['INVITED', 'Invited'],
  ['INACTIVE', 'Deactivated'],
  ['SUSPENDED', 'Suspended'],
  ['LOCKED', 'Locked'],
];
const STATUS_TONE: Record<string, 'green' | 'blue' | 'amber' | 'red'> = { ACTIVE: 'green', INVITED: 'blue', INACTIVE: 'amber', SUSPENDED: 'red' };

/* The account's status, with Locked and "new password required" beside it when they apply. */
export function AdminStatus({ admin, compact }: { admin: Pick<ProjectAdminRow, 'status' | 'locked' | 'locked_until' | 'must_change_password'>; compact?: boolean }) {
  const label = ADMIN_STATUSES.find(([s]) => s === admin.status)?.[1] ?? admin.status;
  return (
    <span className="badges">
      <Badge tone={STATUS_TONE[admin.status]}>{label}</Badge>
      {admin.locked ? <span title={admin.locked_until ? `Locked until ${new Date(admin.locked_until).toLocaleString('en-IN')}` : undefined}><Badge tone="red">Locked</Badge></span> : null}
      {admin.must_change_password && !compact ? <Badge tone="amber">New password required</Badge> : null}
    </span>
  );
}

export const MfaBadge = ({ on }: { on: boolean }) => (on ? <Badge tone="green">2FA enabled</Badge> : <Badge>2FA disabled</Badge>);

export const SESSION_STATUS: Record<SessionRow['status'], [string, 'green' | 'amber' | 'red' | undefined]> = {
  ACTIVE: ['Active', 'green'],
  IDLE: ['Idle', 'amber'],
  EXPIRED: ['Expired', undefined],
  ENDED: ['Ended', undefined],
};
/* Why a session ended, as the server records it. */
export const SESSION_END: Record<string, string> = {
  SIGN_OUT: 'Signed out',
  PASSWORD_CHANGED: 'Password changed',
  PASSWORD_RESET: 'Password reset',
  ACCOUNT_DEACTIVATED: 'Account deactivated',
  ACCOUNT_SUSPENDED: 'Account suspended',
  ACCOUNT_LOCKED: 'Account locked',
  ACCESS_REMOVED: 'Project access removed',
  CREDENTIALS_REVOKED: 'Credentials revoked',
  MFA_RESET: 'Two-factor reset',
  SUPER_ADMIN: 'Ended by a Super Admin',
  LOGOUT_ALL: 'Logout all',
  PROJECT_ADMIN: 'Ended by a project administrator',
};
export const AUTH_METHOD: Record<string, string> = { PASSWORD: 'Password', TOTP: 'Password + authenticator', RECOVERY_CODE: 'Password + recovery code' };

export function SessionStatus({ s }: { s: Pick<SessionRow, 'status' | 'revoke_reason'> }) {
  const [label, tone] = SESSION_STATUS[s.status] ?? [s.status, undefined];
  return (
    <>
      <Badge tone={tone}>{label}</Badge>
      {s.status === 'ENDED' && s.revoke_reason ? <div className="small muted">{SESSION_END[s.revoke_reason] ?? s.revoke_reason}</div> : null}
    </>
  );
}

export const deviceText = (d: Device | undefined) => (!d || d.browser === 'Unknown' ? 'Unknown device' : `${d.browser} on ${d.os}`);
export function DeviceCell({ device, ip }: { device: Device | undefined; ip: string | null }) {
  return (
    <>
      <div>{deviceText(device)}</div>
      <div className="small muted">{[device && device.type !== 'Unknown' ? device.type : null, ip].filter(Boolean).join(' · ') || '—'}</div>
    </>
  );
}

/* ----------------------------------------------------------------------------------------------------- action menu */

export interface MenuItem {
  label: string;
  onClick: () => void;
  danger?: boolean;
  hidden?: boolean;
}

/*
 * A row's actions behind one button. The list is placed beside the button on the page itself (fixed), so a scrolling
 * table never cuts it off; Escape, a click elsewhere or scrolling closes it, the arrow keys move through it.
 */
export function ActionMenu({ items, label = 'Actions', name }: { items: MenuItem[]; label?: string; name?: string }) {
  const [open, setOpen] = useState(false);
  const [style, setStyle] = useState<CSSProperties>({});
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const shown = items.filter((i) => !i.hidden);
  useLayoutEffect(() => {
    if (!open || !button.current) return;
    const r = button.current.getBoundingClientRect();
    const height = list.current?.offsetHeight ?? 0;
    const below = r.bottom + 4 + height <= window.innerHeight || r.top < height + 8;
    setStyle({ position: 'fixed', right: Math.max(8, window.innerWidth - r.right), ...(below ? { top: r.bottom + 4 } : { bottom: window.innerHeight - r.top + 4 }) });
    list.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (!list.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) setOpen(false);
    };
    const close = () => setOpen(false);
    document.addEventListener('mousedown', away);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', away);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);
  if (!shown.length) return null;
  const onKey = (e: ReactKeyboardEvent) => {
    const all = [...(list.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])];
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      setOpen(false);
      button.current?.focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      all[(at + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus();
    }
  };
  return (
    <span className="action-menu">
      <button ref={button} type="button" className="btn sm" aria-haspopup="menu" aria-expanded={open} aria-label={name ? `${label}: ${name}` : label} onClick={() => setOpen(!open)}>
        {label} <span aria-hidden="true">▾</span>
      </button>
      {open ? (
        <div ref={list} className="action-menu-list" role="menu" style={style} onKeyDown={onKey}>
          {shown.map((i) => (
            <button
              key={i.label}
              type="button"
              role="menuitem"
              className={i.danger ? 'danger' : undefined}
              onClick={() => {
                setOpen(false);
                i.onClick();
              }}
            >
              {i.label}
            </button>
          ))}
        </div>
      ) : null}
    </span>
  );
}

/* ------------------------------------------------------------------------------------------------- security events */

const FAILED_REASON: Record<string, string> = {
  WRONG_PASSWORD: 'Wrong password',
  UNKNOWN_ACCOUNT: 'No account with this e-mail address',
  LOCKED: 'The account is locked',
  INACTIVE: 'The account is deactivated',
  SUSPENDED: 'The account is suspended',
  INVITED: 'The invitation was not accepted yet',
};
const num = (v: unknown) => (typeof v === 'number' ? v : null);
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/* A security event in words: what happened, whether it succeeded, and the details that matter. */
export function describeSecurity(e: Pick<SecurityEvent, 'action' | 'details' | 'project_name'>): { label: string; notes: string[]; failed: boolean } {
  const d = e.details ?? {};
  const notes: string[] = [];
  const say = (label: string, failed = false) => ({ label, notes: notes.filter(Boolean), failed });
  const reason = textOf(d.reason);
  const sessions = num(d.sessions);
  const sessionsNote = () => {
    if (sessions !== null) notes.push(sessions ? `${many(sessions, 'session')} ended` : 'No open session');
  };
  switch (e.action) {
    case 'staff.login':
      if (d.method === 'TOTP') notes.push('With the authenticator app');
      else if (d.method === 'RECOVERY_CODE') notes.push('With a recovery code');
      return say('Signed in');
    case 'staff.logout':
      return say('Signed out');
    case 'staff.login_failed':
      if (reason) notes.push(FAILED_REASON[reason] ?? reason);
      return say('Failed sign-in', true);
    case 'staff.login_no_project':
      notes.push('No active project to work in');
      return say('Sign-in refused', true);
    case 'staff.mfa_failed':
      notes.push('Wrong authenticator or recovery code');
      return say('Failed two-factor code', true);
    case 'staff.mfa_enabled':
      if (d.atSignIn) notes.push('Set up at sign-in, as required');
      return say('Turned two-factor authentication on');
    case 'staff.mfa_disabled':
      return say('Turned two-factor authentication off');
    case 'staff.recovery_code_used':
      if (num(d.left) !== null) notes.push(`${many(num(d.left)!, 'recovery code')} left`);
      return say('Signed in with a recovery code');
    case 'staff.recovery_codes_regenerated':
      return say('Created new recovery codes');
    case 'staff.password_changed':
      return say('Changed their password');
    case 'staff.password_reset_requested':
      return say('Asked for a password reset link');
    case 'staff.password_reset':
      return say('Reset their password with a link');
    case 'project.admin_account_created':
      if (textOf(d.role)) notes.push(`Role: ${d.role as string}`);
      if (Array.isArray(d.projects)) notes.push(`Projects: ${(d.projects as string[]).join(', ')}`);
      notes.push(d.mode === 'password' ? 'With a temporary password' : 'Invited by e-mail');
      return say('Created the Project Admin account');
    case 'project.admin_added':
      return say(`Made Project Administrator${e.project_name ? ` of ${e.project_name}` : ''}`);
    case 'project.admin_updated':
      if (Array.isArray(d.fields)) notes.push(`Changed: ${(d.fields as string[]).map((f) => (f === 'email' ? 'e-mail' : f)).join(', ')}`);
      if (textOf(d.previousEmail)) notes.push(`Previous e-mail: ${d.previousEmail as string}`);
      return say('Changed the account details');
    case 'project.admin_role_changed':
      notes.push(`${textOf(d.from) ?? '?'} → ${textOf(d.to) ?? '?'}`);
      return say('Changed the admin role');
    case 'project.admin_account_activated':
      return say('Activated the account');
    case 'project.admin_account_deactivated':
    case 'project.admin_account_suspended':
      if (reason) notes.push(`Reason: ${reason}`);
      if (Array.isArray(d.withoutAdmin) && d.withoutAdmin.length) notes.push(`Left without an active administrator: ${(d.withoutAdmin as string[]).join(', ')}`);
      notes.push('Signed out everywhere');
      return say(e.action.endsWith('suspended') ? 'Suspended the account' : 'Deactivated the account');
    case 'project.admin_activated':
      return say(`Restored access to ${e.project_name ?? 'a project'}`);
    case 'project.admin_deactivated':
      return say(`Removed access to ${e.project_name ?? 'a project'}`);
    case 'project.admin_locked':
      if (num(d.hours)) notes.push(`For ${many(num(d.hours)!, 'hour')}`);
      if (reason) notes.push(`Reason: ${reason}`);
      sessionsNote();
      return say('Locked the account');
    case 'project.admin_unlocked':
      return say('Unlocked the account');
    case 'project.admin_credentials_reset':
      return say(d.kind === 'INVITE' ? 'Sent the invitation again' : 'Sent a password reset link');
    case 'project.admin_password_set':
      notes.push('To be changed at the next sign-in');
      return say('Set a temporary password');
    case 'project.admin_password_change_forced':
      return say(d.required ? 'Required a new password at the next sign-in' : 'No longer requires a new password');
    case 'project.admin_credentials_revoked':
      sessionsNote();
      notes.push('Unused invitation and reset links cancelled');
      return say('Revoked all credentials');
    case 'project.admin_signed_out':
      sessionsNote();
      return say('Signed out of every device');
    case 'project.admin_session_revoked':
      return say('Ended a session');
    case 'project.admins_signed_out_all':
      notes.push(`${many(num(d.admins) ?? 0, 'administrator')}, ${many(sessions ?? 0, 'session')}`);
      return say('Logged out all Project Admins');
    case 'project.admin_mfa_reset':
      sessionsNote();
      return say('Reset two-factor authentication');
    case 'project.admin_deleted':
      if (textOf(d.email)) notes.push(`${textOf(d.name) ?? ''} (${d.email as string})`);
      return say('Deleted the account');
    case 'admin_role.created':
      if (Array.isArray(d.permissions)) notes.push(many((d.permissions as string[]).length, 'permission'));
      return say(`Created the admin role ${textOf(d.name) ?? ''}`.trim());
    case 'admin_role.updated':
      if (textOf(d.previousName)) notes.push(`Renamed from ${d.previousName as string}`);
      if (Array.isArray(d.added) && d.added.length) notes.push(`Added: ${(d.added as string[]).join(', ')}`);
      if (Array.isArray(d.removed) && d.removed.length) notes.push(`Removed: ${(d.removed as string[]).join(', ')}`);
      return say(`Changed the admin role ${textOf(d.name) ?? ''}`.trim());
    case 'admin_role.deleted':
      return say(`Deleted the admin role ${textOf(d.name) ?? ''}`.trim());
    case 'member.roles_changed':
      return say(`Changed project roles${e.project_name ? ` in ${e.project_name}` : ''}`);
    case 'member.password_reset_sent':
      return say('Sent a password reset link (project)');
    case 'member.signed_out':
      sessionsNote();
      return say('Signed out by a project administrator');
    case 'member.session_ended':
      return say('Session ended by a project administrator');
    case 'member.mfa_reset':
      return say('Two-factor reset by a project administrator');
    case 'platform.security_settings_changed':
      return say(d.requireAdminMfa ? 'Required two-factor authentication for Project Admins' : 'Stopped requiring two-factor authentication');
    default:
      return say(e.action.replace(/[._]+/g, ' ').replace(/^./, (c) => c.toUpperCase()));
  }
}

/* Who did it, from the record's label ("Name <e-mail>"). */
export function performer(e: Pick<SecurityEvent, 'actor_kind' | 'actor_label'>): { name: string; sub: string } {
  const label = e.actor_label ?? '';
  if (!label) return { name: 'Not signed in', sub: '' };
  const m = /^(.*?)\s*<([^>]+)>/.exec(label);
  const name = m ? m[1] || m[2]! : label.replace(/\s*\(platform\)$/, '') || 'Unknown';
  const kind = e.actor_kind === 'PLATFORM' ? 'Super Admin' : e.actor_kind === 'STAFF' ? (m?.[2] ?? 'Staff') : e.actor_kind;
  return { name, sub: e.actor_kind === 'PLATFORM' ? kind : (m?.[2] ?? kind) };
}

export const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function Stat({ label, value, onClick, tone, active }: { label: string; value: ReactNode; onClick?: () => void; tone?: 'red' | 'amber' | 'green'; active?: boolean }) {
  const body = (
    <>
      <div className="label">{label}</div>
      <div className={`value ${tone ? `tone-${tone}` : ''}`}>{value}</div>
    </>
  );
  return onClick ? (
    <button type="button" className={`stat ${active ? 'active' : ''}`} onClick={onClick} aria-pressed={active}>
      {body}
    </button>
  ) : (
    <div className="stat">{body}</div>
  );
}
