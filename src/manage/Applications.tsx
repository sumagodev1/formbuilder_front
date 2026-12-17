import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ApiError, openLink, type PageMeta } from '../api';
import { Badge, Confirm, Empty, ErrorBox, Field, Modal, Notice, PageHead, Pager, Progress, Spinner, StageBadge, fmtDate, useAsync, useConfirm, useToast } from '../components/ui';
import type { AnswerValue, Answers, FilterType, FormSchema, MasterData } from '../engine';
import { FormRenderer } from '../forms/FormRenderer';
import { CARD_INFO, cardLink, cardValue, type DashboardData } from './Dashboard';
import { FilterSettingsDialog, type FilterConf } from './FilterSettings';
import { Card } from './Layout';
import { FormPicker, sapi, useFormParam, useForms } from './common';
import { useStaff } from './session';

export interface ListField {
  key: string;
  label: string;
  type: string;
  level: string;
  current: boolean;
  listable: boolean;
  searchable?: boolean;
  /* The level this member exports it with ('none' = not exportable for this member). */
  exportLevel?: string;
}
export interface DashConfig {
  columns: { key: string; visible: boolean; label?: string }[];
  sort: { key: string; dir: 'ASC' | 'DESC' };
  pageSize: number;
  layout: 'table' | 'cards';
  searchFields: string[];
  filters: { key: string; type: FilterType }[];
  cards: string[];
  charts: { key: string; type: string; title?: string }[];
}
interface Row {
  id: string;
  number: string | null;
  stage: string;
  reviewStatus: string | null;
  progressPercent: number;
  versionNo: number;
  candidate: { name: string | null; email: string | null; mobile: string | null } | null;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  values: Record<string, string | null>;
}
interface ListMeta extends PageMeta {
  config: DashConfig;
  fields: ListField[];
  systemColumns: { key: string; label: string }[];
  versions: { id: string; version_no: number; status: string }[];
}
interface Filter {
  key: string;
  op: string;
  value?: string | number | (string | number)[];
}

/* The filter operations each type of filter sets. */
const FILTER_OPS: Record<FilterType, string[]> = { option: ['eq'], multi: ['in'], text: ['contains'], range: ['gte', 'lte'], date: ['gte', 'lte'], presence: ['empty', 'notEmpty'], status: [] };

const STAGES = [
  ['', 'All'],
  ['NOT_STARTED', 'Not started'],
  ['IN_PROGRESS', 'In progress'],
  ['DRAFT', 'Not submitted'],
  ['SUBMITTED', 'Submitted'],
] as const;

function systemValue(key: string, r: Row) {
  switch (key) {
    case '@number':
      return r.number ?? '—';
    case '@stage':
      return <StageBadge stage={r.stage} />;
    case '@review':
      return r.reviewStatus ?? '—';
    case '@progress':
      return <Progress value={r.progressPercent} />;
    case '@candidate':
      return r.candidate ? [r.candidate.name, r.candidate.email, r.candidate.mobile].filter(Boolean).join(' · ') : 'Anonymous';
    case '@submitted':
      return fmtDate(r.submittedAt);
    case '@created':
      return fmtDate(r.createdAt);
    case '@updated':
      return fmtDate(r.updatedAt);
    case '@version':
      return `v${r.versionNo}`;
    default:
      return null;
  }
}

