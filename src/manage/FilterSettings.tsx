import { useEffect, useState } from 'react';
import { DragGrip, moved, useDragSort } from '../components/DragSort';
import { ErrorBox, Modal, Notice, Spinner, useAsync, useToast } from '../components/ui';
import { FILTER_TYPE_LABELS, filterTypesFor, type FieldType, type FilterType } from '../engine';
import type { DashConfig, ListField } from './Applications';
import { TYPE_LABEL } from './Builder';
import { sapi } from './common';
import { useStaff } from './session';

export type FilterConf = DashConfig['filters'][number];
export interface FilterCandidate {
  key: string;
  label: string;
  kind: string;
  types: FilterType[];
}
export interface DashSettings {
  config: DashConfig;
  source: 'user' | 'project' | 'default';
  projectConfig: DashConfig;
  fields: ListField[];
  systemColumns: { key: string; label: string }[];
}
const MAX_FILTERS = 20;

/* What this member can filter by: the form's fields they may view, then the application's own details. The status filter is always shown. */
export function filterCandidates(fields: ListField[], systemColumns: { key: string; label: string }[]): FilterCandidate[] {
  const own = fields
    .filter((f) => f.level === 'view' || f.level === 'edit')
    .map((f) => ({ key: f.key, label: `${f.label}${f.current ? '' : ' (earlier versions)'}`, kind: TYPE_LABEL[f.type as FieldType] ?? f.type, types: filterTypesFor(f.key, f.type) }));
  const system = systemColumns.filter((c) => c.key !== '@stage').map((c) => ({ key: c.key, label: c.label, kind: 'Application detail', types: filterTypesFor(c.key, '') }));
  return [...own, ...system].filter((c) => c.types.length);
}

/* One filter per field, each with a type its field offers (an older configuration may name one it no longer does). */
export function normalizeFilters(value: FilterConf[], candidates: FilterCandidate[]): FilterConf[] {
  return value
    .filter((f, i) => value.findIndex((x) => x.key === f.key) === i)
    .map((f) => {
      const c = candidates.find((x) => x.key === f.key);
      return c && !c.types.includes(f.type) ? { ...f, type: c.types[0]! } : f;
    });
}

/*
 * The filters of the listing: which fields have one, how each appears (a dropdown of the values received, a text box, a
 * range...) and in what order. Filters this member cannot see (fields hidden from their role, the status filter) are kept.
 */
export function FilterEditor({ value, onChange, candidates }: { value: FilterConf[]; onChange: (v: FilterConf[]) => void; candidates: FilterCandidate[] }) {
  const offered = new Map(candidates.map((c) => [c.key, c]));
  const shown = value.filter((f) => offered.has(f.key));
  const kept = value.filter((f) => !offered.has(f.key));
  const set = (next: FilterConf[]) => onChange([...next, ...kept]);
  const rest = candidates.filter((c) => !shown.some((f) => f.key === c.key));
  const full = value.length >= MAX_FILTERS;
  const move = (i: number, to: number) => set(moved(shown, i, to));
  const drag = useDragSort(move);
  if (!candidates.length) return <p className="small muted">This form has no fields you can filter by.</p>;
  return (
    <div className="table-wrap">
      <table className="table filter-table">
        <thead>
          <tr>
            <th style={{ width: 56 }}>Show</th>
            <th>Field</th>
            <th style={{ width: 230 }}>Display as</th>
            <th style={{ width: 104 }}>Order</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((f, i) => {
            const c = offered.get(f.key)!;
            return (
              <tr key={f.key} className={drag.cls(i)} {...drag.row(i)} {...drag.handle(i)}>
                <td><input type="checkbox" className="filter-check" checked aria-label={`Show the ${c.label} filter`} onChange={() => set(shown.filter((x) => x.key !== f.key))} /></td>
                <td><strong>{c.label}</strong><div className="small muted">{c.kind}</div></td>
                <td>
                  <select className="inp" aria-label={`${c.label}: display as`} value={f.type} disabled={c.types.length === 1} onChange={(e) => set(shown.map((x) => (x.key === f.key ? { ...x, type: e.target.value as FilterType } : x)))}>
                    {c.types.map((t) => <option key={t} value={t}>{FILTER_TYPE_LABELS[t]}</option>)}
                  </select>
                </td>
                <td>
                  <div className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
                    <DragGrip />
                    <button type="button" className="btn icon" aria-label={`Move ${c.label} up`} disabled={i === 0} onClick={() => move(i, i - 1)}>↑</button>
                    <button type="button" className="btn icon" aria-label={`Move ${c.label} down`} disabled={i === shown.length - 1} onClick={() => move(i, i + 1)}>↓</button>
                  </div>
                </td>
              </tr>
            );
          })}
          {rest.map((c) => (
            <tr key={c.key} className="filter-off">
              <td><input type="checkbox" className="filter-check" checked={false} disabled={full} aria-label={`Show the ${c.label} filter`} onChange={() => set([...shown, { key: c.key, type: c.types[0]! }])} /></td>
              <td>{c.label}<div className="small muted">{c.kind}</div></td>
              <td>
                <select className="inp" aria-label={`${c.label}: display as`} value="" disabled={full} onChange={(e) => e.target.value && set([...shown, { key: c.key, type: e.target.value as FilterType }])}>
                  <option value="">Not shown</option>
                  {c.types.map((t) => <option key={t} value={t}>{FILTER_TYPE_LABELS[t]}</option>)}
                </select>
              </td>
              <td />
            </tr>
          ))}
        </tbody>
      </table>
      {full ? <p className="small muted mt">A listing can have at most {MAX_FILTERS} filters.</p> : null}
    </div>
  );
}

