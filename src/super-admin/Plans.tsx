import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, ApiError, keys, type Options } from '../api';
import { check, futureProblem, nowIn } from '../components/checks';
import { DragGrip, moved, useDragSort } from '../components/DragSort';
import { daysLeftText, durationText, FeatureList, limitName, limitText, moduleCount, reminderText, UsageMeter, type Subscription } from '../components/plan-ui';
import { Badge, Confirm, Empty, ErrorBox, Field, Notice, PageHead, Spinner, fmtDate, useAsync, useToast } from '../components/ui';
import { BILLING_PERIODS, cleanReminderDays, MAX_REMINDERS, PLAN_FEATURES, PLAN_LIMITS, PLAN_SECTIONS, PLAN_STATUSES, planStatusLabel, priceLabel, type PlanLimitKey, type PlanStatus } from '../engine';
import { Description } from '../components/Description';
import { DescriptionField } from '../components/DescriptionField';

/*
 * Subscription plans (Super Admin): create, change, activate / deactivate, cancel, delete and order plans (Free, Basic,
 * Premium, Enterprise…), each with its limits, modules, price, duration and expiry reminders; choose a plan per project;
 * renew a subscription.
 */
const papi = <T,>(path: string, opts: Omit<Options, 'auth'> = {}) => api<T>(path, { ...opts, auth: keys.platform });

export interface Plan {
  id: string;
  name: string;
  description: string | null;
  price: number | null;
  currency: string;
  billing_period: string;
  duration_days: number | null;
  max_forms: number | null;
  max_submissions: number | null;
  max_users: number | null;
  max_storage_mb: number | null;
  features: Record<string, boolean>;
  reminder_days: number[];
  highlights: string[];
  status: PlanStatus;
  projects: number;
  updated_at: string;
}
type PlanDetail = Plan & { projectList: { id: string; code: string; name: string; status: string; expires_at: string | null; expired: boolean }[] };

const COLUMN: Record<PlanLimitKey, 'max_forms' | 'max_submissions' | 'max_users' | 'max_storage_mb'> = {
  maxForms: 'max_forms',
  maxSubmissions: 'max_submissions',
  maxUsers: 'max_users',
  maxStorageMb: 'max_storage_mb',
};

/* The plans (`enabled` false: none, nothing is fetched). */
export const usePlans = (enabled = true) => useAsync(async () => (enabled ? (await papi<Plan[]>('/platform/plans')).data : []), [enabled]);

/*
 * A project's status as the list filters it: a status set by hand wins over the expiry, and an active project whose
 * expiry has passed is expired (closed until renewed). An inactive or archived project stays inactive or archived.
 */
export const ProjectStatusBadge = ({ status, expired }: { status: string; expired?: boolean }) =>
  status === 'ACTIVE' && expired ? (
    <Badge tone="red">Expired</Badge>
  ) : (
    <Badge tone={status === 'ACTIVE' ? 'green' : status === 'INACTIVE' ? 'amber' : undefined}>{status.charAt(0) + status.slice(1).toLowerCase()}</Badge>
  );

/* "2026-12-07T10:30" + days, in the same time zone (the value of a datetime-local input). */
export function daysFromNowIn(timeZone: string, days: number): string {
  const [date, time] = nowIn(timeZone).split('T');
  const [y, m, d] = date!.split('-').map(Number);
  return `${new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10)}T${time}`;
}

/* ------------------------------------------------------------------------------------------------------- list */

/* Activate / deactivate a plan: on, it is offered to projects; off, it is not (its projects keep it). */
export function ActiveSwitch({ on, busy, name, onChange }: { on: boolean; busy?: boolean; name: string; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={`${name}: active`}
      title={on ? 'Deactivate: no longer offered for projects' : 'Activate: offered for projects'}
      className="switch"
      disabled={busy}
      onClick={() => onChange(!on)}
    >
      <span className="track" aria-hidden="true" />
      {on ? 'Active' : 'Inactive'}
    </button>
  );
}