export default function ApplicationsPage({ trash = false }: { trash?: boolean }) {
  const s = useStaff();
  const navigate = useNavigate();
  const toast = useToast();
  const forms = useForms();
  const [formId, setFormId] = useFormParam(forms.data);
  const [params, setParams] = useSearchParams();
  const stage = params.get('stage') ?? '';
  const page = Number(params.get('page') ?? 1);
  const search = params.get('search') ?? '';
  const sortBy = params.get('sortBy') ?? undefined;
  const sortOrder = params.get('sortOrder') ?? undefined;
  const versionId = params.get('version') ?? undefined;
  const limit = params.get('limit') ? Number(params.get('limit')) : undefined;
  const filters: Filter[] = useMemo(() => {
    try {
      return JSON.parse(params.get('filters') ?? '[]') as Filter[];
    } catch {
      return [];
    }
  }, [params]);
  const [searchText, setSearchText] = useState(search);
  const [layout, setLayout] = useState<'table' | 'cards' | null>(null);
  const [exporting, setExporting] = useState(false);
  const [customizing, setCustomizing] = useState(false);
  const [confirm, setConfirm] = useState<{ row: Row; action: 'restore' | 'purge' } | null>(null);
  const setParam = (patch: Record<string, string | null>) =>
    setParams((p) => {
      for (const [k, v] of Object.entries(patch)) if (v === null || v === '') p.delete(k); else p.set(k, v);
      if (!('page' in patch)) p.delete('page');
      return p;
    });

  const list = useAsync(async () => {
    if (!formId) return null;
    const r = await sapi<Row[]>('/manage/applications', {
      query: { formId, stage: stage || undefined, page, search: search || undefined, sortBy, sortOrder, limit, versionId, filters: filters.length ? JSON.stringify(filters) : undefined, trash: trash ? 'true' : undefined },
    });
    return { rows: r.data, meta: r.meta as ListMeta };
  }, [formId, stage, page, search, sortBy, sortOrder, limit, versionId, JSON.stringify(filters), trash]);
  const dash = useAsync(async () => (formId && !trash && s.can('dashboard.view') ? (await sapi<DashboardData>('/manage/dashboard', { query: { formId, search: search || undefined, filters: filters.length ? JSON.stringify(filters) : undefined } })).data : null), [formId, search, JSON.stringify(filters), trash]);

  useEffect(() => setSearchText(search), [search]);
  if (forms.loading) return <Spinner />;
  if (!forms.data?.length) return <><PageHead title={trash ? 'Trash' : 'Applications'} /><div className="card"><Empty title="No forms yet" /></div></>;

  const meta = list.data?.meta;
  const config = meta?.config;
  const fields = meta?.fields ?? [];
  const columns = (config?.columns ?? []).filter((c) => c.visible);
  const labelOf = (key: string) => columns.find((c) => c.key === key)?.label ?? meta?.systemColumns.find((c) => c.key === key)?.label ?? fields.find((f) => f.key === key)?.label ?? key;
  const viewable = (key: string) => key.startsWith('@') || fields.some((f) => f.key === key && (f.level === 'view' || f.level === 'edit'));
  const sortKey = sortBy ?? config?.sort.key;
  const sortDir = sortOrder ?? config?.sort.dir;
  const currentLayout = layout ?? config?.layout ?? 'table';

  return (
    <>
      <PageHead
        title={trash ? 'Trash' : 'Applications'}
        sub={trash ? 'Applications moved to the trash. Restore them, or delete them permanently (their numbers are never reused).' : undefined}
        actions={
          <>
            <FormPicker forms={forms.data} value={formId} onChange={setFormId} />
            {!trash && s.can('applications.export') ? <button className="btn" onClick={() => setExporting(true)} disabled={!meta}>Export</button> : null}
          </>
        }
      />
      {!trash && dash.data ? (
        <div className="stats mb ws-counts" style={{ ['--n' as string]: dash.data.cards.length }}>
          {dash.data.cards.map((k) => {
            const info = CARD_INFO[k]!;
            /* Here a stage card narrows this list (again: shows all); "Applications" shows all; the others lead away. */
            const mine = info.stage ?? (k === 'applications' ? '' : null);
            const to = mine === null ? cardLink(k, dash.data!.form.id, s.can) : null;
            return mine !== null ? (
              <button key={k} className={`stat ${stage === mine ? 'active' : ''}`} onClick={() => setParam({ stage: stage === mine ? null : mine })} aria-pressed={stage === mine}>
                <div className="label">{info.label}</div>
                <div className="value">{cardValue(k, dash.data!.counts)}</div>
              </button>
            ) : to ? (
              <Link key={k} className="stat" to={to}>
                <div className="label">{info.label}</div>
                <div className="value">{cardValue(k, dash.data!.counts)}</div>
              </Link>
            ) : (
              <div key={k} className="stat">
                <div className="label">{info.label}</div>
                <div className="value">{cardValue(k, dash.data!.counts)}</div>
              </div>
            );
          })}
        </div>
      ) : null}
      <div className="card mb">
        <div className="row">
          <form className="row grow" onSubmit={(e) => { e.preventDefault(); setParam({ search: searchText }); }}>
            <input className="inp grow" type="search" placeholder={`Search number${config?.searchFields.length ? `, ${config.searchFields.filter(viewable).map(labelOf).join(', ')}` : ''}`} value={searchText} onChange={(e) => setSearchText(e.target.value)} aria-label="Search" style={{ maxWidth: 420 }} />
            <button className="btn">Search</button>
          </form>
          {!trash ? (
            <select className="inp" style={{ width: 160 }} value={stage} onChange={(e) => setParam({ stage: e.target.value })} aria-label="Status">
              {STAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          ) : null}
          {meta && meta.versions.length > 1 ? (
            <select className="inp" style={{ width: 150 }} value={versionId ?? ''} onChange={(e) => setParam({ version: e.target.value })} aria-label="Form version">
              <option value="">All versions</option>
              {meta.versions.map((v) => <option key={v.id} value={v.id}>Version {v.version_no}{v.status === 'PUBLISHED' ? ' (current)' : ''}</option>)}
            </select>
          ) : null}
          <div className="row" role="group" aria-label="Layout">
            <button className={`btn sm ${currentLayout === 'table' ? 'primary' : ''}`} onClick={() => setLayout('table')}>Table</button>
            <button className={`btn sm ${currentLayout === 'cards' ? 'primary' : ''}`} onClick={() => setLayout('cards')}>Cards</button>
          </div>
          {!trash && meta ? <button className="btn sm" onClick={() => setCustomizing(true)}>Customize filters</button> : null}
        </div>
        {config && formId && meta ? <Filters formId={formId} config={config} fields={fields} systemColumns={meta.systemColumns} value={filters} onChange={(f) => setParam({ filters: f.length ? JSON.stringify(f) : null })} /> : null}
      </div>
      <ErrorBox error={list.error} />
      {!list.data ? <Spinner /> : !list.data.rows.length ? (
        <div className="card"><Empty title={trash ? 'The trash is empty' : 'No applications match'} /></div>
      ) : currentLayout === 'cards' ? (
        <div className="stack">
          <div className="grid3">
            {list.data.rows.map((r) => (
              <button key={r.id} className="card" style={{ textAlign: 'left', cursor: 'pointer', margin: 0 }} onClick={() => navigate(`/manage/applications/${r.id}`)}>
                <div className="row between"><strong>{r.number ?? 'Draft'}</strong><StageBadge stage={r.stage} /></div>
                <dl className="kv compact mt">
                  {columns.filter((c) => !c.key.startsWith('@')).slice(0, 5).map((c) => <Fragment key={c.key}><dt>{labelOf(c.key)}</dt><dd>{r.values[c.key] || '—'}</dd></Fragment>)}
                </dl>
                <div className="mt"><Progress value={r.progressPercent} /></div>
              </button>
            ))}
          </div>
          <div className="card flush"><Pager meta={list.data.meta} onPage={(p) => setParam({ page: String(p) })} onLimit={(n) => setParam({ limit: String(n) })} /></div>
        </div>
      ) : (
        <div className="card flush">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  {columns.map((c) => (
                    <th key={c.key} aria-sort={sortKey === c.key ? (sortDir === 'ASC' ? 'ascending' : 'descending') : undefined}>
                      {viewable(c.key) && c.key !== '@candidate' ? (
                        <button className="th-sort" onClick={() => setParam({ sortBy: c.key, sortOrder: sortKey === c.key && sortDir === 'DESC' ? 'ASC' : 'DESC' })}>
                          {labelOf(c.key)} {sortKey === c.key ? (sortDir === 'ASC' ? '▲' : '▼') : ''}
                        </button>
                      ) : labelOf(c.key)}
                    </th>
                  ))}
                  {trash ? <th /> : null}
                </tr>
              </thead>
              <tbody>
                {list.data.rows.map((r) => (
                  <tr key={r.id} className="clickable" onClick={() => navigate(`/manage/applications/${r.id}`)}>
                    {columns.map((c) => <td key={c.key}>{c.key.startsWith('@') ? systemValue(c.key, r) : (r.values[c.key] ?? '—') || '—'}</td>)}
                    {trash ? (
                      <td onClick={(e) => e.stopPropagation()}>
                        <div className="row">
                          {s.can('applications.restore') ? <button className="btn sm" onClick={() => setConfirm({ row: r, action: 'restore' })}>Restore</button> : null}
                          {s.can('applications.purge') ? <button className="btn sm danger" onClick={() => setConfirm({ row: r, action: 'purge' })}>Delete permanently</button> : null}
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={list.data.meta} onPage={(p) => setParam({ page: String(p) })} onLimit={(n) => setParam({ limit: String(n) })} />
        </div>
      )}
      {customizing && formId ? (
        <FilterSettingsDialog
          formId={formId}
          onClose={() => setCustomizing(false)}
          onSaved={(next: FilterConf[]) => {
            setCustomizing(false);
            /* Filters in use that the new set no longer shows would keep applying unseen: they are dropped. */
            const kept = filters.filter((x) => next.some((n) => n.key === x.key && FILTER_OPS[n.type].includes(x.op)));
            if (kept.length !== filters.length) setParam({ filters: kept.length ? JSON.stringify(kept) : null });
            list.reload();
          }}
        />
      ) : null}
      {exporting && meta && formId ? <ExportDialog formId={formId} fields={fields} systemColumns={meta.systemColumns} defaultColumns={columns.map((c) => c.key)} criteria={{ stage: stage || undefined, search: search || undefined, filters }} onClose={() => setExporting(false)} /> : null}
      {confirm ? (
        <Confirm
          title={confirm.action === 'restore' ? 'Restore application' : 'Delete permanently'}
          danger={confirm.action === 'purge'}
          confirmLabel={confirm.action === 'restore' ? 'Restore' : 'Delete permanently'}
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            if (confirm.action === 'restore') await sapi(`/manage/applications/${confirm.row.id}/restore`, { method: 'POST' });
            else await sapi(`/manage/trash/${confirm.row.id}`, { method: 'DELETE' });
            toast(confirm.action === 'restore' ? 'Restored' : 'Deleted permanently');
            list.reload();
          }}
        >
          {confirm.action === 'restore' ? `Restore ${confirm.row.number ?? 'this draft'}?` : `Delete ${confirm.row.number ?? 'this draft'} and its files permanently? This cannot be undone.`}
        </Confirm>
      ) : null}
    </>
  );
}

/* A filter value as people read it: a moment as a date and time, progress as a percentage. */
const MOMENT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const shownValue = (key: string, v: Filter['value']): string => {
  if (Array.isArray(v)) return v.map((x) => shownValue(key, x)).join(', ');
  if (typeof v === 'string' && MOMENT_RE.test(v)) return fmtDate(v);
  return key === '@progress' ? `${v ?? ''}%` : String(v ?? '');
};

/*
 * The filters the filter bar has no control for (a dashboard chart or card sent them), in words, each with the filters
 * its chip removes. A range (from / to of one key) is one chip.
 */
export function filterChips(value: Filter[], controls: { key: string; type: FilterType }[], labelOf: (key: string) => string): { text: string; remove: Filter[] }[] {
  const extra = value.filter((f) => !controls.some((c) => c.key === f.key && FILTER_OPS[c.type].includes(f.op)));
  const chips: { text: string; remove: Filter[] }[] = [];
  const ranged = new Set<string>();
  for (const f of extra) {
    const label = labelOf(f.key);
    const v = shownValue(f.key, f.value);
    if (f.op === 'gte' || f.op === 'lte') {
      if (ranged.has(f.key)) continue;
      ranged.add(f.key);
      const from = extra.find((x) => x.key === f.key && x.op === 'gte');
      const to = extra.find((x) => x.key === f.key && x.op === 'lte');
      const a = from ? shownValue(f.key, from.value) : null;
      const b = to ? shownValue(f.key, to.value) : null;
      const text = a !== null && b !== null ? (a === b ? `${label}: ${a}` : `${label}: ${a} – ${b}`) : a !== null ? `${label}: from ${a}` : `${label}: up to ${b}`;
      chips.push({ text, remove: [from, to].filter((x): x is Filter => !!x) });
      continue;
    }
    const text =
      f.op === 'empty' ? `${label}: not answered`
      : f.op === 'notEmpty' ? `${label}: answered`
      : f.op === 'neq' ? `${label}: not ${v}`
      : f.op === 'contains' ? `${label} contains “${v}”`
      : f.op === 'between' && Array.isArray(f.value) ? `${label}: ${shownValue(f.key, f.value[0])} – ${shownValue(f.key, f.value[1])}`
      : `${label}: ${v}`;
    chips.push({ text, remove: [f] });
  }
  return chips;
}

/*
 * Filters of the configuration, each as its type says: a dropdown of the values received (one or several), a text box, a
 * number or date range, or answered / not answered. Options are counted in the member's own scope. Filters it has no
 * control for are shown as chips, so a list opened from a dashboard says what it shows.
 */
function Filters({ formId, config, fields, systemColumns, value, onChange }: { formId: string; config: DashConfig; fields: ListField[]; systemColumns: { key: string; label: string }[]; value: Filter[]; onChange: (f: Filter[]) => void }) {
  const usable = config.filters.filter((f) => f.key !== '@stage' && (f.key.startsWith('@') || fields.some((x) => x.key === f.key && ['view', 'edit'].includes(x.level))));
  const chips = filterChips(value, usable, (key) => systemColumns.find((c) => c.key === key)?.label ?? fields.find((x) => x.key === key)?.label ?? key);
  if (!usable.length && !chips.length) return null;
  const get = (key: string, op?: string) => value.find((f) => f.key === key && (!op || f.op === op));
  const put = (key: string, op: string, v: Filter['value'] | null) => {
    const rest = value.filter((f) => !(f.key === key && f.op === op));
    onChange(v === null || v === '' || (Array.isArray(v) && !v.length) ? rest : [...rest, { key, op, value: v }]);
  };
  return (
    <div className="row mt" style={{ alignItems: 'flex-end' }}>
      {usable.map((f) => {
        const label = systemColumns.find((c) => c.key === f.key)?.label ?? fields.find((x) => x.key === f.key)?.label ?? f.key;
        if (f.type === 'option') return <OptionFilter key={f.key} formId={formId} fieldKey={f.key} label={label} value={(get(f.key, 'eq')?.value as string) ?? ''} onChange={(v) => put(f.key, 'eq', v || null)} />;
        if (f.type === 'multi') return <MultiFilter key={f.key} formId={formId} fieldKey={f.key} label={label} value={((get(f.key, 'in')?.value as string[] | undefined) ?? []).map(String)} onChange={(v) => put(f.key, 'in', v.length ? v : null)} />;
        if (f.type === 'presence') {
          const current = get(f.key, 'notEmpty') ? 'notEmpty' : get(f.key, 'empty') ? 'empty' : '';
          return (
            <div key={f.key} className="field">
              <span className="label">{label}</span>
              <select className="inp" style={{ width: 180 }} aria-label={label} value={current} onChange={(e) => onChange([...value.filter((x) => !(x.key === f.key && (x.op === 'empty' || x.op === 'notEmpty'))), ...(e.target.value ? [{ key: f.key, op: e.target.value }] : [])])}>
                <option value="">All</option>
                <option value="notEmpty">Answered</option>
                <option value="empty">Not answered</option>
              </select>
            </div>
          );
        }
        if (f.type === 'range' || f.type === 'date') {
          const t = f.type === 'date' ? 'date' : 'number';
          const conv = (v: string) => (v === '' ? null : t === 'number' ? Number(v) : v);
          return (
            <div key={f.key} className="field">
              <span className="label">{label}</span>
              <div className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
                <input className="inp" style={{ width: 130 }} type={t} aria-label={`${label} from`} value={String(get(f.key, 'gte')?.value ?? '')} onChange={(e) => put(f.key, 'gte', conv(e.target.value))} />
                <span className="muted">–</span>
                <input className="inp" style={{ width: 130 }} type={t} aria-label={`${label} to`} value={String(get(f.key, 'lte')?.value ?? '')} onChange={(e) => put(f.key, 'lte', conv(e.target.value))} />
              </div>
            </div>
          );
        }
        return <TextFilter key={f.key} label={label} value={String(get(f.key, 'contains')?.value ?? '')} onChange={(v) => put(f.key, 'contains', v || null)} />;
      })}
      {chips.length ? (
        <div className="chips" aria-label="Other filters">
          {chips.map((c) => (
            <span key={c.text} className="badge indigo">
              {c.text}
              <button type="button" className="chip-x" aria-label={`Remove filter: ${c.text}`} onClick={() => onChange(value.filter((f) => !c.remove.includes(f)))}>×</button>
            </span>
          ))}
        </div>
      ) : null}
      {value.length ? <button className="btn sm ghost" onClick={() => onChange([])}>Clear filters</button> : null}
    </div>
  );
}

/* The values received for a field (or the review statuses in use), with how many applications have each. */
function useValues(formId: string, fieldKey: string) {
  const opts = useAsync(async () => (await sapi<{ data: { value: string | null; label: string; count: number }[] }>('/manage/reports/group', { query: { formId, key: fieldKey } }).catch(() => ({ data: { data: [] } }))).data.data, [formId, fieldKey]);
  return (opts.data ?? []).filter((o): o is { value: string; label: string; count: number } => o.value !== null);
}

function OptionFilter({ formId, fieldKey, label, value, onChange }: { formId: string; fieldKey: string; label: string; value: string; onChange: (v: string) => void }) {
  const opts = useValues(formId, fieldKey);
  return (
    <div className="field">
      <span className="label">{label}</span>
      <select className="inp" style={{ width: 180 }} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">All</option>
        {opts.map((o) => <option key={o.value} value={o.value}>{o.label} ({o.count})</option>)}
      </select>
    </div>
  );
}

/* A dropdown where several values can be ticked: applications with any of them are listed. */
function MultiFilter({ formId, fieldKey, label, value, onChange }: { formId: string; fieldKey: string; label: string; value: string[]; onChange: (v: string[]) => void }) {
  const opts = useValues(formId, fieldKey);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', esc); };
  }, [open]);
  const names = value.map((v) => opts.find((o) => o.value === v)?.label ?? v);
  return (
    <div className="field multi-filter" ref={box}>
      <span className="label">{label}</span>
      <button type="button" className="inp multi-filter-toggle" aria-haspopup="true" aria-expanded={open} aria-label={`${label}: ${value.length ? names.join(', ') : 'All'}`} onClick={() => setOpen(!open)}>
        <span className="grow">{!value.length ? 'All' : value.length === 1 ? names[0] : `${value.length} selected`}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open ? (
        <div className="multi-filter-menu" role="group" aria-label={label}>
          {opts.length ? opts.map((o) => (
            <label key={o.value} className="check small">
              <input type="checkbox" checked={value.includes(o.value)} onChange={(e) => onChange(e.target.checked ? [...value, o.value] : value.filter((x) => x !== o.value))} /> {o.label} <span className="muted">({o.count})</span>
            </label>
          )) : <span className="small muted">No answers yet</span>}
          {value.length ? <button type="button" className="btn sm ghost" onClick={() => onChange([])}>Clear</button> : null}
        </div>
      ) : null}
    </div>
  );
}

/* A text box: applies on Enter or when leaving it. */
function TextFilter({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const apply = () => { if (text.trim() !== value) onChange(text.trim()); };
  return (
    <div className="field">
      <span className="label">{label}</span>
      <input className="inp" style={{ width: 180 }} aria-label={label} placeholder="Contains…" value={text} onChange={(e) => setText(e.target.value)} onBlur={apply} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } }} />
    </div>
  );
}

