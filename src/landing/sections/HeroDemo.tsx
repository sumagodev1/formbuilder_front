import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { matchesPattern } from '../../engine/regex';
import { HERO_BEATS, HERO_FORM, HERO_SCENES, HERO_TOASTS } from '../content';
import { Icon } from '../icons';
import { Count, useActive, useMotion, useSteps, useTyped } from '../motion';

/*
 * The hero's continuous demonstration: create a project, build a form, validate, publish, register on a phone and see
 * the dashboard update, then back to the start. Real elements (no video); a cursor that moves to the element of each
 * beat, measured, so the layout may change with the screen size.
 */
const BEAT_MS = HERO_BEATS.map((b) => b.ms);
const SCENE_MS = HERO_SCENES.map((_, s) => HERO_BEATS.filter((b) => b.scene === s).reduce((t, b) => t + b.ms, 0));
/* Reduced motion: the builder with every field and a validated value: the most telling single frame. */
const STATIC_BEAT = 15;

const CURSOR: Record<number, { at: string; click?: boolean }> = {
  0: { at: 'p-name' },
  1: { at: 'p-name' },
  2: { at: 'p-logo', click: true },
  3: { at: 'p-color', click: true },
  4: { at: 'p-create', click: true },
  5: { at: 'lib-name' },
  11: { at: 'f-mobile', click: true },
  12: { at: 'c-required', click: true },
  13: { at: 'c-pattern' },
  14: { at: 'c-test' },
  15: { at: 'c-test' },
  16: { at: 'publish' },
  17: { at: 'publish', click: true },
  18: { at: 'url' },
  22: { at: 'ph-submit', click: true },
  25: { at: 'd-chart' },
  26: { at: 'd-row' },
};

const slugOf = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '').slice(0, HERO_FORM.slug.length);
const BARS = [38, 52, 47, 63, 58, 71];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const ROWS = [
  ['Diya Patil', 'Data analytics', '2 min ago'],
  ['Kabir Iyer', 'Design', '9 min ago'],
  ['Meera Joshi', 'Web development', '21 min ago'],
] as const;

type Point = { x: number; y: number };

