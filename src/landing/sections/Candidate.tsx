import { useRef, type CSSProperties } from 'react';
import { CANDIDATE_BEATS, CANDIDATE_STEPS, HERO_FORM } from '../content';
import { Icon } from '../icons';
import { useActive, useSteps, useTyped } from '../motion';

const MS = CANDIDATE_BEATS.map((b) => b.ms);

/* One candidate journey shown on a phone and a desktop at once: both screens render the same moment. */
export function CandidateExperience() {
  const ref = useRef<HTMLElement>(null);
  const active = useActive(ref);
  const [beat, setBeat] = useSteps(MS, active, 6);
  const c = HERO_FORM.candidate;
  const typed = useTyped(c.name + c.email + c.mobile, beat >= 1, active, 40);
  return (
    <section className="lp-sec lp-cx-sec" ref={ref} data-run={active} aria-labelledby="lp-cx-title">
      <div className="lp-wrap">
        <header className="lp-head">
          <p className="lp-kicker">
            <Icon name="user" size={15} /> Candidate experience
          </p>
          <h2 className="lp-h2" id="lp-cx-title">
            Make every application effortless.
          </h2>
          <p className="lp-sub">Clear steps on any screen, answers saved as they type, a resume link when life gets in the way and an acknowledgement at the end.</p>
        </header>
        <div className="lp-cx">
          <ol className="lp-cx-story" aria-label="The candidate's journey">
            {CANDIDATE_BEATS.map((b, i) => (
              <li key={b.label} className={i === beat ? 'is-on' : i < beat ? 'is-past' : ''}>
                <button type="button" onClick={() => setBeat(i)} aria-current={i === beat ? 'step' : undefined}>
                  <span className="lp-cx-dot">{i < beat ? <Icon name="check" size={11} /> : null}</span>
                  {b.label}
                  {i === beat ? <span className="lp-cx-prog" key={beat} style={{ animationDuration: `${b.ms}ms` }} /> : null}
                </button>
              </li>
            ))}
          </ol>
          <div className="lp-cx-devices" aria-hidden="true">
            <div className="lp-cx-desk">
              <div className="lp-cx-desk-bar">
                <span className="lp-dots">
                  <i />
                  <i />
                  <i />
                </span>
                <span className="lp-cx-addr">
                  <Icon name="lock" size={11} /> formb.sumago.ai/{HERO_FORM.slug}/registration
                </span>
              </div>
              <Screen beat={beat} typed={typed} wide />
            </div>
            <div className="lp-cx-phone">
              <span className="lp-phone-notch" />
              <Screen beat={beat} typed={typed} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Screen({ beat, typed, wide }: { beat: number; typed: string; wide?: boolean }) {
  const c = HERO_FORM.candidate;
  const step = CANDIDATE_BEATS[beat]!.step;
  const name = typed.slice(0, c.name.length);
  const email = typed.slice(c.name.length, c.name.length + c.email.length);
  const mobile = typed.slice(c.name.length + c.email.length);
  return (
    <div className={`lp-cs ${wide ? 'is-wide' : ''}`}>
      <div className="lp-cs-brand">
        <span className="lp-cs-logo" />
        <span>Summer Internship Programme</span>
      </div>
      {step < 4 ? (
        <ol className="lp-cs-steps" style={{ ['--p' as string]: step / 3 } as CSSProperties}>
          {CANDIDATE_STEPS.map((s, i) => (
            <li key={s} className={i < step ? 'is-done' : i === step ? 'is-now' : ''}>
              <span>{i < step ? <Icon name="check" size={10} /> : i + 1}</span>
              <em>{s}</em>
            </li>
          ))}
        </ol>
      ) : null}
      <div className="lp-cs-body" key={beat === 0 || beat === 8 || beat === 4 ? beat : step}>
        {beat === 0 ? (
          <div className="lp-cs-intro">
            <b>Registration 2026</b>
            <p>Open until 30 April, 11:59 PM IST. About 6 minutes.</p>
            <span className="lp-cs-btn is-pulse">Start application</span>
          </div>
        ) : step === 0 ? (
          <div className="lp-cs-fields">
            {[
              ['Full name', name],
              ['Email address', email],
              ['Mobile number', mobile],
            ].map(([l, v]) => (
              <div className="lp-cs-f" key={l}>
                <span>{l}</span>
                <div className="lp-cs-in">{v}</div>
              </div>
            ))}
            <span className="lp-cs-saved">
              <Icon name="save" size={11} /> Saved as you type
            </span>
          </div>
        ) : step === 1 ? (
          <div className="lp-cs-fields">
            {beat === 4 ? (
              <div className="lp-cs-banner">
                <Icon name="refresh" size={13} /> Welcome back — continuing where you left off
              </div>
            ) : null}
            {[
              ['College', 'Riverside College'],
              ['Course', 'B.Sc. Computer Science'],
              ['Graduation year', '2027'],
            ].map(([l, v]) => (
              <div className="lp-cs-f" key={l}>
                <span>{l}</span>
                <div className="lp-cs-in">{v}</div>
              </div>
            ))}
            {beat === 3 ? (
              <div className="lp-cs-mail">
                <Icon name="mail" size={14} />
                <div>
                  <b>Resume link sent</b>
                  <small>to {c.email} — continue on any device</small>
                </div>
              </div>
            ) : (
              <span className="lp-cs-link">Save and continue later</span>
            )}
          </div>
        ) : step === 2 ? (
          <div className="lp-cs-fields">
            {['Résumé.pdf', 'Mark sheet.pdf'].map((f, i) => (
              <div className="lp-cs-up" key={f} style={{ ['--i' as string]: i }}>
                <Icon name="doc" size={15} />
                <div>
                  <b>{f}</b>
                  <span className="lp-cs-bar">
                    <i />
                  </span>
                </div>
                <Icon name="checkCircle" size={15} className="lp-cs-ok" />
              </div>
            ))}
          </div>
        ) : step === 3 ? (
          <div className="lp-cs-review">
            {[
              ['Full name', c.name],
              ['Email', c.email],
              ['College', 'Riverside College'],
              ['Documents', '2 files'],
            ].map(([l, v]) => (
              <div key={l}>
                <span>{l}</span>
                <b>{v}</b>
                <em>Edit</em>
              </div>
            ))}
            <span className={`lp-cs-btn ${beat === 7 ? 'is-press' : ''}`}>Submit application</span>
          </div>
        ) : (
          <div className="lp-cs-ack">
            <svg viewBox="0 0 52 52" className="lp-ack-mark">
              <circle cx="26" cy="26" r="23" />
              <path d="m15 27 7.5 7.5L37.5 19" />
            </svg>
            <b>Application submitted</b>
            <span>Application number</span>
            <code>{HERO_FORM.applicationNo}</code>
            <span className="lp-cs-link">
              <Icon name="download" size={12} /> Print / save acknowledgement
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
