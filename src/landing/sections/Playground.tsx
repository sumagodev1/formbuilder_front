import { useEffect, useReducer, useRef, useState, type DragEvent } from 'react';
import { matchesPattern, patternProblem } from '../../engine/regex';
import { EMAIL_RE, isPhoneNumber, normalisePhone } from '../../engine/validate';
import { PG_LIBRARY, PG_OPTIONS, type PgType } from '../content';
import { Icon, type IconName } from '../icons';
import { useActive, useMotion } from '../motion';

/*
 * A miniature, frontend-only form builder. Visitors can drag fields in, reorder, remove, add sections and configure
 * validation; the preview checks answers with the platform's own rules. Nothing is stored or sent anywhere.
 * While the visitor is idle it builds a form by itself; the first click or key press hands it over.
 */
type Validation = 'none' | 'mobile' | 'regex' | 'range';
interface PgField {
  id: string;
  type: PgType;
  label: string;
  placeholder: string;
  required: boolean;
  validation: Validation;
  pattern: string;
  min: string;
  max: string;
  options: string[];
}
interface PgSection {
  id: string;
  title: string;
  fields: PgField[];
}
interface PgState {
  sections: PgSection[];
  selected: string | null;
  preview: boolean;
  flash: { id: string; n: number } | null;
}
type Action =
  | { t: 'add'; type: PgType; section?: string; index?: number; id?: string; label?: string }
  | { t: 'move'; id: string; section: string; index: number }
  | { t: 'shift'; id: string; by: number }
  | { t: 'remove'; id: string }
  | { t: 'select'; id: string | null }
  | { t: 'update'; id: string; patch: Partial<PgField> }
  | { t: 'addSection'; id?: string; title?: string }
  | { t: 'renameSection'; id: string; title: string }
  | { t: 'removeSection'; id: string }
  | { t: 'preview'; on: boolean }
  | { t: 'reset' };

const ICON: Record<PgType, IconName> = { text: 'text', email: 'email', phone: 'phone', select: 'select', checkbox: 'checkbox', radio: 'radio', date: 'date', upload: 'upload', textarea: 'textarea', number: 'number' };
const LIB = Object.fromEntries(PG_LIBRARY.map((l) => [l.type, l])) as Record<PgType, (typeof PG_LIBRARY)[number]>;

let seq = 0;
const nid = (p: string) => `${p}${++seq}`;

function makeField(type: PgType, over: Partial<PgField> = {}): PgField {
  const lib = LIB[type];
  return { id: nid('f'), type, label: lib.defaultLabel, placeholder: lib.placeholder, required: false, validation: 'none', pattern: '', min: '', max: '', options: [...(PG_OPTIONS[type] ?? [])], ...over };
}

const initial = (): PgState => ({
  sections: [{ id: 's-personal', title: 'Personal details', fields: [makeField('text', { id: 'f-name', label: 'Full name', required: true })] }],
  selected: 'f-name',
  preview: false,
  flash: null,
});

const where = (s: PgState, id: string) => {
  for (const sec of s.sections) {
    const i = sec.fields.findIndex((f) => f.id === id);
    if (i >= 0) return { sec, i };
  }
  return null;
};
const flash = (s: PgState, id: string) => ({ id, n: (s.flash?.n ?? 0) + 1 });

