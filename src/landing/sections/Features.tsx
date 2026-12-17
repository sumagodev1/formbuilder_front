import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { FEATURES, SECURITY_LOG } from '../content';
import { Icon, type IconName } from '../icons';
import { Count, useActive, useSteps, useTyped } from '../motion';

/* Six capabilities as an asymmetric bento grid; each card runs its own small demonstration while on screen. */
export function AnimatedFeatureGrid() {
  const ref = useRef<HTMLElement>(null);
  const active = useActive(ref);
  return (
    <section className="lp-sec lp-feat-sec" id="features" ref={ref} data-run={active} aria-labelledby="lp-feat-title">
      <div className="lp-wrap">
        <header className="lp-head">
          <p className="lp-kicker">
            <Icon name="sparkle" size={15} /> Features
          </p>
          <h2 className="lp-h2" id="lp-feat-title">
            Everything you need to manage applications.
          </h2>
          <p className="lp-sub">One platform from the first field to the final export — each piece below is the product doing its job.</p>
        </header>
        <div className="lp-bento">
          <BuildCard active={active} />
          <UrlCard active={active} />
          <ScheduleCard active={active} />
          <SecureCard active={active} />
          <DashCard active={active} />
          <CandidateCard active={active} />
        </div>
      </div>
    </section>
  );
}

function Card({ area, icon, title, text, children, dark }: { area: string; icon: IconName; title: string; text: string; children: ReactNode; dark?: boolean }) {
  return (
    <article className={`lp-card lp-card-${area} ${dark ? 'is-dark' : ''}`}>
      <div className="lp-card-art" aria-hidden="true">
        {children}
      </div>
      <div className="lp-card-copy">
        <span className="lp-card-ic">
          <Icon name={icon} size={18} />
        </span>
        <h3>{title}</h3>
        <p>{text}</p>
      </div>
    </article>
  );
}

const BUILD_MS = [1100, 1300, 1300, 1300, 1500, 1700] as const;
const BUILD_ROWS = [
  { k: 'name', icon: 'text', label: 'Full name' },
  { k: 'student', icon: 'radio', label: 'Are you a student?' },
  { k: 'college', icon: 'school', label: 'College name', cond: 'Shown when student = Yes' },
  { k: 'marks', icon: 'number', label: 'Marks obtained' },
  { k: 'pct', icon: 'calc', label: 'Percentage', calc: true },
] as const;