export function FormBuilderAnimation() {
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const motion = useMotion();
  const [localPause, setLocalPause] = useState(false);
  const inViewRunning = useActive(root, '0px');
  const run = inViewRunning && !localPause;
  const [beat] = useSteps(BEAT_MS, run, STATIC_BEAT);
  const scene = HERO_BEATS[beat]!.scene;

  const projName = useTyped(HERO_FORM.project, beat >= 1 && beat <= 26, run, 42);
  const pattern = useTyped(HERO_FORM.pattern, beat >= 13 && beat <= 26, run, 55);
  const publicUrl = `formb.sumago.ai/${HERO_FORM.slug}/registration`;
  const urlTyped = useTyped(publicUrl, beat >= 18 && beat <= 26, run, 22);
  const c = HERO_FORM.candidate;
  const candText = useTyped(c.name + c.email + c.mobile, beat >= 20 && beat <= 26, run, 34);

  /* The cursor and the dragged field: positions measured from the elements of this beat. */
  const [cursor, setCursor] = useState<Point>({ x: 60, y: 60 });
  const [drag, setDrag] = useState<{ a: Point; b: Point } | null>(null);
  const dragIdx = beat >= 6 && beat <= 10 ? beat - 6 : null;
  const target = CURSOR[beat];

  useLayoutEffect(() => {
    const st = stage.current;
    if (!st) return undefined;
    const centre = (key: string): Point | null => {
      const el = st.querySelector<HTMLElement>(`[data-hb="${key}"]`);
      if (!el) return null;
      const s = st.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      return { x: r.left - s.left + Math.min(r.width / 2, 70), y: r.top - s.top + r.height / 2 };
    };
    const measure = () => {
      if (target) {
        const p = centre(target.at);
        if (p) setCursor(p);
      }
      if (dragIdx !== null) {
        const f = HERO_FORM.fields[dragIdx]!;
        const a = centre(`lib-${f.key}`);
        const b = centre(`f-${f.key}`);
        if (a && b) setDrag({ a, b });
      } else setDrag(null);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(st);
    return () => ro.disconnect();
  }, [beat, target, dragIdx]);

  const toast = HERO_TOASTS.find((t) => beat >= t.beat && beat <= t.until);
  const fieldCount = beat < 6 ? 0 : Math.min(HERO_FORM.fields.length, beat - 5);
  const published = beat >= 18 && beat <= 26;
  const address = scene === 3 && published ? urlTyped : scene === 5 ? 'formb.sumago.ai/manage/applications' : scene === 0 || scene === 6 ? 'formb.sumago.ai/super-admin/projects/new' : 'formb.sumago.ai/manage/forms/registration';
  const showCursor = !!target && !motion.isStatic;
  const togglePause = () => {
    if (motion.paused) {
      motion.toggle();
      setLocalPause(false);
    } else setLocalPause((p) => !p);
  };
  const playing = !motion.paused && !localPause;

  return (
    <div className="lp-demo" ref={root} data-run={run} data-scene={scene}>
      <div className="lp-stage" ref={stage} aria-hidden="true">
        <div className={`lp-win ${scene === 4 ? 'is-back' : ''}`}>
          <div className="lp-win-bar">
            <span className="lp-dots">
              <i />
              <i />
              <i />
            </span>
            <div className={`lp-addr ${scene === 3 && published ? 'is-live' : ''}`} data-hb="url">
              <Icon name={scene === 3 && published ? 'globe' : 'lock'} size={12} />
              <span>{address}</span>
            </div>
            <span className="lp-win-av">PA</span>
          </div>
          <div className="lp-win-body">
            <ProjectLayer on={scene === 0 || scene === 6} beat={beat} name={projName} />
            <BuilderLayer on={scene >= 1 && scene <= 3} beat={beat} scene={scene} count={fieldCount} pattern={pattern} published={published} />
            <DashLayer on={scene === 5} beat={beat} />
          </div>
        </div>
        <PhoneLayer on={scene === 4} beat={beat} typed={candText} />
        {dragIdx !== null && drag ? (
          <div
            key={beat}
            className="lp-ghost"
            style={{ '--x0': `${drag.a.x}px`, '--y0': `${drag.a.y}px`, '--x1': `${drag.b.x}px`, '--y1': `${drag.b.y}px` } as CSSProperties}
          >
            <Icon name={HERO_FORM.fields[dragIdx]!.type} size={14} />
            {HERO_FORM.fields[dragIdx]!.lib}
            <Icon name="cursor" size={20} className="lp-ghost-cur" />
          </div>
        ) : null}
        <div className={`lp-cursor ${showCursor ? 'is-on' : ''}`} style={{ transform: `translate(${cursor.x - 4}px, ${cursor.y - 3}px)` }}>
          <Icon name="cursor" size={22} />
          {target?.click && showCursor ? <span key={beat} className="lp-click" /> : null}
        </div>
        {toast ? (
          <div className="lp-toast" key={toast.text}>
            <span className="lp-toast-ic">
              <Icon name={toast.icon} size={14} />
            </span>
            {toast.text}
          </div>
        ) : null}
      </div>
      <div className="lp-demo-foot">
        <ol className="lp-scenes" aria-label="Demonstration steps">
          {HERO_SCENES.map((s, i) => (
            <li key={s} className={i < scene ? 'is-done' : i === scene ? 'is-now' : ''} aria-current={i === scene ? 'step' : undefined}>
              <span className="lp-seg">
                <span key={i === scene ? 'now' : 'idle'} className="lp-seg-fill" style={{ animationDuration: `${SCENE_MS[i]}ms` }} />
              </span>
              <span className="lp-seg-l">{s}</span>
            </li>
          ))}
        </ol>
        <button type="button" className="lp-demo-toggle" onClick={togglePause} aria-pressed={!playing} aria-label={playing ? 'Pause the product demonstration' : 'Play the product demonstration'}>
          <Icon name={playing ? 'pause' : 'play'} size={13} />
          {playing ? 'Pause' : 'Play'}
        </button>
      </div>
      <p className="lp-sr">
        A looping demonstration: a project is created, a registration form is built with name, e-mail, mobile, dropdown and upload
        fields, the mobile number gets a validation pattern, the form is published, a candidate registers on a phone and the
        dashboard shows the new application.
      </p>
    </div>
  );
}

function SunMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className="lp-sun" aria-hidden="true">
      <circle cx="12" cy="12" r="12" fill="#E50935" />
      <circle cx="12" cy="12.5" r="4.2" fill="#fff" />
      <path d="M12 3.8v2.4M12 18.8v1.4M4.3 12.5h2M17.7 12.5h2M6.6 7.1l1.5 1.5M15.9 16.4l1.5 1.5M17.4 7.1l-1.5 1.5M8.1 16.4l-1.5 1.5" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function ProjectLayer({ on, beat, name }: { on: boolean; beat: number; name: string }) {
  const typing = beat <= 1;
  const brand = beat >= 3 && beat <= 26 ? '#E50935' : '#94A3B8';
  return (
    <div className="lp-layer lp-proj" data-on={on}>
      <div className="lp-proj-card">
        <div className="lp-proj-head">
          <span className="lp-proj-k">
            <Icon name="layers" size={15} /> New project
          </span>
          <span className="lp-chip">Super Admin</span>
        </div>
        <div className="lp-fld">
          <span>Project name</span>
          <div className="lp-in" data-hb="p-name">
            {name || <em className="lp-ph">e.g. Summer Internship Programme</em>}
            {typing ? <i className="lp-caret" /> : null}
          </div>
        </div>
        <div className="lp-fld">
          <span>Public address</span>
          <div className="lp-in lp-in-mute">
            formb.sumago.ai/<b>{slugOf(name)}</b>
          </div>
        </div>
        <div className="lp-proj-row">
          <div className="lp-fld">
            <span>Logo</span>
            <div className={`lp-logo-slot ${beat >= 2 && beat <= 26 ? 'has' : ''}`} data-hb="p-logo">
              {beat >= 2 && beat <= 26 ? <SunMark size={26} /> : <Icon name="upload" size={16} />}
            </div>
          </div>
          <div className="lp-fld">
            <span>Brand colour</span>
            <div className="lp-swatches">
              {['#0EA5E9', '#7C3AED', '#E50935', '#059669'].map((c) => (
                <i key={c} style={{ background: c }} className={beat >= 3 && beat <= 26 && c === '#E50935' ? 'is-on' : ''} data-hb={c === '#E50935' ? 'p-color' : undefined} />
              ))}
            </div>
          </div>
        </div>
        <div className="lp-proj-preview" style={{ '--brand': brand } as CSSProperties}>
          {beat >= 2 && beat <= 26 ? <SunMark size={16} /> : <span className="lp-proj-dot" />}
          <span>{name || 'Your project'}</span>
        </div>
        <div className={`lp-mbtn ${beat >= 4 && beat <= 26 ? 'is-done' : ''}`} data-hb="p-create">
          {beat >= 4 && beat <= 26 ? (
            <>
              <Icon name="check" size={14} /> Project created
            </>
          ) : (
            'Create project'
          )}
        </div>
      </div>
    </div>
  );
}

function BuilderLayer({ on, beat, scene, count, pattern, published }: { on: boolean; beat: number; scene: number; count: number; pattern: string; published: boolean }) {
  const publishing = beat === 17;
  const testValue = beat === 14 ? '5123456789' : beat >= 15 ? '9876543210' : '';
  const valid = testValue ? matchesPattern(HERO_FORM.pattern, testValue) : null;
  const selected = beat >= 11 && beat <= 15;
  const required = beat >= 12;
  const extra = [
    { key: 'date', type: 'date' as const, lib: 'Date' },
    { key: 'number', type: 'number' as const, lib: 'Number' },
  ];
  return (
    <div className="lp-layer lp-build" data-on={on}>
      <div className="lp-build-top">
        <div className="lp-crumb">
          <span className="lp-crumb-logo" />
          <span className="lp-crumb-p">Summer Internship</span>
          <span className="lp-crumb-sep">/</span>
          <b>Registration</b>
        </div>
        <span className={`lp-pill ${published ? 'is-ok' : ''}`}>{published ? 'Published · v1' : 'Draft'}</span>
        <span className={`lp-mbtn lp-mbtn-sm ${publishing ? 'is-busy' : ''} ${published ? 'is-done' : ''}`} data-hb="publish">
          {published ? (
            <>
              <Icon name="check" size={13} /> Published
            </>
          ) : publishing ? (
            <>
              <i className="lp-spin" /> Publishing
            </>
          ) : (
            'Publish'
          )}
        </span>
      </div>
      <div className="lp-build-main">
        <div className="lp-lib">
          <span className="lp-lib-h">Fields</span>
          {[...HERO_FORM.fields, ...extra].map((f) => (
            <div key={f.key} className={`lp-lib-item ${beat === 5 && f.key === 'name' ? 'is-hover' : ''}`} data-hb={`lib-${f.key}`}>
              <Icon name={f.type} size={14} />
              <span>{f.lib}</span>
            </div>
          ))}
        </div>
        <div className="lp-canvas">
          <div className="lp-canvas-head">
            <span className="lp-canvas-logo" />
            <div>
              <b>Registration</b>
              <small>Summer Internship Programme</small>
            </div>
          </div>
          <div className="lp-canvas-list">
            {HERO_FORM.fields.slice(0, count).map((f, i) => (
              <div
                key={f.key}
                className={`lp-frow ${beat >= 6 && beat <= 10 && i === count - 1 ? 'lp-snap' : ''} ${f.key === 'mobile' && selected ? 'is-sel' : ''}`}
                data-hb={`f-${f.key}`}
              >
                <Icon name={f.type} size={14} />
                <span className="lp-frow-l">
                  {f.label}
                  {(f.key === 'name' || (f.key === 'mobile' && required)) && <em>*</em>}
                </span>
                <span className="lp-frow-in">{f.key === 'track' ? <Icon name="down" size={12} /> : f.key === 'resume' ? <Icon name="upload" size={12} /> : null}</span>
              </div>
            ))}
            {beat >= 5 && beat <= 10 ? (
              <div className="lp-drop" data-hb="drop">
                <Icon name="plus" size={13} /> Drop a field here
              </div>
            ) : null}
          </div>
        </div>
        <div className="lp-cfg" data-on={scene === 2}>
          <div className="lp-cfg-h">
            <Icon name="phone" size={14} /> Mobile number
          </div>
          <div className="lp-cfg-r" data-hb="c-required">
            <span>Required</span>
            <span className={`lp-tog ${required ? 'is-on' : ''}`} />
          </div>
          <div className="lp-cfg-f">
            <span>Pattern</span>
            <div className="lp-in lp-mono" data-hb="c-pattern">
              {pattern}
              {beat === 13 ? <i className="lp-caret" /> : null}
            </div>
          </div>
          <div className="lp-cfg-f">
            <span>Test a value</span>
            <div className={`lp-in ${valid === false ? 'is-bad' : valid ? 'is-good' : ''}`} data-hb="c-test">
              {testValue}
              {valid ? <Icon name="checkCircle" size={14} className="lp-in-ic" /> : null}
            </div>
            <p className={`lp-msg ${valid === false ? 'is-bad' : valid ? 'is-good' : ''}`}>
              {valid === false ? 'Enter a 10-digit number starting with 6–9' : valid ? 'Valid mobile number' : ' '}
            </p>
          </div>
        </div>
      </div>
      {published ? <span className="lp-burst" key="burst" /> : null}
    </div>
  );
}

function PhoneLayer({ on, beat, typed }: { on: boolean; beat: number; typed: string }) {
  const c = HERO_FORM.candidate;
  const name = typed.slice(0, c.name.length);
  const email = typed.slice(c.name.length, c.name.length + c.email.length);
  const mobile = typed.slice(c.name.length + c.email.length);
  const done = beat === 23;
  return (
    <div className="lp-phone-wrap" data-on={on}>
      <div className="lp-phone">
        <span className="lp-phone-notch" />
        <div className="lp-phone-screen">
          <div className="lp-ph-brand">
            <SunMark size={18} />
            <span>Summer Internship Programme</span>
          </div>
          {!done ? (
            <div className="lp-ph-form">
              <b className="lp-ph-title">Registration</b>
              <div className="lp-ph-steps">
                <i className="is-on" />
                <i className={beat >= 21 ? 'is-on' : ''} />
                <i className={beat >= 22 ? 'is-on' : ''} />
              </div>
              {[
                ['Full name', name],
                ['Email address', email],
                ['Mobile number', mobile],
              ].map(([l, v]) => (
                <div className="lp-ph-f" key={l}>
                  <span>{l}</span>
                  <div className="lp-ph-in">{v}</div>
                </div>
              ))}
              <div className="lp-ph-f">
                <span>Programme track</span>
                <div className="lp-ph-in lp-ph-sel">
                  {beat >= 20 && mobile.length === c.mobile.length ? c.track : ''}
                  <Icon name="down" size={12} />
                </div>
              </div>
              <div className={`lp-ph-up ${beat >= 21 ? 'is-on' : ''}`}>
                <Icon name="doc" size={15} />
                <div>
                  <b>resume.pdf</b>
                  <span className="lp-ph-bar">
                    <i />
                  </span>
                </div>
                {beat >= 22 ? <Icon name="checkCircle" size={15} className="lp-ph-ok" /> : null}
              </div>
              <div className={`lp-ph-submit ${beat === 22 ? 'is-press' : ''}`} data-hb="ph-submit">
                Submit application
              </div>
            </div>
          ) : (
            <div className="lp-ph-ack">
              <svg viewBox="0 0 52 52" className="lp-ack-mark">
                <circle cx="26" cy="26" r="23" />
                <path d="m15 27 7.5 7.5L37.5 19" />
              </svg>
              <b>Application submitted</b>
              <span>Your application number</span>
              <code>{HERO_FORM.applicationNo}</code>
              <small>Saved as you typed · acknowledgement ready to print</small>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function DashLayer({ on, beat }: { on: boolean; beat: number }) {
  const fresh = beat >= 25 && beat <= 26;
  return (
    <div className="lp-layer lp-dash" data-on={on}>
      <div className="lp-dash-kpis">
        <div className="lp-kpi">
          <span>Submissions</span>
          <b>
            <Count value={fresh ? 128 : 127} />
          </b>
          <em className={fresh ? 'is-on' : ''}>+1 just now</em>
        </div>
        <div className="lp-kpi">
          <span>Today</span>
          <b>
            <Count value={fresh ? 13 : 12} />
          </b>
        </div>
        <div className="lp-kpi">
          <span>Completion</span>
          <b>86%</b>
        </div>
      </div>
      <div className="lp-dash-chart" data-hb="d-chart">
        {[...BARS, fresh ? 84 : 64].map((h, i) => (
          <div className="lp-dbar" key={DAYS[i]}>
            <i style={{ transform: `scaleY(${h / 100})` }} className={i === 6 ? 'is-today' : ''} />
            <span>{DAYS[i]}</span>
          </div>
        ))}
      </div>
      <div className="lp-dash-table">
        {beat === 26 ? (
          <div className="lp-drow is-new" data-hb="d-row">
            <span className="lp-av">AS</span>
            <b>{HERO_FORM.candidate.name}</b>
            <span>{HERO_FORM.candidate.track}</span>
            <em>Submitted</em>
          </div>
        ) : null}
        {ROWS.map(([n, t, w]) => (
          <div className="lp-drow" key={n} data-hb={beat !== 26 && n === 'Diya Patil' ? 'd-row' : undefined}>
            <span className="lp-av">
              {n
                .split(' ')
                .map((x) => x[0])
                .join('')}
            </span>
            <b>{n}</b>
            <span>{t}</span>
            <small>{w}</small>
          </div>
        ))}
      </div>
    </div>
  );
}