export function ExportDialog({ formId, fields, systemColumns, defaultColumns, criteria, onClose }: { formId: string; fields: ListField[]; systemColumns: { key: string; label: string }[]; defaultColumns: string[]; criteria: { stage?: string; search?: string; filters: Filter[] }; onClose: () => void }) {
  const [format, setFormat] = useState<'XLSX' | 'PDF' | 'CSV'>('XLSX');
  const [job, setJob] = useState<{ id: string; status: string; url?: string | null; row_count?: number | null; error?: string | null } | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (!job || job.status === 'DONE' || job.status === 'FAILED') return;
    const t = setTimeout(async () => {
      try {
        setJob((await sapi<typeof job>(`/manage/exports/${job.id}`)).data);
      } catch (e) {
        setError(e);
      }
    }, 800);
    return () => clearTimeout(t);
  }, [job]);
  const exportable = fields.filter((f) => (f.exportLevel ?? f.level) !== 'none');
  const all = [...systemColumns.map((c) => ({ key: c.key, label: c.label, masked: false })), ...exportable.map((f) => ({ key: f.key, label: `${f.label}${f.current ? '' : ' (earlier versions)'}`, masked: (f.exportLevel ?? f.level) === 'masked' }))];
  const [cols, setCols] = useState<string[]>(defaultColumns.filter((k) => all.some((c) => c.key === k)));
  return (
    <Modal title="Export applications" wide onClose={onClose} actions={<><button className="btn" onClick={onClose}>Close</button>{!job ? <button className="btn primary" disabled={!cols.length} onClick={async () => { try { const r = await sapi<{ id: string; status: string }>('/manage/exports', { method: 'POST', body: { formId, format, columns: cols, stage: criteria.stage, search: criteria.search, filters: criteria.filters } }); setJob(r.data); } catch (e) { setError(e); } }}>Start export</button> : null}</>}>
      {!job ? (
        <div className="stack">
          <p className="small muted">The current filters and search apply. Only columns your roles may export are offered; masked fields are exported masked.</p>
          <div className="row" role="radiogroup" aria-label="File format">
            <label className="check"><input type="radio" name="export-format" checked={format === 'XLSX'} onChange={() => setFormat('XLSX')} /> Excel (.xlsx)</label>
            <label className="check"><input type="radio" name="export-format" checked={format === 'PDF'} onChange={() => setFormat('PDF')} /> PDF (.pdf)</label>
            <label className="check"><input type="radio" name="export-format" checked={format === 'CSV'} onChange={() => setFormat('CSV')} /> CSV</label>
          </div>
          {format === 'PDF' ? (
            <p className="small muted">
              A PDF is for reading and printing, with the filters and the date on its first page. Up to 10 columns are laid out as a table{cols.length > 10 ? ` (you chose ${cols.length}: each application will be laid out as a block of answers)` : ''}; it holds up to 5,000 applications.
            </p>
          ) : null}
          <div className="grid3">
            {all.map((c) => (
              <label key={c.key} className="check small">
                <input type="checkbox" checked={cols.includes(c.key)} onChange={(e) => setCols(e.target.checked ? [...cols, c.key] : cols.filter((x) => x !== c.key))} />
                {c.label} {c.masked ? <Badge tone="amber">masked</Badge> : null}
              </label>
            ))}
          </div>
        </div>
      ) : job.status === 'DONE' ? (
        <Notice tone="ok">
          {job.row_count} row(s) exported. <button className="link" onClick={() => void openLink(async () => (await sapi<{ url: string }>(`/manage/exports/${job.id}?download=true`)).data.url)}>Download</button> (the link is valid for a few minutes; the file for 24 hours).
        </Notice>
      ) : job.status === 'FAILED' ? (
        <Notice tone="error">The export failed: {job.error}</Notice>
      ) : (
        <div className="row"><span className="spinner" /> Preparing the file…</div>
      )}
      <ErrorBox error={error} />
    </Modal>
  );
}