function reducer(s: PgState, a: Action): PgState {
  switch (a.t) {
    case 'add': {
      const f = makeField(a.type, { ...(a.id ? { id: a.id } : {}), ...(a.label ? { label: a.label } : {}) });
      const secId = a.section ?? (s.selected ? where(s, s.selected)?.sec.id : undefined) ?? s.sections[s.sections.length - 1]!.id;
      const sections = s.sections.map((sec) => {
        if (sec.id !== secId) return sec;
        const at = a.index ?? (s.selected && where(s, s.selected)?.sec.id === secId ? where(s, s.selected)!.i + 1 : sec.fields.length);
        const fields = [...sec.fields];
        fields.splice(Math.max(0, Math.min(at, fields.length)), 0, f);
        return { ...sec, fields };
      });
      return { ...s, sections, selected: f.id, flash: flash(s, f.id) };
    }
    case 'move': {
      const from = where(s, a.id);
      if (!from) return s;
      const field = from.sec.fields[from.i]!;
      let index = a.index;
      if (from.sec.id === a.section && from.i < index) index -= 1;
      const removed = s.sections.map((sec) => (sec.id === from.sec.id ? { ...sec, fields: sec.fields.filter((f) => f.id !== a.id) } : sec));
      const sections = removed.map((sec) => {
        if (sec.id !== a.section) return sec;
        const fields = [...sec.fields];
        fields.splice(Math.max(0, Math.min(index, fields.length)), 0, field);
        return { ...sec, fields };
      });
      return { ...s, sections, selected: a.id, flash: flash(s, a.id) };
    }
    case 'shift': {
      const from = where(s, a.id);
      if (!from) return s;
      const to = from.i + a.by;
      if (to < 0 || to >= from.sec.fields.length) return s;
      const fields = [...from.sec.fields];
      const [f] = fields.splice(from.i, 1);
      fields.splice(to, 0, f!);
      return { ...s, sections: s.sections.map((sec) => (sec.id === from.sec.id ? { ...sec, fields } : sec)), selected: a.id, flash: flash(s, a.id) };
    }
    case 'remove':
      return {
        ...s,
        sections: s.sections.map((sec) => ({ ...sec, fields: sec.fields.filter((f) => f.id !== a.id) })),
        selected: s.selected === a.id ? null : s.selected,
      };
    case 'select':
      return { ...s, selected: a.id };
    case 'update':
      return { ...s, sections: s.sections.map((sec) => ({ ...sec, fields: sec.fields.map((f) => (f.id === a.id ? { ...f, ...a.patch } : f)) })), flash: flash(s, a.id) };
    case 'addSection':
      return { ...s, sections: [...s.sections, { id: a.id ?? nid('s'), title: a.title ?? `Section ${s.sections.length + 1}`, fields: [] }], selected: null };
    case 'renameSection':
      return { ...s, sections: s.sections.map((sec) => (sec.id === a.id ? { ...sec, title: a.title } : sec)) };
    case 'removeSection':
      return s.sections.length < 2 ? s : { ...s, sections: s.sections.filter((sec) => sec.id !== a.id) };
    case 'preview':
      return { ...s, preview: a.on };
    case 'reset':
      return initial();
    default:
      return s;
  }
}

/* The automatic demonstration (only while the visitor has not touched the playground). */
const SCRIPT: { ms: number; say: string; act: Action }[] = [
  { ms: 1500, say: 'Adding an Email field', act: { t: 'add', type: 'email', id: 'a-email', section: 's-personal' } },
  { ms: 1200, say: 'Adding a Mobile Number field', act: { t: 'add', type: 'phone', id: 'a-phone', section: 's-personal' } },
  { ms: 1100, say: 'Making it required', act: { t: 'update', id: 'a-phone', patch: { required: true } } },
  { ms: 1100, say: 'Validating Indian mobile numbers', act: { t: 'update', id: 'a-phone', patch: { validation: 'mobile' } } },
  { ms: 1200, say: 'Adding a Dropdown', act: { t: 'add', type: 'select', id: 'a-select', section: 's-personal' } },
  { ms: 1200, say: 'Reordering: the dropdown moves up', act: { t: 'shift', id: 'a-select', by: -2 } },
  { ms: 1200, say: 'Adding a Documents section', act: { t: 'addSection', id: 's-docs', title: 'Documents' } },
  { ms: 1000, say: 'Adding a File Upload', act: { t: 'add', type: 'upload', id: 'a-file', section: 's-docs', label: 'Upload résumé' } },
  { ms: 1000, say: 'Making the upload required', act: { t: 'update', id: 'a-file', patch: { required: true } } },
  { ms: 1400, say: 'Previewing the form', act: { t: 'preview', on: true } },
  { ms: 2800, say: 'Back to the builder', act: { t: 'preview', on: false } },
  { ms: 1800, say: 'Starting again', act: { t: 'reset' } },
];
const assembled = () => SCRIPT.slice(0, 9).reduce((s, x) => reducer(s, x.act), initial());

