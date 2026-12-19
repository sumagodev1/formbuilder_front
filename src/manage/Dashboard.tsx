import { Link, useNavigate } from 'react-router-dom';
import { BarChart, DailyBars } from '../components/Charts';
import { Panel } from '../components/console/frame';
import { CIcon, type ConsoleIconName } from '../components/console/icons';
import { Donut, PanelEmpty, plural, StatCard, type Note, type Tone } from '../components/console/widgets';
import { Empty, ErrorBox, LifecycleBadge, PageHead, Spinner, useAsync } from '../components/ui';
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
      {d ? <Overview d={d} /> : data.error ? null : <DashboardSkeleton />}
    </>
  );
}

/* --------------------------------------------------------------------------------------------- overview */

const CARD_LOOK: Record<string, { icon: ConsoleIconName; tone: Tone }> = {
  registered: { icon: 'users', tone: 'info' },
  not_started: { icon: 'circleDashed', tone: 'muted' },
  in_progress: { icon: 'edit', tone: 'warn' },
  submitted: { icon: 'checkCircle', tone: 'ok' },
  applications: { icon: 'inbox', tone: 'brand' },
};

function Overview({ d }: { d: DashboardData }) {
  const s = useStaff();
  const navigate = useNavigate();
  const c = d.counts;
  const stageCards = d.cards.filter((k) => CARD_INFO[k] && !TARGET_CARDS.has(k));
  const targetCards = d.cards.filter((k) => TARGET_CARDS.has(k));
  /* The same days as the chart: today and the six before it. */
  const week = new Set(Array.from({ length: 7 }, (_, i) => new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10)));
  const lastWeek = d.daily.filter((x) => week.has(x.day)).reduce((sum, x) => sum + Number(x.n), 0);
  const notes = (k: string): Note[] => {
    switch (k) {
      case 'registered':
        return c.registeredWithoutApplication ? [{ tone: 'warn', text: `${c.registeredWithoutApplication.toLocaleString()} without an application` }] : [{ tone: 'muted', text: 'Accounts and verified contacts' }];
      case 'not_started':
        return [{ tone: 'muted', text: 'Started, no answer yet' }];
      case 'in_progress':
        return [{ tone: 'warn', text: 'Answers saved, not submitted' }];
      case 'submitted':
        return [{ tone: 'ok', text: `${lastWeek.toLocaleString()} in the last 7 days` }];
      case 'applications':
        return [{ tone: 'muted', text: plural(c.notStarted + c.inProgress, 'not submitted yet', 'not submitted yet') }];
      default:
        return [];
    }
  };
  const stageTo = (stage: string) => (s.can('applications.view') ? applicationsLink(d.form.id, { stage }) : undefined);
  return (
    <>
      {stageCards.length ? (
        <div className={`sa-stats n${Math.min(stageCards.length, 5)}`}>
          {stageCards.map((k) => {
            const v = cardValue(k, c);
            return (
              <StatCard
                key={k}
                title={CARD_INFO[k]!.label}
                hint={CARD_INFO[k]!.help}
                value={/^\d+$/.test(v) ? Number(v) : v}
                icon={CARD_LOOK[k]!.icon}
                tone={CARD_LOOK[k]!.tone}
                to={cardLink(k, d.form.id, s.can)}
                notes={notes(k)}
              />
            );
          })}
        </div>
      ) : null}
      <div className="sa-charts">
        <Panel title="Submissions, last 30 days">
          <DailyBars data={d.daily} />
        </Panel>
        <Panel title="Applications by stage">
          {c.applications ? (
            <Donut
              ariaLabel={`${c.applications} applications: ${c.submitted} submitted, ${c.inProgress} in progress, ${c.notStarted} not started`}
              unit={['Application', 'Applications']}
              segments={[
                { key: 'submitted', label: 'Submitted', short: 'Submitted', long: 'Submitted', value: c.submitted, tone: 'on', to: stageTo('SUBMITTED') },
                { key: 'in_progress', label: 'In progress', short: 'In progress', long: 'In progress', value: c.inProgress, tone: 'warn', to: stageTo('IN_PROGRESS') },
                { key: 'not_started', label: 'Not started', short: 'Not started', long: 'Not started', value: c.notStarted, tone: 'off', to: stageTo('NOT_STARTED') },
              ]}
            />
          ) : (
            <PanelEmpty icon="inbox" title="No applications yet">
              <small>Applications appear here once candidates start the form.</small>
            </PanelEmpty>
          )}
        </Panel>
      </div>
      {targetCards.length ? <TargetPanel d={d} show={new Set(targetCards)} /> : null}
      {d.charts.length ? (
        <div className={`ws-chart-grid${d.charts.length % 2 ? ' is-odd' : ''}`}>
          {d.charts.map((chart) => (
            <Panel key={chart.key} title={chart.title}>
              <BarChart
                label={chart.title}
                data={chart.data}
                onPick={
                  s.can('applications.view')
                    ? (x) => navigate(applicationsLink(d.form.id, { filters: [{ key: chart.key, op: x.value === null ? 'empty' : 'eq', ...(x.value === null ? {} : { value: x.value }) }] }))
                    : undefined
                }
              />
            </Panel>
          ))}
        </div>
      ) : null}
    </>
  );
}

