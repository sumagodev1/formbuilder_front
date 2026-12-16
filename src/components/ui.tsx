import { createPortal } from 'react-dom';
import {
  cloneElement,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { ApiError, fieldKey } from '../api';

/* ----------------------------------------------------------------------------------------------------- async data */

export interface Async<T> {
  data: T | null;
  error: unknown;
  loading: boolean;
  reload: () => void;
  setData: (d: T) => void;
}
/* Loads `fn` when `deps` change; a slow answer for older deps is ignored. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): Async<T> {
  const [state, setState] = useState<{ data: T | null; error: unknown; loading: boolean }>({ data: null, error: null, loading: true });
  const seq = useRef(0);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = ++seq.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    fn().then(
      (data) => id === seq.current && setState({ data, error: null, loading: false }),
      (error: unknown) => id === seq.current && setState({ data: null, error, loading: false }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  const setData = useCallback((data: T) => setState({ data, error: null, loading: false }), []);
  return { ...state, reload, setData };
}

/* ------------------------------------------------------------------------------------------------------- toasts */

interface Toast {
  id: number;
  text: string;
  tone: 'ok' | 'error';
}
const ToastCtx = createContext<(text: string, tone?: 'ok' | 'error') => void>(() => undefined);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const show = useCallback((text: string, tone: 'ok' | 'error' = 'ok') => {
    const id = Date.now() + Math.random();
    setList((l) => [...l, { id, text, tone }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), tone === 'error' ? 6000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {list.map((t) => (
          <div key={t.id} className={`toast ${t.tone === 'error' ? 'error' : ''}`}>
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/* ------------------------------------------------------------------------------------------------------ basics */

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="loading" role="status">
      <span className="spinner" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'ok' | 'warn' | 'error'; children: ReactNode }) {
  return (
    <div className={`notice ${tone}`} role={tone === 'error' ? 'alert' : undefined}>
      {children}
    </div>
  );
}

/*
 * An API error as people read it: the message, field details, and the dependencies that block a deletion. `inline` names
 * the fields whose errors the form shows below the field itself (bare names: name, admin.email): those are not repeated
 * here, so each message appears once. What is left is about the request as a whole.
 */
export function ErrorBox({ error, inline }: { error: unknown; inline?: string[] }) {
  if (!error) return null;
  const e = error instanceof ApiError ? error : null;
  const deps = (e?.info as { dependencies?: { type: string; count: number }[] } | undefined)?.dependencies;
  const issues = (e?.info as { issues?: { path: string; message: string }[] } | undefined)?.issues;
  const all = e?.details ?? [];
  const rest = inline ? all.filter((d) => !d.field || !inline.includes(fieldKey(d.field))) : all;
  const details = issues ? issues.map((i) => i.message) : rest.map((d) => d.message);
  /* Every problem is shown at its field: only a pointer to them. */
  const onlyFields = !issues && all.length > 0 && rest.length === 0;
  return (
    <Notice tone="error">
      <strong>{onlyFields ? 'Some fields need correcting. See the messages below them.' : error instanceof Error ? error.message : 'Something went wrong'}</strong>
      {deps?.length ? (
        <ul>
          {deps.map((d) => (
            <li key={d.type}>
              {d.count} {d.type}
            </li>
          ))}
        </ul>
      ) : details.length > 1 || (details.length === 1 && details[0] !== e?.message) ? (
        <ul>
          {details.slice(0, 12).map((d, i) => (
            <li key={i}>{d}</li>
          ))}
        </ul>
      ) : null}
    </Notice>
  );
}

/* The first letter of a name, for a brand mark or an avatar. */
export const initialOf = (name: string) => (name.trim().charAt(0) || '?').toUpperCase();

/* The platform's mark: the first letter of its name in a tile of its two colours (decorative). */
export function BrandMark({ name }: { name: string }) {
  return (
    <span className="brand-mark" aria-hidden="true">
      {initialOf(name)}
    </span>
  );
}

/* Who is signed in: an initial and the e-mail address (hidden on a phone, where the Profile link remains). */
export function UserChip({ name, email }: { name: string; email: string }) {
  return (
    <span className="user-chip hide-sm" title={name}>
      <span className="avatar" aria-hidden="true">{initialOf(name || email)}</span>
      <span className="email">{email}</span>
    </span>
  );
}

export function Badge({ tone, children }: { tone?: 'green' | 'amber' | 'red' | 'blue' | 'indigo'; children: ReactNode }) {
  return <span className={`badge ${tone ?? ''}`}>{children}</span>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children ? <div className="mt">{children}</div> : null}
    </div>
  );
}

export function PageHead({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {sub ? <p>{sub}</p> : null}
      </div>
      {actions ? <div className="row">{actions}</div> : null}
    </div>
  );
}

export function Progress({ value }: { value: number }) {
  return (
    <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
      <div className="progress grow" aria-hidden="true">
        <span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      </div>
      <span className="small muted">{value}%</span>
    </div>
  );
}

/* A labelled control: the label points at it, the error or hint describes it. */
export function Field({
  label,
  error,
  hint,
  required,
  children,
  className,
}: {
  label: ReactNode;
  error?: string | null;
  hint?: ReactNode;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  const describedBy = error ? `${id}-err` : hint ? `${id}-hint` : undefined;
  const control = isValidElement(children)
    ? cloneElement(children as ReactElement<Record<string, unknown>>, {
        id: (children.props as { id?: string }).id ?? id,
        'aria-describedby': describedBy,
        'aria-invalid': error ? true : undefined,
      })
    : children;
  return (
    <div className={`field ${className ?? ''}`}>
      <label htmlFor={(isValidElement(children) && (children.props as { id?: string }).id) || id}>
        {label} {required ? <span className="req">*</span> : null}
      </label>
      {control}
      {error ? (
        <span className="err" id={`${id}-err`} role="alert">
          {error}
        </span>
      ) : hint ? (
        <span className="hint" id={`${id}-hint`}>
          {hint}
        </span>
      ) : null}
    </div>
  );
}

export function PasswordInput({ value, onChange, autoComplete, id }: { value: string; onChange: (v: string) => void; autoComplete: string; id?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw">
      <input id={id} className="inp" type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} maxLength={72} />
      <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>
        {show ? 'Hide' : 'Show'}
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------------------------------------------ dialogs */

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const stack: symbol[] = [];

/*
 * Where dialogs are drawn. By default at the end of the page; a public form provides an element inside its branded
 * wrapper, so its dialogs take the project's colours, button shapes and font rather than the platform's.
 */
export const DialogHost = createContext<HTMLElement | null>(null);

/* A dialog: focus moves in and back, Tab stays inside, Escape closes the top one. */
export function Modal({ title, children, onClose, wide, actions }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean; actions?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const host = useContext(DialogHost);
  const titleId = useId();
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const me = Symbol('modal');
    stack.push(me);
    const before = document.activeElement as HTMLElement | null;
    const box = ref.current;
    (box?.querySelector<HTMLElement>('[data-autofocus]') ?? box?.querySelector<HTMLElement>('input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled])') ?? box?.querySelector<HTMLElement>(FOCUSABLE) ?? box)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== me || !box) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        close.current();
      } else if (e.key === 'Tab') {
        const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)];
        if (!items.length) return;
        const first = items[0]!;
        const last = items[items.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      stack.splice(stack.indexOf(me), 1);
      if (before && document.contains(before)) before.focus();
    };
  }, []);
  /* Rendered at the end of the page: inside a sticky or positioned panel it would be drawn under later parts of the page. */
  return createPortal(
    <div className="backdrop">
      <div ref={ref} className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <div className="row between">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="btn ghost icon" onClick={() => close.current()} aria-label="Close">
            ✕
          </button>
        </div>
        {children}
        {actions ? <div className="modal-actions">{actions}</div> : null}
      </div>
    </div>,
    host ?? document.body,
  );
}

