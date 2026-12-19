import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  applicability,
  choicesOf,
  FILE_TYPES,
  isDecorative,
  type AnswerValue,
  type Answers,
  type FieldDef,
  type FormSchema,
  type MasterData,
  type PageDef,
} from '../engine';
import { Markdown } from '../components/Markdown';
import { fmtBytes, useConfirm } from '../components/ui';
import { Description } from '../components/Description';

/*
 * Renders the pages of a form schema: the public form, the builder's preview and staff corrections use the same
 * component. What shows, what is required and which choices are offered come from the shared engine — the server applies
 * exactly the same rules when the answers arrive.
 */
export interface Doc {
  id: string;
  field_key: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
}

export interface FileHandlers {
  documents: Doc[];
  upload: (fieldKey: string, file: File) => Promise<Doc>;
  open: (docId: string) => void;
  remove?: (docId: string) => Promise<void>;
}

export interface RendererProps {
  schema: FormSchema;
  masters: MasterData;
  answers: Answers;
  errors: Record<string, string>;
  today: string;
  /* The page to show, or every page (a read-only summary). */
  pageId: string | 'all';
  readOnly?: boolean;
  /* Only these keys may be changed (staff corrections); the others are shown read-only. */
  editableKeys?: Set<string>;
  onChange: (key: string, value: AnswerValue) => void;
  files?: FileHandlers;
  /* The review: an Edit button per page leading back to it. */
  onEditPage?: (pageId: string) => void;
  /* Only these sections of the page (a wizard step of one section): the step's heading is their title. */
  sectionIds?: string[] | null;
  /* The review of a form filled section by section: an Edit button per section, with these titles for untitled ones. */
  onEditSection?: (sectionId: string) => void;
  sectionTitles?: Record<string, string>;
}

const ACCEPT: Record<string, string> = {
  pdf: '.pdf,application/pdf',
  jpg: '.jpg,.jpeg,image/jpeg',
  png: '.png,image/png',
  webp: '.webp,image/webp',
  doc: '.doc',
  docx: '.docx',
  xls: '.xls',
  xlsx: '.xlsx',
  csv: '.csv',
  txt: '.txt',
};

export function FormRenderer(props: RendererProps) {
  const { schema, masters, answers, today } = props;
  const app = useMemo(() => applicability(schema, answers, { today, masters }), [schema, answers, today, masters]);
  const pages = props.pageId === 'all' ? schema.pages.filter((p) => app.pages.get(p.id)) : schema.pages.filter((p) => p.id === props.pageId);
  return (
    <div className="stack" style={{ gap: 22 }}>
      {pages.map((page) => (
        <PageView key={page.id} page={page} showTitle={props.pageId === 'all'} app={app} {...props} />
      ))}
    </div>
  );
}

function PageView(props: RendererProps & { page: PageDef; showTitle: boolean; app: ReturnType<typeof applicability> }) {
  const { page, app, sectionIds } = props;
  const on = page.sections.filter((s) => app.sections.get(s.id));
  /* A page of one untitled section: its Edit button goes with the page's title (no second heading of the same name). */
  const solo = props.onEditSection && on.length === 1 && !on[0]!.title ? on[0]! : null;
  return (
    <section className="stack" aria-label={page.title}>
      {props.showTitle ? (
        <div className="pub-review-head">
          <h2>{page.title}</h2>
          {props.onEditPage || solo ? (
            <button type="button" className="btn sm no-print" onClick={() => (solo ? props.onEditSection!(solo.id) : props.onEditPage!(page.id))}>
              Edit
            </button>
          ) : null}
        </div>
      ) : null}
      {page.description && !props.showTitle && (!sectionIds || sectionIds.includes(on[0]?.id ?? '')) ? <Description text={page.description} className="muted" /> : null}
      {on
        .filter((s) => !sectionIds || sectionIds.includes(s.id))
        .map((s) => (
          <div key={s.id} className="stack">
            {props.onEditSection && s !== solo ? (
              <div className="pub-review-head">
                <h3 className="section-title">{s.title || props.sectionTitles?.[s.id] || ''}</h3>
                <button type="button" className="btn sm no-print" onClick={() => props.onEditSection!(s.id)}>
                  Edit
                </button>
              </div>
            ) : s.title && !sectionIds ? (
              <h3 className="section-title">{s.title}</h3>
            ) : null}
            {s.description ? <Description text={s.description} className="muted small" /> : null}
            <div className="grid">
              {s.fields.map((f) => {
                if (isDecorative(f)) return <Decorative key={f.id} field={f} />;
                const state = app.fields.get(f.key);
                if (!state?.applies) return null;
                return (
                  <div key={f.id} className={`w-${f.width ?? 'full'}`}>
                    <FieldControl {...props} field={f} required={state.required} value={f.type === 'calculated' ? app.effective[f.key] : props.answers[f.key]} />
                  </div>
                );
              })}
            </div>
          </div>
        ))}
    </section>
  );
}

