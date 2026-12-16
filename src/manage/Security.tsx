import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Badge, Empty, ErrorBox, PageHead, Pager, Spinner, fmtDate, useAsync, useConfirm, useToast } from '../components/ui';
import { ChangePasswordPage } from './AuthPages';
import { sapi } from './common';
import { useStaff } from './session';
import { TwoFactorCard } from './TwoFactor';

/*
 * The member's own security (profile: password and two-factor authentication), and the project's Security page: who is
 * signed in to this project now, and its sign-in history. Every action is checked by the server.
 */

export function ProfilePage() {
  const s = useStaff();
  return (
    <>
      <PageHead title="Profile" sub={s.user ? `${s.user.name} · ${s.user.email}` : undefined} />
      <div className="grid2" style={{ alignItems: 'start' }}>
        <ChangePasswordPage inWorkspace />
        <TwoFactorCard email={s.user?.email ?? ''} />
      </div>
    </>
  );
}

interface Device {
  browser: string;
  os: string;
  type: string;
}
interface ProjectSession {
  id: string;
  user_id: string;
  name: string;
  email: string;
  created_at: string;
  last_seen_at: string;
  ip: string | null;
  auth_method: string | null;
  device: Device;
  current: boolean;
}
interface SignIn {
  id: string;
  action: string;
  actor_label: string | null;
  ip: string | null;
  created_at: string;
  device: Device;
  details: Record<string, unknown> | null;
}

const METHOD: Record<string, string> = { PASSWORD: 'Password', TOTP: 'Password + authenticator', RECOVERY_CODE: 'Password + recovery code' };
const SIGN_IN_ACTION: Record<string, [string, 'green' | 'blue' | undefined]> = {
  'staff.login': ['Signed in', 'green'],
  'staff.logout': ['Signed out', undefined],
  'staff.project_selected': ['Opened the project', 'blue'],
  'staff.project_switched': ['Switched to the project', 'blue'],
};
const deviceText = (d: Device) => (d.browser === 'Unknown' ? 'Unknown device' : `${d.browser} on ${d.os}`);
const personOf = (label: string | null) => {
  const m = /^(.*?)\s*<([^>]+)>/.exec(label ?? '');
  return m ? { name: m[1] || m[2]!, email: m[2]! } : { name: label ?? 'Unknown', email: '' };
};

export function SecurityPage() {
  const s = useStaff();
  const toast = useToast();
  const [ask, dialog] = useConfirm();
  const canSessions = s.can('users.sessions');
  const canHistory = s.can('audit.sign_ins');
  const [params] = useSearchParams();
  const [tab, setTab] = useState<'sessions' | 'history'>(canSessions && params.get('tab') !== 'history' ? 'sessions' : 'history');
  const [page, setPage] = useState(1);
  const sessions = useAsync(async () => (canSessions && tab === 'sessions' ? (await sapi<ProjectSession[]>('/manage/sessions')).data : null), [tab, canSessions]);
  const history = useAsync(async () => (canHistory && tab === 'history' ? await sapi<SignIn[]>('/manage/sign-ins', { query: { page, limit: 50 } }) : null), [tab, page, canHistory]);
  return (
    <>
      <PageHead title="Sessions & sign-ins" sub="Who is signed in to this project now, and when people signed in. Ending a session signs that browser out at its next request." />
      {canSessions && canHistory ? (
        <div className="tabs" role="tablist" aria-label="Security">
          <button type="button" role="tab" aria-selected={tab === 'sessions'} className={tab === 'sessions' ? 'active' : ''} onClick={() => setTab('sessions')}>Open sessions</button>
          <button type="button" role="tab" aria-selected={tab === 'history'} className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}>Sign-in history</button>
        </div>
      ) : null}
      {tab === 'sessions' ? (
        <>
          <ErrorBox error={sessions.error} />
          {!sessions.data ? (sessions.error ? null : <Spinner />) : !sessions.data.length ? <div className="card"><Empty title="Nobody is signed in to this project" /></div> : (
            <div className="card flush table-wrap">
              <table className="table">
                <thead><tr><th>Member</th><th>Device</th><th>Signed in</th><th>Last activity</th><th>Method</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {sessions.data.map((x) => (
                    <tr key={x.id}>
                      <td><strong>{x.name}</strong>{x.current ? <> <Badge tone="blue">This session</Badge></> : null}<div className="small muted">{x.email}</div></td>
                      <td>{deviceText(x.device)}<div className="small muted">{[x.device.type !== 'Unknown' ? x.device.type : null, x.ip].filter(Boolean).join(' · ') || '—'}</div></td>
                      <td className="small">{fmtDate(x.created_at)}</td>
                      <td className="small">{fmtDate(x.last_seen_at)}</td>
                      <td className="small">{METHOD[x.auth_method ?? ''] ?? '—'}</td>
                      <td className="right">
                        {!x.current ? (
                          <button
                            type="button"
                            className="btn sm danger"
                            onClick={() =>
                              ask({
                                title: 'End session',
                                body: `${x.name} is signed out of this project on ${deviceText(x.device)}. Their other sessions go on.`,
                                confirmLabel: 'End session',
                                danger: true,
                                run: async () => {
                                  toast((await sapi(`/manage/sessions/${x.id}/revoke`, { method: 'POST' })).message);
                                  sessions.reload();
                                },
                              })
                            }
                          >
                            End
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        <>
          <ErrorBox error={history.error} />
          {!history.data ? (history.error ? null : <Spinner />) : !history.data.data.length ? <div className="card"><Empty title="No sign-ins yet" /></div> : (
            <div className="card flush">
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Date &amp; time</th><th>Member</th><th>Action</th><th>Device</th><th>IP address</th></tr></thead>
                  <tbody>
                    {history.data.data.map((x) => {
                      const who = personOf(x.actor_label);
                      const [label, tone] = SIGN_IN_ACTION[x.action] ?? [x.action, undefined];
                      const method = x.details?.method;
                      return (
                        <tr key={x.id}>
                          <td className="small nowrap">{fmtDate(x.created_at)}</td>
                          <td><strong>{who.name}</strong><div className="small muted">{who.email}</div></td>
                          <td><Badge tone={tone}>{label}</Badge>{method === 'TOTP' ? <div className="small muted">With the authenticator app</div> : method === 'RECOVERY_CODE' ? <div className="small muted">With a recovery code</div> : null}</td>
                          <td className="small">{deviceText(x.device)}</td>
                          <td className="small mono">{x.ip ?? '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {history.data.meta ? <Pager meta={history.data.meta} onPage={setPage} /> : null}
            </div>
          )}
        </>
      )}
      {dialog}
    </>
  );
}
