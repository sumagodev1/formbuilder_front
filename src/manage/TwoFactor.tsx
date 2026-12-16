import QRCode from 'qrcode';
import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { Badge, CopyButton, ErrorBox, Field, Notice, PasswordInput, Spinner, fmtDate, useAsync, useToast } from '../components/ui';
import { sapi } from './common';
import type { MfaStep, SessionReply } from './session';

/*
 * Two-factor authentication of staff accounts with Google Authenticator or any TOTP app: the code step of the sign-in,
 * the setup (QR code, then a code to confirm it, then the recovery codes, shown once), and the card of the profile page.
 */

interface SetupInfo {
  secret: string;
  otpauthUrl: string;
  issuer: string;
  account: string;
}

/* "123 456", pasted with spaces or typed: the digits; a recovery code keeps its letters. */
const cleanCode = (v: string) => v.replace(/\s+/g, '').slice(0, 20);
const codeProblem = (code: string, recovery: boolean) =>
  recovery ? (code.replace(/[\s-]/g, '').length !== 10 ? 'Enter one of your recovery codes, like ABCDE-FGHJK' : null) : !/^\d{6}$/.test(code) ? 'Enter the 6-digit code' : null;

function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const run = async (e: FormEvent | null, fn: () => Promise<void>) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run, fields: error instanceof ApiError ? error.fields() : ({} as Record<string, string>) };
}

/* The QR code of a new secret, the secret as text for typing it in, and the code that confirms it. */
function SetupBody({ info, code, setCode, codeError }: { info: SetupInfo; code: string; setCode: (v: string) => void; codeError?: string | null }) {
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    void QRCode.toDataURL(info.otpauthUrl, { margin: 1, width: 200 }).then(setQr).catch(() => setQr(null));
  }, [info.otpauthUrl]);
  const grouped = info.secret.replace(/(.{4})/g, '$1 ').trim();
  return (
    <div className="stack">
      <ol className="small steps-list">
        <li>Open <strong>Google Authenticator</strong> (or another authenticator app) on your phone.</li>
        <li>Tap <strong>+</strong>, then <strong>Scan a QR code</strong>, and scan this code.</li>
        <li>Enter the 6-digit code the app shows for <strong>{info.issuer}</strong>.</li>
      </ol>
      <div className="qr-box">
        {qr ? <img src={qr} alt={`QR code to add ${info.account} to an authenticator app`} /> : <Spinner label="Drawing the QR code" />}
        <details className="small">
          <summary>Can't scan it? Enter this key instead</summary>
          <div className="secret-text mt">{grouped}</div>
          <div className="row" style={{ justifyContent: 'center' }}><CopyButton text={info.secret} label="Copy key" /></div>
          <p className="small muted">Account: {info.account} · Time-based · 6 digits</p>
        </details>
      </div>
      <Field label="Code from the app" required error={codeError}>
        <input className="inp otp-input" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(e) => setCode(cleanCode(e.target.value))} placeholder="123456" />
      </Field>
    </div>
  );
}

/* The recovery codes, once: to copy, download or print, and a box to tick before going on. */
export function RecoveryCodes({ codes, account, onDone, doneLabel = 'Continue' }: { codes: string[]; account: string; onDone: () => void; doneLabel?: string }) {
  const [saved, setSaved] = useState(false);
  const text = `Recovery codes for ${account}\nEach code works once. Keep them somewhere safe.\n\n${codes.join('\n')}\n`;
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'recovery-codes.txt';
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="stack">
      <Notice tone="warn">Save these recovery codes now: they are shown only once. Each one lets you sign in once if you lose your phone.</Notice>
      <div className="recovery-codes" aria-label="Recovery codes">{codes.map((c) => <span key={c}>{c}</span>)}</div>
      <div className="row">
        <CopyButton text={codes.join('\n')} label="Copy codes" />
        <button type="button" className="btn sm" onClick={download}>Download</button>
      </div>
      <label className="check"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} /> <span>I saved my recovery codes</span></label>
      <button type="button" className="btn primary block" disabled={!saved} onClick={onDone}>{doneLabel}</button>
    </div>
  );
}

/*
 * The sign-in after the password: the code of the app (or a recovery code), or — when the platform requires two-factor
 * authentication and the account has none — setting it up. `onSignedIn` gets the new session.
 */
