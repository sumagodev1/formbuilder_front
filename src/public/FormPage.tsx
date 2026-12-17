import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useParams } from 'react-router-dom';
import { api, ApiError, assetUrl, keys, openLink, saved } from '../api';
import { Markdown } from '../components/Markdown';
import { DialogHost, ErrorBox, Field, Notice, PasswordInput, SignOutButton, Spinner, fmtDate, useConfirm } from '../components/ui';
import { applicability, checkAnswers, progressOf, type AnswerValue, type Answers, type FormSchema, type MasterData } from '../engine';
import { FormRenderer, type Doc } from '../forms/FormRenderer';
import { canReach, plannedSteps, resumeAt, REVIEW_MARK, stepAnswered, stepProblems, stepState, Stepper, wizardSteps } from '../forms/wizard';
import { Icon } from '../website/Icon';
import { heroImage, lookClass, lookOf, lookStyle, type Branding } from './look';
import { Description } from '../components/Description';

/*
 * The candidate's page of a published form: /{projectSlug} (the project's default form) or /{projectSlug}/{formSlug}.
 * The server resolves the path; an old path is replaced by the canonical one. Candidates never see internal settings,
 * unpublished forms or anybody else's answers.
 */
interface PublicForm {
  /* website: the project shows a public website at /{slug} (linked from the form). */
  project: { name: string; slug: string; contact: { email?: string; phone?: string; address?: string; website?: string } | null; website?: boolean };
  form: {
    slug: string;
    name: string;
    description: string | null;
    authMode: 'ANONYMOUS' | 'ACCOUNT' | 'OTP_EMAIL' | 'OTP_MOBILE';
    timezone: string;
    opensLocal: string | null;
    closesLocal: string | null;
    allowMultiple: boolean;
    messages: { instructions?: string; terms?: string; privacy?: string; success?: string };
  };
  branding: Branding;
  availability: { state: 'COMING_SOON' | 'OPEN' | 'PAUSED' | 'CLOSED'; message: string | null };
  redirectTo: string | null;
  schema?: FormSchema;
  masters?: MasterData;
}
interface AppView {
  application: {
    id: string;
    status: 'DRAFT' | 'SUBMITTED';
    number: string | null;
    answers: Answers;
    progressPercent: number;
    currentPageId: string | null;
    revision: number;
    submittedAt: string | null;
    versionNo: number;
    writable: boolean;
  };
  schema: FormSchema;
  masters: MasterData;
  documents: Doc[];
  resumeToken?: string | null;
}

/* "2026-12-30T17:00" (wall time in the form's zone) → "30 Dec 2026, 5:00 pm". */
function fmtWall(local: string | null | undefined): string | null {
  if (!local) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local);
  if (!m) return local;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5])));
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(d);
}

/* The side panel of the "split" layout: the application draws its steps there. */
const SideSlot = createContext<HTMLElement | null>(null);

/* Today in the form's time zone (date rules: age, not in the future). */
const todayIn = (tz: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

export default function FormPage() {
  const { projectSlug = '', formSlug } = useParams();
  const navigate = useNavigate();
  const [page, setPage] = useState<PublicForm | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await api<PublicForm>(`/public/p/${encodeURIComponent(projectSlug)}${formSlug ? `/${encodeURIComponent(formSlug)}` : ''}`);
      if (r.data.redirectTo) {
        navigate(r.data.redirectTo + window.location.hash, { replace: true });
        return;
      }
      setPage(r.data);
    } catch (e) {
      setError(e);
    }
  }, [projectSlug, formSlug, navigate]);
  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!page) return;
    document.title = page.branding.title || `${page.form.name} – ${page.project.name}`;
    const fav = assetUrl(page.branding.faviconAssetId);
    if (fav) {
      let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.href = fav;
    }
  }, [page]);

  if (error)
    return (
      <div className="auth-page">
        <div className="auth-card card center">
          <h1>{error instanceof ApiError && error.status === 404 ? 'Form not found' : 'Something went wrong'}</h1>
          <p className="muted mt">{error instanceof ApiError && error.status === 404 ? 'This address does not lead to an open form. Check the link you were given.' : String((error as Error).message)}</p>
        </div>
      </div>
    );
  if (!page) return <Spinner />;
  return <Shell page={page}>{<Flow page={page} reload={load} />}</Shell>;
}