function BuildCard({ active }: { active: boolean }) {
  const [step] = useSteps(BUILD_MS, active, 5);
  const [version, setVersion] = useState(1);
  useEffect(() => {
    if (step === 0) setVersion((v) => (v % 4) + 1);
  }, [step]);
  const shown = [0, 2, 4, 5, 5, 5][step]!;
  /* Step 4 reorders: marks moves above college. */
  const order = step >= 4 ? [0, 1, 3, 2, 4] : [0, 1, 2, 3, 4];
  return (
    <Card area="build" icon="layers" title={FEATURES.build.title} text={FEATURES.build.text}>
      <div className="lp-fb">
        <div className="lp-fb-tabs">
          <span className="is-on">Page 1 · Applicant</span>
          <span>Page 2 · Documents</span>
          <span className={`lp-fb-ver ${step === 5 ? 'is-pub' : ''}`}>{step === 5 ? `Published v${version}` : `Draft v${version}`}</span>
        </div>
        <div className="lp-fb-list" style={{ height: `${5 * 44}px` }}>
          {BUILD_ROWS.map((r, i) => (
            <div key={r.k} className={`lp-fb-row ${i < shown ? 'is-in' : ''} ${'cond' in r ? 'is-cond' : ''}`} style={{ transform: `translateY(${order.indexOf(i) * 44}px)` } as CSSProperties}>
              <Icon name={r.icon} size={15} />
              <span>{r.label}</span>
              {'cond' in r ? (
                <em className="lp-fb-tag">
                  <Icon name="branch" size={12} /> {r.cond}
                </em>
              ) : null}
              {'calc' in r ? (
                <em className="lp-fb-tag is-calc">
                  = 452 / 500 × 100 → <b>{step >= 3 ? '90.4%' : '—'}</b>
                </em>
              ) : null}
            </div>
          ))}
        </div>
        <ul className="lp-fb-chips">
          {FEATURES.build.chips.map((c, i) => (
            <li key={c} style={{ ['--i' as string]: i }}>
              {c}
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

const URL_MS = [2300, 1100, 1500, 500] as const;
function UrlCard({ active }: { active: boolean }) {
  const [step] = useSteps(URL_MS, active, 2);
  const [which, setWhich] = useState(0);
  useEffect(() => {
    if (step === 3) setWhich((w) => (w + 1) % FEATURES.url.urls.length);
  }, [step]);
  const url = FEATURES.url.urls[which]!;
  const typed = useTyped(url, step <= 2, active, 38);
  return (
    <Card area="url" icon="globe" title={FEATURES.url.title} text={FEATURES.url.text}>
      <div className="lp-url">
        <div className="lp-url-bar">
          <span className="lp-dots">
            <i />
            <i />
            <i />
          </span>
          <div className="lp-url-in">
            <Icon name="lock" size={12} />
            <span>{typed}</span>
            {step === 0 ? <i className="lp-caret" /> : null}
          </div>
        </div>
        <div className={`lp-url-card ${step >= 1 && step <= 2 ? 'is-on' : ''}`}>
          <Icon name="qr" size={30} />
          <div>
            <b>{which === 0 ? 'Internship Programme' : 'Feedback form'}</b>
            <span>Link and QR code ready</span>
          </div>
          <span className={`lp-url-copy ${step === 2 ? 'is-done' : ''}`}>
            <Icon name={step === 2 ? 'check' : 'copy'} size={13} />
            {step === 2 ? 'Copied' : 'Copy'}
          </span>
        </div>
      </div>
    </Card>
  );
}

const SCHED_MS = [1200, 1300, 1500, 1700, 1400, 2200] as const;
const SCHED = [
  { st: 'Scheduled', cap: 0, msg: 'Opens 3 Mar, 10:00 IST' },
  { st: 'Scheduled', cap: 0, msg: 'Open 3 – 24 Mar · Asia/Kolkata' },
  { st: 'Open', cap: 140, msg: 'Accepting applications' },
  { st: 'Paused', cap: 310, msg: 'Paused for maintenance — back at 6:00 PM' },
  { st: 'Open', cap: 455, msg: 'Accepting applications' },
  { st: 'Closed', cap: 500, msg: 'Hard cap of 500 reached' },
] as const;
function ScheduleCard({ active }: { active: boolean }) {
  const [step] = useSteps(SCHED_MS, active, 4);
  const s = SCHED[step]!;
  const lo = 3;
  const hi = step >= 1 ? 24 : 3;
  return (
    <Card area="sched" icon="calendar" title={FEATURES.schedule.title} text={FEATURES.schedule.text}>
      <div className="lp-sch">
        <div className="lp-sch-top">
          <b>March</b>
          <span className={`lp-st lp-st-${s.st.toLowerCase()}`}>{s.st}</span>
        </div>
        <div className="lp-cal">
          {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
            <i key={d} className={`${d === lo || d === hi ? 'is-end' : ''} ${d > lo && d < hi ? 'is-mid' : ''}`}>
              {d}
            </i>
          ))}
        </div>
        <div className="lp-cap">
          <div className="lp-cap-l">
            <span>Applications</span>
            <b>
              <Count value={s.cap} /> / 500
            </b>
          </div>
          <span className="lp-cap-bar">
            <i style={{ transform: `scaleX(${s.cap / 500})` }} className={s.cap >= 500 ? 'is-full' : ''} />
          </span>
        </div>
        <p className="lp-sch-msg" key={s.msg}>
          <Icon name={s.st === 'Paused' ? 'pause' : s.st === 'Closed' ? 'lock' : 'clock'} size={12} /> {s.msg}
        </p>
      </div>
    </Card>
  );
}

const SECURE_MS = [1800, 1800] as const;
function SecureCard({ active }: { active: boolean }) {
  const [step] = useSteps(SECURE_MS, active, 1);
  const [log, setLog] = useState(0);
  useEffect(() => setLog((n) => n + 1), [step]);
  const restricted = step === 1;
  const entries = [0, 1, 2].map((k) => SECURITY_LOG[(log + k) % SECURITY_LOG.length]!);
  return (
    <Card area="secure" icon="shieldCheck" title={FEATURES.secure.title} text={FEATURES.secure.text} dark>
      <div className="lp-sec-mini">
        <div className="lp-iso">
          <span>
            <i style={{ background: '#E50935' }} />
            Internship
          </span>
          <span className="lp-iso-wall">
            <Icon name="lock" size={12} />
          </span>
          <span>
            <i style={{ background: '#7C3AED' }} />
            Scholarship
          </span>
        </div>
        <div className="lp-role">
          <span className={!restricted ? 'is-on' : ''}>Administrator</span>
          <span className={restricted ? 'is-on' : ''}>Reviewer</span>
        </div>
        <div className="lp-mrec">
          <span>ID number</span>
          <b className={restricted ? 'is-masked' : ''}>{restricted ? '•••• •••• 1129' : '4821 7730 1129'}</b>
          <span>Address</span>
          <b className={restricted ? 'is-hidden' : ''}>{restricted ? 'Hidden for this role' : '12, Baner Road, Pune'}</b>
        </div>
        <ul className="lp-mlog">
          {entries.map((e, i) => (
            <li key={`${log}-${i}`} style={{ ['--i' as string]: i }}>
              <Icon name="activity" size={11} /> {e}
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

const DASH_MS = [2200, 2200] as const;
const DASH_SETS = [
  { label: 'All programmes', bars: [46, 62, 54, 78, 66, 88], line: 'M0 40 L20 34 L40 37 L60 24 L80 28 L100 14 L120 10' },
  { label: 'Internship', bars: [22, 30, 41, 38, 52, 60], line: 'M0 46 L20 44 L40 36 L60 38 L80 28 L100 24 L120 18' },
] as const;
function DashCard({ active }: { active: boolean }) {
  const [step] = useSteps(DASH_MS, active, 0);
  const set = DASH_SETS[step]!;
  return (
    <Card area="dash" icon="chart" title={FEATURES.dash.title} text={FEATURES.dash.text}>
      <div className="lp-mdash">
        <div className="lp-mdash-top">
          <span className="lp-mdash-filter" key={set.label}>
            <Icon name="filter" size={12} /> {set.label}
          </span>
          <span className="lp-mdash-exp">
            {['Excel', 'PDF', 'CSV'].map((x, i) => (
              <i key={x} style={{ ['--i' as string]: i }}>
                <Icon name="download" size={11} />
                {x}
              </i>
            ))}
          </span>
        </div>
        <div className="lp-mdash-charts">
          <div className="lp-mbars">
            {set.bars.map((h, i) => (
              <i key={i} style={{ transform: `scaleY(${h / 100})`, ['--i' as string]: i } as CSSProperties} />
            ))}
          </div>
          <svg className="lp-mline" viewBox="0 0 120 52" preserveAspectRatio="none">
            <path key={set.label} d={set.line} pathLength={1} />
          </svg>
        </div>
        <ul className="lp-mrows">
          {(step === 0 ? ['Diya Patil · Merit Scholarship', 'Kabir Iyer · UG Admissions', 'Meera Joshi · Internship'] : ['Arjun Rao · Internship', 'Isha Nair · Internship', 'Rohan Shah · Internship']).map((r, i) => (
            <li key={`${step}-${r}`} style={{ ['--i' as string]: i }}>
              <span className="lp-av">{r[0]}</span>
              {r}
              <em>Submitted</em>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

const CAND_MS = [1300, 1300, 1500, 1500, 1500, 1400, 2000] as const;
const CAND = [
  { at: 0, note: 'Personal details' },
  { at: 0, note: 'Saved as you type' },
  { at: 1, note: 'Resume link sent to your e-mail' },
  { at: 1, note: 'Welcome back — continuing where you left off' },
  { at: 2, note: 'Uploading mark sheet…' },
  { at: 3, note: 'Review your answers' },
  { at: 4, note: 'Submitted · application SIP-2026-000128' },
] as const;
function CandidateCard({ active }: { active: boolean }) {
  const [step] = useSteps(CAND_MS, active, 6);
  const c = CAND[step]!;
  return (
    <Card area="cand" icon="user" title={FEATURES.candidate.title} text={FEATURES.candidate.text}>
      <div className="lp-cj">
        <ol className="lp-cj-steps" style={{ ['--p' as string]: Math.min(c.at, 3) / 3 } as CSSProperties}>
          {FEATURES.candidate.steps.map((s, i) => (
            <li key={s} className={i < c.at ? 'is-done' : i === c.at ? 'is-now' : ''}>
              <span>{i < c.at || c.at === 4 ? <Icon name="check" size={13} /> : i + 1}</span>
              {s}
            </li>
          ))}
        </ol>
        <div className="lp-cj-note" key={c.note}>
          <Icon name={step === 6 ? 'checkCircle' : step === 2 ? 'mail' : step === 4 ? 'upload' : step === 1 ? 'save' : 'sparkle'} size={15} />
          {c.note}
          {step === 4 ? (
            <span className="lp-cj-bar">
              <i />
            </span>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