export function MfaSignInStep({ step, email, onSignedIn, onRestart }: { step: MfaStep; email: string; onSignedIn: (reply: SessionReply) => Promise<void>; onRestart: () => void }) {
  const f = useSubmit();
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState(false);
  const [info, setInfo] = useState<SetupInfo | null>(null);
  const [done, setDone] = useState<(SessionReply & { recoveryCodes: string[] }) | null>(null);
  const expired = f.error instanceof ApiError && f.error.status === 401;
  useEffect(() => {
    if (step.mfa !== 'setup') return;
    void f.run(null, async () => setInfo((await api<SetupInfo>('/manage/auth/mfa/setup/start', { method: 'POST', body: { ticket: step.ticket } })).data));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step.ticket]);
  if (done) return <RecoveryCodes codes={done.recoveryCodes} account={email} onDone={() => void onSignedIn(done)} />;
  const problem = f.fields.code ?? null;
  const restart = expired ? <button type="button" className="btn block" onClick={onRestart}>Sign in again</button> : null;
  if (step.mfa === 'setup')
    return (
      <form
        className="stack"
        onSubmit={(e) =>
          f.run(e, async () => {
            const p = codeProblem(code, false);
            if (p) throw new ApiError(p, 422, 'VALIDATION_ERROR', [{ field: 'body.code', message: p }]);
            setDone((await api<SessionReply & { recoveryCodes: string[] }>('/manage/auth/mfa/setup/finish', { method: 'POST', body: { ticket: step.ticket, code } })).data);
          })
        }
      >
        <Notice tone="info">Your platform requires two-factor authentication for Project Administrators. Set it up once to continue; from then on you enter a code from your phone after the password.</Notice>
        {info ? <SetupBody info={info} code={code} setCode={setCode} codeError={problem} /> : f.error ? null : <Spinner />}
        <ErrorBox error={problem ? null : f.error} />
        {restart}
        {info && !expired ? <button className="btn primary block" disabled={f.busy}>{f.busy ? 'Checking…' : 'Turn on and sign in'}</button> : null}
        <button type="button" className="link small" onClick={onRestart}>Use another account</button>
      </form>
    );
  return (
    <form
      className="stack"
      onSubmit={(e) =>
        f.run(e, async () => {
          const p = codeProblem(code, recovery);
          if (p) throw new ApiError(p, 422, 'VALIDATION_ERROR', [{ field: 'body.code', message: p }]);
          await onSignedIn((await api<SessionReply>('/manage/auth/mfa/verify', { method: 'POST', body: { ticket: step.ticket, code } })).data);
        })
      }
    >
      <p className="muted small">{recovery ? 'Enter one of the recovery codes you saved when you turned two-factor authentication on. Each one works once.' : 'Open your authenticator app and enter the 6-digit code for this account.'}</p>
      <Field label={recovery ? 'Recovery code' : 'Authentication code'} required error={problem}>
        {recovery ? (
          <input className="inp otp-input" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={12} value={code} onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 12))} placeholder="ABCDE-FGHJK" autoFocus />
        ) : (
          <input className="inp otp-input" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(e) => setCode(cleanCode(e.target.value))} placeholder="123456" autoFocus />
        )}
      </Field>
      <ErrorBox error={problem ? null : f.error} />
      {restart}
      {!expired ? <button className="btn primary block" disabled={f.busy}>{f.busy ? 'Checking…' : 'Verify and sign in'}</button> : null}
      <div className="row between small">
        <button type="button" className="link" onClick={() => { setRecovery(!recovery); setCode(''); f.setError(null); }}>{recovery ? 'Use the authenticator app' : 'Use a recovery code'}</button>
        <button type="button" className="link" onClick={onRestart}>Use another account</button>
      </div>
    </form>
  );
}

/* --------------------------------------------------------------------------------------------- the profile card */

interface MfaState {
  enabled: boolean;
  enabledAt: string | null;
  recoveryCodesLeft: number;
  required: boolean;
}

