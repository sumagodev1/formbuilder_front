import { useEffect, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { usePlatformInfo } from '../platform';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api, ApiError, keys } from '../api';
import { ErrorBox, Field, Notice, PasswordInput, SignOutButton, Spinner } from '../components/ui';
import { Icon } from '../landing/icons';
import { AuthShowcase } from './AuthShowcase';
import { useStaff, type MfaStep, type SignedIn } from './session';
import { MfaSignInStep } from './TwoFactor';
import './auth.css';

/* The common sign-in of every project administrator and staff member, and the account pages around it. */

export function AuthFrame({ title, sub, children, footer }: { title: string; sub?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const info = usePlatformInfo();
  return (
    <div className="sx">
      <AuthShowcase name={info.name} />
      <main className="sx-main">
        <div className="sx-card">
          <h1>{title}</h1>
          {sub ? <p className="sx-sub">{sub}</p> : null}
          <div className="sx-body">{children}</div>
          {info.loginNote ? <p className="sx-note">{info.loginNote}</p> : null}
        </div>
        {footer ? <p className="sx-foot">{footer}</p> : null}
        {info.supportEmail || info.supportPhone ? (
          <p className="sx-help">
            <Icon name="chat" size={14} />
            <span>
              Need help? {info.supportEmail ? <a href={`mailto:${info.supportEmail}`}>{info.supportEmail}</a> : null}
              {info.supportEmail && info.supportPhone ? ' · ' : ''}
              {info.supportPhone ? <a href={`tel:${info.supportPhone.replace(/[^\d+]/g, '')}`}>{info.supportPhone}</a> : null}
            </span>
          </p>
        ) : null}
        <p className="sx-copy">
          © {new Date().getFullYear()} {info.name}
        </p>
      </main>
    </div>
  );
}

function useForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  /* Failed attempts so far: a new message (and its shake) for each one. */
  const [failures, setFailures] = useState(0);
  const run = async (e: FormEvent, fn: () => Promise<void>) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err);
      setFailures((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };
  const fields = error instanceof ApiError ? error.fields() : {};
  return { busy, error, run, fields, failures };
}

export function LoginPage() {
  const s = useStaff();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  /* The password was right: the two-factor step comes next. */
  const [step, setStep] = useState<MfaStep | null>(null);
  const [caps, setCaps] = useState(false);
  const f = useForm();
  const capsLock = (e: KeyboardEvent<HTMLFormElement>) => {
    if ((e.target as HTMLElement).closest?.('.pw')) setCaps(e.getModifierState('CapsLock'));
  };
  const go = (r: SignedIn) => {
    const from = (location.state as { from?: string } | null)?.from;
    if (r.mustChangePassword) navigate('/manage/change-password');
    else if (!r.activeProjectId) navigate('/manage/select-project');
    else navigate(from && from.startsWith('/manage') ? from : '/manage');
  };
  if (s.loading) return <Spinner />;
  if (s.user && s.context && !s.user.mustChangePassword) return <Navigate to="/manage" replace />;
  if (step)
    return (
      <AuthFrame
        title={step.mfa === 'verify' ? 'Two-factor authentication' : 'Set up two-factor authentication'}
        sub={email}
      >
        <MfaSignInStep
          step={step}
          email={email}
          onSignedIn={async (reply) => go(await s.adopt(reply))}
          onRestart={() => {
            setStep(null);
            setPassword('');
          }}
        />
      </AuthFrame>
    );
  return (
    <AuthFrame title="Welcome back" sub="Sign in to your workspace. One account for every project you work on." footer="Accounts are created by invitation from your project administrator.">
      <form
        className="stack sx-signin"
        aria-busy={f.busy}
        onKeyDown={capsLock}
        onKeyUp={capsLock}
        onSubmit={(e) =>
          f.run(e, async () => {
            const r = await s.login(email, password);
            if ('mfa' in r) setStep(r);
            else go(r);
          })
        }
      >
        <Field label="Email" required error={f.fields.email}>
          <input className="inp" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@organisation.org" autoFocus />
        </Field>
        <Field label="Password" required error={f.fields.password}>
          <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" />
        </Field>
        <div className="sx-row">
          {caps ? (
            <span className="sx-caps" role="status">
              <Icon name="arrowUp" size={13} /> Caps Lock is on
            </span>
          ) : (
            <span />
          )}
          <Link className="sx-link" to="/manage/forgot-password">
            Forgot password?
          </Link>
        </div>
        {f.error ? (
          <div className="sx-shake" key={f.failures}>
            <ErrorBox error={f.error} />
          </div>
        ) : null}
        <button className="btn primary block sx-submit" disabled={f.busy}>
          {f.busy ? (
            <>
              <span className="sx-spin" aria-hidden="true" />
              Signing in…
            </>
          ) : (
            <>
              Sign in
              <Icon name="arrowRight" size={18} />
            </>
          )}
        </button>
      </form>
    </AuthFrame>
  );
}