function Decorative({ field }: { field: FieldDef }) {
  if (field.type === 'divider') return <hr className="w-full" style={{ border: 0, borderTop: '1px solid var(--border)', width: '100%' }} />;
  if (field.type === 'heading')
    return (
      <div className="w-full">
        <h3>{field.label}</h3>
        {field.content ? <Markdown text={field.content} className="muted" /> : null}
      </div>
    );
  return (
    <div className="w-full">
      <Markdown text={field.content || field.label} />
    </div>
  );
}

function Label({ field, required, htmlFor }: { field: FieldDef; required: boolean; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="label">
      {field.label} {required ? <span className="req">*</span> : null}
    </label>
  );
}

const text = (v: AnswerValue | undefined) => (v === undefined || v === null ? '' : String(v));

function FieldControl(props: RendererProps & { field: FieldDef; required: boolean; value: AnswerValue | undefined }) {
  const { field: f, value, errors, onChange } = props;
  const id = `f-${f.id}`;
  const error = errors[f.key];
  const readOnly = props.readOnly || f.readOnly || (props.editableKeys ? !props.editableKeys.has(f.key) : false);
  const describedBy = error ? `${id}-err` : f.help ? `${id}-help` : undefined;
  const common = { id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy, 'aria-required': props.required || undefined, disabled: readOnly };
  const v = f.validation ?? {};
  const choices = () => {
    const list = choicesOf(f, { today: props.today, masters: props.masters, answers: props.answers });
    const chosen = Array.isArray(value) ? (value as string[]) : value !== undefined && value !== null ? [String(value)] : [];
    return list.filter((c) => c.active || chosen.includes(c.value));
  };
  let control: ReactNode;
  switch (f.type) {
    case 'textarea':
      control = <textarea className="inp" {...common} value={text(value)} placeholder={f.placeholder} maxLength={v.maxLength ?? 5000} onChange={(e) => onChange(f.key, e.target.value)} />;
      break;
    case 'number':
      control = (
        <input
          className="inp"
          type="number"
          inputMode="decimal"
          {...common}
          value={text(value)}
          min={v.min}
          max={v.max}
          step={v.decimals === 0 ? 1 : 'any'}
          placeholder={f.placeholder}
          onChange={(e) => onChange(f.key, e.target.value === '' ? null : Number.isNaN(Number(e.target.value)) ? e.target.value : Number(e.target.value))}
        />
      );
      break;
    case 'date':
    case 'time':
    case 'datetime':
      control = (
        <input
          className="inp"
          type={f.type === 'datetime' ? 'datetime-local' : f.type}
          {...common}
          value={text(value)}
          min={f.type === 'date' ? (v.minDate ?? (v.notPast ? props.today : undefined)) : undefined}
          max={f.type === 'date' ? (v.maxDate ?? (v.notFuture ? props.today : undefined)) : undefined}
          onChange={(e) => onChange(f.key, e.target.value || null)}
        />
      );
      break;
    case 'select':
      control = f.searchable ? (
        <SearchSelect id={id} common={common} options={choices()} value={text(value)} onChange={(x) => onChange(f.key, x || null)} placeholder={f.placeholder} />
      ) : (
        <select className="inp" {...common} value={text(value)} onChange={(e) => onChange(f.key, e.target.value || null)}>
          <option value="">{f.placeholder || 'Select…'}</option>
          {choices().map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
              {c.active ? '' : ' (no longer offered)'}
            </option>
          ))}
        </select>
      );
      break;
    case 'radio':
      control = (
        <div className="choice-list inline" role="radiogroup" aria-labelledby={`${id}-label`} aria-describedby={describedBy}>
          {choices().map((c) => (
            <label key={c.value} className="check">
              <input type="radio" name={id} checked={value === c.value} disabled={readOnly} onChange={() => onChange(f.key, c.value)} />
              <span>{c.label}</span>
            </label>
          ))}
        </div>
      );
      break;
    case 'checkbox':
      return (
        <div className="field">
          <label className="check">
            <input type="checkbox" {...common} checked={value === true} onChange={(e) => onChange(f.key, e.target.checked ? true : null)} />
            <span>
              {f.label} {props.required ? <span className="req">*</span> : null}
            </span>
          </label>
          {f.help ? <span className="hint" id={`${id}-help`}>{f.help}</span> : null}
          {error ? <span className="err" id={`${id}-err`} role="alert">{error}</span> : null}
        </div>
      );
    case 'checkboxes': {
      const list = Array.isArray(value) ? (value as string[]) : [];
      control = (
        <div className="choice-list" role="group" aria-labelledby={`${id}-label`} aria-describedby={describedBy}>
          {choices().map((c) => (
            <label key={c.value} className="check">
              <input
                type="checkbox"
                checked={list.includes(c.value)}
                disabled={readOnly}
                onChange={(e) => {
                  const next = e.target.checked ? [...list, c.value] : list.filter((x) => x !== c.value);
                  onChange(f.key, next.length ? next : null);
                }}
              />
              <span>{c.label}</span>
            </label>
          ))}
        </div>
      );
      break;
    }
    case 'multiselect': {
      const list = Array.isArray(value) ? (value as string[]) : [];
      control = (
        <select
          className="inp"
          multiple
          size={Math.min(8, Math.max(3, choices().length))}
          {...common}
          value={list}
          onChange={(e) => {
            const next = [...e.target.selectedOptions].map((o) => o.value);
            onChange(f.key, next.length ? next : null);
          }}
        >
          {choices().map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      );
      break;
    }
    case 'rating': {
      const max = f.rating?.max ?? 5;
      control = (
        <div className="stars" role="radiogroup" aria-labelledby={`${id}-label`}>
          {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
            <button key={n} type="button" className={Number(value) >= n ? 'on' : ''} disabled={readOnly} aria-label={`${n} of ${max}`} aria-checked={value === n} role="radio" onClick={() => onChange(f.key, n)}>
              ★
            </button>
          ))}
        </div>
      );
      break;
    }
    case 'location':
      control = <LocationControl {...props} readOnly={readOnly} />;
      break;
    case 'repeater':
      control = <RepeaterControl {...props} readOnly={readOnly} />;
      break;
    case 'file':
    case 'image':
    case 'signature':
      control = <FileControl {...props} readOnly={readOnly} />;
      break;
    case 'calculated':
      control = <div className="inp" aria-live="polite" style={{ background: 'var(--surface-2)' }}>{text(value) || '—'}</div>;
      break;
    case 'generated_id':
      control = <div className="inp" style={{ background: 'var(--surface-2)' }}>{text(value) || 'Assigned when you submit'}</div>;
      break;
    default:
      control = (
        <input
          className="inp"
          type={f.type === 'email' ? 'email' : f.type === 'phone' ? 'tel' : f.type === 'url' ? 'url' : 'text'}
          inputMode={f.type === 'phone' ? 'tel' : undefined}
          autoComplete={f.type === 'email' ? 'email' : f.type === 'phone' ? 'tel' : undefined}
          {...common}
          value={text(value)}
          placeholder={f.placeholder}
          /* A phone's limit counts digits: leave room for +, spaces and dashes. */
          maxLength={f.type === 'phone' ? 24 : (v.maxLength ?? 5000)}
          onChange={(e) => onChange(f.key, e.target.value)}
        />
      );
  }
  return (
    <div className="field">
      <span id={`${id}-label`}>
        <Label field={f} required={props.required} htmlFor={['radio', 'checkboxes', 'rating', 'location', 'repeater', 'file', 'image', 'signature'].includes(f.type) ? undefined : id} />
      </span>
      {control}
      {f.help ? (
        <span className="hint" id={`${id}-help`}>
          {f.help}
        </span>
      ) : null}
      {error ? (
        <span className="err" id={`${id}-err`} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

function SearchSelect({ id, options, value, onChange, placeholder, common }: { id: string; options: { value: string; label: string }[]; value: string; onChange: (v: string) => void; placeholder?: string; common: Record<string, unknown> }) {
  const [q, setQ] = useState('');
  const shown = options.filter((o) => !q || o.label.toLowerCase().includes(q.toLowerCase())).slice(0, 200);
  return (
    <div className="stack tight">
      <input className="inp" type="search" placeholder={placeholder || 'Type to search…'} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the choices" disabled={common.disabled as boolean} />
      <select className="inp" {...common} id={id} size={Math.min(6, Math.max(2, shown.length + 1))} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">—</option>
        {shown.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function LocationControl(props: RendererProps & { field: FieldDef; value: AnswerValue | undefined; readOnly: boolean }) {
  const levels = props.field.location?.levels ?? [];
  const codes = Array.isArray(props.value) ? (props.value as string[]) : [];
  return (
    <div className="grid3">
      {levels.map((l, i) => {
        const items = (props.masters[l.listId] ?? []).filter((it) => (it.active || codes[i] === it.code) && (i === 0 || it.parentCode === codes[i - 1]));
        return (
          <select
            key={l.listId}
            className="inp"
            aria-label={l.label}
            disabled={props.readOnly || (i > 0 && !codes[i - 1])}
            value={codes[i] ?? ''}
            onChange={(e) => {
              const next = [...codes.slice(0, i), e.target.value].filter(Boolean);
              props.onChange(props.field.key, next.length ? next : null);
            }}
          >
            <option value="">{l.label}…</option>
            {items.map((it) => (
              <option key={it.code} value={it.code}>
                {it.label}
              </option>
            ))}
          </select>
        );
      })}
    </div>
  );
}

function RepeaterControl(props: RendererProps & { field: FieldDef; value: AnswerValue | undefined; readOnly: boolean }) {
  const f = props.field;
  const children = f.repeater?.fields ?? [];
  const rows = Array.isArray(props.value) ? (props.value as Record<string, string | number | boolean | null>[]) : [];
  const max = f.repeater?.maxItems ?? 20;
  const set = (next: typeof rows) => props.onChange(f.key, next.length ? next : null);
  const [ask, askDialog] = useConfirm();
  /* An empty entry goes at once; one with answers is confirmed. */
  const remove = (i: number) => {
    const drop = () => set(rows.filter((_, j) => j !== i));
    if (!Object.values(rows[i] ?? {}).some((v) => v !== null && v !== '' && v !== false)) return drop();
    ask({ title: `Remove ${f.label} ${i + 1}`, confirmLabel: 'Remove', danger: true, body: 'The answers in this entry are removed.', run: drop });
  };
  return (
    <div className="stack">
      {rows.map((row, i) => (
        <div key={i} className="repeater-item">
          <div className="row between">
            <strong className="small">
              {f.label} {i + 1}
            </strong>
            {!props.readOnly ? (
              <button type="button" className="btn sm danger" onClick={() => remove(i)}>
                Remove
              </button>
            ) : null}
          </div>
          <div className="grid mt">
            {children.map((c) => (
              <div key={c.id} className={`w-${c.width ?? 'half'}`}>
                <FormRendererChild
                  field={c}
                  value={row[c.key] ?? null}
                  readOnly={props.readOnly}
                  today={props.today}
                  onChange={(val) => set(rows.map((r, j) => (j === i ? { ...r, [c.key]: val as string | number | boolean | null } : r)))}
                />
              </div>
            ))}
          </div>
        </div>
      ))}
      {!props.readOnly && rows.length < max ? (
        <div>
          <button type="button" className="btn sm" onClick={() => set([...rows, {}])}>
            + {f.repeater?.addLabel || `Add ${f.label.toLowerCase()}`}
          </button>
        </div>
      ) : null}
      {askDialog}
    </div>
  );
}

/* A simple field inside a repeating group. */
function FormRendererChild({ field: c, value, onChange, readOnly, today }: { field: FieldDef; value: AnswerValue; onChange: (v: AnswerValue) => void; readOnly: boolean; today: string }) {
  const id = useId();
  const label = (
    <label htmlFor={id} className="label">
      {c.label} {c.required ? <span className="req">*</span> : null}
    </label>
  );
  if (c.type === 'checkbox')
    return (
      <label className="check">
        <input type="checkbox" checked={value === true} disabled={readOnly} onChange={(e) => onChange(e.target.checked)} />
        <span>{c.label}</span>
      </label>
    );
  if (c.type === 'select' || c.type === 'radio')
    return (
      <div className="field">
        {label}
        <select id={id} className="inp" disabled={readOnly} value={text(value)} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">Select…</option>
          {(c.options ?? []).filter((o) => o.active !== false).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
    );
  const type = c.type === 'number' ? 'number' : c.type === 'date' ? 'date' : c.type === 'time' ? 'time' : c.type === 'email' ? 'email' : c.type === 'phone' ? 'tel' : c.type === 'url' ? 'url' : 'text';
  return (
    <div className="field">
      {label}
      {c.type === 'textarea' ? (
        <textarea id={id} className="inp" disabled={readOnly} value={text(value)} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input
          id={id}
          className="inp"
          type={type}
          disabled={readOnly}
          max={c.type === 'date' && c.validation?.notFuture ? today : undefined}
          value={text(value)}
          onChange={(e) => onChange(c.type === 'number' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value)}
        />
      )}
    </div>
  );
}

function FileControl(props: RendererProps & { field: FieldDef; value: AnswerValue | undefined; readOnly: boolean }) {
  const f = props.field;
  const ids = Array.isArray(props.value) ? (props.value as string[]) : [];
  const docs = (props.files?.documents ?? []).filter((d) => ids.includes(d.id));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [over, setOver] = useState(false);
  const [ask, askDialog] = useConfirm();
  const max = f.type === 'signature' ? 1 : (f.validation?.maxFiles ?? (f.multiple ? 10 : 1));
  const kinds = f.type === 'image' ? (f.validation?.fileTypes ?? ['jpg', 'png', 'webp']) : (f.validation?.fileTypes ?? ['pdf', 'jpg', 'png']);
  const add = async (file: File) => {
    if (!props.files) return;
    setBusy(true);
    setProblem('');
    try {
      const doc = await props.files.upload(f.key, file);
      const next = max === 1 ? [doc.id] : [...ids, doc.id].slice(-max);
      props.onChange(f.key, next);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="stack tight">
      {docs.length ? (
        <div className="doc-list">
          {docs.map((d) => (
            <div key={d.id} className="doc">
              <span className="grow">
                {d.original_name} <span className="muted small">({fmtBytes(d.size_bytes)})</span>
              </span>
              <button type="button" className="btn sm" onClick={() => props.files?.open(d.id)}>
                View
              </button>
              {!props.readOnly ? (
                <button
                  type="button"
                  className="btn sm danger"
                  onClick={() =>
                    ask({
                      title: f.type === 'signature' ? 'Remove signature' : 'Remove file',
                      confirmLabel: 'Remove',
                      danger: true,
                      body: f.type === 'signature' ? 'Your signature is removed from this answer. You can sign again afterwards.' : `“${d.original_name}” is removed from this answer. To use it again, you have to upload it again.`,
                      run: () => {
                        const rest = ids.filter((x) => x !== d.id);
                        props.onChange(f.key, rest.length ? rest : null);
                      },
                    })
                  }
                >
                  Remove
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : ids.length ? (
        <span className="small muted">{ids.length} file(s) attached</span>
      ) : null}
      {!props.readOnly && props.files && docs.length < max ? (
        f.type === 'signature' ? (
          <SignaturePad onSave={(blob) => add(new File([blob], 'signature.png', { type: 'image/png' }))} busy={busy} />
        ) : (
          <label
            className={`dropzone ${over ? 'over' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              const file = e.dataTransfer.files?.[0];
              if (file && !busy) void add(file);
            }}
          >
            <span className="dz-ico" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <path d="m17 8-5-5-5 5" />
                <path d="M12 3v12" />
              </svg>
            </span>
            <span>
              {busy ? (
                <strong>Uploading…</strong>
              ) : (
                <>
                  <strong>{docs.length ? 'Add another file' : 'Choose a file'}</strong> or drag it here
                </>
              )}
            </span>
            <span className="small">
              {kinds.map((k) => k.toUpperCase()).join(', ')} · up to {f.validation?.maxSizeMb ?? 5} MB{max > 1 ? ` · up to ${max} files` : ''}
            </span>
            <input
              type="file"
              className="sr-only"
              accept={kinds.map((k) => ACCEPT[k]).join(',')}
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void add(file);
              }}
            />
          </label>
        )
      ) : null}
      {problem ? <span className="err" role="alert">{problem}</span> : null}
      {askDialog}
    </div>
  );
}

/* Signature capture: drawn with mouse, pen or finger; uploaded as a PNG. (Not a legally verified digital signature.) */
function SignaturePad({ onSave, busy }: { onSave: (blob: Blob) => void; busy: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    const c = ref.current!;
    c.width = c.offsetWidth * 2;
    c.height = c.offsetHeight * 2;
    const ctx = c.getContext('2d')!;
    ctx.scale(2, 2);
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#111827';
  }, []);
  const pos = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  return (
    <div className="stack tight">
      <canvas
        ref={ref}
        className="sig-pad"
        aria-label="Signature pad: draw your signature"
        onPointerDown={(e) => {
          drawing.current = true;
          const ctx = ref.current!.getContext('2d')!;
          ctx.beginPath();
          ctx.moveTo(...pos(e));
          ref.current!.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const ctx = ref.current!.getContext('2d')!;
          ctx.lineTo(...pos(e));
          ctx.stroke();
          setDirty(true);
        }}
        onPointerUp={() => (drawing.current = false)}
      />
      <div className="row">
        <button type="button" className="btn sm" onClick={() => { const c = ref.current!; c.getContext('2d')!.clearRect(0, 0, c.width, c.height); setDirty(false); }}>
          Clear
        </button>
        <button type="button" className="btn sm primary" disabled={!dirty || busy} onClick={() => ref.current!.toBlob((b) => b && onSave(b), 'image/png')}>
          {busy ? 'Saving…' : 'Use this signature'}
        </button>
      </div>
    </div>
  );
}

export const isFileField = (f: FieldDef) => FILE_TYPES.includes(f.type);
