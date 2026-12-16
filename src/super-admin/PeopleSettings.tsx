import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { DragGrip, moved, useDragSort } from '../components/DragSort';
import { Badge, ErrorBox, fmtDate, Notice, PageHead, Spinner, useAsync, useConfirm, useToast } from '../components/ui';
import { papi } from './admin-shared';
import type { FieldType, PeopleField } from './People';

/*
 * People settings: the People fields, i.e. what People can filter by, the quick filters above the list and its columns.
 * A People field reads one or more form fields (by answer key, across every project): "city" in one project and
 * "current_city" in another can be one City. Form fields no People field uses are added as filters automatically,
 * unless that is switched off. The server checks everything again when it saves.
 */

interface FormFieldInfo {
  key: string;
  label: string;
  labels: string[];
  types: string[];
  type: FieldType;
  sensitive: boolean;
  forms: number;
  projects: { id: string; name: string }[];
}
type SettingsField = PeopleField & { sources: string[] };
interface Settings {
  fields: SettingsField[];
  autoFields: boolean;
  saved: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
  formFields: FormFieldInfo[];
}

const TYPES: [FieldType, string][] = [
  ['text', 'Text'],
  ['choice', 'Choice (drop-down)'],
  ['number', 'Number'],
  ['date', 'Date'],
  ['boolean', 'Yes / No'],
];
/* Matched as typed: always text. */
const TEXT_ONLY = ['name', 'mobile', 'email'];
const newId = () => `c_${Math.random().toString(36).slice(2, 8)}`;
const TYPE_WORDS: Record<string, string> = { select: 'drop-down', radio: 'single choice', checkboxes: 'checkboxes', multiselect: 'multi-select', checkbox: 'tick box', textarea: 'paragraph', phone: 'phone', email: 'e-mail', date: 'date', datetime: 'date and time', number: 'number', text: 'text', location: 'location', rating: 'rating', url: 'link', time: 'time', calculated: 'calculated' };