function Shell({ page, children }: { page: PublicForm; children: ReactNode }) {
  const b = page.branding;
  const look = lookOf(b);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  /* Dialogs are drawn here, inside the branded wrapper, so they use the project's colours, buttons and font. */
  const [dialogs, setDialogs] = useState<HTMLElement | null>(null);
  const logo = assetUrl(b.logoAssetId);
  const contact = page.project.contact;
  const open = page.availability.state === 'OPEN';
  const closes = fmtWall(page.form.closesLocal);
  const opens = fmtWall(page.form.opensLocal);
  const steps = page.schema ? plannedSteps(page.schema) : 0;
  const hasContact = !!(contact && (contact.email || contact.phone || contact.address));
  return (
    <div className={lookClass(look)} style={lookStyle(b, look)}>
      <header className="pub-hero" style={heroImage(b, look)}>
        <div className="pub-hero-bg" aria-hidden="true" />
        <div className="pub-hero-inner">
          <div className="pub-hero-top">
            {page.project.website ? <a href={`/${page.project.slug}`}>← {page.project.name}</a> : <span>{page.project.name}</span>}
          </div>
          <div className="pub-hero-main">
            {logo ? <img className="pub-logo" src={logo} alt={`${page.project.name} logo`} /> : null}
            <div>
              <h1>{b.headline || page.form.name}</h1>
              {b.subheadline ? <p className="pub-sub">{b.subheadline}</p> : null}
              {look.showHighlights ? (
                <ul className="pub-chips">
                  {open ? (
                    <li>
                      <Icon name="check" />
                      Open for applications
                    </li>
                  ) : null}
                  {open && closes ? (
                    <li>
                      <Icon name="calendar" />
                      Closes {closes}
                    </li>
                  ) : null}
                  {steps > 1 ? (
                    <li>
                      <Icon name="layers" />
                      {steps} steps
                    </li>
                  ) : null}
                  {look.estimatedMinutes ? (
                    <li>
                      <Icon name="clock" />
                      About {look.estimatedMinutes} min
                    </li>
                  ) : null}
                  {open ? (
                    <li>
                      <Icon name="shield" />
                      Saved as you type
                    </li>
                  ) : null}
                </ul>
              ) : null}
            </div>
          </div>
        </div>
      </header>
      <main className="pub-main">
        {look.layout === 'split' ? (
          <aside className="pub-side" aria-label="About this form">
            <div ref={setSlot} />
            {look.helpText || hasContact ? (
              <div className="pub-side-card">
                <h3>Need help?</h3>
                {look.helpText ? <Markdown text={look.helpText} /> : null}
                {contact?.email ? (
                  <div className="pub-side-line">
                    <Icon name="mail" />
                    <a href={`mailto:${contact.email}`}>{contact.email}</a>
                  </div>
                ) : null}
                {contact?.phone ? (
                  <div className="pub-side-line">
                    <Icon name="phone" />
                    <a href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`}>{contact.phone}</a>
                  </div>
                ) : null}
                {contact?.address ? (
                  <div className="pub-side-line">
                    <Icon name="pin" />
                    <span>{contact.address}</span>
                  </div>
                ) : null}
              </div>
            ) : null}
            {opens || closes ? (
              <div className="pub-side-card">
                <h3>Important dates</h3>
                {opens ? (
                  <div className="pub-side-line">
                    <Icon name="calendar" />
                    <span>Opens {opens}</span>
                  </div>
                ) : null}
                {closes ? (
                  <div className="pub-side-line">
                    <Icon name="clock" />
                    <span>Closes {closes}</span>
                  </div>
                ) : null}
                <div className="small muted mt">Times in {page.form.timezone}</div>
              </div>
            ) : null}
          </aside>
        ) : null}
        <SideSlot.Provider value={look.layout === 'split' ? slot : null}>
          <DialogHost.Provider value={dialogs}>
            <div className="pub-content">{children}</div>
          </DialogHost.Provider>
        </SideSlot.Provider>
      </main>
      <footer className="pub-footer">
        {b.footer ? <Markdown text={b.footer} /> : null}
        {contact && (contact.email || contact.phone) && look.layout !== 'split' ? (
          <p>
            Questions? {contact.email ? <a href={`mailto:${contact.email}`}>{contact.email}</a> : null}
            {contact.email && contact.phone ? ' · ' : ''}
            {contact.phone ? <a href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`}>{contact.phone}</a> : null}
          </p>
        ) : null}
        <p>
          © {new Date().getFullYear()} {page.project.name}
        </p>
      </footer>
      <div ref={setDialogs} />
    </div>
  );
}

/* ----------------------------------------------------------------------------------------------- the flow */

function Flow({ page, reload }: { page: PublicForm; reload: () => Promise<void> }) {
  const base = `/public/p/${page.project.slug}/${page.form.slug}`;
  const candidateKey = keys.candidate(page.project.slug);
  const resumeKey = keys.resume(page.project.slug, page.form.slug);
  const anonymous = page.form.authMode === 'ANONYMOUS';
  const [signedIn, setSignedIn] = useState(() => (anonymous ? true : !!saved.get(candidateKey)));
  const [view, setView] = useState<AppView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  /* A resume link carries its token in the URL fragment (never sent to a server): keep it, then remove it from the address. */
  useEffect(() => {
    const m = /resume=([A-Za-z0-9_-]{20,})/.exec(window.location.hash);
    if (m) {
      saved.set(resumeKey, m[1]!);
      history.replaceState(null, '', window.location.pathname);
    }
  }, [resumeKey]);

  const auth = anonymous ? undefined : candidateKey;
  const headers = useCallback((): Record<string, string> => {
    const t = anonymous ? saved.get(resumeKey) : null;
    return t ? { 'X-Resume-Token': t } : {};
  }, [anonymous, resumeKey]);

  const fetchApp = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (anonymous && !saved.get(resumeKey)) {
        setView(null);
        return;
      }
      const r = await api<AppView>(`${base}/application`, { auth, headers: headers() });
      setView(r.data);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        if (anonymous) saved.clear(resumeKey);
        setView(null);
      } else if (e instanceof ApiError && e.status === 401) setSignedIn(false);
      else setError(e);
    } finally {
      setLoading(false);
    }
  }, [anonymous, auth, base, headers, resumeKey]);

  useEffect(() => {
    if (signedIn) void fetchApp();
    else setLoading(false);
  }, [signedIn, fetchApp]);

  const start = async () => {
    setError(null);
    try {
      const r = await api<AppView>(`${base}/application`, { method: 'POST', auth });
      if (r.data.resumeToken) saved.set(resumeKey, r.data.resumeToken);
      setView(r.data);
    } catch (e) {
      setError(e);
      if (e instanceof ApiError && e.code === 'FORM_UNAVAILABLE') void reload();
    }
  };

  const signOut = async () => {
    await api(`${base}/auth/logout`, { method: 'POST', auth }).catch(() => undefined);
    saved.clear(candidateKey);
    setSignedIn(false);
    setView(null);
  };

  const look = lookOf(page.branding);
  const closes = fmtWall(page.form.closesLocal);
  const intro = (
    <>
      <h2 className="pub-intro-title">{page.form.name}</h2>
      {page.form.description || page.branding.description ? <Description text={page.form.description || page.branding.description} /> : null}
      {page.form.messages.instructions || page.branding.instructions ? (
        <div className="notice info mt">
          <Markdown text={page.form.messages.instructions || page.branding.instructions} />
        </div>
      ) : null}
    </>
  );
  const facts = (
    <ul className="pub-facts">
      {page.schema ? (
        <li>
          <span className="ico">
            <Icon name="layers" />
          </span>
          <span>
            <b>
              {plannedSteps(page.schema)} {plannedSteps(page.schema) === 1 ? 'step' : 'steps'}
            </b>
            then a final review
          </span>
        </li>
      ) : null}
      {look.estimatedMinutes ? (
        <li>
          <span className="ico">
            <Icon name="clock" />
          </span>
          <span>
            <b>About {look.estimatedMinutes} minutes</b>to complete
          </span>
        </li>
      ) : null}
      {closes ? (
        <li>
          <span className="ico">
            <Icon name="calendar" />
          </span>
          <span>
            <b>Closes {closes}</b>
            {page.form.timezone}
          </span>
        </li>
      ) : null}
      <li>
        <span className="ico">
          <Icon name="shield" />
        </span>
        <span>
          <b>{anonymous ? 'Saved in this browser' : 'Saved to your account'}</b>as you type
        </span>
      </li>
    </ul>
  );

  if (loading)
    return (
      <div className="card">
        <Spinner />
      </div>
    );

  /* Not open: the message, and a candidate's own draft when they may still see it. */
  if (page.availability.state !== 'OPEN' && !view) {
    const soon = page.availability.state === 'COMING_SOON';
    const paused = page.availability.state === 'PAUSED';
    return (
      <div className="card pub-state">
        <div className="pub-state-ico">
          <Icon name={soon ? 'calendar' : paused ? 'tool' : 'lock'} />
        </div>
        <h2 className="pub-intro-title">{soon ? 'Opening soon' : paused ? 'Temporarily unavailable' : 'Registration closed'}</h2>
        <p className="mt">{page.availability.message}</p>
        {soon && page.form.opensLocal ? (
          <p className="muted">
            Opens on {fmtWall(page.form.opensLocal)} ({page.form.timezone}).
          </p>
        ) : null}
        {!anonymous && !signedIn ? (
          <div className="mt" style={{ textAlign: 'left' }}>
            <p className="small muted">Already applied? Sign in to see your application.</p>
            <CandidateAuth page={page} base={base} onSignedIn={(t) => { saved.set(candidateKey, t); setSignedIn(true); }} signInOnly />
          </div>
        ) : null}
      </div>
    );
  }

  if (!signedIn)
    return (
      <div className="card">
        {intro}
        {facts}
        <div className="mt">
          <CandidateAuth page={page} base={base} onSignedIn={(t) => { saved.set(candidateKey, t); setSignedIn(true); }} />
        </div>
      </div>
    );

  if (!view)
    return (
      <div className="card">
        {intro}
        {facts}
        <ErrorBox error={error} />
        <div className="row mt">
          <button className="btn primary big" onClick={start}>
            Start application <Icon name="arrow" />
          </button>
          {!anonymous ? (
            <SignOutButton className="btn ghost" onSignOut={signOut}>
              You will need to sign in again to start or continue your application.
            </SignOutButton>
          ) : null}
        </div>
        {anonymous ? <p className="small muted mt">Your progress is saved in this browser as you type. You can ask for a link by e-mail to continue elsewhere.</p> : null}
      </div>
    );

  return <Application page={page} base={base} auth={auth} headers={headers} view={view} setView={setView} onSignOut={anonymous ? undefined : signOut} />;
}