/* "Are you sure?" with the action's own error shown in place (e.g. a deletion blocked by dependencies). */
export function Confirm({
  title,
  children,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger,
  onConfirm,
  onClose,
}: {
  title: string;
  children: ReactNode;
  confirmLabel?: string;
  /* The button that closes without doing anything ("Keep plan" when the action is itself called cancel). */
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  return (
    <Modal
      title={title}
      onClose={onClose}
      actions={
        <>
          <button className="btn" onClick={onClose} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            className={`btn ${danger ? 'danger solid' : 'primary'}`}
            disabled={busy}
            data-autofocus
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await onConfirm();
                onClose();
              } catch (e) {
                setError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </>
      }
    >
      <div className="stack">
        <div>{children}</div>
        <ErrorBox error={error} />
      </div>
    </Modal>
  );
}

export interface ConfirmRequest {
  title: string;
  body: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  /* Runs when confirmed; an error it throws is shown in the dialog, which then stays open. */
  run: () => Promise<void> | void;
}

/*
 * An "Are you sure?" dialog to open from any handler: `ask({ title, body, run })`, with `dialog` rendered once in the
 * component. Replaces the browser's window.confirm, which cannot be styled, shows no progress and loses the error.
 */
export function useConfirm(): [ask: (request: ConfirmRequest) => void, dialog: ReactNode] {
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const dialog = request ? (
    <Confirm
      title={request.title}
      confirmLabel={request.confirmLabel}
      cancelLabel={request.cancelLabel}
      danger={request.danger}
      onConfirm={async () => {
        await request.run();
      }}
      onClose={() => setRequest(null)}
    >
      {request.body}
    </Confirm>
  ) : null;
  return [setRequest, dialog];
}

/* Sign out, after a confirmation: one stray click must not end a session (and lose what is not saved). */
export function SignOutButton({
  onSignOut,
  className = 'btn sm',
  children = 'You will need to sign in again to continue.',
}: {
  onSignOut: () => Promise<void> | void;
  className?: string;
  /* What signing out means here. */
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        Sign out
      </button>
      {open ? (
        <Confirm
          title="Sign out"
          confirmLabel="Sign out"
          cancelLabel="Stay signed in"
          onConfirm={async () => {
            await onSignOut();
          }}
          onClose={() => setOpen(false)}
        >
          {children}
        </Confirm>
      ) : null}
    </>
  );
}

export function Pager({ meta, onPage, onLimit, limits = [10, 25, 50, 100] }: { meta: { page: number; totalPages: number; total: number; limit: number }; onPage: (p: number) => void; onLimit?: (n: number) => void; limits?: number[] }) {
  return (
    <div className="pager">
      <span className="small muted">
        {meta.total} record{meta.total === 1 ? '' : 's'} · page {meta.page} of {meta.totalPages}
      </span>
      <div className="row">
        {onLimit ? (
          <label className="row small">
            Per page
            <select className="inp" style={{ width: 80, minHeight: 30 }} value={meta.limit} onChange={(e) => onLimit(Number(e.target.value))}>
              {[...new Set([...limits, meta.limit])].sort((a, b) => a - b).map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
        ) : null}
        <button className="btn sm" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>
          Previous
        </button>
        <button className="btn sm" disabled={meta.page >= meta.totalPages} onClick={() => onPage(meta.page + 1)}>
          Next
        </button>
      </div>
    </div>
  );
}

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          window.prompt('Copy this:', text);
        }
      }}
    >
      {done ? 'Copied' : label}
    </button>
  );
}