/* "Customize filters" of the applications listing: for everyone in the project (dashboard_settings.manage) or for oneself. */
export function FilterSettingsDialog({ formId, onClose, onSaved }: { formId: string; onClose: () => void; onSaved: (filters: FilterConf[]) => void }) {
  const s = useStaff();
  const toast = useToast();
  const canProject = s.can('dashboard_settings.manage');
  const data = useAsync(async () => (await sapi<DashSettings>('/manage/dashboard-config', { query: { formId } })).data, [formId]);
  const [scope, setScope] = useState<'project' | 'user'>(canProject ? 'project' : 'user');
  const [filters, setFilters] = useState<FilterConf[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const candidates = data.data ? filterCandidates(data.data.fields, data.data.systemColumns) : [];
  useEffect(() => {
    if (data.data) setFilters(normalizeFilters((scope === 'project' ? data.data.projectConfig : data.data.config).filters, filterCandidates(data.data.fields, data.data.systemColumns)));
  }, [data.data, scope]);
  const ownView = data.data?.source === 'user';

  const save = async () => {
    if (!data.data || !filters) return;
    setError(null);
    setSaving(true);
    try {
      if (scope === 'project') {
        await sapi('/manage/dashboard-config', { method: 'PUT', body: { formId, scope: 'project', config: { ...data.data.projectConfig, filters } } });
        /* A member with their own view sees that one: it gets the same filters, so what they just chose is what they see. */
        if (ownView) await sapi('/manage/dashboard-config', { method: 'PUT', body: { formId, scope: 'user', config: { ...data.data.config, filters } } });
      } else {
        await sapi('/manage/dashboard-config', { method: 'PUT', body: { formId, scope: 'user', config: { ...data.data.config, filters } } });
      }
      toast(scope === 'project' ? 'Filters saved for everyone' : 'Filters saved for you');
      onSaved(filters);
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Customize filters"
      wide
      onClose={onClose}
      actions={
        <>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={!filters || saving} onClick={() => void save()}>{saving ? 'Saving…' : 'Save filters'}</button>
        </>
      }
    >
      {data.error ? <ErrorBox error={data.error} /> : !data.data || !filters ? <Spinner /> : (
        <div className="stack">
          <p className="small muted">Choose the fields to filter applications by and how each filter appears. A dropdown lists the answers received so far. The status filter is always shown.</p>
          {canProject ? (
            <div className="row" role="radiogroup" aria-label="Who sees these filters">
              <label className="check"><input type="radio" name="filter-scope" checked={scope === 'project'} onChange={() => setScope('project')} /> Everyone in the project</label>
              <label className="check"><input type="radio" name="filter-scope" checked={scope === 'user'} onChange={() => setScope('user')} /> Only me</label>
            </div>
          ) : <Notice tone="info">These filters are saved for you only.</Notice>}
          {scope === 'project' && ownView ? <Notice tone="info">You use your own view of this page, so these filters are applied to it as well.</Notice> : null}
          <FilterEditor value={filters} onChange={setFilters} candidates={candidates} />
        </div>
      )}
      <ErrorBox error={error} />
    </Modal>
  );
}