export function PlatformPeopleSettings() {
  const toast = useToast();
  const [ask, confirmDialog] = useConfirm();
  const s = useAsync(async () => (await papi<Settings>('/platform/people/settings')).data, []);
  const [rows, setRows] = useState<SettingsField[]>([]);
  const [auto, setAuto] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (!s.data) return;
    setRows(s.data.fields);
    setAuto(s.data.autoFields);
    setDirty(false);
  }, [s.data]);
  const drag = useDragSort((from, to) => change(moved(rows, from, to)));
  if (!s.data) return s.error ? <ErrorBox error={s.error} /> : <Spinner />;
  const info = s.data;

  function change(next: SettingsField[]) {
    setRows(next);
    setDirty(true);
  }
  const set = (i: number, patch: Partial<SettingsField>) => change(rows.map((r, j) => (j === i ? { ...r, ...patch, auto: false } : r)));
  const used = new Map(rows.flatMap((r) => r.sources.map((k) => [k, r.label] as const)));
  const free = info.formFields.filter((f) => !used.has(f.key));
  const fieldOf = (key: string) => info.formFields.find((f) => f.key === key);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await papi<Settings>('/platform/people/settings', {
        method: 'PUT',
        body: { autoFields: auto, fields: rows.map(({ id, label, type, sources, filter, quick, column }) => ({ id, label, type, sources, filter, quick, column })) },
      });
      toast(r.message);
      s.setData(r.data);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  const discard = () => {
    setRows(info.fields);
    setAuto(info.autoFields);
    setDirty(false);
    setError(null);
  };
  const addFrom = (f: FormFieldInfo) =>
    change([...rows, { id: newId(), label: f.label.slice(0, 80), type: f.type, sources: [f.key], filter: true, quick: false, column: false, core: null, auto: false, sensitive: f.sensitive }]);

  return (
    <>
      <p className="mb small"><Link to="/super-admin/people">← People</Link></p>
      <PageHead
        title="People settings"
        sub="What People can filter by, the quick filters above the list and its columns. Each People field reads one or more form fields of any project: the first one answered is used."
        actions={
          <>
            <button
              type="button"
              className="btn"
              disabled={!info.saved || busy}
              onClick={() =>
                ask({
                  title: 'Back to the defaults',
                  body: 'The People fields are made again from the forms, as before anything was saved. Saved views that use a field you added may stop working.',
                  confirmLabel: 'Reset to defaults',
                  danger: true,
                  run: async () => {
                    const r = await papi<Settings>('/platform/people/settings/reset', { method: 'POST' });
                    toast(r.message);
                    s.setData(r.data);
                  },
                })
              }
            >
              Reset to defaults
            </button>
            <button type="button" className="btn primary" disabled={!dirty || busy} onClick={save}>{busy ? 'Saving…' : 'Save settings'}</button>
          </>
        }
      />
      {!info.saved ? (
        <div className="mb"><Notice tone="info">These are the default People fields, made from the forms of every project. Nothing is saved yet: change them and save.</Notice></div>
      ) : (
        <p className="small muted mb">Saved {info.updatedAt ? fmtDate(info.updatedAt) : ''}{info.updatedBy ? ` by ${info.updatedBy}` : ''}.</p>
      )}
      <ErrorBox error={error} />
      <div className="card mb">
        <div className="row setting-row">
          <div className="grow">
            <strong>Add new form fields automatically</strong>
            <div className="small muted">A form field that no People field reads becomes a filter of its own, so a new question in any form can be filtered at once.</div>
          </div>
          <button type="button" className="switch" role="switch" aria-checked={auto} aria-label="Add new form fields automatically" onClick={() => { setAuto(!auto); setDirty(true); }}>
            <span className="track" />
          </button>
        </div>
      </div>
      <div className="card flush mb">
        <div className="card-head pad row">
          <h2 className="section-title grow">People fields</h2>
          <button type="button" className="btn sm" onClick={() => change([...rows, { id: newId(), label: `New field ${rows.length + 1}`, type: 'text', sources: [], filter: true, quick: false, column: false, core: null, auto: false, sensitive: false }])}>
            + Add People field
          </button>
        </div>
        <div className="table-wrap">
          <table className="table people-fields">
            <thead>
              <tr>
                <th><span className="sr-only">Order</span></th>
                <th>Label</th>
                <th>Type</th>
                <th>Reads the form fields</th>
                <th>Filter</th>
                <th>Quick filter</th>
                <th>Column</th>
                <th><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id} {...drag.row(i)} className={drag.cls(i)}>
                  <td><DragGrip {...drag.handle(i)} /></td>
                  <td>
                    <input className="inp" value={r.label} maxLength={80} onChange={(e) => set(i, { label: e.target.value })} aria-label={`Label of ${r.label}`} />
                    <div className="badges small">
                      {r.core ? <Badge tone="blue">Core</Badge> : null}
                      {r.auto ? <Badge>Automatic</Badge> : null}
                      {r.sensitive ? <Badge tone="amber">Sensitive</Badge> : null}
                    </div>
                  </td>
                  <td>
                    <select className="inp" value={r.type} disabled={TEXT_ONLY.includes(r.id)} onChange={(e) => set(i, { type: e.target.value as FieldType })} aria-label={`Type of ${r.label}`}>
                      {TYPES.map(([t, l]) => <option key={t} value={t}>{l}</option>)}
                    </select>
                  </td>
                  <td>
                    <div className="chips">
                      {r.sources.map((k) => (
                        <span key={k} className="badge" title={fieldOf(k)?.projects.map((p) => p.name).join(', ')}>
                          {fieldOf(k)?.label ?? k} <span className="muted mono">{k}</span>
                          <button type="button" className="chip-x" aria-label={`Stop reading ${k}`} onClick={() => set(i, { sources: r.sources.filter((x) => x !== k) })}>×</button>
                        </span>
                      ))}
                    </div>
                    {free.length ? (
                      <select className="inp sm mt" value="" onChange={(e) => e.target.value && set(i, { sources: [...r.sources, e.target.value] })} aria-label={`Add a form field to ${r.label}`}>
                        <option value="">+ Add a form field…</option>
                        {free.map((f) => <option key={f.key} value={f.key}>{f.label} ({f.key})</option>)}
                      </select>
                    ) : null}
                    {r.core === 'name' || r.core === 'email' || r.core === 'mobile' ? <div className="small muted mt">The applicant’s sign-in account is also used.</div> : null}
                  </td>
                  <td><input type="checkbox" className="filter-check" checked={r.filter} onChange={(e) => set(i, { filter: e.target.checked, quick: e.target.checked && r.quick })} aria-label={`${r.label} is a filter`} /></td>
                  <td><input type="checkbox" className="filter-check" checked={r.quick} disabled={!r.filter} onChange={(e) => set(i, { quick: e.target.checked })} aria-label={`${r.label} is a quick filter`} /></td>
                  <td><input type="checkbox" className="filter-check" checked={r.column} onChange={(e) => set(i, { column: e.target.checked })} aria-label={`${r.label} is a column`} /></td>
                  <td className="right">
                    {r.core ? null : <button type="button" className="btn ghost sm" onClick={() => change(rows.filter((_, j) => j !== i))} aria-label={`Remove ${r.label}`}>Remove</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="card flush mb">
        <div className="card-head pad">
          <h2 className="section-title">Form fields of every project</h2>
          <p className="small muted">Every question applicants answer (files and signatures are shown in profiles). The same key in several forms is one form field.</p>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Form field</th><th>Kind</th><th>Projects</th><th>Read by</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {info.formFields.map((f) => (
                <tr key={f.key}>
                  <td>
                    <strong>{f.label}</strong> <span className="small muted mono">{f.key}</span>
                    {f.labels.length > 1 ? <div className="small muted">Also called {f.labels.slice(1, 4).join(', ')}</div> : null}
                  </td>
                  <td className="small">{f.types.map((t) => TYPE_WORDS[t] ?? t).join(', ')}{f.sensitive ? <> · <Badge tone="amber">Sensitive</Badge></> : null}</td>
                  <td className="small">{f.projects.map((p) => p.name).join(', ')}</td>
                  <td className="small">{used.get(f.key) ?? <span className="muted">{auto ? 'Added automatically when saved' : 'Not used'}</span>}</td>
                  <td className="right">{used.has(f.key) ? null : <button type="button" className="btn sm" onClick={() => addFrom(f)}>Add as a People field</button>}</td>
                </tr>
              ))}
              {!info.formFields.length ? <tr><td colSpan={5} className="muted small">No form has been published yet.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </div>
      {dirty ? (
        <div className="save-bar">
          <span className="small">You have unsaved changes.</span>
          <button type="button" className="btn" onClick={discard}>Discard</button>
          <button type="button" className="btn primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save settings'}</button>
        </div>
      ) : null}
      {confirmDialog}
    </>
  );
}
