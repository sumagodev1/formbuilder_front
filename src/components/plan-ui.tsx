import { featureIncluded, PLAN_FEATURES, PLAN_SECTIONS, type PlanFeatureDef, type PlanLimitKey } from '../engine';

/* What the Super Admin console and the workspace both show of a subscription plan: limits, usage, modules. */

export interface LimitUsage {
  key: PlanLimitKey;
  label: string;
  noun: string;
  /* What applies: the project's own value, else the plan's (null: unlimited). */
  limit: number | null;
  own: number | null;
  plan: number | null;
  used: number;
}

export interface Subscription {
  plan: {
    id: string;
    name: string;
    description: string | null;
    price: number | null;
    currency: string;
    billing_period: string;
    duration_days: number | null;
    status: string;
    features: Record<string, boolean>;
    highlights: string[];
    reminder_days: number[];
  } | null;
  startedAt: string | null;
  expiresAt: string | null;
  expired: boolean;
  daysLeft: number | null;
  limits: LimitUsage[];
}

const n = (x: number) => x.toLocaleString('en-IN');

/* "Forms", "Submissions", "Users", "Storage". */
export const limitName = (key: PlanLimitKey) => ({ maxForms: 'Forms', maxSubmissions: 'Submissions', maxUsers: 'Users', maxStorageMb: 'Storage' })[key];

/* "500", "100 MB", "Unlimited". */
export const limitText = (value: number | null | undefined, key: PlanLimitKey) =>
  value === null || value === undefined ? 'Unlimited' : key === 'maxStorageMb' ? `${n(value)} MB` : n(value);

/* "365 days (1 year)", "Never expires". */
export function durationText(days: number | null | undefined): string {
  if (!days) return 'Never expires';
  const years = days / 365;
  if (Number.isInteger(years)) return `${n(days)} days (${years} ${years === 1 ? 'year' : 'years'})`;
  return `${n(days)} ${days === 1 ? 'day' : 'days'}`;
}

export const reminderText = (days: number[]) =>
  days.length ? `${days.join(', ')} ${days.length === 1 && days[0] === 1 ? 'day' : 'days'} before it expires` : 'No reminders';

/* "in 12 days", "today", "expired". */
export const daysLeftText = (s: { expired: boolean; daysLeft: number | null }) =>
  s.expired ? 'expired' : s.daysLeft === null ? '' : s.daysLeft <= 1 ? 'less than a day left' : `${s.daysLeft} days left`;

/* One limit: used of allowed, as a bar (amber from 80 %, red when reached). */
export function UsageMeter({ u }: { u: LimitUsage }) {
  const pct = u.limit ? Math.min(100, Math.round((u.used / u.limit) * 100)) : 0;
  const tone = !u.limit ? '' : pct >= 100 ? 'full' : pct >= 80 ? 'high' : '';
  return (
    <div className={`usage ${tone}`}>
      <div className="row between usage-head">
        <span className="usage-label">{limitName(u.key)}</span>
        <span className="small">
          <strong>{u.key === 'maxStorageMb' ? `${u.used} MB` : n(u.used)}</strong> {u.limit ? `of ${limitText(u.limit, u.key)}` : 'used · unlimited'}
        </span>
      </div>
      {u.limit ? (
        <div className="progress" role="progressbar" aria-label={u.label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: `${pct}%` }} />
        </div>
      ) : null}
    </div>
  );
}

/* "14 of 17 modules". */
export const moduleCount = (features: Record<string, boolean>) => `${PLAN_FEATURES.filter((f) => featureIncluded(features, f.key)).length} of ${PLAN_FEATURES.length} modules`;

/* Every module of the workspace sidebar, included (✓) or not (✕): in two columns (compact), or under the sidebar's sections. */
export function FeatureList({ features, compact }: { features: Record<string, boolean>; compact?: boolean }) {
  const item = (f: PlanFeatureDef) => {
    const on = featureIncluded(features, f.key);
    return (
      <li key={f.key} className={on ? 'on' : 'off'} title={f.description}>
        <span aria-hidden="true">{on ? '✓' : '✕'}</span> <span className="plan-feature-label">{f.label}</span>
        <span className="sr-only">{on ? ' (included)' : ' (not included)'}</span>
      </li>
    );
  };
  if (compact) return <ul className="plan-features compact">{PLAN_FEATURES.map(item)}</ul>;
  return (
    <div className="plan-feature-groups">
      {PLAN_SECTIONS.map((sec) => (
        <div key={sec}>
          <div className="plan-section-title">{sec}</div>
          <ul className="plan-features">{PLAN_FEATURES.filter((f) => f.section === sec).map(item)}</ul>
        </div>
      ))}
    </div>
  );
}
