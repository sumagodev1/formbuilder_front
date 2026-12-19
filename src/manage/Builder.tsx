import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { ApiError } from '../api';
import { bothDrops, DragGrip, moved, shifted, useDragSort } from '../components/DragSort';
import { Badge, Confirm, ErrorBox, Field, Modal, Notice, Spinner, useAsync, useConfirm, useToast } from '../components/ui';
import {
  CHOICE_TYPES,
  CONDITION_OPS,
  DECORATIVE_TYPES,
  FIELD_TYPES,
  PATTERN_TYPES,
  REPEATER_CHILD_TYPES,
  UPLOAD_KINDS,
  applicability,
  calcRefs,
  checkAnswers,
  conditionRefs,
  emptyPages,
  invalidPatterns,
  patternProblem,
  type AnswerValue,
  type Answers,
  type CalcExpr,
  type Comparison,
  type Condition,
  type FieldDef,
  type FieldType,
  type FormSchema,
  type MasterData,
  type Operand,
  type PageDef,
} from '../engine';
import { FormRenderer } from '../forms/FormRenderer';
import { REVIEW_MARK, stepAnswered, stepProblems, stepState, Stepper, wizardSteps } from '../forms/wizard';
import type { FormDetail } from './Forms';
import { sapi } from './common';
import { useStaff } from './session';
import { DescriptionField } from '../components/DescriptionField';

/*
 * The form builder: pages → sections → fields, edited as one schema and saved as the form's draft version (optimistic:
 * a save based on an older revision is refused). Everything is declarative — conditions, calculations and checks are data
 * chosen from lists, never code. The server checks the schema again and refuses to publish while it has issues.
 */
export const TYPE_LABEL: Record<FieldType, string> = {
  text: 'Short text',
  textarea: 'Paragraph',
  number: 'Number',
  email: 'Email',
  phone: 'Phone',
  date: 'Date',
  time: 'Time',
  datetime: 'Date & time',
  select: 'Dropdown',
  radio: 'Radio buttons',
  checkbox: 'Single checkbox',
  checkboxes: 'Checkbox group',
  multiselect: 'Multi-select',
  url: 'Web address',
  rating: 'Rating',
  file: 'File upload',
  image: 'Image upload',
  signature: 'Signature',
  location: 'Location (cascading)',
  repeater: 'Repeating group',
  calculated: 'Calculated',
  generated_id: 'Generated ID',
  heading: 'Heading',
  paragraph: 'Instructions text',
  divider: 'Divider',
};
const OP_LABEL: Record<string, string> = {
  eq: 'is',
  neq: 'is not',
  in: 'is one of',
  notIn: 'is none of',
  gt: '>',
  gte: '≥',
  lt: '<',
  lte: '≤',
  empty: 'is empty',
  notEmpty: 'is answered',
  contains: 'includes',
  notContains: 'does not include',
};