/* The target of the form: how far the submissions have come, with the numbers the dashboard settings chose to show. */
function TargetPanel({ d, show }: { d: DashboardData; show: Set<string> }) {
  const s = useStaff();
  const c = d.counts;
  const settings = s.can('forms.view') ? `/manage/forms/${d.form.id}/settings` : null;
  const action = settings ? (
    <Link className="sa-more" to={settings}>
      Form settings <CIcon name="arrowRight" size={15} />
    </Link>
  ) : undefined;
  if (c.target === null)
    return (
      <Panel title="Target" action={action} className="ws-target">
        <div className="ws-target-empty">
          <span className="sa-stat-icon t-muted" aria-hidden="true">
            <CIcon name="target" size={21} />
          </span>
          <div>
            <strong>No target set</strong>
            <p>A target is a goal for submissions; it does not close the form. Set one in the form&apos;s settings.</p>
          </div>
        </div>
      </Panel>
    );
  const pct = c.achievement ?? (c.target ? Math.round((c.submitted / c.target) * 100) : 0);
  const exceeded = c.submitted > c.target;
  return (
    <Panel title="Target" action={action} className="ws-target">
      <div className="ws-target-body">
        <div className="ws-target-pct">
          <strong>{show.has('achievement') ? `${pct}%` : c.submitted.toLocaleString()}</strong>
          <small>{show.has('achievement') ? 'of the target' : `of ${c.target.toLocaleString()} submissions`}</small>
        </div>
        <div className="ws-target-track-wrap">
          <div
            className={`ws-target-track${exceeded ? ' is-over' : ''}`}
            role="progressbar"
            aria-label="Submissions towards the target"
            aria-valuemin={0}
            aria-valuemax={c.target}
            aria-valuenow={Math.min(c.submitted, c.target)}
            aria-valuetext={`${c.submitted} of ${c.target} submissions`}
          >
            <span style={{ width: `${Math.min(100, pct)}%` }} />
          </div>
          <p className="ws-target-note">
            {c.submitted.toLocaleString()} of {c.target.toLocaleString()} submissions{exceeded ? ' — the target is exceeded' : ''}
            {d.form.hardCap ? ` · hard cap ${d.form.hardCap.toLocaleString()}` : ' · no hard cap: the target does not close the form'}
          </p>
        </div>
        <ul className="ws-target-nums">
          {show.has('target') ? (
            <li>
              <span>Target</span>
              <b>{c.target.toLocaleString()}</b>
            </li>
          ) : null}
          <li>
            <span>Submitted</span>
            <b>{c.submitted.toLocaleString()}</b>
          </li>
          {show.has('remaining') ? (
            <li>
              <span>Remaining</span>
              <b>{(c.remaining ?? Math.max(0, c.target - c.submitted)).toLocaleString()}</b>
            </li>
          ) : null}
        </ul>
      </div>
    </Panel>
  );
}

function DashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the dashboard">
      <div className="sa-stats">
        {[0, 1, 2, 3].map((i) => (
          <div className="sa-stat is-skel" key={i}>
            <span className="sa-skel w40" />
            <span className="sa-skel h32 w25" />
            <span className="sa-skel w60" />
          </div>
        ))}
      </div>
      <div className="sa-charts">
        {[0, 1].map((i) => (
          <div className="sa-panel is-skel" key={i}>
            <span className="sa-skel w40" />
            <span className="sa-skel h120" />
          </div>
        ))}
      </div>
    </div>
  );
}
