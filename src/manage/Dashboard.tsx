import { Link, useNavigate } from 'react-router-dom';
import { BarChart, DailyBars } from '../components/Charts';
import { Empty, ErrorBox, LifecycleBadge, PageHead, Spinner, useAsync } from '../components/ui';
import { Card } from './Layout';
import { applicationsLink, FormPicker, sapi, useFormParam, useForms } from './common';
import { useStaff } from './session';

/* The project dashboard: real counts of one form (candidates and applications counted separately), target and charts. */
export interface DashboardData {
  form: { id: string; name: string; state: string; targetCount: number | null; hardCap: number | null; submittedCount: number };
  counts: {
    registered: number | null;
    registeredWithoutApplication: number | null;
    notStarted: number;
    inProgress: number;
    submitted: number;
    applications: number;
    target: number | null;
    remaining: number | null;
    achievement: number | null;
  };
  cards: string[];
  charts: { key: string; type: string; title: string; data: { value: string | null; label: string; count: number }[] }[];
  daily: { day: string; n: number }[];
}

export const CARD_INFO: Record<string, { label: string; stage?: string; help: string }> = {
  registered: { label: 'Registered candidates', help: 'People who registered (accounts / verified contacts)' },
  not_started: { label: 'Not started', stage: 'NOT_STARTED', help: 'Applications started with no answer yet' },
  in_progress: { label: 'In progress', stage: 'IN_PROGRESS', help: 'Drafts with answers, not submitted' },
  submitted: { label: 'Submitted', stage: 'SUBMITTED', help: 'Final submissions' },
  applications: { label: 'Applications', help: 'Drafts and submissions together' },
  target: { label: 'Target', help: 'Goal for submissions (does not close the form)' },
  remaining: { label: 'Remaining to target', help: 'Target minus submissions' },
  achievement: { label: 'Target achieved', help: 'Submissions as a share of the target' },
};

/* The target cards show the form's target, which is set in its settings. */
const TARGET_CARDS = new Set(['target', 'remaining', 'achievement']);

/*
 * Where a card leads, or null when the member may not open it there: the applications it counted, or the form setting it
 * shows. "Registered candidates" counts people, not applications, and no list of people exists to open.
 */
export function cardLink(key: string, formId: string, can: (permission: string) => boolean): string | null {
  const info = CARD_INFO[key];
  if (!info) return null;
  if (info.stage || key === 'applications') return can('applications.view') ? applicationsLink(formId, { stage: info.stage }) : null;
  if (TARGET_CARDS.has(key)) return can('forms.view') ? `/manage/forms/${formId}/settings` : null;
  return null;
}

export function cardValue(key: string, c: DashboardData['counts']): string {
  switch (key) {
    case 'registered':
      return c.registered === null ? '—' : String(c.registered);
    case 'not_started':
      return String(c.notStarted);
    case 'in_progress':
      return String(c.inProgress);
    case 'submitted':
      return String(c.submitted);
    case 'applications':
      return String(c.applications);
    case 'target':
      return c.target === null ? 'Not set' : String(c.target);
    case 'remaining':
      return c.remaining === null ? '—' : String(c.remaining);
    case 'achievement':
      return c.achievement === null ? '—' : `${c.achievement}%`;
    default:
      return '—';
  }
}

export default function DashboardPage() {
  const s = useStaff();
  const forms = useForms();
  const [formId, setFormId] = useFormParam(forms.data);
  const navigate = useNavigate();
  const data = useAsync(async () => (formId ? (await sapi<DashboardData>('/manage/dashboard', { query: { formId } })).data : null), [formId]);
  if (forms.loading) return <Spinner />;
  if (!forms.data?.length)
    return (
      <>
        <PageHead title="Dashboard" />
        <div className="card">
          <Empty title="No forms yet">
            {s.can('forms.create') ? <button className="btn primary" onClick={() => navigate('/manage/forms')}>Create your first form</button> : <p>Forms will appear here once they are created.</p>}
          </Empty>
        </div>
      </>
    );
  const form = forms.data.find((f) => f.id === formId);
  const d = data.data;
  return (
    <>
      <PageHead
        title="Dashboard"
        sub={form ? <span className="row">{form.name} <LifecycleBadge lifecycle={form.lifecycle} /></span> : undefined}
        actions={<FormPicker forms={forms.data} value={formId} onChange={setFormId} />}
      />
      <ErrorBox error={data.error} />
      {!d ? (
        <Spinner />
      ) : (
        <div className="stack" style={{ gap: 16 }}>
          <div className="stats">
            {d.cards.map((k) => {
              const info = CARD_INFO[k]!;
              const to = cardLink(k, d.form.id, s.can);
              const body = (
                <>
                  <div className="label">{info.label}</div>
                  <div className="value">{cardValue(k, d.counts)}</div>
                  <div className="small muted">{k === 'registered' && d.counts.registeredWithoutApplication ? `${d.counts.registeredWithoutApplication} without an application` : info.help}</div>
                </>
              );
              return to ? (
                <Link key={k} className="stat" to={to}>
                  {body}
                </Link>
              ) : (
                <div key={k} className="stat">
                  {body}
                </div>
              );
            })}
          </div>
          {d.counts.target ? (
            <Card title="Target">
              <div className="progress" style={{ height: 12 }}>
                <span style={{ width: `${Math.min(100, d.counts.achievement ?? 0)}%` }} />
              </div>
              <p className="small muted mt">
                {d.counts.submitted} of {d.counts.target} submissions{d.counts.submitted > d.counts.target ? ' — the target is exceeded' : ''}
                {d.form.hardCap ? ` · hard cap ${d.form.hardCap}` : ' · no hard cap: the target does not close the form'}
              </p>
            </Card>
          ) : null}
          <div className="grid2">
            <Card title="Submissions, last 30 days">
              <DailyBars data={d.daily} />
            </Card>
            {d.charts.map((c) => (
              <Card key={c.key} title={c.title}>
                <BarChart
                  data={c.data}
                  onPick={s.can('applications.view') ? (x) => navigate(applicationsLink(d.form.id, { filters: [{ key: c.key, op: x.value === null ? 'empty' : 'eq', ...(x.value === null ? {} : { value: x.value }) }] })) : undefined}
                />
              </Card>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
