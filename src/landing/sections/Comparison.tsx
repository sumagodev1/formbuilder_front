import { useRef, type CSSProperties } from 'react';
import { COMPARISON } from '../content';
import { Icon, type IconName } from '../icons';
import { useActive, useSteps } from '../motion';

/* Scattered files, mails and notes that sort themselves into one organised application list, and back again. */
const ITEMS: { icon: IconName; mess: string; name: string; status: string; c: [number, number, number] }[] = [
  { icon: 'sheet', mess: 'applicants_final_v3.xlsx', name: 'Aarav Sharma', status: 'Submitted', c: [10, 18, -9] },
  { icon: 'mail', mess: 'Re: documents pending?', name: 'Diya Patil', status: 'Submitted', c: [27, 30, 7] },
  { icon: 'doc', mess: 'scan_0042.pdf', name: 'Kabir Iyer', status: 'In progress', c: [12, 47, 5] },
  { icon: 'chat', mess: 'Note: call Priya again', name: 'Ananya Rao', status: 'Submitted', c: [22, 61, -6] },
  { icon: 'sheet', mess: 'list (2) – copy.xlsx', name: 'Vihaan Joshi', status: 'Submitted', c: [16, 79, 10] },
  { icon: 'mail', mess: 'Fwd: Fwd: marksheet', name: 'Isha Nair', status: 'In progress', c: [28, 85, -11] },
  { icon: 'doc', mess: 'form_print_signed.pdf', name: 'Arjun Mehta', status: 'Submitted', c: [24, 15, 8] },
  { icon: 'clipboard', mess: 'follow-ups.txt', name: 'Meera Kulkarni', status: 'Submitted', c: [6, 33, -4] },
];
const MS = [3200, 3800] as const;

export function ProcessComparison() {
  const ref = useRef<HTMLElement>(null);
  const active = useActive(ref);
  const [step] = useSteps(MS, active, 1);
  const tidy = step === 1;
  return (
    <section className="lp-sec lp-cmp-sec" ref={ref} data-run={active} aria-labelledby="lp-cmp-title">
      <div className="lp-wrap">
        <header className="lp-head">
          <p className="lp-kicker">
            <Icon name="refresh" size={15} /> Before & after
          </p>
          <h2 className="lp-h2" id="lp-cmp-title">
            A simpler way to manage applications.
          </h2>
        </header>
        <div className={`lp-cmp-stage ${tidy ? 'is-tidy' : ''}`} aria-hidden="true">
          <span className="lp-cmp-label lp-cmp-label-a">The usual way</span>
          <span className="lp-cmp-label lp-cmp-label-b">One workspace</span>
          <div className="lp-cmp-frame">
            <div className="lp-cmp-frame-h">
              <span className="lp-cmp-frame-logo" />
              <b>Applications</b>
              <em>
                <Icon name="filter" size={11} /> All programmes
              </em>
            </div>
          </div>
          <span className="lp-cmp-arrow">
            <Icon name="arrowRight" size={20} />
          </span>
          {ITEMS.map((it, i) => (
            <div
              key={it.mess}
              className="lp-cmp-item"
              style={{ '--cx': `${it.c[0]}%`, '--cy': `${it.c[1]}%`, '--cr': `${it.c[2]}deg`, '--i': i } as CSSProperties}
            >
              <span className="lp-cmp-mess">
                <Icon name={it.icon} size={14} /> {it.mess}
              </span>
              <span className="lp-cmp-row">
                <span className="lp-av">{it.name[0]}</span>
                <b>{it.name}</b>
                <em className={it.status === 'Submitted' ? 'is-ok' : ''}>{it.status}</em>
              </span>
            </div>
          ))}
        </div>
        <div className="lp-cmp-lists">
          <div className="lp-cmp-col lp-cmp-before">
            <h3>Traditional process</h3>
            <ul>
              {COMPARISON.before.map((x) => (
                <li key={x}>
                  <Icon name="x" size={14} /> {x}
                </li>
              ))}
            </ul>
          </div>
          <div className="lp-cmp-col lp-cmp-after">
            <h3>With the Dynamic Form Builder</h3>
            <ul>
              {COMPARISON.after.map((x) => (
                <li key={x}>
                  <Icon name="check" size={14} /> {x}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