/* ----------------------------------------------------------------------------------------------- detail */

interface Detail {
  application: { id: string; formId: string; number: string | null; status: string; stage: string; reviewStatus: string | null; progressPercent: number; progress: { pages?: { id: string; title: string; status: string; required: number; answeredRequired: number }[] }; versionNo: number; revision: number; candidate: Row['candidate']; submittedAt: string | null; createdAt: string; updatedAt: string; deletedAt: string | null };
  pages: { id: string; title: string; sections: { id: string; title?: string; fields: { key: string; label: string; type: string; level: string; text: string | null; value: AnswerValue | null; documents: { id: string; original_name: string; size_bytes: number }[]; repeater?: { fields: { key: string; label: string }[] } }[] }[] }[];
  otherAnswers: { key: string; label: string; level: string; text: string | null }[];
  history: { seq: number; kind: string; changes: { key: string; label: string; from?: string | null; to?: string | null }[]; actor_label: string | null; created_at: string }[];
  assignees: { membership_id: string; name: string; email: string }[];
  statuses: string[];
  permissions: { edit: boolean; changeStatus: boolean; assign: boolean; delete: boolean; restore: boolean; purge: boolean; documents: boolean };
  editing: { schema: FormSchema; masters: MasterData } | null;
}

export function ApplicationDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const s = useStaff();
  const d = useAsync(async () => (await sapi<Detail>(`/manage/applications/${id}`)).data, [id]);
  const [editing, setEditing] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [confirm, setConfirm] = useState<'delete' | 'restore' | 'purge' | null>(null);
  const [ask, askDialog] = useConfirm();
  if (d.error) return <ErrorBox error={d.error} />;
  if (!d.data) return <Spinner />;
  const { application: a, permissions: can } = d.data;
  const openDoc = (docId: string) => void openLink(async () => (await sapi<{ url: string }>(`/manage/applications/${a.id}/documents/${docId}`)).data.url).catch((e) => toast(e instanceof Error ? e.message : 'Could not open', 'error'));
  return (
    <>
      <PageHead
        title={<span className="row">{a.number ?? 'Draft application'} <StageBadge stage={a.stage} /> {a.deletedAt ? <Badge tone="red">In trash</Badge> : null}</span>}
        sub={`Version ${a.versionNo} · started ${fmtDate(a.createdAt)} · last activity ${fmtDate(a.updatedAt)}${a.submittedAt ? ` · submitted ${fmtDate(a.submittedAt)}` : ''}`}
        actions={
          <>
            <button className="btn" onClick={() => navigate(-1)}>Back</button>
            {can.edit ? <button className="btn" onClick={() => setEditing(true)}>Correct answers</button> : null}
            {can.assign ? <button className="btn" onClick={() => setAssigning(true)}>Assign</button> : null}
            {can.delete ? <button className="btn danger" onClick={() => setConfirm('delete')}>Move to trash</button> : null}
            {can.restore ? <button className="btn" onClick={() => setConfirm('restore')}>Restore</button> : null}
            {can.purge ? <button className="btn danger" onClick={() => setConfirm('purge')}>Delete permanently</button> : null}
          </>
        }
      />
      <div className="grid" style={{ alignItems: 'start' }}>
        <div className="stack" style={{ gridColumn: 'span 4' }}>
          {d.data.pages.map((p) => (
            <Card key={p.id} title={p.title}>
              {p.sections.map((sec) => (
                <div key={sec.id} className="stack tight mb">
                  {sec.title ? <strong className="small muted">{sec.title}</strong> : null}
                  <dl className="kv">
                    {sec.fields.map((f) => (
                      <FieldRow key={f.key} f={f} openDoc={can.documents ? openDoc : undefined} />
                    ))}
                  </dl>
                </div>
              ))}
            </Card>
          ))}
          {d.data.otherAnswers.length ? (
            <Card title="Answers of earlier versions">
              <dl className="kv">{d.data.otherAnswers.map((o) => <Fragment key={o.key}><dt>{o.label}</dt><dd>{o.text || '—'}</dd></Fragment>)}</dl>
            </Card>
          ) : null}
        </div>
        <div className="stack" style={{ gridColumn: 'span 2' }}>
          <Card title="Status">
            <dl className="kv compact">
              <dt>Candidate</dt>
              <dd>{a.candidate ? [a.candidate.name, a.candidate.email, a.candidate.mobile].filter(Boolean).join(' · ') : 'Anonymous'}</dd>
              <dt>Progress</dt>
              <dd><Progress value={a.progressPercent} /></dd>
              <dt>Review</dt>
              <dd>
                {can.changeStatus ? (
                  <select
                    className="inp"
                    aria-label="Review status"
                    value={a.reviewStatus ?? ''}
                    onChange={(e) => {
                      const next = e.target.value || null;
                      /* The select shows the saved status until this is confirmed. */
                      ask({
                        title: 'Change the review status',
                        confirmLabel: 'Change status',
                        body: (
                          <>
                            <p>
                              From <strong>{a.reviewStatus ?? 'New'}</strong> to <strong>{next ?? 'New'}</strong>.
                            </p>
                            {next ? <p className="small muted mt">If the “Application status change” notification is switched on, the applicant gets an e-mail about it.</p> : null}
                          </>
                        ),
                        run: async () => {
                          await sapi(`/manage/applications/${a.id}/status`, { method: 'POST', body: { reviewStatus: next } });
                          toast('Status changed');
                          d.reload();
                        },
                      });
                    }}
                  >
                    <option value="">New</option>
                    {d.data.statuses.map((x) => <option key={x}>{x}</option>)}
                  </select>
                ) : (a.reviewStatus ?? 'New')}
              </dd>
              <dt>Assigned to</dt>
              <dd>{d.data.assignees.length ? d.data.assignees.map((x) => x.name).join(', ') : '—'}</dd>
            </dl>
          </Card>
          {a.progress.pages?.length ? (
            <Card title="Pages">
              <div className="stack tight">
                {a.progress.pages.map((p) => (
                  <div key={p.id} className="row between small">
                    <span>{p.title}</span>
                    <Badge tone={p.status === 'complete' ? 'green' : p.status === 'in_progress' ? 'amber' : undefined}>{p.status.replace('_', ' ')}</Badge>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}
          <Card title="History">
            {d.data.history.length ? (
              <ol className="stack tight" style={{ paddingLeft: 18, margin: 0 }}>
                {d.data.history.map((h) => (
                  <li key={h.seq} className="small">
                    <strong>{h.kind.toLowerCase()}</strong> · {fmtDate(h.created_at)} · {h.actor_label ?? 'System'}
                    {h.changes.filter((c) => c.from !== undefined || c.to !== undefined).map((c, i) => (
                      <div key={i} className="muted">{c.label}: {c.from ?? '—'} → {c.to ?? '—'}</div>
                    ))}
                  </li>
                ))}
              </ol>
            ) : <p className="small muted">No changes after submission.</p>}
          </Card>
        </div>
      </div>
      {editing ? <EditDialog id={a.id} revision={a.revision} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); d.reload(); toast('Application updated'); }} /> : null}
      {assigning ? <AssignDialog id={a.id} current={d.data.assignees.map((x) => x.membership_id)} onClose={() => setAssigning(false)} onSaved={() => { setAssigning(false); d.reload(); }} /> : null}
      {confirm ? (
        <Confirm
          title={confirm === 'delete' ? 'Move to trash' : confirm === 'restore' ? 'Restore' : 'Delete permanently'}
          danger={confirm !== 'restore'}
          confirmLabel={confirm === 'delete' ? 'Move to trash' : confirm === 'restore' ? 'Restore' : 'Delete permanently'}
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            if (confirm === 'delete') await sapi(`/manage/applications/${a.id}`, { method: 'DELETE' });
            else if (confirm === 'restore') await sapi(`/manage/applications/${a.id}/restore`, { method: 'POST' });
            else { await sapi(`/manage/trash/${a.id}`, { method: 'DELETE' }); navigate('/manage/trash'); return; }
            d.reload();
          }}
        >
          {confirm === 'purge' ? 'The application and its files are deleted for good. This cannot be undone.' : confirm === 'delete' ? 'It can be restored from the trash.' : 'The application comes back to the listing.'}
        </Confirm>
      ) : null}
      {askDialog}
      <span hidden>{s.generation}</span>
    </>
  );
}