export function InteractiveFormPlayground() {
  const motion = useMotion();
  const root = useRef<HTMLElement>(null);
  const active = useActive(root);
  const [s, dispatch] = useReducer(reducer, undefined, () => (motion.isStatic ? assembled() : initial()));
  const [touched, setTouched] = useState(false);
  const [step, setStep] = useState(0);
  const auto = active && !touched && !motion.isStatic;

  useEffect(() => {
    if (!auto) return undefined;
    const x = SCRIPT[step]!;
    const t = window.setTimeout(() => {
      dispatch(x.act);
      setStep((n) => (n + 1) % SCRIPT.length);
    }, x.ms);
    return () => window.clearTimeout(t);
  }, [auto, step]);

  /* Any click, key, drag or typing in the playground hands it to the visitor (the demonstration itself only dispatches). */
  const takeOver = () => {
    if (!touched) setTouched(true);
  };
  const reset = () => {
    dispatch({ t: 'reset' });
    setStep(0);
    setTouched(false);
  };

  const selected = s.selected ? where(s, s.selected)?.sec.fields[where(s, s.selected)!.i] ?? null : null;
  const fieldCount = s.sections.reduce((n, sec) => n + sec.fields.length, 0);

  return (
    <section className="lp-sec lp-pg-sec" id="demo" ref={root} data-run={active} aria-labelledby="lp-pg-title">
      <div className="lp-wrap">
        <header className="lp-head">
          <p className="lp-kicker">
            <Icon name="wand" size={15} /> Live demo
          </p>
          <h2 className="lp-h2" id="lp-pg-title">
            Build exactly what you need.
          </h2>
          <p className="lp-sub">Drag fields in, reorder them, add sections and set validation. This playground runs only in your browser: nothing you type is stored or sent.</p>
        </header>
        <div className="lp-pg" onPointerDownCapture={takeOver} onKeyDownCapture={takeOver} onClickCapture={takeOver} onInputCapture={takeOver} onDragStartCapture={takeOver}>
          <div className="lp-pg-bar">
            <span className={`lp-pg-status ${auto ? 'is-auto' : ''}`} aria-live="polite">
              <span className="lp-pg-pulse" />
              {auto ? `Auto demo · ${SCRIPT[step]!.say}` : touched ? 'Your turn — the demo is paused' : 'Demo paused'}
            </span>
            <span className="lp-pg-count">
              {fieldCount} field{fieldCount === 1 ? '' : 's'} · {s.sections.length} section{s.sections.length === 1 ? '' : 's'}
            </span>
            <div className="lp-seg-ctl" role="group" aria-label="View">
              <button type="button" className={!s.preview ? 'is-on' : ''} aria-pressed={!s.preview} onClick={() => dispatch({ t: 'preview', on: false })}>
                <Icon name="layers" size={14} /> Build
              </button>
              <button type="button" className={s.preview ? 'is-on' : ''} aria-pressed={s.preview} onClick={() => dispatch({ t: 'preview', on: true })}>
                <Icon name="eye" size={14} /> Live preview
              </button>
            </div>
            <button type="button" className="lp-btn lp-btn-ghost lp-btn-sm" onClick={reset}>
              <Icon name="refresh" size={14} /> Reset demo
            </button>
          </div>
          <div className={`lp-pg-grid ${s.preview ? 'is-preview' : ''}`}>
            <Library onAdd={(type) => dispatch({ t: 'add', type })} />
            {s.preview ? <Preview sections={s.sections} /> : <Canvas s={s} dispatch={dispatch} />}
            <Config field={selected} dispatch={dispatch} />
          </div>
        </div>
      </div>
    </section>
  );
}

