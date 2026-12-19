import { useEffect, useRef, useState } from 'react';
import { WORKFLOW } from '../content';
import { Icon } from '../icons';
import { useActive } from '../motion';

const useMedia = (q: string) => {
  const get = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(q).matches;
  const [on, setOn] = useState(get);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const m = window.matchMedia(q);
    const f = () => setOn(m.matches);
    m.addEventListener?.('change', f);
    return () => m.removeEventListener?.('change', f);
  }, [q]);
  return on;
};

/* Six stages told by scrolling: the stage in the middle of the screen is active and the sticky preview follows it. */
export function WorkflowTimeline() {
  const ref = useRef<HTMLElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const active = useActive(ref);
  const wide = useMedia('(min-width: 960px)');
  const [stage, setStage] = useState(0);

  useEffect(() => {
    const els = list.current?.querySelectorAll<HTMLElement>('[data-stage]');
    if (!els || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setStage(Number((e.target as HTMLElement).dataset.stage))),
      { rootMargin: '-46% 0px -46% 0px' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [wide]);

  useEffect(() => {
    let raf = 0;
    const measure = () => {
      raf = 0;
      const l = list.current;
      if (!l || !rail.current) return;
      const r = l.getBoundingClientRect();
      const p = Math.max(0, Math.min(1, (window.innerHeight * 0.5 - r.top) / r.height));
      rail.current.style.setProperty('--p', p.toFixed(4));
    };
    const on = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', on);
      window.removeEventListener('resize', on);
    };
  }, []);

  return (
    <section className="lp-sec lp-flow-sec" id="how-it-works" ref={ref} data-run={active} aria-labelledby="lp-flow-title">
      <div className="lp-wrap">
        <header className="lp-head">
          <p className="lp-kicker">
            <Icon name="activity" size={15} /> How it works
          </p>
          <h2 className="lp-h2" id="lp-flow-title">
            From an idea to a completed application.
          </h2>
          <p className="lp-sub">Six steps, one workspace. Scroll to follow a programme from its first setting to its last report.</p>
        </header>
        <div className={`lp-flow ${wide ? 'is-wide' : ''}`}>
          <div className="lp-flow-rail" ref={rail} aria-hidden="true">
            <svg viewBox="0 0 24 1000" preserveAspectRatio="none">
              <path className="lp-flow-track" d="M12 0 C 4 120, 20 220, 12 333 S 4 560, 12 666 S 20 880, 12 1000" />
              <path className="lp-flow-fill" d="M12 0 C 4 120, 20 220, 12 333 S 4 560, 12 666 S 20 880, 12 1000" pathLength={1} />
            </svg>
          </div>
          <ol className="lp-flow-list" ref={list}>
            {WORKFLOW.map((w, i) => (
              <li key={w.n} data-stage={i} className={`lp-flow-step ${i === stage ? 'is-on' : ''} ${i < stage ? 'is-past' : ''}`}>
                <span className="lp-flow-node" aria-hidden="true">
                  {i < stage ? <Icon name="check" size={14} /> : w.n}
                </span>
                <div className="lp-flow-copy">
                  <span className="lp-flow-n">{w.n}</span>
                  <h3>{w.title}</h3>
                  <p>{w.text}</p>
                  <ul>
                    {w.points.map((p) => (
                      <li key={p}>
                        <Icon name="check" size={14} />
                        {p}
                      </li>
                    ))}
                  </ul>
                </div>
                {!wide ? (
                  <div className="lp-flow-inline">
                    <StageScreen n={i} on={i === stage} />
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
          {wide ? (
            <div className="lp-flow-sticky">
              <div className="lp-flow-frame">
                <div className="lp-flow-frame-bar">
                  <span className="lp-dots">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className="lp-flow-count">
                    <b>{WORKFLOW[stage]!.n}</b> / 06 · {WORKFLOW[stage]!.title}
                  </span>
                </div>
                <div className="lp-flow-screens">
                  {WORKFLOW.map((w, i) => (
                    <div key={w.n} className={`lp-flow-screen ${i === stage ? 'is-on' : i < stage ? 'is-past' : ''}`} aria-hidden={i !== stage}>
                      <StageScreen n={i} on={i === stage} />
                    </div>
                  ))}
                </div>
                <div className="lp-flow-dots" aria-hidden="true">
                  {WORKFLOW.map((w, i) => (
                    <i key={w.n} className={i === stage ? 'is-on' : i < stage ? 'is-past' : ''} />
                  ))}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function StageScreen({ n, on }: { n: number; on: boolean }) {
  const cls = `lp-ss lp-ss-${n} ${on ? 'is-on' : ''}`;
  switch (n) {
    case 0:
      return (
        <div className={cls}>
          <div className="lp-ss-card">
            <div className="lp-ss-row">
              <span className="lp-ss-logo" />
              <div>
                <b>Internship Programme</b>
                <small>formb.sumago.ai/internshipprogram</small>
              </div>
            </div>
            <div className="lp-ss-swatches">
              <i style={{ background: '#E50935' }} />
              <i style={{ background: '#870D32' }} />
              <i style={{ background: '#0B1020' }} />
              <i style={{ background: '#FFF1F4' }} />
            </div>
            <p className="lp-ss-h">Staff invited</p>
            {['Project Administrator', 'Reviewer', 'Reviewer'].map((r, i) => (
              <div className="lp-ss-invite" key={i} style={{ ['--i' as string]: i }}>
                <span className="lp-av">{['PA', 'RV', 'RV'][i]}</span>
                {r}
                <em>
                  <Icon name="mail" size={11} /> Invited
                </em>
              </div>
            ))}
          </div>
        </div>
      );
    case 1:
      return (
        <div className={cls}>
          <div className="lp-ss-build">
            <div className="lp-ss-lib">
              {(['text', 'email', 'phone', 'select', 'date', 'upload'] as const).map((t) => (
                <i key={t}>
                  <Icon name={t} size={14} />
                </i>
              ))}
            </div>
            <div className="lp-ss-canvas">
              <div className="lp-ss-tabs">
                <span className="is-on">Applicant</span>
                <span>Education</span>
                <span>Documents</span>
              </div>
              {['Full name', 'Email address', 'Mobile number', 'Date of birth', 'Programme track'].map((f, i) => (
                <div className="lp-ss-field" key={f} style={{ ['--i' as string]: i }}>
                  <span>{f}</span>
                  <i />
                </div>
              ))}
            </div>
          </div>
        </div>
      );
    case 2:
      return (
        <div className={cls}>
          <div className="lp-ss-rules">
            <div className="lp-ss-rule">
              <Icon name="branch" size={15} />
              <span>
                Show <b>College name</b> when <b>Student</b> is <b>Yes</b>
              </span>
            </div>
            <div className="lp-ss-rule">
              <Icon name="check" size={15} />
              <span>
                <b>Mobile number</b> matches <code>[6-9][0-9]{'{9}'}</code>
              </span>
            </div>
            <div className="lp-ss-sched">
              <div>
                <small>Opens</small>
                <b>1 Mar, 10:00</b>
              </div>
              <div>
                <small>Closes</small>
                <b>30 Apr, 23:59</b>
              </div>
              <div>
                <small>Hard cap</small>
                <b>500</b>
              </div>
            </div>
            <span className="lp-ss-tz">
              <Icon name="globe" size={12} /> Asia/Kolkata (IST)
            </span>
          </div>
        </div>
      );
    case 3:
      return (
        <div className={cls}>
          <div className="lp-ss-pub">
            <div className="lp-ss-pubbtn">
              <Icon name="check" size={15} /> Published · version 2
            </div>
            <div className="lp-ss-url">
              <Icon name="link" size={14} />
              formb.sumago.ai/internshipprogram/registration
            </div>
            <div className="lp-ss-share">
              <div className="lp-ss-qr" aria-hidden="true">
                {Array.from({ length: 49 }, (_, i) => (
                  <i key={i} className={(i * 37) % 5 < 2 || [0, 1, 7, 8, 5, 6, 12, 13, 35, 36, 42, 43].includes(i) ? 'is-on' : ''} />
                ))}
              </div>
              <div className="lp-ss-vers">
                <span>
                  <b>v2</b> Live · 2 fields added
                </span>
                <span>
                  <b>v1</b> Replaced · 128 applications kept
                </span>
              </div>
            </div>
          </div>
        </div>
      );
    case 4:
      return (
        <div className={cls}>
          <div className="lp-ss-inbox">
            {[
              ['Riya Gupta', 'Submitted', 'is-ok'],
              ['Neel Reddy', 'In progress · saved', ''],
              ['Tara Pawar', 'Submitted', 'is-ok'],
              ['Yash Verma', 'Documents uploaded', 'is-ok'],
              ['Nisha Kulkarni', 'In progress · saved', ''],
            ].map(([n, s, c], i) => (
              <div className="lp-ss-app" key={n} style={{ ['--i' as string]: i }}>
                <span className="lp-av">{n![0]}</span>
                <b>{n}</b>
                <em className={c}>{s}</em>
              </div>
            ))}
          </div>
        </div>
      );
    default:
      return (
        <div className={cls}>
          <div className="lp-ss-an">
            <div className="lp-ss-kpis">
              <div>
                <small>Applications</small>
                <b>412</b>
              </div>
              <div>
                <small>Submitted</small>
                <b>128</b>
              </div>
              <div>
                <small>Completion</small>
                <b>31%</b>
              </div>
            </div>
            <div className="lp-ss-bars">
              {[34, 48, 41, 63, 57, 72, 86].map((h, i) => (
                <i key={i} style={{ ['--h' as string]: h / 100, ['--i' as string]: i }} />
              ))}
            </div>
            <div className="lp-ss-exp">
              {['Excel', 'PDF', 'CSV'].map((x) => (
                <span key={x}>
                  <Icon name="download" size={12} /> {x}
                </span>
              ))}
            </div>
          </div>
        </div>
      );
  }
}