export const fmtDate = (iso: string | null | undefined, time = true) =>
  iso
    ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', ...(time ? { hour: '2-digit', minute: '2-digit' } : {}) })
    : '—';
export const fmtBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export function StageBadge({ stage }: { stage: string }) {
  const map: Record<string, ['green' | 'amber' | 'blue' | undefined, string]> = {
    SUBMITTED: ['green', 'Submitted'],
    IN_PROGRESS: ['amber', 'In progress'],
    NOT_STARTED: [undefined, 'Not started'],
    DRAFT: ['amber', 'Draft'],
  };
  const [tone, text] = map[stage] ?? [undefined, stage];
  return <Badge tone={tone}>{text}</Badge>;
}

export function LifecycleBadge({ lifecycle }: { lifecycle: string }) {
  const tones: Record<string, 'green' | 'amber' | 'red' | 'blue' | 'indigo' | undefined> = {
    OPEN: 'green',
    SCHEDULED: 'blue',
    PAUSED: 'amber',
    CLOSED: 'red',
    ARCHIVED: undefined,
    DRAFT: 'indigo',
  };
  return <Badge tone={tones[lifecycle]}>{lifecycle.charAt(0) + lifecycle.slice(1).toLowerCase()}</Badge>;
}

/* The browser's time zones, always with the current value (a browser may list Asia/Calcutta but not Asia/Kolkata). */
export function timeZones(current: string): string[] {
  const list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? ['Asia/Kolkata', 'UTC'];
  return list.includes(current) ? list : [current, ...list];
}