export function PlatformPlans() {
  const list = usePlans();
  const toast = useToast();
  const [error, setError] = useState<unknown>(null);
  /* The plans shown live in the address (?show=ACTIVE), so the dashboard's "Active plans" opens them. */
  const [params, setParams] = useSearchParams();
  const asked = params.get('show');
  const show: 'ALL' | PlanStatus = PLAN_STATUSES.some((s) => s.value === asked) ? (asked as PlanStatus) : 'ALL';
  const setShow = (s: 'ALL' | PlanStatus) => setParams((p) => { if (s === 'ALL') p.delete('show'); else p.set('show', s); return p; }, { replace: true });
  const [confirm, setConfirm] = useState<null | { title: string; body: string; danger?: boolean; confirmLabel?: string; cancelLabel?: string; run: () => Promise<void> }>(null);
  const all = list.data ?? [];
  const shown = show === 'ALL' ? all : all.filter((p) => p.status === show);
  const drag = useDragSort((from, to) => {
    if (!list.data) return;
    /* Moved among the plans shown: the others keep their places. */
    const view = moved(shown, from, to);
    const slots = list.data.flatMap((p, i) => (shown.includes(p) ? [i] : []));
    const next = [...list.data];
    slots.forEach((slot, k) => (next[slot] = view[k]!));
    list.setData(next);
    void papi<Plan[]>('/platform/plans/order', { method: 'POST', body: { ids: next.map((p) => p.id) } })
      .then((r) => {
        list.setData(r.data);
        toast('Order saved');
      })
      .catch((e) => {
        setError(e);
        list.reload();
      });
  });
  const setActive = (p: Plan, on: boolean) =>
    setConfirm({
      title: on ? `Activate ${p.name}` : `Deactivate ${p.name}`,
      confirmLabel: on ? 'Activate' : 'Deactivate',
      body: on
        ? `${p.name} can be chosen for projects again.`
        : `${p.name} is no longer offered for projects until you activate it again. ${p.projects ? `The ${p.projects === 1 ? 'project that has it keeps' : `${p.projects} projects that have it keep`} it.` : 'No project has it.'}`,
      run: async () => {
        const r = await papi<Plan>(`/platform/plans/${p.id}`, { method: 'PATCH', body: { status: on ? 'ACTIVE' : 'INACTIVE' } });
        list.setData((list.data ?? []).map((x) => (x.id === p.id ? r.data : x)));
        toast(on ? `${p.name} activated: it can be chosen for projects` : `${p.name} deactivated: not offered until you activate it again`);
      },
    });
  const cancelPlan = (p: Plan) =>
    setConfirm({
      title: `Cancel ${p.name}`,
      danger: true,
      confirmLabel: 'Cancel plan',
      cancelLabel: 'Keep plan',
      body: `${p.name} ends for good: it can no longer be chosen for projects or renewed, and it cannot be activated again. ${
        p.projects
          ? `The ${p.projects} ${p.projects === 1 ? 'project that has it keeps' : 'projects that have it keep'} it until the subscription ends: give ${p.projects === 1 ? 'it' : 'them'} another plan before then.`
          : 'No project has it.'
      } To stop offering it only for a while, deactivate it instead.`,
      run: async () => {
        await papi(`/platform/plans/${p.id}`, { method: 'PATCH', body: { status: 'CANCELLED' } });
        list.reload();
        toast('Plan cancelled');
      },
    });
  return (
    <>
      <PageHead
        title="Subscription plans"
        sub="What each plan gives a project: limits, modules, duration and expiry reminders. Drag the cards to put them in order."
        actions={<Link className="btn primary" to="/super-admin/plans/new">New plan</Link>}
      />
      <Notice tone="info">
        A project with a plan works according to it: its limits, only its modules, and it closes when the subscription expires (its administrators are e-mailed before). A project without a plan works as before: every module, and only the limits set on the project.
        {' '}Only active plans can be chosen for projects: deactivate a plan to stop offering it for a while, cancel it to end it for good.
      </Notice>
      <ErrorBox error={error ?? list.error} />
      {all.length ? (
        <div className="seg mt" role="group" aria-label="Show plans">
          {(['ALL', ...PLAN_STATUSES.map((s) => s.value)] as const).map((s) => (
            <button key={s} type="button" className={show === s ? 'active' : ''} aria-pressed={show === s} onClick={() => setShow(s)}>
              {s === 'ALL' ? 'All' : planStatusLabel(s)} ({s === 'ALL' ? all.length : all.filter((p) => p.status === s).length})
            </button>
          ))}
        </div>
      ) : null}
      {!list.data ? (
        <Spinner />
      ) : !list.data.length ? (
        <div className="card mt"><Empty title="No plans yet">Create plans such as Free, Basic, Standard, Premium and Enterprise, then choose one for each project.</Empty></div>
      ) : !shown.length ? (
        <div className="card mt"><Empty title={`No ${planStatusLabel(show).toLowerCase()} plans`} /></div>
      ) : (
        <div className="plan-grid mt">
          {shown.map((p, i) => (
            <article key={p.id} className={`card plan-card ${p.status.toLowerCase()} ${drag.cls(i)}`} {...drag.row(i)}>
              <div className="card-head">
                <div className="row" style={{ gap: 8, minWidth: 0 }}>
                  <DragGrip {...drag.handle(i)} />
                  <h2 className="plan-name">{p.name}</h2>
                </div>
                {p.status === 'CANCELLED' ? <Badge tone="red">Cancelled</Badge> : <ActiveSwitch on={p.status === 'ACTIVE'} name={p.name} onChange={(on) => setActive(p, on)} />}
              </div>
              <div className="plan-price">{priceLabel(p.price, p.currency, p.billing_period)}</div>
              {p.description ? <Description text={p.description} className="small muted" compact /> : null}
              <dl className="kv compact mt">
                <dt>Duration</dt><dd>{durationText(p.duration_days)}</dd>
                {PLAN_LIMITS.map((l) => (
                  <PlanLimitRow key={l.key} label={limitName(l.key)} value={limitText(p[COLUMN[l.key]], l.key)} />
                ))}
                <dt>Reminders</dt><dd>{p.duration_days ? reminderText(p.reminder_days) : '—'}</dd>
                <dt>Modules</dt><dd>{moduleCount(p.features)}</dd>
              </dl>
              <FeatureList features={p.features} compact />
              {p.highlights.length ? <ul className="plan-highlights">{p.highlights.map((h) => <li key={h}>{h}</li>)}</ul> : null}
              <div className="plan-foot">
                <span className="small muted">{p.projects} {p.projects === 1 ? 'project' : 'projects'}</span>
                <div className="row">
                  <Link className="btn sm" to={`/super-admin/plans/${p.id}`}>Edit</Link>
                  {p.status !== 'CANCELLED' ? <button className="btn sm" onClick={() => cancelPlan(p)}>Cancel plan</button> : null}
                  {!p.projects ? (
                    <button className="btn sm danger" onClick={() => setConfirm({ title: `Delete ${p.name}`, danger: true, body: 'The plan is deleted permanently. No project has it.', run: async () => { await papi(`/platform/plans/${p.id}`, { method: 'DELETE' }); list.reload(); toast('Plan deleted'); } })}>Delete</button>
                  ) : null}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      {confirm ? <Confirm title={confirm.title} danger={confirm.danger} confirmLabel={confirm.confirmLabel ?? confirm.title} cancelLabel={confirm.cancelLabel} onConfirm={confirm.run} onClose={() => setConfirm(null)}>{confirm.body}</Confirm> : null}
    </>
  );
}

const PlanLimitRow = ({ label, value }: { label: string; value: string }) => (
  <>
    <dt>{label}</dt>
    <dd>{value}</dd>
  </>
);

/* ----------------------------------------------------------------------------------------------------- editor */

export function PlatformPlanEdit() {
  const { id = 'new' } = useParams();
  const existing = useAsync(async () => (id === 'new' ? null : (await papi<PlanDetail>(`/platform/plans/${id}`)).data), [id]);
  if (id !== 'new' && !existing.data) return existing.error ? <ErrorBox error={existing.error} /> : <Spinner />;
  return <PlanForm key={id} plan={existing.data ?? null} />;
}

function PlanForm({ plan }: { plan: PlanDetail | null }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [v, setV] = useState(() => ({
    name: plan?.name ?? '',
    description: plan?.description ?? '',
    price: plan?.price?.toString() ?? '',
    currency: plan?.currency ?? 'INR',
    billingPeriod: plan?.billing_period ?? 'YEARLY',
    durationDays: plan ? (plan.duration_days?.toString() ?? '') : '365',
    maxForms: plan?.max_forms?.toString() ?? '',
    maxSubmissions: plan?.max_submissions?.toString() ?? '',
    maxUsers: plan?.max_users?.toString() ?? '',
    maxStorageMb: plan?.max_storage_mb?.toString() ?? '',
    highlights: (plan?.highlights ?? []).join('\n'),
  }));
  /* The modules a plan may leave out (the others are in every plan). */
  const optional = PLAN_FEATURES.filter((f) => !f.always);
  const [features, setFeatures] = useState<Record<string, boolean>>(() => Object.fromEntries(optional.map((f) => [f.key, plan ? plan.features[f.key] !== false : true])));
  const [reminders, setReminders] = useState<number[]>(plan?.reminder_days ?? [30, 7, 1]);
  const [active, setActive] = useState(plan ? plan.status === 'ACTIVE' : true);
  const cancelled = plan?.status === 'CANCELLED';
  const [day, setDay] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const fields = error instanceof ApiError ? error.fields() : {};
  const set = (k: keyof typeof v, x: string) => setV((o) => ({ ...o, [k]: x }));
  const num = (x: string) => (x.trim() === '' ? null : Number(x));
  const addDay = () => {
    const d = Number(day);
    if (!Number.isInteger(d) || d < 1 || d > 365) return setError(new ApiError('Validation failed', 422, 'VALIDATION_ERROR', [{ field: 'body.reminderDays', message: 'A whole number of days from 1 to 365' }]));
    setReminders(cleanReminderDays([...reminders, d]));
    setDay('');
    setError(null);
  };
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const whole = (x: string, max: number, label: string) => x.trim() !== '' && (!Number.isInteger(Number(x)) || Number(x) < 1 || Number(x) > max) && `${label}: a whole number from 1 to ${max.toLocaleString('en-IN')}`;
      check({
        name: !v.name.trim() && 'Plan name is required',
        price: v.price.trim() !== '' && (!(Number(v.price) >= 0) || Number(v.price) > 100_000_000) && 'Price: 0 or more',
        currency: !/^[A-Za-z]{3}$/.test(v.currency.trim()) && 'Currency: a 3-letter code such as INR or USD',
        durationDays: whole(v.durationDays, 3650, 'Duration'),
        maxForms: whole(v.maxForms, 100_000_000, 'Max forms'),
        maxSubmissions: whole(v.maxSubmissions, 100_000_000, 'Max submissions'),
        maxUsers: whole(v.maxUsers, 100_000_000, 'Max users'),
        maxStorageMb: whole(v.maxStorageMb, 100_000_000, 'Max storage'),
      });
      const body = {
        name: v.name.trim(),
        description: v.description.trim() || null,
        price: num(v.price),
        currency: v.currency.trim().toUpperCase(),
        billingPeriod: v.billingPeriod,
        durationDays: num(v.durationDays),
        maxForms: num(v.maxForms),
        maxSubmissions: num(v.maxSubmissions),
        maxUsers: num(v.maxUsers),
        maxStorageMb: num(v.maxStorageMb),
        features,
        reminderDays: reminders,
        highlights: v.highlights.split('\n').map((l) => l.trim()).filter(Boolean),
        ...(cancelled ? {} : { status: active ? 'ACTIVE' : 'INACTIVE' }),
      };
      if (plan) await papi(`/platform/plans/${plan.id}`, { method: 'PATCH', body });
      else await papi('/platform/plans', { method: 'POST', body });
      toast(plan ? 'Plan updated' : 'Plan created');
      navigate('/super-admin/plans');
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="stack" style={{ maxWidth: 960 }} noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <PageHead
        title={plan ? `Edit plan: ${plan.name}` : 'New plan'}
        sub={<Link to="/super-admin/plans">Subscription plans</Link>}
        actions={plan ? <PlanStatusBadge status={plan.status} /> : undefined}
      />
      {cancelled ? <Notice tone="warn">This plan is cancelled: it cannot be chosen for projects or renewed, and it cannot be activated again. Its projects keep it until their subscription ends.</Notice> : null}
      {plan?.projects ? <Notice tone="warn">{plan.projects} {plan.projects === 1 ? 'project has' : 'projects have'} this plan: changes apply to {plan.projects === 1 ? 'it' : 'them'} at once (a limit set on a project itself stays).</Notice> : null}
      <div className="card">
        <h3 className="mb">Plan</h3>
        <div className="grid2">
          <Field label="Plan name" required error={fields.name} hint="e.g. Free, Basic, Standard, Premium, Enterprise"><input className="inp" value={v.name} maxLength={60} onChange={(e) => set('name', e.target.value)} autoFocus={!plan} /></Field>
          <DescriptionField label="Description" error={fields.description} max={1000} value={v.description} onChange={(x) => set('description', x)} placeholder="Who the plan is for" />
        </div>
        {!cancelled ? (
          <div className="row mt plan-active-line">
            <ActiveSwitch on={active} name={v.name.trim() || 'Plan'} onChange={setActive} />
            <span className="small muted">
              {active
                ? 'Offered: it can be chosen for projects.'
                : `Not offered: it cannot be chosen for projects until you activate it${plan?.projects ? '; the projects that have it keep it and can renew it' : ''}.`}
            </span>
          </div>
        ) : null}
      </div>
      <div className="card">
        <h3 className="mb">Price and duration</h3>
        <div className="grid plan-price-grid">
          <Field label="Price" error={fields.price} hint="Empty: on request. 0: free."><input className="inp" type="number" min={0} step="0.01" value={v.price} onChange={(e) => set('price', e.target.value)} /></Field>
          <Field label="Currency" error={fields.currency}><input className="inp mono" value={v.currency} maxLength={3} onChange={(e) => set('currency', e.target.value.toUpperCase())} /></Field>
          <Field label="Billing period" error={fields.billingPeriod}>
            <select
              className="inp"
              value={v.billingPeriod}
              onChange={(e) => {
                const b = BILLING_PERIODS.find((x) => x.value === e.target.value);
                setV((o) => ({ ...o, billingPeriod: e.target.value, ...(b?.days ? { durationDays: String(b.days) } : {}) }));
              }}
            >
              {BILLING_PERIODS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
            </select>
          </Field>
          <Field label="Duration (days)" error={fields.durationDays} hint="How long a subscription lasts from its start. Empty: never expires.">
            <input className="inp" type="number" min={1} max={3650} value={v.durationDays} onChange={(e) => set('durationDays', e.target.value)} />
          </Field>
        </div>
        <p className="small muted mt">Shown as: <strong>{priceLabel(num(v.price), v.currency || 'INR', v.billingPeriod)}</strong> · {durationText(num(v.durationDays))}</p>
      </div>
      <div className="card">
        <h3 className="mb">Limits</h3>
        <p className="small muted mb">Empty: unlimited. A Super Admin can raise or lower a limit for one project (Projects › Edit) when its administrators ask.</p>
        <div className="grid plan-limit-grid">
          {PLAN_LIMITS.map((l) => (
            <Field key={l.key} label={l.label} error={fields[l.key]}>
              <input className="inp" type="number" min={1} placeholder="Unlimited" value={v[l.key]} onChange={(e) => set(l.key, e.target.value)} />
            </Field>
          ))}
        </div>
      </div>
      <div className="card">
        <div className="card-head">
          <h3>Modules <span className="small muted">· {moduleCount(features)}</span></h3>
          <div className="row">
            <button type="button" className="btn sm" onClick={() => setFeatures(Object.fromEntries(optional.map((f) => [f.key, true])))}>All</button>
            <button type="button" className="btn sm" onClick={() => setFeatures(Object.fromEntries(optional.map((f) => [f.key, false])))}>None</button>
          </div>
        </div>
        <p className="small muted mb">
          Every page of the workspace sidebar, in its sections. A module that is not chosen is hidden in the workspace of the plan's projects and refused by the server, whatever the members' roles say. Applications, Forms and Settings are in every plan: a project cannot work without them.
        </p>
        {PLAN_SECTIONS.map((sec) => (
          <div key={sec} className="plan-module-section">
            <div className="plan-section-title">{sec}</div>
            <div className="plan-module-grid">
              {PLAN_FEATURES.filter((f) => f.section === sec).map((f) => (
                <label key={f.key} className={`check plan-module ${f.always ? 'always' : ''}`}>
                  <input type="checkbox" checked={f.always || features[f.key] !== false} disabled={f.always} onChange={(e) => setFeatures({ ...features, [f.key]: e.target.checked })} />
                  <span>
                    <strong>{f.label}</strong> {f.always ? <Badge tone="green">Always included</Badge> : null}
                    <span className="small muted block-line">{f.description}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="card">
        <h3 className="mb">Expiry reminders</h3>
        <p className="small muted mb">The project's administrators get an e-mail this many days before the subscription expires, and one when it has expired. Only projects with a plan get them.</p>
        <div className="row">
          {reminders.length ? reminders.map((d) => (
            <span key={d} className="badge indigo reminder-chip">
              {d} {d === 1 ? 'day' : 'days'} before
              <button type="button" className="link" aria-label={`Remove the reminder ${d} days before`} onClick={() => setReminders(reminders.filter((x) => x !== d))}>✕</button>
            </span>
          )) : <span className="small muted">No reminders before the expiry.</span>}
        </div>
        {reminders.length < MAX_REMINDERS ? (
          <div className="row mt" style={{ alignItems: 'flex-end' }}>
            <Field label="Add a reminder (days before)" error={fields.reminderDays}>
              <input className="inp" type="number" min={1} max={365} value={day} style={{ maxWidth: 160 }} onChange={(e) => setDay(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addDay(); } }} />
            </Field>
            <button type="button" className="btn" onClick={addDay} disabled={!day}>Add</button>
          </div>
        ) : null}
      </div>
      <div className="card">
        <h3 className="mb">More in this plan</h3>
        <Field label="Lines shown with the plan (one per line)" error={fields.highlights} hint="e.g. Priority e-mail support, Onboarding call, Custom domain. For people to read: they change nothing.">
          <textarea className="inp" value={v.highlights} onChange={(e) => set('highlights', e.target.value)} />
        </Field>
      </div>
      {plan?.projectList.length ? (
        <div className="card flush table-wrap">
          <div className="card-head" style={{ padding: '14px 18px 0' }}><h3>Projects with this plan</h3></div>
          <table className="table">
            <thead><tr><th>Project</th><th>Status</th><th>Expires</th></tr></thead>
            <tbody>
              {plan.projectList.map((x) => (
                <tr key={x.id}>
                  <td><Link to={`/super-admin/projects/${x.id}`}>{x.name}</Link> <span className="small muted">{x.code}</span></td>
                  <td><ProjectStatusBadge status={x.status} expired={x.expired} /></td>
                  <td className="small">{x.expires_at ? `${fmtDate(x.expires_at)}${x.expired ? ' (expired)' : ''}` : 'Never'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <ErrorBox error={error} inline={PLAN_FIELDS} />
      <div className="row end">
        <Link className="btn" to="/super-admin/plans">Cancel</Link>
        <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : plan ? 'Save plan' : 'Create plan'}</button>
      </div>
    </form>
  );
}
export const PlanStatusBadge = ({ status }: { status: string }) => (
  <Badge tone={status === 'ACTIVE' ? 'green' : status === 'CANCELLED' ? 'red' : undefined}>{planStatusLabel(status)}</Badge>
);
const PLAN_FIELDS = ['name', 'description', 'price', 'currency', 'billingPeriod', 'durationDays', 'maxForms', 'maxSubmissions', 'maxUsers', 'maxStorageMb', 'reminderDays', 'highlights'];

/* ------------------------------------------------------------------------------------------- project: choose */

export interface SubscriptionValue {
  planId: string;
  maxForms: string;
  maxSubmissions: string;
  maxUsers: string;
  maxStorageMb: string;
  expiresLocal: string;
}

/*
 * The subscription fields of the project forms: the plan (optional), the expiry (the plan's duration from now when a plan
 * is chosen; editable) and the limits (with a plan, a value here is this project's own and wins over the plan's).
 */
export function SubscriptionFields({ value, onChange, timezone, fields, currentPlanId = null }: { value: SubscriptionValue; onChange: (patch: Partial<SubscriptionValue>) => void; timezone: string; fields: Record<string, string>; currentPlanId?: string | null }) {
  const plans = usePlans();
  const choosable = (plans.data ?? []).filter((p) => p.status === 'ACTIVE' || p.id === currentPlanId);
  const plan = choosable.find((p) => p.id === value.planId) ?? null;
  return (
    <div className="stack">
      <div className="grid2">
        <Field
          label="Subscription plan (optional)"
          error={fields.planId}
          hint={plan ? `${priceLabel(plan.price, plan.currency, plan.billing_period)} · ${durationText(plan.duration_days)}` : plans.data && !choosable.length ? <>No plans yet: <Link to="/super-admin/plans/new">create one</Link>.</> : 'No plan: every module, and only the limits set below.'}
        >
          <select
            className="inp"
            value={value.planId}
            onChange={(e) => {
              const next = choosable.find((p) => p.id === e.target.value);
              /* Another plan starts a new subscription: its duration from now (no plan: no expiry). */
              onChange({ planId: e.target.value, expiresLocal: next?.duration_days ? daysFromNowIn(timezone, next.duration_days) : '' });
            }}
          >
            <option value="">No plan — everything available</option>
            {choosable.map((p) => <option key={p.id} value={p.id}>{p.name}{p.status !== 'ACTIVE' ? ` (${planStatusLabel(p.status).toLowerCase()})` : ''}</option>)}
          </select>
        </Field>
        <Field label="Expires" error={fields.expiresLocal} hint={`${plan ? 'Set from the plan’s duration; you can change it. ' : 'Optional. '}In ${timezone} time; must be in the future.`}>
          <input className="inp" type="datetime-local" min={nowIn(timezone)} value={value.expiresLocal} onChange={(e) => onChange({ expiresLocal: e.target.value })} />
        </Field>
      </div>
      {plan ? (
        <div className="plan-summary">
          <div className="small"><strong>{plan.name}</strong> includes:</div>
          <FeatureList features={plan.features} compact />
        </div>
      ) : null}
      <div>
        <div className="small muted mb">{plan ? `Limits of this project. Empty: the plan’s. Fill one in to raise or lower it for this project only.` : 'Limits (optional). Empty: unlimited.'}</div>
        <div className="grid plan-limit-grid">
          {PLAN_LIMITS.map((l) => (
            <Field key={l.key} label={l.label} error={fields[l.key]} hint={plan ? `Plan: ${limitText(plan[COLUMN[l.key]], l.key)}` : undefined}>
              <input className="inp" type="number" min={1} placeholder={plan ? limitText(plan[COLUMN[l.key]], l.key) : 'Unlimited'} value={value[l.key]} onChange={(e) => onChange({ [l.key]: e.target.value } as Partial<SubscriptionValue>)} />
            </Field>
          ))}
        </div>
      </div>
    </div>
  );
}

export const subscriptionProblems = (v: SubscriptionValue, timezone: string, expiryChanged = true) => ({
  expiresLocal: expiryChanged && futureProblem(v.expiresLocal, timezone),
});

/* -------------------------------------------------------------------------------------------- project: detail */

export function SubscriptionCard({ projectId, timezone, subscription: s, onChanged, onEdit }: { projectId: string; timezone: string; subscription: Subscription & { reminders: { expires_at: string; days_before: number; sent_at: string; recipients: number }[] }; onChanged: (detail: never) => void; onEdit: () => void }) {
  const toast = useToast();
  const [renew, setRenew] = useState(false);
  if (!s.plan)
    return (
      <div className="card">
        <div className="card-head"><h2>Subscription</h2><button className="btn sm" onClick={onEdit}>Choose a plan</button></div>
        <p className="small muted">No plan: every module is available{s.expiresAt ? `; the project expires ${fmtDate(s.expiresAt)}` : ''}.</p>
        <div className="usage-list mt">{s.limits.map((u) => <UsageMeter key={u.key} u={u} />)}</div>
      </div>
    );
  const p = s.plan;
  const from = s.expiresAt && !s.expired ? new Date(s.expiresAt) : new Date();
  const renewTo = p.duration_days ? new Date(from.getTime() + p.duration_days * 86_400_000) : null;
  return (
    <div className="card">
      <div className="card-head">
        <h2>Subscription</h2>
        <div className="row">
          <button className="btn sm" onClick={onEdit}>Change plan</button>
          {p.duration_days && p.status !== 'CANCELLED' ? <button className="btn sm primary" onClick={() => setRenew(true)}>Renew</button> : null}
        </div>
      </div>
      <div className="row between mb">
        <div>
          <div className="plan-name-line"><strong>{p.name}</strong> {p.status !== 'ACTIVE' ? <Badge tone={p.status === 'CANCELLED' ? 'amber' : undefined}>Plan {planStatusLabel(p.status).toLowerCase()}</Badge> : null}</div>
          <div className="small muted">{priceLabel(p.price, p.currency, p.billing_period)}</div>
        </div>
        <div className="small" style={{ textAlign: 'right' }}>
          {s.expiresAt ? <>Expires <strong>{fmtDate(s.expiresAt)}</strong></> : 'Never expires'}
          {s.expiresAt ? <div>{s.expired ? <Badge tone="red">Expired</Badge> : s.daysLeft !== null && s.daysLeft <= 30 ? <Badge tone="amber">{daysLeftText(s)}</Badge> : <span className="muted">{daysLeftText(s)}</span>}</div> : null}
        </div>
      </div>
      {p.status === 'CANCELLED' ? <div className="mb"><Notice tone="warn">The {p.name} plan is cancelled: this subscription cannot be renewed. Give the project another plan before it ends.</Notice></div> : null}
      <div className="usage-list">{s.limits.map((u) => <UsageMeter key={u.key} u={u} />)}</div>
      {s.limits.some((u) => u.own !== null) ? <p className="hint mt">Set for this project: {s.limits.filter((u) => u.own !== null).map((u) => `${limitName(u.key).toLowerCase()} ${limitText(u.own, u.key)} (plan: ${limitText(u.plan, u.key)})`).join(', ')}.</p> : null}
      <div className="mt"><FeatureList features={p.features} compact /></div>
      <dl className="kv compact mt">
        <dt>Started</dt><dd>{s.startedAt ? fmtDate(s.startedAt) : '—'}</dd>
        <dt>Reminders</dt><dd>{p.duration_days || s.expiresAt ? reminderText(p.reminder_days) : '—'}</dd>
        <dt>Sent</dt><dd>{s.reminders.length ? s.reminders.map((r) => `${r.days_before ? `${r.days_before} days before` : 'expired'} (${fmtDate(r.sent_at, false)}, ${r.recipients} ${r.recipients === 1 ? 'admin' : 'admins'})`).join('; ') : 'None yet'}</dd>
      </dl>
      {renew && renewTo ? (
        <Confirm
          title="Renew subscription"
          confirmLabel="Renew"
          onClose={() => setRenew(false)}
          onConfirm={async () => {
            const r = await papi(`/platform/projects/${projectId}/subscription/renew`, { method: 'POST', body: {} });
            onChanged(r.data as never);
            toast('Subscription renewed');
          }}
        >
          The {p.name} subscription is extended by {p.duration_days} days{s.expiresAt && !s.expired ? ' from its current end' : ' from now'}: it expires {fmtDate(renewTo.toISOString())} ({timezone}). Its administrators are reminded again before the new end.
        </Confirm>
      ) : null}
    </div>
  );
}