export function SelectProjectPage() {
  const s = useStaff();
  const navigate = useNavigate();
  const [error, setError] = useState<unknown>(null);
  if (s.loading) return <Spinner />;
  if (!s.user) return <Navigate to="/manage/login" replace />;
  if (s.user.mustChangePassword) return <Navigate to="/manage/change-password" replace />;
  return (
    <AuthFrame title="Choose a project" sub={`Signed in as ${s.user.email}`} footer={<SignOutButton className="link" onSignOut={async () => { await s.logout(); navigate('/manage/login'); }}>You will need to sign in again to choose a project.</SignOutButton>}>
      {s.projects.length === 0 ? <Notice tone="warn">You have no access to an active project. Contact your administrator.</Notice> : null}
      <div className="stack">
        {s.projects.map((p) => (
          <button
            key={p.id}
            className="btn block"
            style={{ justifyContent: 'space-between', padding: '12px 14px' }}
            onClick={async () => {
              setError(null);
              try {
                await s.selectProject(p.id);
                navigate('/manage');
              } catch (e) {
                setError(e);
              }
            }}
          >
            <span style={{ textAlign: 'left' }}>
              {p.name}
              <br />
              <span className="small muted">{p.roles.join(', ') || 'No role'}</span>
            </span>
            <span className="badge">{p.code}</span>
          </button>
        ))}
        <ErrorBox error={error} />
      </div>
    </AuthFrame>
  );
}

export function ChangePasswordPage({ inWorkspace }: { inWorkspace?: boolean }) {
  const s = useStaff();
  const navigate = useNavigate();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [done, setDone] = useState(false);
  const f = useForm();
  if (s.loading) return <Spinner />;
  if (!s.user) return <Navigate to="/manage/login" replace />;
  const form = (
    <form
      className="stack"
      onSubmit={(e) =>
        f.run(e, async () => {
          if (next !== again) throw new ApiError('The new passwords do not match', 422, 'VALIDATION_ERROR', [{ field: 'body.again', message: 'Does not match' }]);
          await api('/manage/auth/password', { method: 'POST', auth: keys.staff, body: { currentPassword: current, newPassword: next } });
          setDone(true);
          await s.refresh();
          if (!inWorkspace) navigate(s.projects.length === 1 ? '/manage' : '/manage/select-project');
        })
      }
    >
      <Field label="Current password" required error={f.fields.currentPassword}>
        <PasswordInput value={current} onChange={setCurrent} autoComplete="current-password" />
      </Field>
      <Field label="New password" required error={f.fields.newPassword} hint="At least 10 characters, with a letter and a digit">
        <PasswordInput value={next} onChange={setNext} autoComplete="new-password" />
      </Field>
      <Field label="New password again" required error={f.fields.again}>
        <PasswordInput value={again} onChange={setAgain} autoComplete="new-password" />
      </Field>
      <ErrorBox error={f.error} />
      {done ? <Notice tone="ok">Password changed. Your other sessions were signed out.</Notice> : null}
      <button className="btn primary" disabled={f.busy}>Change password</button>
    </form>
  );
  if (inWorkspace)
    return (
      <div className="card" style={{ maxWidth: 480 }}>
        <h2 className="mb">Change password</h2>
        {form}
      </div>
    );
  return (
    <AuthFrame title="Choose a new password" sub={s.user.mustChangePassword ? 'Your account was created with a temporary password. Choose your own to continue.' : undefined}>
      {form}
    </AuthFrame>
  );
}

const hashToken = () => /token=([A-Za-z0-9_-]{20,})/.exec(window.location.hash)?.[1] ?? '';