function Library({ onAdd }: { onAdd: (t: PgType) => void }) {
  return (
    <div className="lp-pg-lib">
      <p className="lp-pg-h">Field library</p>
      <ul>
        {PG_LIBRARY.map((l) => (
          <li key={l.type}>
            <button
              type="button"
              className="lp-pg-libitem"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', `new:${l.type}`);
                e.dataTransfer.effectAllowed = 'copyMove';
              }}
              onClick={() => onAdd(l.type)}
              aria-label={`Add ${l.label}`}
            >
              <span className="lp-pg-libic">
                <Icon name={ICON[l.type]} size={16} />
              </span>
              <span>{l.label}</span>
              <Icon name="plus" size={14} className="lp-pg-plus" />
            </button>
          </li>
        ))}
      </ul>
      <p className="lp-pg-tip">Drag onto the form, or click to add after the selected field.</p>
    </div>
  );
}

function Canvas({ s, dispatch }: { s: PgState; dispatch: (a: Action) => void }) {
  const [hint, setHint] = useState<{ section: string; index: number } | null>(null);
  const dragging = useRef<string | null>(null);
  const over = (section: string, index: number) => (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (hint?.section !== section || hint.index !== index) setHint({ section, index });
  };
  const overRow = (section: string, i: number) => (e: DragEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    over(section, e.clientY < r.top + r.height / 2 ? i : i + 1)(e);
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    const data = e.dataTransfer.getData('text/plain');
    const h = hint;
    setHint(null);
    if (!h) return;
    if (data.startsWith('new:')) dispatch({ t: 'add', type: data.slice(4) as PgType, section: h.section, index: h.index });
    else if (data.startsWith('move:')) dispatch({ t: 'move', id: data.slice(5), section: h.section, index: h.index });
  };
  return (
    <div className="lp-pg-canvas" onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setHint(null)} onDrop={drop}>
      <div className="lp-pg-form-head">
        <span className="lp-pg-logo" />
        <div>
          <b>Registration form</b>
          <small>Draft · only you can see it</small>
        </div>
      </div>
      {s.sections.map((sec) => (
        <div className="lp-pg-section" key={sec.id} onDragOver={over(sec.id, sec.fields.length)}>
          <div className="lp-pg-sechead">
            <input className="lp-pg-sectitle" value={sec.title} onChange={(e) => dispatch({ t: 'renameSection', id: sec.id, title: e.target.value })} aria-label="Section title" />
            {s.sections.length > 1 ? (
              <button type="button" className="lp-icobtn" onClick={() => dispatch({ t: 'removeSection', id: sec.id })} aria-label={`Remove section ${sec.title}`}>
                <Icon name="trash" size={14} />
              </button>
            ) : null}
          </div>
          <ul className="lp-pg-fields">
            {sec.fields.map((f, i) => (
              <li
                key={f.id}
                className={`lp-pg-field ${s.selected === f.id ? 'is-sel' : ''} ${dragging.current === f.id ? 'is-drag' : ''}`}
                draggable
                onDragStart={(e) => {
                  dragging.current = f.id;
                  e.dataTransfer.setData('text/plain', `move:${f.id}`);
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onDragEnd={() => {
                  dragging.current = null;
                  setHint(null);
                }}
                onDragOver={overRow(sec.id, i)}
              >
                {hint?.section === sec.id && hint.index === i ? <span className="lp-pg-ins" /> : null}
                {s.flash?.id === f.id ? <span className="lp-pg-flash" key={s.flash.n} /> : null}
                <span className="lp-pg-grip" aria-hidden="true">
                  <Icon name="grip" size={16} />
                </span>
                <button type="button" className="lp-pg-fieldbtn" onClick={() => dispatch({ t: 'select', id: f.id })} aria-pressed={s.selected === f.id}>
                  <span className="lp-pg-fic">
                    <Icon name={ICON[f.type]} size={15} />
                  </span>
                  <span className="lp-pg-fl">
                    {f.label || 'Untitled field'}
                    {f.required ? <em aria-label="required">*</em> : null}
                  </span>
                  <span className="lp-pg-ft">
                    {LIB[f.type].label}
                    {f.validation === 'mobile' ? ' · Indian mobile' : f.validation === 'regex' ? ' · pattern' : f.validation === 'range' ? ' · range' : ''}
                  </span>
                </button>
                <span className="lp-pg-acts">
                  <button type="button" className="lp-icobtn" onClick={() => dispatch({ t: 'shift', id: f.id, by: -1 })} disabled={i === 0} aria-label={`Move ${f.label} up`}>
                    <Icon name="up" size={14} />
                  </button>
                  <button type="button" className="lp-icobtn" onClick={() => dispatch({ t: 'shift', id: f.id, by: 1 })} disabled={i === sec.fields.length - 1} aria-label={`Move ${f.label} down`}>
                    <Icon name="down" size={14} />
                  </button>
                  <button type="button" className="lp-icobtn is-danger" onClick={() => dispatch({ t: 'remove', id: f.id })} aria-label={`Remove ${f.label}`}>
                    <Icon name="trash" size={14} />
                  </button>
                </span>
              </li>
            ))}
            {hint?.section === sec.id && hint.index === sec.fields.length ? <li className="lp-pg-ins lp-pg-ins-end" aria-hidden="true" /> : null}
            {sec.fields.length === 0 ? <li className="lp-pg-empty">Drop fields here</li> : null}
          </ul>
        </div>
      ))}
      <button type="button" className="lp-pg-addsec" onClick={() => dispatch({ t: 'addSection' })}>
        <Icon name="plus" size={15} /> Add section
      </button>
    </div>
  );
}

function Config({ field, dispatch }: { field: PgField | null; dispatch: (a: Action) => void }) {
  const [test, setTest] = useState('');
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    setResult(null);
    setTest('');
  }, [field?.id, field?.validation]);
  if (!field) {
    return (
      <div className="lp-pg-cfg is-empty">
        <Icon name="move" size={22} />
        <p>Select a field to configure its label, placeholder, required setting and validation.</p>
      </div>
    );
  }
  const set = (patch: Partial<PgField>) => dispatch({ t: 'update', id: field.id, patch });
  const kinds: [Validation, string][] =
    field.type === 'phone'
      ? [['none', 'Any phone number'], ['mobile', 'Indian mobile (10 digits, 6–9)'], ['regex', 'Regular expression']]
      : field.type === 'number'
        ? [['none', 'Any number'], ['range', 'Between a minimum and maximum']]
        : field.type === 'text' || field.type === 'textarea'
          ? [['none', 'Any text'], ['regex', 'Regular expression']]
          : [];
  const pattern = field.validation === 'mobile' ? '[6-9][0-9]{9}' : field.pattern;
  const validate = () => {
    const problem = patternProblem(pattern);
    if (problem) setResult({ ok: false, text: problem });
    else if (!test) setResult({ ok: true, text: 'The expression is valid. Type a test value to try it.' });
    else setResult(matchesPattern(pattern, field.type === 'phone' ? normalisePhone(test) : test) ? { ok: true, text: `“${test}” matches the expression.` } : { ok: false, text: `“${test}” does not match the expression.` });
  };
  return (
    <div className="lp-pg-cfg" key={field.id}>
      <p className="lp-pg-h">
        <Icon name={ICON[field.type]} size={15} /> Field settings
      </p>
      <label className="lp-pg-lbl">
        Field label
        <input className="lp-pg-in" value={field.label} onChange={(e) => set({ label: e.target.value })} />
      </label>
      {field.type !== 'checkbox' && field.type !== 'radio' ? (
        <label className="lp-pg-lbl">
          Placeholder
          <input className="lp-pg-in" value={field.placeholder} onChange={(e) => set({ placeholder: e.target.value })} />
        </label>
      ) : null}
      {field.type === 'select' || field.type === 'radio' ? (
        <label className="lp-pg-lbl">
          Options (comma separated)
          <input className="lp-pg-in" value={field.options.join(', ')} onChange={(e) => set({ options: e.target.value.split(',').map((x) => x.trim()) })} />
        </label>
      ) : null}
      <div className="lp-pg-row">
        <span>Required</span>
        <button type="button" role="switch" aria-checked={field.required} className={`lp-switch ${field.required ? 'is-on' : ''}`} onClick={() => set({ required: !field.required })} aria-label="Required" />
      </div>
      {kinds.length ? (
        <label className="lp-pg-lbl">
          Validation
          <select className="lp-pg-in" value={field.validation} onChange={(e) => set({ validation: e.target.value as Validation })}>
            {kinds.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
      ) : field.type === 'email' ? (
        <p className="lp-pg-note">
          <Icon name="checkCircle" size={14} /> Checked as an e-mail address automatically.
        </p>
      ) : field.type === 'upload' ? (
        <p className="lp-pg-note">
          <Icon name="upload" size={14} /> File types, number of files and size limit are set per field.
        </p>
      ) : null}
      {field.validation === 'range' ? (
        <div className="lp-pg-two">
          <label className="lp-pg-lbl">
            Minimum
            <input className="lp-pg-in" inputMode="decimal" value={field.min} onChange={(e) => set({ min: e.target.value })} />
          </label>
          <label className="lp-pg-lbl">
            Maximum
            <input className="lp-pg-in" inputMode="decimal" value={field.max} onChange={(e) => set({ max: e.target.value })} />
          </label>
        </div>
      ) : null}
      {field.validation === 'regex' || field.validation === 'mobile' ? (
        <div className="lp-pg-rx">
          <label className="lp-pg-lbl">
            Regular expression
            <input className="lp-pg-in lp-mono" value={pattern} readOnly={field.validation === 'mobile'} onChange={(e) => set({ pattern: e.target.value })} placeholder="[A-Z]{5}[0-9]{4}[A-Z]" spellCheck={false} />
          </label>
          <label className="lp-pg-lbl">
            Test value
            <input className="lp-pg-in" value={test} onChange={(e) => setTest(e.target.value)} placeholder={field.type === 'phone' ? '9876543210' : 'Type a value'} />
          </label>
          <button type="button" className="lp-btn lp-btn-dark lp-btn-sm" onClick={validate}>
            <Icon name="check" size={14} /> Validate expression
          </button>
          {result ? (
            <p className={`lp-pg-result ${result.ok ? 'is-ok' : 'is-bad'}`} role="status">
              <Icon name={result.ok ? 'checkCircle' : 'x'} size={14} /> {result.text}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function check(f: PgField, v: string): string | null {
  const s = v.trim();
  if (!s) return f.required ? `${f.label || 'This field'} is required` : null;
  if (f.type === 'email' && !EMAIL_RE.test(s)) return `${f.label} must be a valid email address`;
  if (f.type === 'phone') {
    if (!isPhoneNumber(s)) return `${f.label} must be a valid phone number`;
    if (f.validation === 'mobile' && !matchesPattern('[6-9][0-9]{9}', normalisePhone(s))) return 'Enter a 10-digit mobile number starting with 6–9';
  }
  if (f.validation === 'regex' && f.pattern && !patternProblem(f.pattern) && !matchesPattern(f.pattern, s)) return `${f.label} is not in the expected format`;
  if (f.type === 'number') {
    const n = Number(s);
    if (!Number.isFinite(n)) return `${f.label} must be a number`;
    if (f.validation === 'range' && f.min !== '' && n < Number(f.min)) return `${f.label} must be at least ${f.min}`;
    if (f.validation === 'range' && f.max !== '' && n > Number(f.max)) return `${f.label} must be at most ${f.max}`;
  }
  return null;
}

function Preview({ sections }: { sections: PgSection[] }) {
  const [vals, setVals] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string | null> | null>(null);
  const set = (id: string, v: string) => setVals((x) => ({ ...x, [id]: v }));
  const all = sections.flatMap((s) => s.fields);
  const submit = () => setErrors(Object.fromEntries(all.map((f) => [f.id, check(f, vals[f.id] ?? '')])));
  const ok = errors && Object.values(errors).every((e) => !e);
  return (
    <form
      className="lp-pg-canvas lp-pg-preview"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      noValidate
    >
      <div className="lp-pg-form-head">
        <span className="lp-pg-logo" />
        <div>
          <b>Registration form</b>
          <small>Preview · as a candidate sees it</small>
        </div>
      </div>
      {sections.map((sec) => (
        <fieldset className="lp-pg-pvsec" key={sec.id}>
          <legend>{sec.title}</legend>
          {sec.fields.length === 0 ? <p className="lp-pg-tip">No fields in this section yet.</p> : null}
          {sec.fields.map((f) => {
            const err = errors?.[f.id];
            const id = `lp-pv-${f.id}`;
            return (
              <div className={`lp-pg-pv ${err ? 'is-bad' : errors ? 'is-good' : ''}`} key={f.id}>
                {f.type === 'checkbox' ? (
                  <label className="lp-pg-check">
                    <input type="checkbox" checked={vals[f.id] === 'yes'} onChange={(e) => set(f.id, e.target.checked ? 'yes' : '')} />
                    {f.label}
                    {f.required ? <em>*</em> : null}
                  </label>
                ) : (
                  <>
                    <label htmlFor={id} id={`${id}-l`}>
                      {f.label}
                      {f.required ? <em>*</em> : null}
                    </label>
                    {f.type === 'select' ? (
                      <select id={id} className="lp-pg-in" value={vals[f.id] ?? ''} onChange={(e) => set(f.id, e.target.value)}>
                        <option value="">{f.placeholder || 'Choose one'}</option>
                        {f.options.filter(Boolean).map((o) => (
                          <option key={o}>{o}</option>
                        ))}
                      </select>
                    ) : f.type === 'radio' ? (
                      <div className="lp-pg-radios" role="radiogroup" aria-labelledby={`${id}-l`}>
                        {f.options.filter(Boolean).map((o) => (
                          <label key={o}>
                            <input type="radio" name={id} checked={vals[f.id] === o} onChange={() => set(f.id, o)} /> {o}
                          </label>
                        ))}
                      </div>
                    ) : f.type === 'textarea' ? (
                      <textarea id={id} className="lp-pg-in" rows={2} placeholder={f.placeholder} value={vals[f.id] ?? ''} onChange={(e) => set(f.id, e.target.value)} />
                    ) : f.type === 'upload' ? (
                      <label className="lp-pg-drop" htmlFor={id}>
                        <Icon name="upload" size={16} /> {vals[f.id] ? vals[f.id] : f.placeholder || 'Choose a file'}
                        <input id={id} type="file" className="lp-sr" onChange={(e) => set(f.id, e.target.files?.[0]?.name ?? '')} />
                      </label>
                    ) : (
                      <input
                        id={id}
                        className="lp-pg-in"
                        type={f.type === 'date' ? 'date' : f.type === 'email' ? 'email' : f.type === 'phone' ? 'tel' : 'text'}
                        inputMode={f.type === 'number' ? 'decimal' : undefined}
                        placeholder={f.placeholder}
                        value={vals[f.id] ?? ''}
                        onChange={(e) => set(f.id, e.target.value)}
                      />
                    )}
                  </>
                )}
                {err ? <p className="lp-pg-err">{err}</p> : null}
              </div>
            );
          })}
        </fieldset>
      ))}
      <div className="lp-pg-submit">
        <button type="submit" className="lp-btn lp-btn-primary lp-btn-sm">
          <Icon name="checkCircle" size={15} /> Check my answers
        </button>
        {ok ? (
          <p className="lp-pg-result is-ok" role="status">
            <Icon name="checkCircle" size={14} /> Every answer is valid. This preview never sends or stores anything.
          </p>
        ) : errors ? (
          <p className="lp-pg-result is-bad" role="status">
            <Icon name="x" size={14} /> Some answers need attention.
          </p>
        ) : null}
      </div>
    </form>
  );
}