function FieldRow({ f, openDoc }: { f: Detail['pages'][number]['sections'][number]['fields'][number]; openDoc?: (id: string) => void }) {
  return (
    <Fragment>
      <dt>{f.label}{f.level === 'masked' ? <> <Badge tone="amber">masked</Badge></> : null}</dt>
      <dd>
        {f.type === 'repeater' && Array.isArray(f.value) ? (
          <div className="stack tight">
            {(f.value as Record<string, unknown>[]).map((row, i) => (
              <div key={i} className="small">{f.repeater?.fields.map((c) => `${c.label}: ${row[c.key] ?? '—'}`).join(' · ')}</div>
            ))}
          </div>
        ) : f.documents.length ? (
          <div className="doc-list">
            {f.documents.map((doc) => (
              <div key={doc.id} className="doc">
                <span className="grow">{doc.original_name}</span>
                {openDoc ? <button className="btn sm" onClick={() => openDoc(doc.id)}>Open</button> : null}
              </div>
            ))}
          </div>
        ) : (f.text || '—')}
      </dd>
    </Fragment>
  );
}

function EditDialog({ id, revision, onClose, onSaved }: { id: string; revision: number; onClose: () => void; onSaved: () => void }) {
  const data = useAsync(async () => {
    const r = await sapi<Detail>(`/manage/applications/${id}`);
    const app = r.data;
    const answers: Answers = {};
    const editable = new Set<string>();
    for (const p of app.pages) for (const sec of p.sections) for (const f of sec.fields) {
      if (f.value !== null && f.value !== undefined) answers[f.key] = f.value;
      if (f.level === 'edit') editable.add(f.key);
    }
    return { schema: app.editing?.schema ?? null, masters: app.editing?.masters ?? {}, answers, editable };
  }, [id]);
  const [answers, setAnswers] = useState<Answers | null>(null);
  const [changed, setChanged] = useState<Record<string, AnswerValue>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<unknown>(null);
  const current = answers ?? data.data?.answers ?? {};
  return (
    <Modal title="Correct answers" wide onClose={onClose} actions={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!Object.keys(changed).length} onClick={async () => { setError(null); try { await sapi(`/manage/applications/${id}`, { method: 'PATCH', body: { answers: changed, revision } }); onSaved(); } catch (e) { setError(e); if (e instanceof ApiError) setErrors(e.fields()); } }}>Save corrections</button></>}>
      {data.error ? <ErrorBox error={data.error} /> : !data.data ? <Spinner /> : !data.data.schema ? (
        <Notice tone="warn">This application cannot be corrected.</Notice>
      ) : (
        <>
          <p className="small muted mb">Only the fields your role may edit can be changed. Every change is checked like the candidate's answers and kept in the history.</p>
          <FormRenderer schema={data.data.schema} masters={data.data.masters} answers={current} errors={errors} today={new Date().toISOString().slice(0, 10)} pageId="all" editableKeys={data.data.editable} onChange={(k, v) => { setAnswers({ ...current, [k]: v }); setChanged((c) => ({ ...c, [k]: v })); }} />
        </>
      )}
      <ErrorBox error={error} />
    </Modal>
  );
}

function AssignDialog({ id, current, onClose, onSaved }: { id: string; current: string[]; onClose: () => void; onSaved: () => void }) {
  const members = useAsync(async () => (await sapi<{ membership_id: string; name: string; email: string; status: string }[]>('/manage/members')).data, []);
  const [chosen, setChosen] = useState<string[]>(current);
  const [error, setError] = useState<unknown>(null);
  return (
    <Modal title="Assign application" onClose={onClose} actions={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={async () => { try { await sapi(`/manage/applications/${id}/assignees`, { method: 'PUT', body: { membershipIds: chosen } }); onSaved(); } catch (e) { setError(e); } }}>Save</button></>}>
      {members.error ? <Notice tone="warn">You need permission to see users to assign applications.</Notice> : !members.data ? <Spinner /> : (
        <div className="stack tight">
          {members.data.filter((m) => m.status === 'ACTIVE').map((m) => (
            <label key={m.membership_id} className="check"><input type="checkbox" checked={chosen.includes(m.membership_id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, m.membership_id] : chosen.filter((x) => x !== m.membership_id))} /> {m.name} <span className="muted small">{m.email}</span></label>
          ))}
        </div>
      )}
      <ErrorBox error={error} />
    </Modal>
  );
}

export { Field };