/* ----------------------------------------------------------------------------------------- candidate auth */

function CandidateAuth({ page, base, onSignedIn, signInOnly }: { page: PublicForm; base: string; onSignedIn: (token: string) => void; signInOnly?: boolean }) {
  const mode = page.form.authMode;
  /* The project website's "Register" button opens /{project}/{form}#register. */
  const [step, setStep] = useState<'login' | 'register' | 'verify' | 'forgot' | 'reset'>(() => (mode === 'ACCOUNT' && window.location.hash === '#register' ? 'register' : 'login'));
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [info, setInfo] = useState('');
  const otp = mode === 'OTP_EMAIL' || mode === 'OTP_MOBILE';
  const target = mode === 'OTP_MOBILE' ? { mobile } : { email };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setInfo('');
    try {
      await fn();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  const fieldErr = error instanceof ApiError ? error.fields() : {};

  if (otp)
    return (
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void run(async () => {
        if (step !== 'verify') {
          await api(`${base}/auth/otp`, { method: 'POST', body: target });
          setStep('verify');
          setInfo(`We sent a 6-digit code to ${mode === 'OTP_MOBILE' ? mobile : email}.`);
        } else {
          const r = await api<{ token: string }>(`${base}/auth/verify`, { method: 'POST', body: { ...target, code } });
          onSignedIn(r.data.token);
        }
      }); }}>
        <h3>{signInOnly ? 'Sign in' : 'Verify to continue'}</h3>
        {mode === 'OTP_MOBILE' ? (
          <Field label="Mobile number" required error={fieldErr.mobile}>
            <input className="inp" inputMode="tel" autoComplete="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} disabled={step === 'verify'} />
          </Field>
        ) : (
          <Field label="Email address" required error={fieldErr.email}>
            <input className="inp" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={step === 'verify'} />
          </Field>
        )}
        {step === 'verify' ? (
          <Field label="Verification code" required error={fieldErr.code}>
            <input className="inp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          </Field>
        ) : null}
        {info ? <Notice tone="info">{info}</Notice> : null}
        <ErrorBox error={error} />
        <div className="row">
          <button className="btn primary" disabled={busy}>{step === 'verify' ? 'Verify' : 'Send code'}</button>
          {step === 'verify' ? <button type="button" className="btn ghost" onClick={() => { setStep('login'); setCode(''); }}>Change</button> : null}
        </div>
      </form>
    );

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          if (step === 'login') {
            const r = await api<{ token?: string; verification?: string }>(`${base}/auth/login`, { method: 'POST', body: { email, password } });
            if (r.data.token) onSignedIn(r.data.token);
            else {
              setStep('verify');
              setInfo('Verify your e-mail address: enter the code we sent.');
            }
          } else if (step === 'register') {
            await api(`${base}/auth/register`, { method: 'POST', body: { name, email, password } });
            setStep('verify');
            setInfo(`We sent a 6-digit code to ${email}.`);
          } else if (step === 'verify') {
            const r = await api<{ token: string }>(`${base}/auth/verify`, { method: 'POST', body: { email, code } });
            onSignedIn(r.data.token);
          } else if (step === 'forgot') {
            await api(`${base}/auth/otp`, { method: 'POST', body: { email, purpose: 'reset' } });
            setStep('reset');
            setInfo('If an account exists, we have sent a code to reset your password.');
          } else {
            const r = await api<{ token: string }>(`${base}/auth/verify`, { method: 'POST', body: { email, code, newPassword: password } });
            onSignedIn(r.data.token);
          }
        });
      }}
    >
      <h3>{step === 'register' ? 'Create your account' : step === 'verify' ? 'Verify your e-mail' : step === 'forgot' || step === 'reset' ? 'Reset your password' : 'Sign in to continue'}</h3>
      {step === 'register' ? (
        <Field label="Full name" required error={fieldErr.name}>
          <input className="inp" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
      ) : null}
      <Field label="Email address" required error={fieldErr.email}>
        <input className="inp" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={step === 'verify' || step === 'reset'} />
      </Field>
      {step === 'verify' || step === 'reset' ? (
        <Field label="Code" required error={fieldErr.code}>
          <input className="inp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
        </Field>
      ) : null}
      {step === 'login' || step === 'register' || step === 'reset' ? (
        <Field label={step === 'reset' ? 'New password' : 'Password'} required error={fieldErr.password ?? fieldErr.newPassword} hint={step !== 'login' ? 'At least 10 characters, with a letter and a digit' : undefined}>
          <PasswordInput value={password} onChange={setPassword} autoComplete={step === 'login' ? 'current-password' : 'new-password'} />
        </Field>
      ) : null}
      {info ? <Notice tone="info">{info}</Notice> : null}
      <ErrorBox error={error} />
      <div className="row between">
        <button className="btn primary" disabled={busy}>
          {step === 'login' ? 'Sign in' : step === 'register' ? 'Create account' : step === 'verify' ? 'Verify' : step === 'forgot' ? 'Send code' : 'Set password'}
        </button>
        <div className="row small">
          {step === 'login' && !signInOnly ? <button type="button" className="link" onClick={() => setStep('register')}>Create an account</button> : null}
          {step === 'login' ? <button type="button" className="link" onClick={() => setStep('forgot')}>Forgot password?</button> : null}
          {step !== 'login' ? <button type="button" className="link" onClick={() => { setStep('login'); setInfo(''); }}>Back to sign in</button> : null}
        </div>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------------------------------- application */