export function TwoFactorCard({ email }: { email: string }) {
  const toast = useToast();
  const state = useAsync(async () => (await sapi<MfaState>('/manage/auth/mfa')).data, []);
  const [mode, setMode] = useState<'idle' | 'setup' | 'disable' | 'codes'>('idle');
  const [info, setInfo] = useState<SetupInfo | null>(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const f = useSubmit();
  const reset = () => {
    setMode('idle');
    setInfo(null);
    setCode('');
    setPassword('');
    f.setError(null);
  };
  if (!state.data) return <div className="card">{state.error ? <ErrorBox error={state.error} /> : <Spinner />}</div>;
  const s = state.data;
  return (
    <div className="card stack" style={{ maxWidth: 520 }}>
      <div className="card-head">
        <h2>Two-factor authentication</h2>
        {s.enabled ? <Badge tone="green">Enabled</Badge> : <Badge>Disabled</Badge>}
      </div>
      {codes ? (
        <RecoveryCodes codes={codes} account={email} doneLabel="Done" onDone={() => { setCodes(null); reset(); state.reload(); }} />
      ) : mode === 'setup' && info ? (
        <form
          className="stack"
          onSubmit={(e) =>
            f.run(e, async () => {
              const p = codeProblem(code, false);
              if (p) throw new ApiError(p, 422, 'VALIDATION_ERROR', [{ field: 'body.code', message: p }]);
              const r = await sapi<{ recoveryCodes: string[] }>('/manage/auth/mfa/enable', { method: 'POST', body: { code } });
              toast(r.message);
              setCodes(r.data.recoveryCodes);
            })
          }
        >
          <SetupBody info={info} code={code} setCode={setCode} codeError={f.fields.code} />
          <ErrorBox error={f.fields.code ? null : f.error} />
          <div className="row end">
            <button type="button" className="btn" onClick={reset}>Cancel</button>
            <button className="btn primary" disabled={f.busy}>{f.busy ? 'Checking…' : 'Turn on'}</button>
          </div>
        </form>
      ) : mode === 'disable' || mode === 'codes' ? (
        <form
          className="stack"
          onSubmit={(e) =>
            f.run(e, async () => {
              if (mode === 'disable') {
                const r = await sapi('/manage/auth/mfa/disable', { method: 'POST', body: { password, code } });
                toast(r.message);
                reset();
                state.reload();
              } else {
                const r = await sapi<{ recoveryCodes: string[] }>('/manage/auth/mfa/recovery-codes', { method: 'POST', body: { password } });
                toast(r.message);
                setCodes(r.data.recoveryCodes);
              }
            })
          }
        >
          <p className="small muted">{mode === 'disable' ? 'Confirm with your password and a code from the app (or a recovery code).' : 'Your current recovery codes stop working and 10 new ones are shown once.'}</p>
          <Field label="Password" required error={f.fields.password}><PasswordInput value={password} onChange={setPassword} autoComplete="current-password" /></Field>
          {mode === 'disable' ? (
            <Field label="Code from the app or a recovery code" required error={f.fields.code}>
              <input className="inp" autoComplete="one-time-code" value={code} onChange={(e) => setCode(cleanCode(e.target.value))} />
            </Field>
          ) : null}
          <ErrorBox error={f.fields.password || f.fields.code ? null : f.error} />
          <div className="row end">
            <button type="button" className="btn" onClick={reset}>Cancel</button>
            <button className={`btn ${mode === 'disable' ? 'danger solid' : 'primary'}`} disabled={f.busy}>{f.busy ? 'Working…' : mode === 'disable' ? 'Turn off' : 'Create new codes'}</button>
          </div>
        </form>
      ) : s.enabled ? (
        <>
          <p className="small">On since {fmtDate(s.enabledAt)}. After your password, you enter a code from your authenticator app.</p>
          <p className="small muted">{s.recoveryCodesLeft} recovery code{s.recoveryCodesLeft === 1 ? '' : 's'} left.{s.recoveryCodesLeft <= 3 ? ' Create new ones soon.' : ''}</p>
          {s.required ? <Notice tone="info">The platform requires it for Project Administrators: it cannot be turned off.</Notice> : null}
          <div className="row">
            <button type="button" className="btn sm" onClick={() => setMode('codes')}>New recovery codes</button>
            {!s.required ? <button type="button" className="btn sm danger" onClick={() => setMode('disable')}>Turn off</button> : null}
          </div>
        </>
      ) : (
        <>
          <p className="small">Protect your account with a code from your phone after the password: Google Authenticator, Microsoft Authenticator, Authy or any authenticator app.</p>
          {s.required ? <Notice tone="warn">The platform requires it for Project Administrators: you will be asked to set it up at your next sign-in.</Notice> : null}
          <ErrorBox error={f.error} />
          <div>
            <button
              type="button"
              className="btn primary"
              disabled={f.busy}
              onClick={() =>
                void f.run(null, async () => {
                  setInfo((await sapi<SetupInfo>('/manage/auth/mfa/setup', { method: 'POST' })).data);
                  setMode('setup');
                })
              }
            >
              {f.busy ? 'Starting…' : 'Set up two-factor authentication'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
