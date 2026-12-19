import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { GALLERY } from '../content';
import { Icon } from '../icons';
import { useActive, useIdle, useSteps } from '../motion';

const ROTATE = GALLERY.map(() => 5200);

/* Use cases as tabs; each changes the sample form, its fields, branding and dashboard. Rotates while the visitor is idle. */
export function UseCaseGallery({ pick }: { pick: { id: string; n: number } | null }) {
  const ref = useRef<HTMLElement>(null);
  const active = useActive(ref);
  const idle = useIdle(ref, 8000);
  const [hover, setHover] = useState(false);
  const [i, setI] = useSteps(ROTATE, active && idle && !hover, 1);
  const g = GALLERY[i]!;

  useEffect(() => {
    if (!pick) return;
    const at = GALLERY.findIndex((x) => x.id === pick.id);
    if (at >= 0) setI(at);
  }, [pick, setI]);

  return (
    <section className="lp-sec lp-gal-sec" id="use-cases" ref={ref} data-run={active} aria-labelledby="lp-gal-title">
      <div className="lp-wrap">
        <header className="lp-head">
          <p className="lp-kicker">
            <Icon name="briefcase" size={15} /> Use cases
          </p>
          <h2 className="lp-h2" id="lp-gal-title">
            Designed for every kind of programme.
          </h2>
          <p className="lp-sub">The same builder, configured differently. Pick a programme to see its form and dashboard.</p>
        </header>
        <div className="lp-gal" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
          <div className="lp-gal-tabs" role="tablist" aria-label="Use cases">
            {GALLERY.map((x, k) => (
              <button
                key={x.id}
                type="button"
                role="tab"
                id={`lp-gtab-${x.id}`}
                aria-selected={k === i}
                aria-controls="lp-gal-panel"
                className={k === i ? 'is-on' : ''}
                onClick={() => setI(k)}
                style={{ ['--c' as string]: x.color } as CSSProperties}
              >
                <span className="lp-gal-ic">
                  <Icon name={x.icon} size={17} />
                </span>
                {x.label}
                {k === i && active && idle && !hover ? <span className="lp-gal-prog" key={`${i}`} /> : null}
              </button>
            ))}
          </div>
          <div className="lp-gal-panel" id="lp-gal-panel" role="tabpanel" aria-labelledby={`lp-gtab-${g.id}`} style={{ ['--c' as string]: g.color } as CSSProperties}>
            <div className="lp-gal-copy" key={`c-${g.id}`}>
              <h3>{g.label}</h3>
              <p>{g.text}</p>
              <span className="lp-demo-note">Illustrative example</span>
            </div>
            <div className="lp-gal-stage" key={`s-${g.id}`}>
              <div className="lp-gal-form">
                <div className="lp-gal-fh">
                  <span className="lp-gal-logo">{g.brand[0]}</span>
                  <div>
                    <b>{g.form}</b>
                    <small>{g.brand}</small>
                  </div>
                </div>
                {g.fields.map((f, k) => (
                  <div className="lp-gal-f" key={f.label} style={{ ['--i' as string]: k }}>
                    <span>
                      <Icon name={f.type} size={13} /> {f.label}
                    </span>
                    <i />
                  </div>
                ))}
                <span className="lp-gal-btn">Submit</span>
              </div>
              <div className="lp-gal-dash">
                <div className="lp-gal-kpis">
                  {g.kpis.map(([l, n], k) => (
                    <div key={l} style={{ ['--i' as string]: k }}>
                      <small>{l}</small>
                      <b>{n}</b>
                    </div>
                  ))}
                </div>
                <div className="lp-gal-bars">
                  {g.bars.map((h, k) => (
                    <i key={k} style={{ ['--h' as string]: h / 100, ['--i' as string]: k }} />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
