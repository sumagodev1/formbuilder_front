import { daysLeftText, durationText, FeatureList, limitName, reminderText, UsageMeter, type Subscription } from '../components/plan-ui';
import { Badge, ErrorBox, Notice, PageHead, Spinner, fmtDate, useAsync } from '../components/ui';
import { priceLabel } from '../engine';
import { usePlatformInfo } from '../platform';
import { sapi } from './common';
import { Card } from './Layout';

/*
 * The project's subscription (only when the Super Admin gave it a plan): the plan, its expiry, what it includes and how
 * much of each limit is used. Plans and limits are changed by the platform administrator, never here.
 */
export default function SubscriptionPage() {
  const info = usePlatformInfo();
  const d = useAsync(async () => (await sapi<Subscription>('/manage/subscription')).data, []);
  if (!d.data) return d.error ? <ErrorBox error={d.error} /> : <Spinner />;
  const s = d.data;
  const p = s.plan!;
  const contact = [info.supportEmail, info.supportPhone].filter(Boolean).join(' · ');
  const full = s.limits.filter((u) => u.limit !== null && u.used >= u.limit);
  return (
    <>
      <PageHead title="Subscription" sub="Your plan, what it includes and how much of it is used. The platform administrator changes plans and limits." />
      {s.expired ? (
        <Notice tone="error">The subscription expired on {fmtDate(s.expiresAt, false)}. Contact the platform administrator to renew it.</Notice>
      ) : s.daysLeft !== null && s.daysLeft <= 30 ? (
        <Notice tone="warn">The subscription expires on {fmtDate(s.expiresAt, false)} ({daysLeftText(s)}). Contact the platform administrator to renew it.</Notice>
      ) : null}
      {p.status === 'CANCELLED' ? <Notice tone="warn">The {p.name} plan has been discontinued and cannot be renewed. Before the subscription ends, ask the platform administrator to move this project to another plan.</Notice> : null}
      {full.length ? <Notice tone="warn">You have reached the {full.map((u) => limitName(u.key).toLowerCase()).join(' and ')} limit of your plan. Contact the platform administrator to increase it.</Notice> : null}
      <div className="grid2 mt" style={{ alignItems: 'start' }}>
        <Card title="Plan" actions={s.expired ? <Badge tone="red">Expired</Badge> : p.status === 'CANCELLED' ? <Badge tone="amber">Discontinued</Badge> : <Badge tone="green">Active</Badge>}>
          <div className="plan-name-line"><strong style={{ fontSize: 22 }}>{p.name}</strong></div>
          <div className="plan-price">{priceLabel(p.price, p.currency, p.billing_period)}</div>
          {p.description ? <p className="small muted">{p.description}</p> : null}
          <dl className="kv compact mt">
            <dt>Started</dt><dd>{s.startedAt ? fmtDate(s.startedAt, false) : '—'}</dd>
            <dt>Expires</dt><dd>{s.expiresAt ? <>{fmtDate(s.expiresAt)} <span className="small muted">{daysLeftText(s)}</span></> : 'Never'}</dd>
            <dt>Duration</dt><dd>{durationText(p.duration_days)}</dd>
            <dt>Reminders</dt><dd>{s.expiresAt ? `E-mailed to the project administrators ${reminderText(p.reminder_days)}` : '—'}</dd>
          </dl>
          {p.highlights.length ? <ul className="plan-highlights mt">{p.highlights.map((h) => <li key={h}>{h}</li>)}</ul> : null}
        </Card>
        <Card title="Usage">
          <div className="usage-list">{s.limits.map((u) => <UsageMeter key={u.key} u={u} />)}</div>
          <p className="hint mt">When a limit is reached, ask the platform administrator to increase it for this project.</p>
        </Card>
      </div>
      <div className="mt">
        <Card title="Modules in your plan">
          <FeatureList features={p.features} />
          <p className="hint mt">Applications, Forms and Settings are part of every plan. A module that is not included is hidden for everyone in this project.</p>
        </Card>
      </div>
      <div className="mt">
        <Notice tone="info">To renew, upgrade or raise a limit, contact the platform administrator{contact ? `: ${contact}` : ''}.</Notice>
      </div>
    </>
  );
}