type SaveState = 'idle' | 'saving' | 'saved' | 'offline' | 'error';

function Application({ page, base, auth, headers, view, setView, onSignOut }: { page: PublicForm; base: string; auth?: string; headers: () => Record<string, string>; view: AppView; setView: (v: AppView) => void; onSignOut?: () => void }) {
  const { schema, masters } = view;
  const today = useMemo(() => todayIn(page.form.timezone), [page.form.timezone]);
  const [answers, setAnswers] = useState<Answers>(view.application.answers);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [documents, setDocuments] = useState<Doc[]>(view.documents);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  /* Where the candidate goes on, and how far they have come (the steps before it are marked complete or to be fixed). */
  const [start] = useState(() => {
    const ctx = { today, masters };
    const initial = view.application.answers;
    const s = wizardSteps(schema, applicability(schema, initial, ctx));
    const at = resumeAt(s, view.application.currentPageId, stepProblems(schema, s, initial, ctx), initial);
    return { id: s[at]?.id ?? '', index: at };
  });
  const [stepId, setStepId] = useState(start.id);
  const [furthest, setFurthest] = useState(start.index);
  const [reviewing, setReviewing] = useState(false);
  const [receipt, setReceipt] = useState<{ number: string; submittedAt: string; message: string | null } | null>(
    view.application.status === 'SUBMITTED' ? { number: view.application.number!, submittedAt: view.application.submittedAt!, message: null } : null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [agreed, setAgreed] = useState(false);
  const [ask, askDialog] = useConfirm();
  const writable = view.application.writable && view.application.status === 'DRAFT';

  /* The save queue: one request at a time; what changed meanwhile is sent next. */
  const revision = useRef(view.application.revision);
  const dirty = useRef(new Set<string>());
  const local = useRef<Answers>(view.application.answers);
  const inFlight = useRef<Promise<void> | null>(null);
  const timer = useRef<number | undefined>(undefined);
  /* Answers the server refused (not valid): they are not stored, so they would be lost when the page is left. */
  const rejected = useRef(new Set<string>());
  const [unsaved, setUnsaved] = useState(0);
  const submitKey = useRef(`${view.application.id}-${Math.random().toString(36).slice(2)}`);

  const app = useMemo(() => applicability(schema, answers, { today, masters }), [schema, answers, today, masters]);
  const steps = useMemo(() => wizardSteps(schema, app), [schema, app]);
  const problems = useMemo(() => stepProblems(schema, steps, answers, { today, masters }), [schema, steps, answers, today, masters]);
  const progress = useMemo(() => progressOf(schema, answers, { today, masters }), [schema, answers, today, masters]);
  /* A step switched off by an answer: stay at the same place in the list. */
  const lastIndex = useRef(start.index);
  const found = steps.findIndex((s) => s.id === stepId);
  const index = found >= 0 ? found : Math.min(lastIndex.current, Math.max(0, steps.length - 1));
  lastIndex.current = index;
  const step = steps[index];
  const pageId = step?.pageId ?? schema.pages[0]!.id;

  const pageIdRef = useRef(pageId);
  pageIdRef.current = pageId;
  const saveStateRef = useRef(saveState);
  saveStateRef.current = saveState;

  const flush = useCallback(async (): Promise<void> => {
    if (inFlight.current) {
      await inFlight.current;
      if (dirty.current.size) return flush();
      return;
    }
    if (!dirty.current.size) return;
    const sending = [...dirty.current];
    const patch: Record<string, AnswerValue> = Object.fromEntries(sending.map((k) => [k, local.current[k] ?? null]));
    dirty.current = new Set();
    setSaveState('saving');
    const attempt = async (retry: boolean): Promise<void> => {
      try {
        const r = await api<{ revision: number; answers: Answers; errors: Record<string, string> }>(base + '/application', {
          method: 'PATCH',
          auth,
          headers: headers(),
          body: { answers: patch, revision: revision.current, currentPageId: pageIdRef.current },
        });
        revision.current = r.data.revision;
        const keep = Object.fromEntries([...dirty.current, ...Object.keys(r.data.errors)].map((k) => [k, local.current[k] ?? null]));
        local.current = { ...r.data.answers, ...keep };
        for (const k of Object.keys(keep)) if (keep[k] === null) delete local.current[k];
        setAnswers(local.current);
        setErrors((e) => {
          const next = { ...e };
          for (const k of sending) delete next[k];
          return { ...next, ...r.data.errors };
        });
        for (const k of sending) rejected.current.delete(k);
        for (const k of Object.keys(r.data.errors)) rejected.current.add(k);
        setUnsaved(rejected.current.size);
        setSaveState('saved');
        setSavedAt(new Date());
      } catch (e) {
        if (e instanceof ApiError && e.code === 'STALE_REVISION' && retry) {
          /* Changed in another window: take the latest, put our changes on top, send again. */
          const info = e.info as { revision: number; answers: Answers };
          revision.current = info.revision;
          local.current = { ...info.answers, ...patch };
          return attempt(false);
        }
        sending.forEach((k) => dirty.current.add(k));
        if (e instanceof ApiError && e.status === 0) {
          setSaveState('offline');
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => void flush(), 5000);
        } else {
          setSaveState('error');
          setError(e);
        }
      }
    };
    inFlight.current = attempt(true).finally(() => (inFlight.current = null));
    await inFlight.current;
    if (dirty.current.size && saveStateRef.current !== 'offline') return flush();
  }, [auth, base, headers]);

  useEffect(() => () => window.clearTimeout(timer.current), []);
  /* Leaving with unsaved changes: the browser asks. */
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty.current.size || inFlight.current || rejected.current.size) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  const change = (key: string, value: AnswerValue) => {
    if (!writable) return;
    const next = { ...local.current };
    if (value === null || value === undefined || value === '') delete next[key];
    else next[key] = value;
    /* A dependent choice whose parent changed is cleared. */
    for (const p of schema.pages)
      for (const s of p.sections)
        for (const f of s.fields)
          if (f.optionsSource?.parentField === key && next[f.key] !== undefined) {
            delete next[f.key];
            dirty.current.add(f.key);
          }
    local.current = next;
    dirty.current.add(key);
    setAnswers(next);
    setErrors((e) => {
      if (!e[key]) return e;
      const { [key]: _, ...rest } = e;
      return rest;
    });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 1200);
  };

  /* The steps of the wizard; steps.length stands for the review. */
  const goToStep = (i: number) => {
    const s = steps[i];
    if (!s) return;
    setStepId(s.id);
    setReviewing(false);
    setFurthest((f) => Math.max(f, i));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const openReview = () => {
    setReviewing(true);
    setFurthest(steps.length);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const stepOfKey = (key: string) => steps.findIndex((s) => s.keys.includes(key));
  /* The step of the first answer in error (the server's or this check's), if there is one. */
  const stepOfErrors = (e: Record<string, string>) => Object.keys(e).map(stepOfKey).find((i) => i >= 0);

  /*
   * Next (or a later step in the stepper): the current step is checked first, on the client with the same engine. When
   * the step ends its page, the server checks the page too, as before. Nothing moves while something is missing.
   */
  const advance = async (target: number) => {
    if (busy) return;
    const cur = steps[index];
    if (!writable || !cur) {
      if (target < steps.length) goToStep(target);
      else openReview();
      return;
    }
    setBusy(true);
    setError(null);
    window.clearTimeout(timer.current);
    try {
      await flush();
      const mine = new Set(cur.keys);
      const check = checkAnswers(schema, {}, { ctx: { today, masters }, stored: local.current, scope: { kind: 'pages', pageIds: [cur.pageId] } });
      const localErrors = Object.fromEntries(Object.entries(check.errors).filter(([k]) => mine.has(k)));
      if (Object.keys(localErrors).length) {
        setErrors((e) => ({ ...e, ...localErrors }));
        focusFirstError();
        return;
      }
      const nextPage = steps[target]?.pageId;
      if (nextPage !== cur.pageId) {
        const r = await api<{ revision: number; answers: Answers }>(`${base}/application/pages/${cur.pageId}`, {
          method: 'POST',
          auth,
          headers: headers(),
          body: { answers: {}, revision: revision.current, currentPageId: nextPage ?? cur.pageId },
        });
        revision.current = r.data.revision;
      }
      if (target < steps.length) goToStep(target);
      else openReview();
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) {
        const f = e.fields();
        setErrors((x) => ({ ...x, ...f }));
        const at = stepOfErrors(f);
        if (at !== undefined && at !== index) goToStep(at);
        focusFirstError();
      } else setError(e);
    } finally {
      setBusy(false);
    }
  };

  /* A step chosen in the stepper: earlier ones open at once, a later one only through the check of the current one. */
  const pick = (i: number) => {
    const current = reviewing ? steps.length : index;
    if (i === current || busy) return;
    if (i < current) goToStep(i);
    else if (canReach(i, current, problems)) void advance(i);
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await flush();
      /*
       * Everything the candidate sees is checked first. An answer the server refused is not stored: without this, the
       * application would be submitted without it.
       */
      const check = checkAnswers(schema, {}, { ctx: { today, masters }, stored: local.current, scope: { kind: 'all' } });
      if (Object.keys(check.errors).length) {
        setErrors(check.errors);
        const at = stepOfErrors(check.errors);
        if (at !== undefined) goToStep(at);
        focusFirstError();
        return;
      }
      const r = await api<{ number: string; submittedAt: string; message: string | null }>(`${base}/application/submit`, {
        method: 'POST',
        auth,
        headers: headers(),
        body: { idempotencyKey: submitKey.current },
      });
      setReceipt(r.data);
      window.scrollTo({ top: 0 });
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) {
        const f = e.fields();
        setErrors(f);
        const at = stepOfErrors(f);
        if (at !== undefined) goToStep(at);
      }
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const files = {
    documents,
    upload: async (fieldKey: string, file: File) => {
      const fd = new FormData();
      fd.append('fieldKey', fieldKey);
      fd.append('file', file);
      const r = await api<{ id: string; name: string; size: number; mime: string }>(`${base}/application/files`, { method: 'POST', auth, headers: headers(), body: fd });
      const doc: Doc = { id: r.data.id, field_key: fieldKey, original_name: r.data.name, mime_type: r.data.mime, size_bytes: r.data.size };
      setDocuments((d) => [...d, doc]);
      return doc;
    },
    open: (docId: string) => void openLink(async () => (await api<{ url: string }>(`${base}/application/files/${docId}`, { auth, headers: headers() })).data.url),
  };

  const look = lookOf(page.branding);
  const side = useContext(SideSlot);
  /* The stepper: every step, then the review. Current, completed, to be fixed and not reached yet look different. */
  const at = reviewing ? steps.length : index;
  const marks = {
    current: at,
    furthest,
    problems,
    answered: steps.map((s) => stepAnswered(s, answers)),
    flagged: steps.map((s) => s.keys.some((k) => errors[k])),
  };
  const stepper = (className?: string) => (
    <Stepper
      className={className}
      items={[...steps.map((s) => ({ id: s.id, title: s.title })), { id: 'review', title: 'Review', mark: REVIEW_MARK }]}
      current={at}
      states={[...steps.map((_, i) => stepState(i, marks)), reviewing ? 'current' : 'pending']}
      reachable={[...steps.map((_, i) => !writable || canReach(i, at, problems)), !writable || canReach(steps.length, at, problems)]}
      onPick={pick}
    />
  );
  const sectionTitles = Object.fromEntries(steps.map((s) => [s.sectionIds[0]!, s.title]));
  const progressBar = (
    <>
      <div className="progress" role="progressbar" aria-label="Progress" aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100}>
        <span style={{ width: `${progress.percent}%` }} />
      </div>
      <div className="pub-pct">{progress.percent}% complete</div>
    </>
  );

  if (receipt)
    return (
      <div className="card">
        <div className="pub-success">
          <div className="pub-success-ico">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </div>
          <h2>{look.successTitle}</h2>
          <p className="muted">Thank you. Keep your application number for any question about your application.</p>
          <div className="pub-ticket">
            <small>Application number</small>
            <strong>{receipt.number}</strong>
          </div>
          <p className="muted small">Submitted on {fmtDate(receipt.submittedAt)}</p>
          {receipt.message || page.branding.successMessage || page.form.messages.success ? (
            <div className="mt">
              <Markdown text={receipt.message || page.form.messages.success || page.branding.successMessage} />
            </div>
          ) : null}
          <div className="row no-print" style={{ justifyContent: 'center', marginTop: 18 }}>
            <button className="btn" onClick={() => void navigator.clipboard?.writeText(receipt.number)}>
              Copy number
            </button>
            <button className="btn" onClick={() => window.print()}>
              Print / save acknowledgement
            </button>
            {page.form.allowMultiple ? (
              <button className="btn" onClick={() => window.location.reload()}>
                New application
              </button>
            ) : null}
            {page.project.website ? (
              <a className="btn primary" href={`/${page.project.slug}`}>
                Back to {page.project.name}
              </a>
            ) : null}
          </div>
        </div>
        <hr style={{ border: 0, borderTop: '1px solid var(--border)', margin: '22px 0 18px' }} />
        <h3 className="mb">Your answers</h3>
        <FormRenderer schema={schema} masters={masters} answers={answers} errors={{}} today={today} pageId="all" readOnly onChange={() => undefined} files={files} />
      </div>
    );

  const terms = page.form.messages.terms || page.branding.terms;
  const privacy = page.form.messages.privacy || page.branding.privacy;
  const stepLabel = reviewing ? 'Final step · Review' : `Step ${index + 1} of ${steps.length}${look.stepStyle === 'bar' ? ` · ${step?.title ?? ''}` : ''}`;
  const last = index >= steps.length - 1;
  const saveText = !writable ? 'Read only' : saveState === 'saving' ? 'Saving…' : saveState === 'offline' ? 'Offline — will retry' : saveState === 'error' ? 'Not saved' : unsaved ? 'Not saved: fix the highlighted answer' : savedAt ? `Saved ${savedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Saved automatically';
  return (
    <>
      {side
        ? createPortal(
            <div className="pub-side-card">
              <h3>Your progress</h3>
              {stepper()}
              {look.showProgress ? progressBar : null}
            </div>,
            side,
          )
        : null}
      <div className="card">
        <div className="pub-form-top">
          <span className="pub-step-label">{stepLabel}</span>
          <span className="row" style={{ gap: 8 }}>
            <span className={`save-pill ${saveState === 'saving' ? 'saving' : saveState === 'error' || saveState === 'offline' || unsaved ? 'problem' : ''}`} aria-live="polite">
              {saveText}
            </span>
            {onSignOut ? (
              <SignOutButton
                className="btn sm ghost no-print"
                onSignOut={async () => {
                  /* What is typed but not sent yet goes first, so "saved" below stays true. */
                  if (writable) await flush();
                  await onSignOut();
                }}
              >
                {writable && (saveState === 'error' || saveState === 'offline' || unsaved)
                  ? 'Some of your latest answers are not saved yet: they will be lost if you sign out now.'
                  : 'Your answers so far are saved. Sign in again to continue your application.'}
              </SignOutButton>
            ) : null}
          </span>
        </div>
        {look.showProgress && !side ? progressBar : null}
        {!writable ? <Notice tone="warn">{page.availability.message ?? 'This form is closed. Your draft can no longer be changed.'}</Notice> : null}
        {/* With a side panel the steps are drawn there; on a narrow screen (the panel below the form) they show here too. */}
        {side ? (
          <>
            <div style={{ height: 14 }} />
            {stepper('steps-split')}
          </>
        ) : (
          stepper()
        )}

        {errors._eligibility ? <Notice tone="error">{errors._eligibility}</Notice> : null}

        {reviewing ? (
          <div className="stack" style={{ gap: 18 }}>
            <div className="pub-page-head">
              <h2>Review your application</h2>
              <Markdown text="Check your answers. Use **Edit** to change a part before you submit." />
            </div>
            <FormRenderer
              schema={schema}
              masters={masters}
              answers={answers}
              errors={errors}
              today={today}
              pageId="all"
              readOnly
              onChange={() => undefined}
              files={files}
              onEditSection={writable ? (id) => goToStep(steps.findIndex((s) => s.sectionIds.includes(id))) : undefined}
              sectionTitles={sectionTitles}
            />
            {terms ? (
              <div className="notice">
                <strong>Terms</strong>
                <Markdown text={terms} />
              </div>
            ) : null}
            {privacy ? (
              <details>
                <summary className="small">Privacy notice</summary>
                <Markdown text={privacy} className="small mt" />
              </details>
            ) : null}
            {terms ? (
              <label className="check">
                <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
                <span>I confirm that the information is correct and I accept the terms.</span>
              </label>
            ) : null}
            <ErrorBox error={error} />
            <div className="pub-actions no-print">
              {steps.length ? (
                <button className="btn" onClick={() => goToStep(steps.length - 1)}>
                  ← Previous
                </button>
              ) : (
                <span />
              )}
              <button
                className="btn primary big"
                disabled={!writable || busy || (!!terms && !agreed)}
                onClick={() =>
                  ask({
                    title: 'Submit your application',
                    confirmLabel: 'Submit application',
                    cancelLabel: 'Keep reviewing',
                    body: 'After you submit, your answers can no longer be changed. Check them once more if you are not sure.',
                    run: submit,
                  })
                }
              >
                {busy ? 'Submitting…' : 'Submit application'}
              </button>
            </div>
          </div>
        ) : (
          <div className="stack" style={{ gap: 18 }}>
            <div className="pub-page-head">
              {/* On a form of several pages, the page the step belongs to. */}
              {schema.pages.length > 1 && step && step.pageTitle !== step.title ? <p className="pub-step-page">{step.pageTitle}</p> : null}
              <h2>{step?.title}</h2>
            </div>
            <FormRenderer schema={schema} masters={masters} answers={answers} errors={errors} today={today} pageId={pageId} sectionIds={step?.sectionIds} readOnly={!writable} onChange={change} files={files} />
            <ErrorBox error={error} />
            <div className="pub-actions no-print">
              {index > 0 ? (
                <button className="btn" onClick={() => goToStep(index - 1)}>
                  ← Previous
                </button>
              ) : (
                <span />
              )}
              <div className="row">
                {page.form.authMode === 'ANONYMOUS' && writable ? <ResumeLink base={base} headers={headers} /> : null}
                <button className="btn primary" disabled={busy} onClick={() => void advance(index + 1)}>
                  {busy ? 'Saving…' : last ? 'Review answers →' : 'Next →'}
                </button>
              </div>
            </div>
          </div>
        )}
        <span hidden>{setView.length}</span>
      </div>
      {askDialog}
    </>
  );
}

function focusFirstError() {
  setTimeout(() => document.querySelector<HTMLElement>('[aria-invalid="true"], .err')?.closest('.field')?.querySelector<HTMLElement>('input, select, textarea, button')?.focus(), 50);
}

function ResumeLink({ base, headers }: { base: string; headers: () => Record<string, string> }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<unknown>(null);
  if (!open) return <button className="btn ghost" onClick={() => setOpen(true)}>Continue later</button>;
  return (
    <form
      className="row"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        try {
          const r = await api<{ resumeToken: string }>(`${base}/application/resume-link`, { method: 'POST', headers: headers(), body: { email } });
          const projectAndForm = base.replace('/public/p/', '').split('/');
          saved.set(keys.resume(projectAndForm[0]!, projectAndForm[1]!), r.data.resumeToken);
          setDone(true);
        } catch (err) {
          setError(err);
        }
      }}
    >
      {done ? (
        <span className="small">Link sent to {email}.</span>
      ) : (
        <>
          <input className="inp" type="email" placeholder="Your e-mail" aria-label="E-mail for the resume link" value={email} onChange={(e) => setEmail(e.target.value)} style={{ width: 220 }} />
          <button className="btn sm">Send link</button>
        </>
      )}
      {error ? <span className="err">{(error as Error).message}</span> : null}
    </form>
  );
}