/* The server's answer for an invitation link that was used to accept it already (refresh, Back, the e-mail opened again). */
const isAccepted = (e: unknown) => e instanceof ApiError && e.code === 'INVITATION_ACCEPTED';

export function AcceptInvitePage() {
  const [token] = useState(hashToken);
  const [who, setWho] = useState<{ name: string; email: string; projects: string[] } | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  /* just = accepted on this page now; before = the link had been accepted already. */
  const [done, setDone] = useState<null | 'just' | 'before'>(null);
  const f = useForm();
  useEffect(() => {
    if (!token) return setLoadError(new Error('This invitation link is incomplete.'));
    let live = true;
    api<{ name: string; email: string; projects: string[] }>('/manage/auth/invitation', { method: 'POST', body: { token } }).then(
      (r) => {
        if (!live) return;
        setWho(r.data);
        setName(r.data.name);
      },
      (e) => {
        if (!live) return;
        if (isAccepted(e)) setDone('before');
        else setLoadError(e);
      },
    );
    return () => {
      live = false;
    };
  }, [token]);
  if (done)
    return (
      <AuthFrame title="Invitation accepted">
        <Notice tone="ok">
          {done === 'just'
            ? `Invitation accepted. Your account${who?.projects.length ? ` for ${who.projects.join(', ')}` : ''} is ready: sign in with ${who?.email ?? 'your e-mail'} and the password you chose.`
            : 'This invitation has already been accepted. Sign in with your e-mail and the password you chose.'}
        </Notice>
        <Link className="btn primary block mt" to="/manage/login">Sign in</Link>
      </AuthFrame>
    );
  return (
    <AuthFrame title="Accept invitation" sub={who ? `${who.email} · ${who.projects.join(', ')}` : undefined}>
      {loadError ? <ErrorBox error={loadError} /> : !who ? <Spinner /> : (
        <form
          className="stack"
          onSubmit={(e) =>
            f.run(e, async () => {
              try {
                await api('/manage/auth/accept-invitation', { method: 'POST', body: { token, name, password } });
                setDone('just');
              } catch (err) {
                /* Sent twice (double click): the first one accepted it; nothing was changed by the second. */
                if (isAccepted(err)) setDone('before');
                else throw err;
              }
            })
          }
        >
          <Field label="Your name" required error={f.fields.name}>
            <input className="inp" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </Field>
          <Field label="Choose a password" required error={f.fields.password} hint="At least 10 characters, with a letter and a digit">
            <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" />
          </Field>
          <ErrorBox error={f.error} />
          <button className="btn primary" disabled={f.busy}>Create my account</button>
        </form>
      )}
    </AuthFrame>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const f = useForm();
  return (
    <AuthFrame title="Reset your password" footer={<Link to="/manage/login">Back to sign in</Link>}>
      {sent ? (
        <Notice tone="ok">If an account exists for {email}, we have sent a link to reset the password. It is valid for 30 minutes.</Notice>
      ) : (
        <form className="stack" onSubmit={(e) => f.run(e, async () => { await api('/manage/auth/forgot-password', { method: 'POST', body: { email } }); setSent(true); })}>
          <Field label="Email" required error={f.fields.email}>
            <input className="inp" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" />
          </Field>
          <ErrorBox error={f.error} />
          <button className="btn primary" disabled={f.busy}>Send reset link</button>
        </form>
      )}
    </AuthFrame>
  );
}

export function ResetPasswordPage() {
  const [token] = useState(hashToken);
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const f = useForm();
  return (
    <AuthFrame title="Choose a new password">
      {done ? (
        <>
          <Notice tone="ok">Password changed. You can sign in now.</Notice>
          <Link className="btn primary block mt" to="/manage/login">Sign in</Link>
        </>
      ) : (
        <form className="stack" onSubmit={(e) => f.run(e, async () => { await api('/manage/auth/reset-password', { method: 'POST', body: { token, password } }); setDone(true); })}>
          <Field label="New password" required error={f.fields.password} hint="At least 10 characters, with a letter and a digit">
            <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" />
          </Field>
          <ErrorBox error={f.error} />
          <button className="btn primary" disabled={f.busy || !token}>Change password</button>
        </form>
      )}
    </AuthFrame>
  );
}