const rid = (prefix: string) => `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
const keyFrom = (label: string, taken: Set<string>) => {
  let base = label.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'field';
  if (!/^[a-z]/.test(base)) base = `f_${base}`;
  let k = base;
  for (let i = 2; taken.has(k); i++) k = `${base}_${i}`;
  return k;
};
const allFields = (s: FormSchema) => s.pages.flatMap((p) => p.sections.flatMap((sec) => sec.fields));
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

type SectionDef = PageDef['sections'][number];

/*
 * Copies of sections with new element ids and new, unused answer keys. Rules between the copied fields (conditions,
 * calculations, comparisons, dependent choices) point at the copies; rules on fields outside them stay as they are.
 */
export function copySections(sections: SectionDef[], taken: Set<string>, extra: unknown[] = []): SectionDef[] {
  const copies = sections.map((sec) => ({ ...clone(sec), id: rid('section'), title: sec.title ? `${sec.title} (copy)` : undefined }));
  const renamed = new Map<string, string>();
  for (const f of copies.flatMap((c) => c.fields)) {
    f.id = rid('f');
    const key = keyFrom(`${f.key}_copy`, taken);
    renamed.set(f.key, key);
    f.key = key;
    taken.add(key);
  }
  const remap = (node: unknown): void => {
    if (Array.isArray(node)) node.forEach(remap);
    else if (node && typeof node === 'object') {
      const o = node as Record<string, unknown>;
      for (const [k, v] of Object.entries(o)) {
        if ((k === 'field' || k === 'parentField') && typeof v === 'string' && renamed.has(v)) o[k] = renamed.get(v);
        else remap(v);
      }
    }
  };
  extra.forEach(remap);
  for (const c of copies) {
    remap(c.visibleWhen);
    for (const f of c.fields) {
      remap(f.visibleWhen);
      remap(f.requiredWhen);
      remap(f.calc);
      remap(f.validation?.compare);
      remap(f.optionsSource);
    }
  }
  return copies;
}

/* Where a field's answer is used by other rules of the schema (shown before deleting it). */
function referencesTo(schema: FormSchema, key: string): string[] {
  const out: string[] = [];
  for (const p of schema.pages) {
    if (conditionRefs(p.visibleWhen).has(key)) out.push(`the condition of page "${p.title}"`);
    for (const s of p.sections) {
      if (conditionRefs(s.visibleWhen).has(key)) out.push(`the condition of section "${s.title || s.id}"`);
      for (const f of s.fields) {
        if (f.key === key) continue;
        if (conditionRefs(f.visibleWhen).has(key) || conditionRefs(f.requiredWhen).has(key)) out.push(`the conditions of "${f.label}"`);
        if (f.calc && calcRefs(f.calc).has(key)) out.push(`the calculation "${f.label}"`);
        if (f.optionsSource?.parentField === key) out.push(`the dependent choices of "${f.label}"`);
        if (f.validation?.compare?.some((c) => c.field === key)) out.push(`the comparison of "${f.label}"`);
      }
    }
  }
  for (const e of schema.eligibility ?? []) if (conditionRefs(e.when).has(key)) out.push(`an eligibility rule`);
  return out;
}

interface MasterList {
  id: string;
  name: string;
  parent_list_id: string | null;
  is_active: boolean;
}

export function Builder({ form, onChanged }: { form: FormDetail; onChanged: () => void }) {
  const s = useStaff();
  const toast = useToast();
  const editable = s.can('forms.edit') && form.state !== 'ARCHIVED';
  const initial = form.draft?.schema ?? form.published?.schema ?? { schemaVersion: 1, pages: [{ id: 'page_1', title: 'Page 1', sections: [{ id: 'section_1', fields: [] }] }] };
  const [schema, setSchema] = useState<FormSchema>(() => clone(initial));
  const [revision, setRevision] = useState(form.draft?.revision ?? 0);
  const [dirty, setDirty] = useState(false);
  const [issues, setIssues] = useState(form.issues);
  const [pageIdx, setPageIdx] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [panel, setPanel] = useState<'field' | 'page' | 'rules' | 'json'>('page');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [preview, setPreview] = useState<{ schema: FormSchema; masters: MasterData } | null>(null);
  const [confirmPublish, setConfirmPublish] = useState(false);
  /* Publishing was refused because of pages without a form field: they are shown until each has one. */
  const [showEmpty, setShowEmpty] = useState(false);
  const [ask, askDialog] = useConfirm();
  const masters = useAsync(async () => (await sapi<MasterList[]>('/manage/masters')).data, []);
  const publishedKeys = useMemo(() => new Set(form.published ? allFields(form.published.schema).map((f) => f.key) : []), [form.published]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const update = (fn: (draft: FormSchema) => void) => {
    setSchema((old) => {
      const next = clone(old);
      fn(next);
      return next;
    });
    setDirty(true);
  };
  const page = schema.pages[Math.min(pageIdx, schema.pages.length - 1)]!;
  const keys = new Set(allFields(schema).map((f) => f.key));
  const locate = (id: string) => {
    for (const [pi, p] of schema.pages.entries())
      for (const [si, sec] of p.sections.entries()) {
        const fi = sec.fields.findIndex((f) => f.id === id);
        if (fi >= 0) return { pi, si, fi };
      }
    return null;
  };
  const selectedField = selected ? (() => { const l = locate(selected); return l ? schema.pages[l.pi]!.sections[l.si]!.fields[l.fi]! : null; })() : null;

  const save = async (): Promise<boolean> => {
    /* An invalid pattern is not saved (the server refuses it too): show the field that has it. */
    const bad = invalidPatterns(schema)[0];
    if (bad) {
      const owner = bad.group ?? bad.field;
      const at = locate(owner.id);
      if (at) {
        setPageIdx(at.pi);
        setSelected(owner.id);
        setPanel('field');
      }
      const name = `“${bad.field.label || bad.field.key}”${bad.group ? ` (in “${bad.group.label || bad.group.key}”)` : ''}`;
      setError(new Error(`Invalid regular expression in ${name}. Please check the syntax. The draft was not saved.`));
      return false;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await sapi<{ revision: number; issues: { path: string; message: string }[] }>(`/manage/forms/${form.id}/draft`, { method: 'PUT', body: { schema, revision } });
      setRevision(r.data.revision);
      setIssues(r.data.issues);
      setDirty(false);
      toast(r.data.issues.length ? `Draft saved — ${r.data.issues.length} issue(s) to fix before publishing` : 'Draft saved');
      return true;
    } catch (e) {
      setError(e);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const addField = (si: number, type: FieldType) => {
    const label = DECORATIVE_TYPES.includes(type) ? TYPE_LABEL[type] : `New ${TYPE_LABEL[type].toLowerCase()}`;
    const f: FieldDef = { id: rid('f'), key: keyFrom(label, keys), type, label };
    if (CHOICE_TYPES.includes(type)) f.options = [{ value: 'option_1', label: 'Option 1' }, { value: 'option_2', label: 'Option 2' }];
    if (type === 'rating') f.rating = { max: 5 };
    if (type === 'repeater') f.repeater = { fields: [{ id: rid('c'), key: 'item', type: 'text', label: 'Item', required: true }], maxItems: 10 };
    if (type === 'calculated') f.calc = { op: 'sum', args: [{ const: 0 }] };
    if (type === 'paragraph') f.content = 'Write the instructions here.';
    if (['text', 'email', 'phone', 'select', 'radio', 'number', 'date'].includes(type)) f.flags = { listable: true };
    update((d) => d.pages[pageIdx]!.sections[si]!.fields.push(f));
    setSelected(f.id);
    setPanel('field');
  };

  const moveField = (from: { s: number; f: number }, to: { s: number; f: number }) =>
    update((d) => {
      const secs = d.pages[pageIdx]!.sections;
      const [x] = secs[from.s]!.fields.splice(from.f, 1);
      const target = secs[to.s]!.fields;
      target.splice(Math.min(to.f, target.length), 0, x!);
    });

  /* Drag and drop: fields within and across the sections of the page, sections within the page, pages in the list. */
  const fieldDrag = useDragSort((from, to, fromSection, toSection) => moveField({ s: fromSection, f: from }, { s: toSection, f: to }), editable);
  const sectionDrag = useDragSort((from, to) => update((d) => { d.pages[pageIdx]!.sections = moved(d.pages[pageIdx]!.sections, from, to); }), editable);
  const pageDrag = useDragSort((from, to) => { update((d) => { d.pages = moved(d.pages, from, to); }); setPageIdx(shifted(Math.min(pageIdx, schema.pages.length - 1), from, to)); }, editable);

  const fieldsForRules = allFields(schema).filter((f) => !DECORATIVE_TYPES.includes(f.type) && f.type !== 'repeater');
  const issueFor = (key: string) => issues.filter((i) => i.path === `fields.${key}` || i.path.startsWith(`fields.${key}.`));
  /* Pages with no form field: the form is not published until each has one (the server refuses it too). Never deleted for the user. */
  const empty = emptyPages(schema);
  const emptyIds = new Set(empty.map((e) => e.page.id));
  const markEmpty = showEmpty || issues.some((i) => /^pages\.\d+\.fields$/.test(i.path));
  const isEmptyPage = (p: PageDef) => markEmpty && emptyIds.has(p.id);
  const openPage = (i: number) => { setPageIdx(i); setPanel('page'); setSelected(null); };
  useEffect(() => {
    if (!empty.length) setShowEmpty(false);
  }, [empty.length]);

  return (
    <div className="stack">
      <div className="card row between">
        <div className="row">
          <Badge tone={form.draft ? 'amber' : 'green'}>{form.draft ? `Draft v${form.draft.version_no}` : form.published ? `Editing a copy of v${form.published.version_no}` : 'New'}</Badge>
          {dirty ? <span className="small muted">Unsaved changes</span> : null}
          {issues.length ? <Badge tone="red">{issues.length} issue{issues.length === 1 ? '' : 's'}</Badge> : <Badge tone="green">No issues</Badge>}
        </div>
        <div className="row">
          {editable ? <button className="btn" disabled={busy || !dirty} onClick={save}>Save draft</button> : null}
          <button className="btn" disabled={busy} onClick={async () => { if (editable && dirty && !(await save())) return; try { const r = await sapi<{ schema: FormSchema; masters: MasterData }>(`/manage/forms/${form.id}/preview`); setPreview(editable ? { schema, masters: r.data.masters } : r.data); } catch (e) { setError(e); } }}>Preview</button>
          {s.can('forms.publish') && form.state !== 'ARCHIVED' ? <button className="btn primary" disabled={busy || (!form.draft && !dirty && revision === 0)} onClick={async () => { if (empty.length) { setShowEmpty(true); openPage(empty[0]!.index); return; } if (dirty && !(await save())) return; setConfirmPublish(true); }}>Publish</button> : null}
        </div>
      </div>
      <ErrorBox error={error} />
      {showEmpty && empty.length ? (
        <Notice tone="error">
          <strong>{empty.length === 1 ? 'The form cannot be published: a page has no form fields.' : `The form cannot be published: ${empty.length} pages have no form fields.`}</strong>
          <ul>
            {empty.map((e) => (
              <li key={e.page.id}>
                <button className="link" onClick={() => openPage(e.index)}>Page {e.index + 1} “{e.page.title || 'Untitled'}”</button> has no form fields.
              </li>
            ))}
          </ul>
          <span className="small">Add at least one field to each of these pages, or delete the pages you do not need, then publish. Headings, paragraphs, dividers and inactive fields do not count as form fields.</span>
        </Notice>
      ) : null}
      {issues.length ? (
        <Notice tone="warn">
          <strong>Fix these before publishing:</strong>
          <ul>
            {issues.slice(0, 15).map((i, n) => (
              <li key={n}>{i.message}</li>
            ))}
          </ul>
        </Notice>
      ) : null}
      {error instanceof ApiError && error.code === 'STALE_REVISION' ? <Notice tone="error">Someone else saved this form. <button className="link" onClick={() => window.location.reload()}>Reload</button> to see their version (your unsaved changes will be lost).</Notice> : null}

      <div className="builder">
        <div className="card stack tight">
          <strong className="small muted">PAGES</strong>
          <div className="page-list stack tight">
            {schema.pages.map((p, i) => (
              <div key={p.id} className={`page-row ${pageDrag.cls(i)}`} {...pageDrag.row(i)} {...(editable && schema.pages.length > 1 ? pageDrag.handle(i) : {})}>
                {editable && schema.pages.length > 1 ? <DragGrip /> : null}
                <button className={`${i === pageIdx && panel !== 'rules' && panel !== 'json' ? 'active' : ''}${isEmptyPage(p) ? ' empty' : ''}`} onClick={() => openPage(i)}>
                  <span>{i + 1}. {p.title || 'Untitled'}</span>
                  <span className="page-marks">
                    {isEmptyPage(p) ? <span className="page-empty" title="This page has no form fields">No fields</span> : null}
                    {p.visibleWhen ? <span title="Shown only when its condition holds">◐</span> : null}
                  </span>
                </button>
              </div>
            ))}
          </div>
          {editable ? <button className="btn sm" onClick={() => { update((d) => d.pages.push({ id: rid('page'), title: `Page ${d.pages.length + 1}`, sections: [{ id: rid('section'), fields: [] }] })); setPageIdx(schema.pages.length); setPanel('page'); }}>+ Page</button> : null}
          <hr style={{ border: 0, borderTop: '1px solid var(--border)', width: '100%' }} />
          <button className={`btn sm ${panel === 'rules' ? 'primary' : ''}`} onClick={() => { setPanel('rules'); setSelected(null); }}>Eligibility rules</button>
          <button className={`btn sm ${panel === 'json' ? 'primary' : ''}`} onClick={() => { setPanel('json'); setSelected(null); }}>Advanced (JSON)</button>
        </div>

        <div className="stack">
          <div className="card stack">
            <div className="row between">
              <h3>{page.title || 'Untitled page'}</h3>
              <button className="btn sm" onClick={() => { setPanel('page'); setSelected(null); }}>Page settings</button>
            </div>
            {isEmptyPage(page) ? <Notice tone="error">This page has no form fields. {editable ? 'Add a field to it, or delete the page in Page settings, before publishing.' : 'A field has to be added to it before the form can be published.'}</Notice> : null}
            {page.sections.map((sec, si) => (
              <div key={sec.id} className={`section-box stack tight ${sectionDrag.cls(si)} ${fieldDrag.cls(sec.fields.length, si) === 'drop-before' ? 'drop-into' : ''}`} {...bothDrops(sectionDrag.row(si), fieldDrag.zone(si, sec.fields.length))}>
                <div className="row between">
                  <strong className="small">{editable && page.sections.length > 1 ? <DragGrip {...sectionDrag.handle(si)} /> : null} {sec.title || `Section ${si + 1}`}{sec.visibleWhen ? ' ◐' : ''}</strong>
                  {editable ? (
                    <div className="row">
                      <SectionEditor section={sec} fields={fieldsForRules} onChange={(x) => update((d) => { d.pages[pageIdx]!.sections[si] = x; })} />
                      <button className="btn sm" onClick={() => update((d) => { d.pages[pageIdx]!.sections.splice(si + 1, 0, copySections([sec], new Set(keys))[0]!); })}>Duplicate</button>
                      {page.sections.length > 1 ? (
                        <button
                          className="btn sm danger"
                          onClick={() => {
                            const drop = () => update((d) => d.pages[pageIdx]!.sections.splice(si, 1));
                            /* An empty section goes at once; one with fields is confirmed. */
                            if (!sec.fields.length) return drop();
                            ask({ title: 'Delete section', confirmLabel: 'Delete', danger: true, body: removedFromDraft(sec.title || `Section ${si + 1}`, sec.fields.length), run: drop });
                          }}
                        >
                          Delete
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
                {sec.fields.length === 0 ? <p className="small muted">No fields yet. {editable ? 'Add one below or drag one here.' : ''}</p> : null}
                {sec.fields.map((f, fi) => (
                  <div
                    key={f.id}
                    className={`field-item ${selected === f.id ? 'selected' : ''} ${f.active === false ? 'inactive' : ''} ${fieldDrag.cls(fi, si)}`}
                    {...fieldDrag.row(fi, si)}
                    {...fieldDrag.handle(fi, si)}
                    onClick={() => { setSelected(f.id); setPanel('field'); }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => { if (e.key === 'Enter') { setSelected(f.id); setPanel('field'); } }}
                    aria-label={`${f.label} (${TYPE_LABEL[f.type]})`}
                  >
                    {editable ? <DragGrip /> : null}
                    <span className="grow">
                      <strong>{f.label || f.key}</strong> {f.required ? <span className="req">*</span> : null}
                      <span className="small muted"> · {TYPE_LABEL[f.type]} · <span className="mono">{f.key}</span></span>
                      {f.visibleWhen ? <Badge tone="blue">conditional</Badge> : null} {f.active === false ? <Badge>inactive</Badge> : null} {f.flags?.sensitive ? <Badge tone="red">sensitive</Badge> : null}
                      {issueFor(f.key).length ? <> <Badge tone="red">{issueFor(f.key).length} issue</Badge></> : null}
                    </span>
                    {editable ? (
                      <span className="row" style={{ gap: 2 }} onClick={(e) => e.stopPropagation()}>
                        <button className="btn icon" aria-label="Move up" disabled={fi === 0 && si === 0} onClick={() => (fi > 0 ? moveField({ s: si, f: fi }, { s: si, f: fi - 1 }) : moveField({ s: si, f: 0 }, { s: si - 1, f: 999 }))}>↑</button>
                        <button className="btn icon" aria-label="Move down" disabled={fi === sec.fields.length - 1 && si === page.sections.length - 1} onClick={() => (fi < sec.fields.length - 1 ? moveField({ s: si, f: fi }, { s: si, f: fi + 1 }) : moveField({ s: si, f: fi }, { s: si + 1, f: 0 }))}>↓</button>
                        <button className="btn icon" aria-label="Duplicate" onClick={() => update((d) => { const copy = clone(f); copy.id = rid('f'); copy.key = keyFrom(`${f.key}_copy`, keys); copy.label = `${f.label} (copy)`; d.pages[pageIdx]!.sections[si]!.fields.splice(fi + 1, 0, copy); })}>⧉</button>
                        <button className="btn icon danger" aria-label="Delete" onClick={() => {
                          const published = publishedKeys.has(f.key);
                          const refs = referencesTo(schema, f.key);
                          ask({
                            title: 'Delete field',
                            confirmLabel: 'Delete',
                            danger: true,
                            body: (
                              <>
                                <p>{published ? `“${f.label}” is in the published version. It will be left out of new versions; answers already given stay. Consider making it inactive instead.` : `“${f.label}” is removed from this draft.`}</p>
                                {refs.length ? <p className="mt">It is used by {refs.join(', ')}: those rules will report an error until you change them.</p> : null}
                              </>
                            ),
                            run: () => {
                              update((d) => d.pages[pageIdx]!.sections[si]!.fields.splice(fi, 1));
                              if (selected === f.id) setSelected(null);
                            },
                          });
                        }}>✕</button>
                      </span>
                    ) : null}
                  </div>
                ))}
                {editable ? <AddField onAdd={(t) => addField(si, t)} /> : null}
              </div>
            ))}
            {editable ? <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => update((d) => d.pages[pageIdx]!.sections.push({ id: rid('section'), fields: [] }))}>+ Section</button> : null}
          </div>
        </div>

        <div className="card inspector">
          {panel === 'field' && selectedField ? (
            <FieldInspector
              key={selectedField.id}
              field={selectedField}
              editable={editable}
              keyLocked={publishedKeys.has(selectedField.key)}
              publishedOptions={new Set((form.published ? allFields(form.published.schema).find((x) => x.key === selectedField.key)?.options ?? [] : []).map((o) => o.value))}
              takenKeys={keys}
              fields={fieldsForRules.filter((x) => x.key !== selectedField.key)}
              masters={masters.data ?? []}
              issues={issueFor(selectedField.key)}
              onChange={(nf) => update((d) => { const l = (() => { for (const [pi, p] of d.pages.entries()) for (const [si, sec] of p.sections.entries()) { const fi = sec.fields.findIndex((x) => x.id === nf.id); if (fi >= 0) return { pi, si, fi }; } return null; })(); if (l) d.pages[l.pi]!.sections[l.si]!.fields[l.fi] = nf; })}
            />
          ) : panel === 'rules' ? (
            <EligibilityEditor schema={schema} fields={fieldsForRules} editable={editable} onChange={(rules) => update((d) => { d.eligibility = rules.length ? rules : undefined; })} />
          ) : panel === 'json' ? (
            <JsonEditor schema={schema} editable={editable} onApply={(x) => { setSchema(x); setDirty(true); setPageIdx(0); }} />
          ) : (
            <PageInspector
              page={page}
              editable={editable}
              canDelete={schema.pages.length > 1}
              canMoveUp={pageIdx > 0}
              canMoveDown={pageIdx < schema.pages.length - 1}
              onDuplicate={() => {
                update((d) => {
                  const copy: PageDef = { ...clone(page), id: rid('page'), title: `${page.title} (copy)` };
                  copy.sections = copySections(page.sections, new Set(keys), [copy.visibleWhen]);
                  d.pages.splice(pageIdx + 1, 0, copy);
                });
                setPageIdx(pageIdx + 1);
              }}
              fields={fieldsForRules}
              onChange={(p) => update((d) => { d.pages[pageIdx] = p; })}
              onMove={(dir) => { update((d) => { const [x] = d.pages.splice(pageIdx, 1); d.pages.splice(pageIdx + dir, 0, x!); }); setPageIdx(pageIdx + dir); }}
              onDelete={() =>
                ask({
                  title: 'Delete page',
                  confirmLabel: 'Delete',
                  danger: true,
                  body: removedFromDraft(page.title || 'Untitled page', page.sections.reduce((n, x) => n + x.fields.length, 0)),
                  run: () => {
                    update((d) => d.pages.splice(pageIdx, 1));
                    setPageIdx(Math.max(0, pageIdx - 1));
                  },
                })
              }
            />
          )}
        </div>
      </div>

      {preview ? <PreviewModal schema={preview.schema} masters={preview.masters} onClose={() => setPreview(null)} /> : null}
      {confirmPublish ? (
        <Confirm title="Publish this version" confirmLabel="Publish" onClose={() => setConfirmPublish(false)} onConfirm={async () => { await sapi(`/manage/forms/${form.id}/publish`, { method: 'POST', body: {} }); toast('Published'); setRevision(0); onChanged(); }}>
          <p>New applicants will get this version. Applications already started stay on their version, and submitted ones are never changed.</p>
        </Confirm>
      ) : null}
      {askDialog}
    </div>
  );
}

/* What deleting a page or section takes with it. */
const removedFromDraft = (name: string, fields: number) =>
  fields ? `“${name}” and its ${fields === 1 ? 'field are' : `${fields} fields are`} removed from this draft.` : `“${name}” is removed from this draft.`;

function AddField({ onAdd }: { onAdd: (t: FieldType) => void }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setOpen(true)}>+ Add field</button>;
  return (
    <div className="stack tight">
      <div className="palette">
        {FIELD_TYPES.map((t) => (
          <button key={t} className="btn sm" onClick={() => { onAdd(t); setOpen(false); }}>{TYPE_LABEL[t]}</button>
        ))}
      </div>
      <button className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setOpen(false)}>Cancel</button>
    </div>
  );
}

/* ----------------------------------------------------------------------------------------- inspectors */

function PageInspector({ page, editable, fields, onChange, onDelete, onMove, onDuplicate, canDelete, canMoveUp, canMoveDown }: { page: PageDef; editable: boolean; fields: FieldDef[]; onChange: (p: PageDef) => void; onDelete: () => void; onMove: (d: -1 | 1) => void; onDuplicate: () => void; canDelete: boolean; canMoveUp: boolean; canMoveDown: boolean }) {
  return (
    <fieldset disabled={!editable} className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
      <h3>Page</h3>
      <Field label="Title" required><input className="inp" value={page.title} onChange={(e) => onChange({ ...page, title: e.target.value })} /></Field>
      <DescriptionField key={page.id} narrow label="Description" max={2000} value={page.description ?? ''} onChange={(x) => onChange({ ...page, description: x || undefined })} />
      <ConditionEditor label="Show this page only when (page skipping)" value={page.visibleWhen} fields={fields} onChange={(c) => onChange({ ...page, visibleWhen: c })} />
      <div className="row">
        <button className="btn sm" disabled={!canMoveUp} onClick={() => onMove(-1)}>Move up</button>
        <button className="btn sm" disabled={!canMoveDown} onClick={() => onMove(1)}>Move down</button>
        <button className="btn sm" onClick={onDuplicate}>Duplicate page</button>
        {canDelete ? <button className="btn sm danger" onClick={onDelete}>Delete page</button> : null}
      </div>
    </fieldset>
  );
}

function SectionEditor({ section, fields, onChange }: { section: PageDef['sections'][number]; fields: FieldDef[]; onChange: (s: PageDef['sections'][number]) => void }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(section);
  return (
    <>
      <button className="btn sm" onClick={() => { setV(section); setOpen(true); }}>Section settings</button>
      {open ? (
        <Modal title="Section" onClose={() => setOpen(false)} actions={<><button className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn primary" onClick={() => { onChange(v); setOpen(false); }}>Apply</button></>}>
          <div className="stack">
            <Field label="Title"><input className="inp" value={v.title ?? ''} onChange={(e) => setV({ ...v, title: e.target.value || undefined })} /></Field>
            <DescriptionField key={v.id} narrow label="Description" max={2000} value={v.description ?? ''} onChange={(x) => setV({ ...v, description: x || undefined })} />
            <ConditionEditor label="Show this section only when" value={v.visibleWhen} fields={fields} onChange={(c) => setV({ ...v, visibleWhen: c })} />
          </div>
        </Modal>
      ) : null}
    </>
  );
}

function num(v: string): number | undefined {
  return v.trim() === '' || Number.isNaN(Number(v)) ? undefined : Number(v);
}

/* A Number field that is really a phone, PIN or ID number (by its label or key): compared as a value, it fails. */
const IDENTIFIER_RE = /phone|mobile|\bcell|contact|whats\s?app|\btel\b|aadh?aar|\bpin\b|pin\s?code|postal|zip|account\s?no|\bid\s?no/i;
export const looksLikeIdentifier = (f: Pick<FieldDef, 'type' | 'label' | 'key'>) => f.type === 'number' && (IDENTIFIER_RE.test(f.label) || IDENTIFIER_RE.test(f.key.replace(/_/g, ' ')));

type Checks = NonNullable<FieldDef['validation']>;

/* A field's checks with a change: settings set to nothing are dropped, and so are checks left empty. */
function withChecks(v: Checks, patch: Partial<Checks>): Checks | undefined {
  const next = { ...v, ...patch };
  for (const k of Object.keys(next) as (keyof typeof next)[]) if (next[k] === undefined || next[k] === '' || next[k] === false) delete next[k];
  return Object.keys(next).length ? next : undefined;
}

export const VALID_PATTERN = '🟢 Valid regular expression.';
export const INVALID_PATTERN = '🔴 Invalid regular expression. Please check the syntax.';

/*
 * The optional pattern of a field, with its message. It is checked as it is typed (the reason shows below it) and on
 * Validate; a draft with an invalid pattern is not saved. Compact: the form used for the fields of a repeating group.
 */
function PatternChecks({ v, setV, hint, compact }: { v: Checks; setV: (patch: Partial<Checks>) => void; hint?: ReactNode; compact?: boolean }) {
  const id = useId();
  /* The pattern that Validate was last pressed for: the result is shown until the pattern changes. */
  const [validated, setValidated] = useState<string | null>(null);
  const problem = v.pattern ? patternProblem(v.pattern) : null;
  const result = validated !== null && validated === v.pattern ? (problem ? INVALID_PATTERN : VALID_PATTERN) : null;
  const note = problem ? `${id}-err` : hint && !compact ? `${id}-hint` : undefined;
  const input = (
    <div className="row" style={{ flexWrap: 'nowrap', gap: compact ? 4 : 8 }}>
      <input
        id={id}
        className={`inp mono${compact ? ' small' : ''}`}
        style={{ flex: 1, minWidth: 0 }}
        aria-label={compact ? 'Pattern (regular expression)' : undefined}
        placeholder={compact ? 'Pattern (regular expression), optional' : undefined}
        aria-invalid={problem ? true : undefined}
        aria-describedby={note}
        value={v.pattern ?? ''}
        onChange={(e) => setV({ pattern: e.target.value || undefined })}
      />
      <button type="button" className={`btn${compact ? ' sm' : ''}`} style={{ flexShrink: 0 }} disabled={!v.pattern} onClick={() => setValidated(v.pattern ?? null)}>
        Validate
      </button>
    </div>
  );
  const below = (
    <>
      {result ? <span className={problem ? 'err' : 'ok-text'} role="status">{result}</span> : null}
      {problem ? <span className="err" id={`${id}-err`} role="alert">{problem}</span> : hint && !compact ? <span className="hint" id={`${id}-hint`}>{hint}</span> : null}
    </>
  );
  const message = v.pattern ? (
    compact ? (
      <input className="inp small" aria-label="Pattern message" placeholder="Message when the answer does not match (optional)" value={v.patternMessage ?? ''} onChange={(e) => setV({ patternMessage: e.target.value || undefined })} />
    ) : (
      <Field label="Pattern message"><input className="inp" value={v.patternMessage ?? ''} onChange={(e) => setV({ patternMessage: e.target.value || undefined })} /></Field>
    )
  ) : null;
  return compact ? (
    <div className="stack tight">
      {input}
      {below}
      {message}
    </div>
  ) : (
    <>
      <div className="field">
        <label htmlFor={id}>Pattern (regular expression)</label>
        {input}
        {below}
      </div>
      {message}
    </>
  );
}

function FieldInspector({ field: f, editable, keyLocked, takenKeys, fields, masters, issues, onChange, publishedOptions }: { field: FieldDef; editable: boolean; keyLocked: boolean; takenKeys: Set<string>; fields: FieldDef[]; masters: MasterList[]; issues: { message: string }[]; onChange: (f: FieldDef) => void; publishedOptions?: Set<string> }) {
  const set = (patch: Partial<FieldDef>) => onChange({ ...f, ...patch });
  const v = f.validation ?? {};
  const setV = (patch: Partial<Checks>) => set({ validation: withChecks(v, patch) });
  const decorative = DECORATIVE_TYPES.includes(f.type);
  const isText = ['text', 'textarea', 'email', 'phone', 'url'].includes(f.type);
  return (
    <fieldset disabled={!editable} className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
      <div className="row between">
        <h3>{TYPE_LABEL[f.type]}</h3>
        <select className="inp" style={{ width: 160 }} aria-label="Field type" value={f.type} onChange={(e) => set({ type: e.target.value as FieldType })} disabled={keyLocked}>
          {FIELD_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
        </select>
      </div>
      {issues.length ? <Notice tone="error"><ul style={{ margin: 0 }}>{issues.map((i, n) => <li key={n}>{i.message}</li>)}</ul></Notice> : null}
      <Field label={decorative ? 'Text' : 'Label'} required>
        <input
          className="inp"
          value={f.label}
          onChange={(e) => {
            /* Until the field is published, a key that was made from the label follows it. */
            const others = new Set([...takenKeys].filter((k) => k !== f.key));
            const follows = !keyLocked && f.key === keyFrom(f.label, others);
            set(follows ? { label: e.target.value, key: keyFrom(e.target.value, others) } : { label: e.target.value });
          }}
        />
      </Field>
      <Field label="Answer key" hint={keyLocked ? 'Published: the key stays, so earlier answers keep their meaning.' : 'Stable identifier of the answer (exports, rules).'}>
        <input className="inp mono" value={f.key} disabled={keyLocked} onChange={(e) => { const k = e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'); if (!takenKeys.has(k) || k === f.key) set({ key: k }); }} />
      </Field>
      {f.type === 'heading' || f.type === 'paragraph' ? (
        <Field label="Content" hint="Simple formatting: **bold**, *italic*, - lists, [link](https://…)"><textarea className="inp" value={f.content ?? ''} onChange={(e) => set({ content: e.target.value || undefined })} /></Field>
      ) : null}
      {!decorative ? (
        <>
          <Field label="Help text"><input className="inp" value={f.help ?? ''} onChange={(e) => set({ help: e.target.value || undefined })} /></Field>
          {!['radio', 'checkbox', 'checkboxes', 'rating', 'file', 'image', 'signature', 'location', 'repeater', 'calculated', 'generated_id'].includes(f.type) ? (
            <Field label="Placeholder"><input className="inp" value={f.placeholder ?? ''} onChange={(e) => set({ placeholder: e.target.value || undefined })} /></Field>
          ) : null}
          <div className="grid2">
            <Field label="Width"><select className="inp" value={f.width ?? 'full'} onChange={(e) => set({ width: e.target.value as FieldDef['width'] })}><option value="full">Full</option><option value="half">Half</option><option value="third">Third</option></select></Field>
            {!['calculated', 'generated_id'].includes(f.type) ? (
              <Field label="Default value"><input className="inp" value={f.defaultValue === undefined || f.defaultValue === null ? '' : String(f.defaultValue)} onChange={(e) => set({ defaultValue: e.target.value === '' ? undefined : f.type === 'number' ? Number(e.target.value) : e.target.value })} /></Field>
            ) : null}
          </div>
          <div className="stack tight">
            {!['calculated', 'generated_id'].includes(f.type) ? <label className="check"><input type="checkbox" checked={!!f.required} onChange={(e) => set({ required: e.target.checked || undefined })} /> Required</label> : null}
            <label className="check"><input type="checkbox" checked={f.active !== false} onChange={(e) => set({ active: e.target.checked ? undefined : false })} /> Active (inactive fields are not asked in new versions; answers stay)</label>
            {!['calculated', 'generated_id'].includes(f.type) ? <label className="check"><input type="checkbox" checked={!!f.readOnly} onChange={(e) => set({ readOnly: e.target.checked || undefined })} /> Read-only (shows the default value)</label> : null}
            <label className="check"><input type="checkbox" checked={!!f.flags?.sensitive} onChange={(e) => set({ flags: { ...f.flags, sensitive: e.target.checked || undefined } })} /> Sensitive (masked for staff without “view sensitive”)</label>
            <label className="check"><input type="checkbox" checked={f.flags?.listable !== false} onChange={(e) => set({ flags: { ...f.flags, listable: e.target.checked ? undefined : false } })} /> Offered for dashboard columns, filters and charts</label>
            <label className="check"><input type="checkbox" checked={f.flags?.searchable !== false} onChange={(e) => set({ flags: { ...f.flags, searchable: e.target.checked ? undefined : false } })} /> Searchable in the application listing</label>
            <label className="check"><input type="checkbox" checked={f.flags?.exportable !== false} onChange={(e) => set({ flags: { ...f.flags, exportable: e.target.checked ? undefined : false } })} /> Exportable (roles may still exclude it)</label>
            {f.type === 'select' ? <label className="check"><input type="checkbox" checked={!!f.searchable} onChange={(e) => set({ searchable: e.target.checked || undefined })} /> Searchable dropdown</label> : null}
            {f.type === 'file' ? <label className="check"><input type="checkbox" checked={!!f.multiple} onChange={(e) => set({ multiple: e.target.checked || undefined })} /> Several files</label> : null}
          </div>
        </>
      ) : null}

      {CHOICE_TYPES.includes(f.type) ? <OptionsEditor field={f} fields={fields} masters={masters} onChange={onChange} publishedValues={publishedOptions} /> : null}
      {f.type === 'rating' ? <Field label="Highest rating"><input className="inp" type="number" min={2} max={10} value={f.rating?.max ?? 5} onChange={(e) => set({ rating: { max: Number(e.target.value) || 5 } })} /></Field> : null}
      {f.type === 'location' ? <LocationEditor field={f} masters={masters} onChange={onChange} /> : null}
      {f.type === 'repeater' ? <RepeaterEditor field={f} onChange={onChange} /> : null}
      {f.type === 'calculated' ? <CalcEditor value={f.calc} fields={fields} onChange={(calc) => set({ calc })} /> : null}

      {!decorative && !['calculated', 'generated_id', 'repeater', 'location', 'signature'].includes(f.type) ? (
        <details open>
          <summary className="label">Checks</summary>
          <div className="stack mt">
            {f.type === 'phone' ? (
              <div className="grid2">
                <Field label="Fewest digits" hint="Set both to 10 for a 10-digit mobile number"><input className="inp" type="number" min={7} max={15} value={v.minLength ?? ''} onChange={(e) => setV({ minLength: num(e.target.value) })} /></Field>
                <Field label="Most digits" hint="Any phone number: 7 to 15 digits"><input className="inp" type="number" min={7} max={15} value={v.maxLength ?? ''} onChange={(e) => setV({ maxLength: num(e.target.value) })} /></Field>
              </div>
            ) : isText ? (
              <div className="grid2">
                <Field label="Min length (characters)"><input className="inp" type="number" min={0} value={v.minLength ?? ''} onChange={(e) => setV({ minLength: num(e.target.value) })} /></Field>
                <Field label="Max length (characters)"><input className="inp" type="number" min={1} value={v.maxLength ?? ''} onChange={(e) => setV({ maxLength: num(e.target.value) })} /></Field>
              </div>
            ) : null}
            {isText ? <PatternChecks v={v} setV={setV} hint="Whole answer must match. Bounded patterns only, e.g. [A-Z]{5}[0-9]{4}[A-Z]" /> : null}
            {f.type === 'number' ? (
              <>
                {looksLikeIdentifier(f) ? (
                  <Notice tone="warn">
                    “{f.label}” looks like a phone, PIN or ID number. A Number field checks the <em>value</em> (Largest value 10 means the answer must be 10 or less), drops leading zeros and shows up/down arrows. Use the <strong>Phone</strong> type for phone numbers (it checks the number of digits), or <strong>Short text</strong> with a pattern such as <code>[0-9]{'{6}'}</code> for codes.
                  </Notice>
                ) : null}
                <div className="grid3">
                  <Field label="Smallest value" hint="A value, not a number of digits"><input className="inp" type="number" value={v.min ?? ''} onChange={(e) => setV({ min: num(e.target.value) })} /></Field>
                  <Field label="Largest value" hint="A value, not a number of digits"><input className="inp" type="number" value={v.max ?? ''} onChange={(e) => setV({ max: num(e.target.value) })} /></Field>
                  <Field label="Decimals"><input className="inp" type="number" min={0} max={6} value={v.decimals ?? ''} onChange={(e) => setV({ decimals: num(e.target.value) })} /></Field>
                </div>
                <PatternChecks v={v} setV={setV} hint="The number as saved must match (12.5, not 12.50). Bounded patterns only, e.g. [1-9][0-9]{5}" />
              </>
            ) : null}
            {f.type === 'date' || f.type === 'datetime' ? (
              <>
                <div className="grid2">
                  <Field label="Earliest date"><input className="inp" type="date" value={v.minDate ?? ''} onChange={(e) => setV({ minDate: e.target.value || undefined })} /></Field>
                  <Field label="Latest date"><input className="inp" type="date" value={v.maxDate ?? ''} onChange={(e) => setV({ maxDate: e.target.value || undefined })} /></Field>
                </div>
                {f.type === 'date' ? (
                  <>
                    <div className="grid2">
                      <Field label="Minimum age (years)" hint="Age eligibility"><input className="inp" type="number" value={v.minAge ?? ''} onChange={(e) => setV({ minAge: num(e.target.value) })} /></Field>
                      <Field label="Maximum age (years)"><input className="inp" type="number" value={v.maxAge ?? ''} onChange={(e) => setV({ maxAge: num(e.target.value) })} /></Field>
                    </div>
                    <div className="row">
                      <label className="check"><input type="checkbox" checked={!!v.notFuture} onChange={(e) => setV({ notFuture: e.target.checked || undefined })} /> Not in the future</label>
                      <label className="check"><input type="checkbox" checked={!!v.notPast} onChange={(e) => setV({ notPast: e.target.checked || undefined })} /> Not in the past</label>
                    </div>
                  </>
                ) : null}
              </>
            ) : null}
            {['checkboxes', 'multiselect'].includes(f.type) ? (
              <div className="grid2">
                <Field label="Choose at least"><input className="inp" type="number" value={v.minSelected ?? ''} onChange={(e) => setV({ minSelected: num(e.target.value) })} /></Field>
                <Field label="Choose at most"><input className="inp" type="number" value={v.maxSelected ?? ''} onChange={(e) => setV({ maxSelected: num(e.target.value) })} /></Field>
              </div>
            ) : null}
            {['file', 'image'].includes(f.type) ? (
              <>
                <div className="grid2">
                  <Field label="Max size (MB)"><input className="inp" type="number" min={0.1} max={25} step={0.1} value={v.maxSizeMb ?? ''} onChange={(e) => setV({ maxSizeMb: num(e.target.value) })} /></Field>
                  <Field label="Max files"><input className="inp" type="number" min={1} max={10} value={v.maxFiles ?? ''} onChange={(e) => setV({ maxFiles: num(e.target.value) })} /></Field>
                </div>
                <div className="chips">
                  {(f.type === 'image' ? (['jpg', 'png', 'webp'] as const) : UPLOAD_KINDS).map((k) => {
                    const list = v.fileTypes ?? (f.type === 'image' ? ['jpg', 'png', 'webp'] : ['pdf', 'jpg', 'png']);
                    return (
                      <label key={k} className="check small"><input type="checkbox" checked={list.includes(k)} onChange={(e) => setV({ fileTypes: e.target.checked ? [...list, k] : list.filter((x) => x !== k) })} /> {k.toUpperCase()}</label>
                    );
                  })}
                </div>
              </>
            ) : null}
            {['text', 'email', 'phone', 'number', 'url'].includes(f.type) ? (
              <Field label="Unique answer" hint="No two submitted applications may share it">
                <select className="inp" value={v.unique ?? ''} onChange={(e) => setV({ unique: (e.target.value || undefined) as 'form' | 'project' | undefined })}>
                  <option value="">Not required</option>
                  <option value="form">Unique within this form</option>
                  <option value="project">Unique within the project</option>
                </select>
              </Field>
            ) : null}
            <CompareEditor value={v.compare ?? []} fields={fields} onChange={(compare) => setV({ compare: compare.length ? compare : undefined })} />
            <Field label="Custom error message" hint="Replaces the generated messages of this field"><input className="inp" value={v.message ?? ''} onChange={(e) => setV({ message: e.target.value || undefined })} /></Field>
          </div>
        </details>
      ) : null}
      {!decorative ? (
        <>
          <ConditionEditor label="Show only when" value={f.visibleWhen} fields={fields} onChange={(c) => set({ visibleWhen: c })} />
          {!['calculated', 'generated_id'].includes(f.type) ? <ConditionEditor label="Required only when" value={f.requiredWhen} fields={fields} onChange={(c) => set({ requiredWhen: c })} /> : null}
        </>
      ) : null}
    </fieldset>
  );
}

function OptionsEditor({ field: f, fields, masters, onChange, publishedValues }: { field: FieldDef; fields: FieldDef[]; masters: MasterList[]; onChange: (f: FieldDef) => void; publishedValues?: Set<string> }) {
  const fromMaster = !!f.optionsSource;
  const opts = f.options ?? [];
  const setOpts = (o: NonNullable<FieldDef['options']>) => onChange({ ...f, options: o });
  const optionDrag = useDragSort((from, to) => setOpts(moved(opts, from, to)));
  const [bulk, setBulk] = useState('');
  const [ask, askDialog] = useConfirm();
  return (
    <div className="stack tight">
      <span className="label">Choices</span>
      <div className="row">
        <label className="check small"><input type="radio" checked={!fromMaster} onChange={() => onChange({ ...f, optionsSource: undefined, options: opts.length ? opts : [{ value: 'option_1', label: 'Option 1' }] })} /> Own list</label>
        <label className="check small"><input type="radio" checked={fromMaster} onChange={() => onChange({ ...f, options: undefined, optionsSource: { type: 'master', listId: masters[0]?.id ?? '' } })} /> Master data</label>
      </div>
      {fromMaster ? (
        <>
          <Field label="Master list">
            <select className="inp" value={f.optionsSource!.listId} onChange={(e) => onChange({ ...f, optionsSource: { ...f.optionsSource!, listId: e.target.value } })}>
              <option value="">Choose…</option>
              {masters.map((m) => <option key={m.id} value={m.id}>{m.name}{m.is_active ? '' : ' (inactive)'}</option>)}
            </select>
          </Field>
          <Field label="Depends on (parent field)" hint="Only items whose parent is the answer of this field are offered">
            <select className="inp" value={f.optionsSource!.parentField ?? ''} onChange={(e) => onChange({ ...f, optionsSource: { ...f.optionsSource!, parentField: e.target.value || undefined } })}>
              <option value="">None</option>
              {fields.filter((x) => ['select', 'radio'].includes(x.type)).map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
            </select>
          </Field>
        </>
      ) : (
        <>
          {opts.map((o, i) => (
            <div key={i} className={`row ${optionDrag.cls(i)}`} style={{ flexWrap: 'nowrap', gap: 4 }} {...optionDrag.row(i)}>
              <DragGrip {...optionDrag.handle(i)} />
              <input className="inp" aria-label="Label" value={o.label} onChange={(e) => setOpts(opts.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
              <input className="inp mono" aria-label="Stored value" style={{ width: 110 }} value={o.value} onChange={(e) => setOpts(opts.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
              <label className="check small" title="Active"><input type="checkbox" checked={o.active !== false} onChange={(e) => setOpts(opts.map((x, j) => (j === i ? { ...x, active: e.target.checked ? undefined : false } : x)))} /></label>
              <button className="btn icon" aria-label="Up" disabled={i === 0} onClick={() => setOpts(moved(opts, i, i - 1))}>↑</button>
              <button className="btn icon" aria-label="Down" disabled={i === opts.length - 1} onClick={() => setOpts(moved(opts, i, i + 1))}>↓</button>
              <button
                className="btn icon danger"
                aria-label="Remove"
                onClick={() => {
                  const drop = () => setOpts(opts.filter((_, j) => j !== i));
                  /* Only an option the published version offers is confirmed: answers may use it. */
                  if (!publishedValues?.has(o.value)) return drop();
                  ask({
                    title: 'Delete option',
                    confirmLabel: 'Delete anyway',
                    cancelLabel: 'Keep it',
                    danger: true,
                    body: `“${o.label}” is offered in the published version and answers may use it. Earlier answers keep their label, but new applicants will not see it. To take it out of the form without deleting it, untick its Active box instead.`,
                    run: drop,
                  });
                }}
              >
                ✕
              </button>
            </div>
          ))}
          <div className="row">
            <button className="btn sm" onClick={() => setOpts([...opts, { value: `option_${opts.length + 1}`, label: `Option ${opts.length + 1}` }])}>+ Option</button>
          </div>
          <details>
            <summary className="small">Paste many (one per line: label or value|label)</summary>
            <textarea className="inp mt" value={bulk} onChange={(e) => setBulk(e.target.value)} />
            <button className="btn sm mt" onClick={() => { const added = bulk.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const [a, b] = l.includes('|') ? l.split('|') : [l.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 60), l]; return { value: a!.trim(), label: (b ?? a)!.trim() }; }); setOpts([...opts, ...added]); setBulk(''); }}>Add</button>
          </details>
          <p className="hint">Switch an option off instead of deleting it when answers use it: earlier answers keep their label.</p>
        </>
      )}
      {askDialog}
    </div>
  );
}

function LocationEditor({ field: f, masters, onChange }: { field: FieldDef; masters: MasterList[]; onChange: (f: FieldDef) => void }) {
  const levels = f.location?.levels ?? [];
  const set = (l: typeof levels) => onChange({ ...f, location: { levels: l } });
  return (
    <div className="stack tight">
      <span className="label">Levels (each list must be the child list of the one above)</span>
      {levels.map((l, i) => (
        <div key={i} className="row" style={{ flexWrap: 'nowrap', gap: 4 }}>
          <input className="inp" aria-label="Level label" value={l.label} onChange={(e) => set(levels.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
          <select className="inp" aria-label="Master list" value={l.listId} onChange={(e) => set(levels.map((x, j) => (j === i ? { ...x, listId: e.target.value } : x)))}>
            <option value="">List…</option>
            {masters.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          <button className="btn icon danger" onClick={() => set(levels.filter((_, j) => j !== i))} aria-label="Remove level">✕</button>
        </div>
      ))}
      <button className="btn sm" style={{ alignSelf: 'flex-start' }} disabled={levels.length >= 5} onClick={() => set([...levels, { label: `Level ${levels.length + 1}`, listId: masters.find((m) => m.parent_list_id === levels[levels.length - 1]?.listId)?.id ?? masters[0]?.id ?? '' }])}>+ Level</button>
    </div>
  );
}

function RepeaterEditor({ field: f, onChange }: { field: FieldDef; onChange: (f: FieldDef) => void }) {
  const r = f.repeater ?? { fields: [] };
  const set = (patch: Partial<typeof r>) => onChange({ ...f, repeater: { ...r, ...patch } });
  const childDrag = useDragSort((from, to) => set({ fields: moved(r.fields, from, to) }));
  return (
    <div className="stack tight">
      <span className="label">Fields of each entry</span>
      {r.fields.map((c, i) => (
        <div key={c.id} className={`section-box stack tight ${childDrag.cls(i)}`} {...childDrag.row(i)}>
          <div className="row" style={{ flexWrap: 'nowrap', gap: 4 }}>
            {r.fields.length > 1 ? <DragGrip {...childDrag.handle(i)} /> : null}
            <input className="inp" aria-label="Label" value={c.label} onChange={(e) => set({ fields: r.fields.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
            <select className="inp" aria-label="Type" style={{ width: 130 }} value={c.type} onChange={(e) => set({ fields: r.fields.map((x, j) => (j === i ? { ...x, type: e.target.value as FieldType, options: ['select', 'radio'].includes(e.target.value) ? (x.options ?? [{ value: 'a', label: 'A' }]) : undefined } : x)) })}>
              {REPEATER_CHILD_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
            </select>
            <button className="btn icon danger" aria-label="Remove" onClick={() => set({ fields: r.fields.filter((_, j) => j !== i) })}>✕</button>
          </div>
          <div className="row">
            <input className="inp mono" aria-label="Key" style={{ width: 140 }} value={c.key} onChange={(e) => set({ fields: r.fields.map((x, j) => (j === i ? { ...x, key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') } : x)) })} />
            <label className="check small"><input type="checkbox" checked={!!c.required} onChange={(e) => set({ fields: r.fields.map((x, j) => (j === i ? { ...x, required: e.target.checked || undefined } : x)) })} /> Required</label>
          </div>
          {['select', 'radio'].includes(c.type) ? (
            <input className="inp small" aria-label="Options" placeholder="Options, comma-separated" value={(c.options ?? []).map((o) => o.label).join(', ')} onChange={(e) => set({ fields: r.fields.map((x, j) => (j === i ? { ...x, options: e.target.value.split(',').map((t) => t.trim()).filter(Boolean).map((t) => ({ value: t.toLowerCase().replace(/[^a-z0-9]+/g, '_'), label: t })) } : x)) })} />
          ) : null}
          {PATTERN_TYPES.includes(c.type) ? (
            <PatternChecks compact v={c.validation ?? {}} setV={(patch) => set({ fields: r.fields.map((x, j) => (j === i ? { ...x, validation: withChecks(x.validation ?? {}, patch) } : x)) })} />
          ) : null}
        </div>
      ))}
      <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => set({ fields: [...r.fields, { id: rid('c'), key: `item_${r.fields.length + 1}`, type: 'text', label: 'New field' }] })}>+ Field</button>
      <div className="grid2">
        <Field label="Min entries"><input className="inp" type="number" value={r.minItems ?? ''} onChange={(e) => set({ minItems: num(e.target.value) })} /></Field>
        <Field label="Max entries"><input className="inp" type="number" value={r.maxItems ?? ''} onChange={(e) => set({ maxItems: num(e.target.value) })} /></Field>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------------------- conditions & rules */

function ComparisonRow({ c, fields, onChange, onRemove }: { c: Comparison; fields: FieldDef[]; onChange: (c: Comparison) => void; onRemove: () => void }) {
  const target = fields.find((x) => x.key === c.field);
  const choices = target?.options ?? [];
  const needsValue = !['empty', 'notEmpty'].includes(c.op);
  const multi = ['in', 'notIn'].includes(c.op);
  return (
    <div className="rule-row">
      <select className="inp" aria-label="Field" value={c.field} onChange={(e) => onChange({ ...c, field: e.target.value })}>
        <option value="">Field…</option>
        {fields.map((x) => <option key={x.key} value={x.key}>{x.label || x.key}</option>)}
      </select>
      <select className="inp" aria-label="Comparison" value={c.op} onChange={(e) => onChange({ ...c, op: e.target.value as Comparison['op'], value: ['empty', 'notEmpty'].includes(e.target.value) ? undefined : c.value })}>
        {CONDITION_OPS.map((o) => <option key={o} value={o}>{OP_LABEL[o]}</option>)}
      </select>
      {needsValue ? (
        choices.length && !multi ? (
          <select className="inp" aria-label="Value" value={String(c.value ?? '')} onChange={(e) => onChange({ ...c, value: e.target.value })}>
            <option value="">Value…</option>
            {choices.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        ) : (
          <input
            className="inp"
            aria-label="Value"
            placeholder={multi ? 'a, b, c' : target?.type === 'checkbox' ? 'true / false' : 'Value'}
            value={Array.isArray(c.value) ? c.value.join(', ') : String(c.value ?? '')}
            onChange={(e) => {
              const raw = e.target.value;
              const parse = (t: string) => (target?.type === 'number' || target?.type === 'calculated' || target?.type === 'rating') && t.trim() !== '' && !Number.isNaN(Number(t)) ? Number(t) : target?.type === 'checkbox' ? t.trim() === 'true' : t;
              onChange({ ...c, value: multi ? raw.split(',').map((t) => t.trim()).filter(Boolean).map((t) => parse(t) as string) : (parse(raw) as string) });
            }}
          />
        )
      ) : <span />}
      <button className="btn icon danger" aria-label="Remove rule" onClick={onRemove}>✕</button>
    </div>
  );
}

/* One level of rules joined by all/any; anything deeper is edited as JSON (Advanced). */
function ConditionEditor({ label, value, fields, onChange }: { label: string; value: Condition | undefined; fields: FieldDef[]; onChange: (c: Condition | undefined) => void }) {
  const flat = !value ? { join: 'all' as const, list: [] as Comparison[] } : 'field' in value ? { join: 'all' as const, list: [value] } : 'all' in value && value.all.every((x) => 'field' in x) ? { join: 'all' as const, list: value.all as Comparison[] } : 'any' in value && value.any.every((x) => 'field' in x) ? { join: 'any' as const, list: value.any as Comparison[] } : null;
  const emit = (join: 'all' | 'any', list: Comparison[]) => onChange(list.length === 0 ? undefined : list.length === 1 ? list[0] : join === 'all' ? { all: list } : { any: list });
  return (
    <div className="stack tight">
      <span className="label">{label}</span>
      {!flat ? (
        <Notice tone="info">This condition is nested; edit it in Advanced (JSON). <button className="link" onClick={() => onChange(undefined)}>Remove it</button></Notice>
      ) : (
        <>
          {flat.list.length > 1 ? (
            <select className="inp" style={{ width: 200 }} aria-label="Join" value={flat.join} onChange={(e) => emit(e.target.value as 'all' | 'any', flat.list)}>
              <option value="all">All of these are true</option>
              <option value="any">Any of these is true</option>
            </select>
          ) : null}
          {flat.list.map((c, i) => (
            <ComparisonRow key={i} c={c} fields={fields} onChange={(n) => emit(flat.join, flat.list.map((x, j) => (j === i ? n : x)))} onRemove={() => emit(flat.join, flat.list.filter((_, j) => j !== i))} />
          ))}
          <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => emit(flat.join, [...flat.list, { field: fields[0]?.key ?? '', op: 'eq', value: '' }])}>{flat.list.length ? '+ Rule' : '+ Add condition'}</button>
        </>
      )}
    </div>
  );
}

function CompareEditor({ value, fields, onChange }: { value: NonNullable<NonNullable<FieldDef['validation']>['compare']>; fields: FieldDef[]; onChange: (v: NonNullable<NonNullable<FieldDef['validation']>['compare']>) => void }) {
  return (
    <div className="stack tight">
      <span className="label">Compare with another field</span>
      {value.map((c, i) => (
        <div key={i} className="row" style={{ flexWrap: 'nowrap', gap: 4 }}>
          <select className="inp" style={{ width: 90 }} value={c.op} aria-label="Comparison" onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, op: e.target.value as typeof c.op } : x)))}>
            {(['gt', 'gte', 'lt', 'lte', 'eq', 'neq'] as const).map((o) => <option key={o} value={o}>{OP_LABEL[o]}</option>)}
          </select>
          <select className="inp" value={c.field} aria-label="Other field" onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, field: e.target.value } : x)))}>
            {fields.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
          </select>
          <button className="btn icon danger" aria-label="Remove" onClick={() => onChange(value.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => onChange([...value, { op: 'gt', field: fields[0]?.key ?? '' }])}>+ Comparison</button>
    </div>
  );
}

function CalcEditor({ value, fields, onChange }: { value: CalcExpr | undefined; fields: FieldDef[]; onChange: (c: CalcExpr) => void }) {
  const e = value ?? { op: 'sum', args: [] };
  const numeric = fields.filter((f) => ['number', 'calculated', 'rating'].includes(f.type));
  const dates = fields.filter((f) => f.type === 'date');
  const opnd = (o: Operand | undefined) => (o && 'field' in o && !('op' in o) ? `f:${o.field}` : o && 'const' in o ? `c:${o.const}` : '');
  const toOperand = (s: string): Operand => (s.startsWith('f:') ? { field: s.slice(2) } : { const: Number(s.slice(2)) || 0 });
  return (
    <div className="stack tight">
      <span className="label">Calculation</span>
      <select className="inp" value={e.op} aria-label="Operation" onChange={(ev) => {
        const op = ev.target.value;
        if (op === 'age') onChange({ op: 'age', field: dates[0]?.key ?? '' });
        else if (op === 'count') onChange({ op: 'count', field: fields[0]?.key ?? '' });
        else if (op === 'dateDiff') onChange({ op: 'dateDiff', from: { field: dates[0]?.key ?? '' }, to: { field: dates[1]?.key ?? dates[0]?.key ?? '' }, unit: 'days' });
        else if (op === 'concat') onChange({ op: 'concat', args: [], separator: ' ' });
        else onChange({ op: op as 'sum', args: 'args' in e ? (e.args as Operand[]) : [] });
      }}>
        {['sum', 'subtract', 'multiply', 'divide', 'min', 'max', 'avg', 'age', 'dateDiff', 'count', 'concat'].map((o) => <option key={o} value={o}>{o === 'age' ? 'Age from a date' : o === 'dateDiff' ? 'Days/years between dates' : o === 'count' ? 'Count of entries' : o}</option>)}
      </select>
      {e.op === 'age' || e.op === 'count' ? (
        <select className="inp" aria-label="Field" value={e.field} onChange={(ev) => onChange({ ...e, field: ev.target.value })}>
          {(e.op === 'age' ? dates : fields).map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
        </select>
      ) : e.op === 'dateDiff' ? (
        <div className="grid3">
          <select className="inp" aria-label="From" value={opnd(e.from).slice(2)} onChange={(ev) => onChange({ ...e, from: { field: ev.target.value } })}>{dates.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</select>
          <select className="inp" aria-label="To" value={opnd(e.to).slice(2)} onChange={(ev) => onChange({ ...e, to: { field: ev.target.value } })}>{dates.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</select>
          <select className="inp" aria-label="Unit" value={e.unit} onChange={(ev) => onChange({ ...e, unit: ev.target.value as 'days' | 'years' })}><option value="days">days</option><option value="years">years</option></select>
        </div>
      ) : (
        <>
          {('args' in e ? (e.args as Operand[]) : []).map((a, i) => (
            <div key={i} className="row" style={{ flexWrap: 'nowrap', gap: 4 }}>
              <select className="inp" aria-label="Operand" value={opnd(a).startsWith('f:') ? opnd(a) : 'c:'} onChange={(ev) => onChange({ ...e, args: (e as { args: Operand[] }).args.map((x, j) => (j === i ? (ev.target.value === 'c:' ? { const: 0 } : toOperand(ev.target.value)) : x)) } as CalcExpr)}>
                <option value="c:">A number</option>
                {(e.op === 'concat' ? fields : numeric).map((f) => <option key={f.key} value={`f:${f.key}`}>{f.label}</option>)}
              </select>
              {'const' in a ? <input className="inp" style={{ width: 90 }} aria-label="Number" value={String(a.const)} onChange={(ev) => onChange({ ...e, args: (e as { args: Operand[] }).args.map((x, j) => (j === i ? { const: e.op === 'concat' ? ev.target.value : Number(ev.target.value) || 0 } : x)) } as CalcExpr)} /> : null}
              <button className="btn icon danger" aria-label="Remove" onClick={() => onChange({ ...e, args: (e as { args: Operand[] }).args.filter((_, j) => j !== i) } as CalcExpr)}>✕</button>
            </div>
          ))}
          <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => onChange({ ...e, args: [...((e as { args: Operand[] }).args ?? []), numeric[0] ? { field: numeric[0].key } : { const: 0 }] } as CalcExpr)}>+ Value</button>
        </>
      )}
    </div>
  );
}

function EligibilityEditor({ schema, fields, editable, onChange }: { schema: FormSchema; fields: FieldDef[]; editable: boolean; onChange: (r: NonNullable<FormSchema['eligibility']>) => void }) {
  const rules = schema.eligibility ?? [];
  return (
    <fieldset disabled={!editable} className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
      <h3>Eligibility rules</h3>
      <p className="small muted">A candidate for whom a rule holds cannot submit; they see its message. Example: Age is less than 18.</p>
      {rules.map((r, i) => (
        <div key={r.id} className="section-box stack tight">
          <ConditionEditor label="Not eligible when" value={r.when} fields={fields} onChange={(c) => onChange(c ? rules.map((x, j) => (j === i ? { ...x, when: c } : x)) : rules.filter((_, j) => j !== i))} />
          <Field label="Message"><input className="inp" value={r.message} onChange={(e) => onChange(rules.map((x, j) => (j === i ? { ...x, message: e.target.value } : x)))} /></Field>
          <button className="btn sm danger" style={{ alignSelf: 'flex-start' }} onClick={() => onChange(rules.filter((_, j) => j !== i))}>Remove rule</button>
        </div>
      ))}
      <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => onChange([...rules, { id: rid('el'), when: { field: fields[0]?.key ?? '', op: 'lt', value: 18 }, message: 'You are not eligible for this programme.' }])}>+ Rule</button>
    </fieldset>
  );
}

function JsonEditor({ schema, editable, onApply }: { schema: FormSchema; editable: boolean; onApply: (s: FormSchema) => void }) {
  const [text, setText] = useState(() => JSON.stringify(schema, null, 2));
  const [problem, setProblem] = useState('');
  return (
    <div className="stack">
      <h3>Advanced: the schema as JSON</h3>
      <p className="small muted">For nested conditions and bulk edits. The server checks it strictly when you save: unknown properties and code are refused.</p>
      <textarea className="inp mono" style={{ minHeight: 420 }} value={text} onChange={(e) => setText(e.target.value)} readOnly={!editable} aria-label="Schema JSON" />
      {problem ? <span className="err">{problem}</span> : null}
      {editable ? (
        <button className="btn" onClick={() => { try { const parsed = JSON.parse(text) as FormSchema; if (!Array.isArray(parsed.pages)) throw new Error('pages missing'); onApply(parsed); setProblem(''); } catch (e) { setProblem(e instanceof Error ? e.message : 'Invalid JSON'); } }}>Apply to the builder</button>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------------------------------------ preview */

function PreviewModal({ schema, masters, onClose }: { schema: FormSchema; masters: MasterData; onClose: () => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const [answers, setAnswers] = useState<Answers>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [i, setI] = useState(0);
  const [furthest, setFurthest] = useState(0);
  /* The same steps as the candidate's wizard; steps.length is the review. */
  const app = useMemo(() => applicability(schema, answers, { today, masters }), [schema, answers, today, masters]);
  const steps = useMemo(() => wizardSteps(schema, app), [schema, app]);
  const problems = useMemo(() => stepProblems(schema, steps, answers, { today, masters }), [schema, steps, answers, today, masters]);
  if (!schema.pages.length) return <Modal title="Preview" onClose={onClose}><Spinner /></Modal>;
  const at = Math.min(i, steps.length);
  const step = steps[at];
  const go = (n: number) => {
    setI(n);
    setFurthest((f) => Math.max(f, n));
  };
  /* Next checks the step as the candidate's Next does; the stepper itself opens any step, to look at the design. */
  const next = () => {
    if (!step) return go(steps.length);
    const r = checkAnswers(schema, {}, { ctx: { today, masters }, stored: answers, scope: { kind: 'pages', pageIds: [step.pageId] } });
    const mine = Object.fromEntries(Object.entries(r.errors).filter(([k]) => step.keys.includes(k)));
    setErrors(mine);
    if (!Object.keys(mine).length) go(at + 1);
  };
  const marks = { current: at, furthest, problems, answered: steps.map((s) => stepAnswered(s, answers)), flagged: steps.map((s) => s.keys.some((k) => errors[k])) };
  return (
    <Modal title="Preview (nothing is saved)" wide onClose={onClose}>
      <Stepper
        items={[...steps.map((s) => ({ id: s.id, title: s.title })), { id: 'review', title: 'Review', mark: REVIEW_MARK }]}
        current={at}
        states={[...steps.map((_, n) => stepState(n, marks)), at === steps.length ? 'current' : 'pending']}
        onPick={go}
      />
      <p className="small muted mb">{step ? `Step ${at + 1} of ${steps.length}` : 'Final step · Review'}</p>
      {step ? (
        <>
          {schema.pages.length > 1 && step.pageTitle !== step.title ? <p className="small muted">{step.pageTitle}</p> : null}
          <h3 className="mb">{step.title}</h3>
          <FormRenderer
            schema={schema}
            masters={masters}
            answers={answers}
            errors={errors}
            today={today}
            pageId={step.pageId}
            sectionIds={step.sectionIds}
            onChange={(k: string, v: AnswerValue) => setAnswers((a) => { const n = { ...a }; if (v === null || v === '') delete n[k]; else n[k] = v; return n; })}
          />
        </>
      ) : (
        <FormRenderer
          schema={schema}
          masters={masters}
          answers={answers}
          errors={errors}
          today={today}
          pageId="all"
          readOnly
          onChange={() => undefined}
          onEditSection={(id) => go(steps.findIndex((s) => s.sectionIds.includes(id)))}
          sectionTitles={Object.fromEntries(steps.map((s) => [s.sectionIds[0]!, s.title]))}
        />
      )}
      <div className="modal-actions">
        {at > 0 ? <button className="btn" onClick={() => go(at - 1)}>← Previous</button> : null}
        {step ? (
          <button className="btn primary" onClick={next}>{at < steps.length - 1 ? 'Next →' : 'Review answers →'}</button>
        ) : (
          <button className="btn primary" onClick={() => { const r = checkAnswers(schema, {}, { ctx: { today, masters }, stored: answers, scope: { kind: 'all' } }); setErrors(r.errors); }}>Check as a submission</button>
        )}
        {errors._eligibility ? <span className="err">{errors._eligibility}</span> : null}
      </div>
    </Modal>
  );
}
