import { useRef, useState } from 'react';
import { matchesPattern } from '../../engine/regex';
import { EMAIL_RE } from '../../engine/validate';
import { LOGIC_CHECKS } from '../content';
import { Icon } from '../icons';
import { Count, useActive, useIdle, useSteps } from '../motion';

/* Conditional fields that appear with the answer, the branching drawn beside them, and validation examples below. */
const YES = ['College name', 'Course', 'Graduation year'];
const NO = ['Organisation name', 'Work experience (years)'];
const BRANCH_MS = [3600, 3600] as const;
/* Four validation examples (wrong, then right) and a calculation. */
const CHECK_MS = [1500, 1800, 1500, 1800, 1500, 1800, 1500, 1800, 1400, 2200] as const;

const verdict = (id: string, v: string) => {
  if (id === 'required') return v.trim() !== '';
  if (id === 'email') return EMAIL_RE.test(v);
  if (id === 'mobile') return matchesPattern('[6-9][0-9]{9}', v);
  return matchesPattern('[1-9][0-9]{5}', v);
};

export function ConditionalLogicDemo() {
  const ref = useRef<HTMLElement>(null);
  const active = useActive(ref);
  const idle = useIdle(ref, 7000);
  const [auto, setAuto] = useSteps(BRANCH_MS, active && idle, 0);
  const [picked, setPicked] = useState<'yes' | 'no' | null>(null);
  const answer = picked ?? (auto === 0 ? 'yes' : 'no');
  const choose = (a: 'yes' | 'no') => {
    setPicked(a);
    setAuto(a === 'yes' ? 0 : 1);
  };
  /* Once the visitor is idle again, the automatic alternation takes over. */
  if (picked && idle) setPicked(null);

  const [step, setStep] = useSteps(CHECK_MS, active && idle, 5);
  const tab = Math.floor(step / 2);
  const good = step % 2 === 1;
  const ex = LOGIC_CHECKS[tab];

  return (
    <section className="lp-sec lp-logic-sec" ref={ref} data-run={active} aria-labelledby="lp-logic-title">
      <div className="lp-wrap">
        <header className="lp-head">
          <p className="lp-kicker">
            <Icon name="branch" size={15} /> Conditional logic & validation
          </p>
          <h2 className="lp-h2" id="lp-logic-title">
            Forms that adapt to every answer.
          </h2>
          <p className="lp-sub">Ask only what applies. Choose an answer below — the form and its logic follow it.</p>
        </header>
        <div className="lp-logic">
          <div className="lp-logic-form">
            <span className="lp-logic-tag">Candidate view</span>
            <fieldset className="lp-logic-q">
              <legend>Are you currently a student?</legend>
              <div className="lp-yn">
                {(['yes', 'no'] as const).map((a) => (
                  <label key={a} className={answer === a ? 'is-on' : ''}>
                    <input type="radio" name="lp-student" value={a} checked={answer === a} onChange={() => choose(a)} />
                    {a === 'yes' ? 'Yes' : 'No'}
                  </label>
                ))}
                <span className="lp-yn-thumb" style={{ transform: `translateX(${answer === 'yes' ? 0 : 100}%)` }} aria-hidden="true" />
              </div>
            </fieldset>
            <div className={`lp-cond ${answer === 'yes' ? 'is-open' : ''}`} aria-hidden={answer !== 'yes'}>
              <div className="lp-cond-in">
                {YES.map((f, i) => (
                  <label className="lp-cond-f" key={f} style={{ ['--i' as string]: i }}>
                    <span>{f}</span>
                    <input className="lp-pg-in" tabIndex={answer === 'yes' ? 0 : -1} placeholder={i === 2 ? '2027' : i === 1 ? 'B.Sc. Computer Science' : 'Riverside College'} />
                  </label>
                ))}
              </div>
            </div>
            <div className={`lp-cond ${answer === 'no' ? 'is-open' : ''}`} aria-hidden={answer !== 'no'}>
              <div className="lp-cond-in">
                {NO.map((f, i) => (
                  <label className="lp-cond-f" key={f} style={{ ['--i' as string]: i }}>
                    <span>{f}</span>
                    <input className="lp-pg-in" tabIndex={answer === 'no' ? 0 : -1} placeholder={i === 0 ? 'Acme Pvt. Ltd.' : '3'} />
                  </label>
                ))}
              </div>
            </div>
          </div>
          <div className="lp-logic-map" aria-hidden="true">
            <svg viewBox="0 0 420 300" className="lp-branches">
              <path className={`lp-br ${answer === 'yes' ? 'is-on' : ''}`} d="M92 150 C 170 150, 160 64, 236 64" />
              <path className={`lp-br ${answer === 'no' ? 'is-on' : ''}`} d="M92 150 C 170 150, 160 236, 236 236" />
              {[30, 64, 98].map((y, i) => (
                <path key={y} className={`lp-br lp-br-s ${answer === 'yes' ? 'is-on' : ''}`} d={`M300 64 C 320 64, 320 ${y}, 338 ${y}`} style={{ ['--i' as string]: i }} />
              ))}
              {[218, 254].map((y, i) => (
                <path key={y} className={`lp-br lp-br-s ${answer === 'no' ? 'is-on' : ''}`} d={`M300 236 C 320 236, 320 ${y}, 338 ${y}`} style={{ ['--i' as string]: i }} />
              ))}
            </svg>
            <div className="lp-node lp-node-q" style={{ left: '2%', top: '50%' }}>
              <Icon name="radio" size={14} /> Student?
            </div>
            <div className={`lp-node lp-node-b ${answer === 'yes' ? 'is-on' : ''}`} style={{ left: '56%', top: '21%' }}>
              Yes
            </div>
            <div className={`lp-node lp-node-b ${answer === 'no' ? 'is-on' : ''}`} style={{ left: '56%', top: '79%' }}>
              No
            </div>
            {YES.map((f, i) => (
              <div key={f} className={`lp-leaf ${answer === 'yes' ? 'is-on' : ''}`} style={{ left: '81%', top: `${[10, 21.3, 32.6][i]}%`, ['--i' as string]: i }}>
                {f}
              </div>
            ))}
            {NO.map((f, i) => (
              <div key={f} className={`lp-leaf ${answer === 'no' ? 'is-on' : ''}`} style={{ left: '81%', top: `${[72.6, 84.6][i]}%`, ['--i' as string]: i }}>
                {f}
              </div>
            ))}
          </div>
        </div>
        <div className="lp-checks">
          <div className="lp-checks-tabs" role="tablist" aria-label="Validation examples">
            {[...LOGIC_CHECKS.map((c) => c.label), 'Automatic calculation'].map((l, i) => (
              <button key={l} type="button" role="tab" aria-selected={tab === i} className={tab === i ? 'is-on' : ''} onClick={() => setStep(i * 2)}>
                {l}
                {tab === i ? <span className="lp-checks-prog" key={step} /> : null}
              </button>
            ))}
          </div>
          <div className="lp-checks-body" role="tabpanel">
            {ex ? (
              <div className="lp-vx" key={ex.id}>
                <span className="lp-vx-rule">
                  <Icon name="shieldCheck" size={13} /> {ex.rule}
                </span>
                <label className="lp-vx-l">
                  {ex.field}
                  {ex.id === 'required' ? <em>*</em> : null}
                </label>
                <div className={`lp-vx-in ${verdict(ex.id, good ? ex.good : ex.bad) ? 'is-good' : 'is-bad'}`}>
                  <span key={`${ex.id}-${good}`}>{good ? ex.good : ex.bad || ' '}</span>
                  <Icon name={verdict(ex.id, good ? ex.good : ex.bad) ? 'checkCircle' : 'x'} size={16} />
                </div>
                <p className={`lp-vx-msg ${verdict(ex.id, good ? ex.good : ex.bad) ? 'is-good' : 'is-bad'}`} key={`m-${ex.id}-${good}`}>
                  {verdict(ex.id, good ? ex.good : ex.bad) ? 'Looks good' : ex.error}
                </p>
              </div>
            ) : (
              <div className="lp-vx lp-vx-calc" key="calc">
                <span className="lp-vx-rule">
                  <Icon name="calc" size={13} /> Calculated field
                </span>
                <div className="lp-calc">
                  <div>
                    <small>Marks obtained</small>
                    <b>
                      <Count value={good ? 452 : 0} />
                    </b>
                  </div>
                  <span>÷</span>
                  <div>
                    <small>Total marks</small>
                    <b>500</b>
                  </div>
                  <span>× 100 =</span>
                  <div className="is-result">
                    <small>Percentage</small>
                    <b>
                      <Count value={good ? 904 : 0} format={(n) => (n / 10).toFixed(1)} />%
                    </b>
                  </div>
                </div>
                <p className="lp-vx-msg is-good">Worked out as the candidate types — no formula for them to fill in.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
