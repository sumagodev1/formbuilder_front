import { useRef, useState, type CSSProperties } from 'react';
import { PROJECTS } from '../content';
import { BrandGlyph, Icon } from '../icons';
import { useActive, useIdle, useSteps } from '../motion';

/* Node positions around the hub (percent of the diagram). */
const AT = [
  [50, 10],
  [85, 30],
  [85, 70],
  [50, 90],
  [15, 70],
  [15, 30],
] as const;
const ROTATE_MS = [3400, 3400, 3400, 3400, 3400, 3400] as const;

export function MultiProjectShowcase() {
  const ref = useRef<HTMLElement>(null);
  const active = useActive(ref);
  const idle = useIdle(ref, 9000);
  const [auto, setAuto] = useSteps(ROTATE_MS, active && idle, 0);
  const [picked, setPicked] = useState<number | null>(null);
  if (picked !== null && idle) setPicked(null);
  const sel = picked ?? auto;
  const p = PROJECTS[sel]!;
  const choose = (i: number) => {
    setPicked(i);
    setAuto(i);
  };
  return (
    <section className="lp-sec lp-proj-sec" ref={ref} data-run={active} aria-labelledby="lp-proj-title">
      <div className="lp-wrap">
        <header className="lp-head">
          <p className="lp-kicker">
            <Icon name="layers" size={15} /> Multi-project
          </p>
          <h2 className="lp-h2" id="lp-proj-title">
            One platform. Multiple programmes.
          </h2>
          <p className="lp-sub">Every programme is its own workspace with its own branding, forms, address, people, permissions, schedule and dashboard — and its data never crosses into another.</p>
        </header>
        <div className="lp-eco-wrap">
          <div className="lp-eco">
            <svg className="lp-eco-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {AT.map(([x, y], i) => {
                const d = `M50 50 Q ${(50 + x) / 2 + (y - 50) * 0.18} ${(50 + y) / 2 - (x - 50) * 0.18} ${x} ${y}`;
                return (
                  <g key={i} className={i === sel ? 'is-on' : ''} style={{ ['--c' as string]: PROJECTS[i]!.color }}>
                    <path className="lp-eco-base" d={d} vectorEffect="non-scaling-stroke" />
                    <path className="lp-eco-flow" d={d} vectorEffect="non-scaling-stroke" />
                  </g>
                );
              })}
            </svg>
            <div className="lp-hub" aria-hidden="true">
              <span className="lp-hub-ring" />
              <span className="lp-hub-ring lp-hub-ring-2" />
              <BrandGlyph size={58} />
              <small>One platform</small>
            </div>
            {PROJECTS.map((pr, i) => (
              <button
                key={pr.id}
                type="button"
                className={`lp-pnode ${i === sel ? 'is-on' : ''}`}
                style={{ left: `${AT[i]![0]}%`, top: `${AT[i]![1]}%`, ['--c' as string]: pr.color } as CSSProperties}
                onClick={() => choose(i)}
                aria-pressed={i === sel}
                aria-controls="lp-workspace"
              >
                <span className="lp-pnode-ic">
                  <Icon name={pr.icon} size={18} />
                </span>
                <span className="lp-pnode-l">{pr.short}</span>
              </button>
            ))}
          </div>
          <div className="lp-ws" id="lp-workspace" style={{ ['--c' as string]: p.color } as CSSProperties} aria-live="polite">
            <div className="lp-ws-card" key={p.id}>
              <div className="lp-ws-head">
                <span className="lp-ws-logo">
                  <Icon name={p.icon} size={20} />
                </span>
                <div>
                  <b>{p.name}</b>
                  <small>
                    <Icon name="globe" size={11} /> formb.sumago.ai/{p.slug}
                  </small>
                </div>
                <span className={`lp-st lp-st-${p.status.toLowerCase()}`}>{p.status}</span>
              </div>
              <div className="lp-ws-grid">
                <div className="lp-ws-box">
                  <small>Forms</small>
                  {p.forms.map((f) => (
                    <span key={f} className="lp-ws-form">
                      <Icon name="doc" size={12} /> {f}
                    </span>
                  ))}
                </div>
                <div className="lp-ws-box">
                  <small>People & permissions</small>
                  <span className="lp-ws-big">
                    {p.users} <em>staff</em>
                  </span>
                  <span className="lp-ws-roles">
                    {p.roles.map((r) => (
                      <i key={r}>{r}</i>
                    ))}
                  </span>
                </div>
                <div className="lp-ws-box">
                  <small>Registration schedule</small>
                  <span className="lp-ws-sched">
                    <Icon name="calendar" size={13} /> {p.schedule}
                  </span>
                </div>
                <div className="lp-ws-box">
                  <small>Dashboard</small>
                  <span className="lp-ws-big">
                    {p.stats[0]} <em>/ {p.stats[1]} submitted</em>
                  </span>
                  <span className="lp-ws-meter">
                    <i style={{ transform: `scaleX(${p.stats[1] ? p.stats[0] / p.stats[1] : 0})` }} />
                  </span>
                </div>
              </div>
              <p className="lp-ws-iso">
                <Icon name="lock" size={13} /> Only {p.short.toLowerCase()} staff can see these forms, applications and files.
              </p>
            </div>
            <p className="lp-demo-note">Sample workspaces for illustration.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
