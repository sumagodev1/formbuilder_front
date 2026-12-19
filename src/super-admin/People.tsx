import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { downloadFile, keys, type PageMeta } from '../api';
import { Badge, Empty, ErrorBox, Field, fmtDate, Modal, Notice, PageHead, Pager, Spinner, useAsync, useConfirm, useToast } from '../components/ui';
import { ActionMenu, papi, Stat } from './admin-shared';
import { DescriptionField } from '../components/DescriptionField';

/*
 * People: every applicant of every project, in one list the Super Admin filters, sorts and exports. What can be filtered
 * and shown comes from People settings (PeopleSettings.tsx): the server sends the People fields, their conditions and
 * their values, and does all filtering, sorting and paging; this page only keeps the choices.
 */

export type FieldType = 'text' | 'number' | 'date' | 'choice' | 'boolean';
export interface PeopleField {
  id: string;
  label: string;
  type: FieldType;
  filter: boolean;
  quick: boolean;
  column: boolean;
  core: string | null;
  auto: boolean;
  sensitive: boolean;
}
interface SystemField {
  id: string;
  label: string;
  type: FieldType;
}
interface ProjectRef {
  id: string;
  name: string;
  code: string | null;
  status: string;
}
interface FieldsInfo {
  fields: PeopleField[];
  system: SystemField[];
  operators: Record<FieldType, string[]>;
  projects: ProjectRef[];
  pending: number;
}
type Value = string | number | (string | number)[];
export interface Cond {
  field: string;
  op: string;
  value?: Value;
}
interface Row {
  personId: string;
  code: string;
  applicationId: string;
  applicationNumber: string;
  submittedAt: string;
  status: string | null;
  project: ProjectRef;
  form: { id: string; name: string };
  applications: number;
  matched: number;
  values: Record<string, string | null>;
}
interface Counts {
  people: number;
  applications: number;
  projects: number;
}
interface ListMeta extends PageMeta {
  counts: Counts;
  totals: Counts & { duplicates: number };
  pending: number;
}
interface ViewState {
  projects?: string[];
  search?: string;
  quick?: Cond[];
  conditions?: Cond[];
  match?: 'all' | 'any';
  duplicates?: boolean;
  rows?: 'people' | 'applications';
  columns?: string[];
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
  limit?: number;
}
interface SavedView {
  id: string;
  name: string;
  description: string | null;
  state: ViewState;
  createdBy: string | null;
  updatedBy: string | null;
  updatedAt: string;
}

/* ------------------------------------------------------------------------------------------------------ wording */

export const OP_LABELS: Record<string, string> = {
  contains: 'contains',
  notContains: 'does not contain',
  equals: 'equals',
  startsWith: 'starts with',
  empty: 'is empty',
  notEmpty: 'is not empty',
  eq: 'equals',
  gt: 'is greater than',
  lt: 'is less than',
  between: 'is between',
  on: 'is on',
  before: 'is before',
  after: 'is after',
  is: 'is',
  isNot: 'is not',
  anyOf: 'is any of',
  yes: 'is Yes',
  no: 'is No',
};
const NO_VALUE = new Set(['empty', 'notEmpty', 'yes', 'no']);
const LOW_DATE = '1900-01-01';
const HIGH_DATE = '2999-12-31';
const HUGE = 1e15;

const SYSTEM_COLUMNS: { id: string; label: string; sortable: boolean }[] = [
  { id: '@code', label: 'Person ID', sortable: true },
  { id: '@project', label: 'Applied project', sortable: true },
  { id: '@form', label: 'Form', sortable: true },
  { id: '@number', label: 'Application number', sortable: true },
  { id: '@date', label: 'Application date', sortable: true },
  { id: '@status', label: 'Application status', sortable: true },
  { id: '@applications', label: 'Applications', sortable: false },
];
/* Person ID, the People fields in settings order, then the application. */
const columnOrder = (fields: PeopleField[]) => ['@code', ...fields.map((f) => f.id), '@project', '@form', '@number', '@date', '@status', '@applications'];
const defaultColumns = (fields: PeopleField[]) => ['@code', ...fields.filter((f) => f.column).map((f) => f.id), '@project', '@date', '@status'];
const columnLabel = (id: string, fields: PeopleField[]) => SYSTEM_COLUMNS.find((c) => c.id === id)?.label ?? fields.find((f) => f.id === id)?.label ?? id;

const yesNo = (v: string | null | undefined) => (v == null || v === '' ? null : ['true', 'yes', 'y', '1'].includes(v.toLowerCase()) ? 'Yes' : 'No');
export const StatusBadge = ({ status }: { status: string | null }) => (status ? <Badge tone="indigo">{status}</Badge> : <Badge tone="blue">New</Badge>);

/* What a condition says, in words: "City is any of Nashik, Pune". */
function describe(c: Cond, info: FieldsInfo): string {
  const f = info.system.find((s) => s.id === c.field) ?? info.fields.find((x) => x.id === c.field);
  const values = (Array.isArray(c.value) ? c.value : c.value === undefined ? [] : [c.value]).map((v) =>
    c.field === '@project' ? (info.projects.find((p) => p.id === v)?.name ?? String(v)) : String(v),
  );
  const shown = c.op === 'between' ? `${values[0] ?? '…'} and ${values[1] ?? '…'}` : values.join(', ');
  return `${f?.label ?? c.field} ${OP_LABELS[c.op] ?? c.op}${NO_VALUE.has(c.op) ? '' : ` ${shown}`}`;
}

/* ------------------------------------------------------------------------------------------------------- state */

interface ListState {
  projects: string[];
  search: string;
  status: string;
  from: string;
  to: string;
  /* Quick filters by People field: a value, yes/no, or [from, to]. */
  quick: Record<string, string | [string, string]>;
  conditions: Cond[];
  match: 'all' | 'any';
  duplicates: boolean;
  rows: 'people' | 'applications';
  /* null: the columns of People settings. */
  columns: string[] | null;
  sortBy: string;
  sortOrder: 'ASC' | 'DESC';
  limit: number;
  page: number;
  viewId: string | null;
}
const BLANK: ListState = {
  projects: [],
  search: '',
  status: '',
  from: '',
  to: '',
  quick: {},
  conditions: [],
  match: 'all',
  duplicates: false,
  rows: 'people',
  columns: null,
  sortBy: '@date',
  sortOrder: 'DESC',
  limit: 25,
  page: 1,
  viewId: null,
};
/* Kept for the tab: back from a profile, the list is as it was. */
const STORE = 'fb.people.list';
const load = (): ListState => {
  try {
    return { ...BLANK, ...(JSON.parse(sessionStorage.getItem(STORE) ?? '{}') as Partial<ListState>) };
  } catch {
    return BLANK;
  }
};

/* The quick filters as the conditions the server takes (all must match). */
function quickConditions(s: ListState, info: FieldsInfo): Cond[] {
  const out: Cond[] = [];
  if (s.status) out.push({ field: '@status', op: 'is', value: s.status });
  if (s.from || s.to) out.push({ field: '@date', op: 'between', value: [s.from || LOW_DATE, s.to || HIGH_DATE] });
  for (const [id, v] of Object.entries(s.quick)) {
    const f = info.fields.find((x) => x.id === id && x.filter);
    if (!f) continue;
    if (Array.isArray(v)) {
      const [a, b] = v;
      if (!a && !b) continue;
      if (f.type === 'number') out.push({ field: id, op: 'between', value: [a === '' ? -HUGE : Number(a), b === '' ? HUGE : Number(b)] });
      else out.push({ field: id, op: 'between', value: [a || LOW_DATE, b || HIGH_DATE] });
    } else if (v) out.push(f.type === 'boolean' ? { field: id, op: v } : { field: id, op: 'anyOf', value: [v] });
  }
  return out;
}

function criteriaOf(s: ListState, info: FieldsInfo) {
  return {
    projects: s.projects,
    ...(s.search.trim() ? { search: s.search.trim() } : {}),
    quick: quickConditions(s, info),
    conditions: s.conditions,
    match: s.match,
    duplicates: s.duplicates,
    rows: s.rows,
  };
}

/* A saved view back into the list's choices (quick filters it cannot show stay conditions). */
function fromView(v: SavedView, info: FieldsInfo): ListState {
  const st = v.state;
  const s: ListState = { ...BLANK, viewId: v.id, projects: st.projects ?? [], search: st.search ?? '', match: st.match ?? 'all', duplicates: !!st.duplicates, rows: st.rows ?? 'people' };
  s.conditions = [...(st.conditions ?? [])];
  s.columns = st.columns ?? null;
  s.sortBy = st.sortBy ?? '@date';
  s.sortOrder = st.sortOrder ?? 'DESC';
  s.limit = st.limit ?? 25;
  const extra: Cond[] = [];
  for (const q of st.quick ?? []) {
    const vals = Array.isArray(q.value) ? q.value.map(String) : q.value === undefined ? [] : [String(q.value)];
    const f = info.fields.find((x) => x.id === q.field);
    if (q.field === '@status' && q.op === 'is') s.status = vals[0] ?? '';
    else if (q.field === '@date' && q.op === 'between') {
      s.from = vals[0] === LOW_DATE ? '' : (vals[0] ?? '');
      s.to = vals[1] === HIGH_DATE ? '' : (vals[1] ?? '');
    } else if (f?.quick && q.op === 'anyOf' && vals.length === 1) s.quick[q.field] = vals[0]!;
    else if (f?.quick && (q.op === 'yes' || q.op === 'no')) s.quick[q.field] = q.op;
    else if (f?.quick && q.op === 'between') s.quick[q.field] = [Math.abs(Number(vals[0])) === HUGE || vals[0] === LOW_DATE ? '' : vals[0]!, Math.abs(Number(vals[1])) === HUGE || vals[1] === HIGH_DATE ? '' : vals[1]!];
    else extra.push(q);
  }
  /* Quick filters must all match: with "any" they cannot join the conditions, so they stay as they are. */
  if (extra.length) s.conditions = s.match === 'all' ? [...extra, ...s.conditions] : s.conditions;
  return s;
}

function toView(s: ListState, info: FieldsInfo): ViewState {
  return { ...criteriaOf(s, info), ...(s.columns ? { columns: s.columns } : {}), sortBy: s.sortBy, sortOrder: s.sortOrder, limit: s.limit };
}

/* ------------------------------------------------------------------------------------------------------- values */

interface Choice {
  value: string;
  label: string;
  count: number;
}
const valueCache = new Map<string, Promise<Choice[]>>();
/* The values a field has (most used first), for choices and suggestions. */
function useValues(fieldId: string | null, projects: string[]) {
  const key = fieldId ? `${fieldId}|${projects.join(',')}` : '';
  return useAsync(async () => {
    if (!fieldId) return [] as Choice[];
    let p = valueCache.get(key);
    if (!p) {
      p = papi<Choice[]>(`/platform/people/fields/${encodeURIComponent(fieldId)}/values`, { query: { projects: projects.join(',') || undefined } }).then((r) => r.data);
      valueCache.set(key, p);
      p.catch(() => valueCache.delete(key));
    }
    return p;
  }, [key]);
}

/* Ticks among the values of a field. */
function MultiPick({ fieldId, projects, value, onChange, label }: { fieldId: string; projects: string[]; value: string[]; onChange: (v: string[]) => void; label: string }) {
  const opts = useValues(fieldId, projects);
  const [q, setQ] = useState('');
  const shown = (opts.data ?? []).filter((o) => !q || o.label.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="value-pick" role="group" aria-label={label}>
      {(opts.data?.length ?? 0) > 8 ? <input className="inp sm" type="search" placeholder="Find a value" value={q} onChange={(e) => setQ(e.target.value)} aria-label={`Find a value of ${label}`} /> : null}
      <div className="value-pick-list">
        {opts.data === null ? <Spinner /> : shown.length ? shown.map((o) => (
          <label key={o.value} className="check small">
            <input type="checkbox" checked={value.includes(o.value)} onChange={(e) => onChange(e.target.checked ? [...value, o.value] : value.filter((x) => x !== o.value))} />
            <span className="grow">{o.label}</span> <span className="muted">{o.count}</span>
          </label>
        )) : <span className="small muted">No values{q ? ' match' : ' yet'}</span>}
      </div>
    </div>
  );
}

/* The value of one condition, as its field and condition need it. */
function ValueInput({ cond, type, info, projects, onChange }: { cond: Cond; type: FieldType; info: FieldsInfo; projects: string[]; onChange: (v: Value | undefined) => void }) {
  const field = cond.field;
  const label = info.system.find((s) => s.id === field)?.label ?? info.fields.find((f) => f.id === field)?.label ?? field;
  const list = Array.isArray(cond.value) ? cond.value.map(String) : cond.value === undefined ? [] : [String(cond.value)];
  const suggestions = useValues(!NO_VALUE.has(cond.op) && (type === 'text' || type === 'choice') && field !== '@project' ? field : null, projects);
  if (NO_VALUE.has(cond.op)) return null;
  if (field === '@project') {
    if (cond.op === 'anyOf')
      return (
        <div className="value-pick" role="group" aria-label="Projects">
          <div className="value-pick-list">
            {info.projects.map((p) => (
              <label key={p.id} className="check small">
                <input type="checkbox" checked={list.includes(p.id)} onChange={(e) => onChange(e.target.checked ? [...list, p.id] : list.filter((x) => x !== p.id))} /> <span className="grow">{p.name}</span> <span className="muted">{p.code}</span>
              </label>
            ))}
          </div>
        </div>
      );
    return (
      <select className="inp" value={list[0] ?? ''} onChange={(e) => onChange(e.target.value || undefined)} aria-label={`${label} value`}>
        <option value="">Choose a project</option>
        {info.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    );
  }
  const input = type === 'number' ? 'number' : type === 'date' ? 'date' : 'text';
  if (cond.op === 'between')
    return (
      <span className="row nowrap" style={{ gap: 6 }}>
        <input className="inp" type={input} value={list[0] ?? ''} onChange={(e) => onChange([e.target.value, list[1] ?? ''])} aria-label={`${label} from`} />
        <span className="muted small">and</span>
        <input className="inp" type={input} value={list[1] ?? ''} onChange={(e) => onChange([list[0] ?? '', e.target.value])} aria-label={`${label} to`} />
      </span>
    );
  if (cond.op === 'anyOf') return <MultiPick fieldId={field} projects={projects} value={list} onChange={(v) => onChange(v)} label={label} />;
  if (type === 'choice' && (suggestions.data?.length ?? 0) > 0)
    return (
      <select className="inp" value={list[0] ?? ''} onChange={(e) => onChange(e.target.value || undefined)} aria-label={`${label} value`}>
        <option value="">Choose a value</option>
        {list[0] && !suggestions.data!.some((o) => o.value === list[0]) ? <option value={list[0]}>{list[0]}</option> : null}
        {suggestions.data!.map((o) => <option key={o.value} value={o.value}>{o.label} ({o.count})</option>)}
      </select>
    );
  const listId = `values-${field.replace(/[^a-z0-9_]/gi, '')}`;
  return (
    <>
      <input className="inp" type={input} value={list[0] ?? ''} list={input === 'text' ? listId : undefined} onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)} aria-label={`${label} value`} placeholder="Value" />
      {input === 'text' && suggestions.data?.length ? (
        <datalist id={listId}>{suggestions.data.slice(0, 50).map((o) => <option key={o.value} value={o.value} />)}</datalist>
      ) : null}
    </>
  );
}

/* ----------------------------------------------------------------------------------------------- filter builder */

const typeOf = (id: string, info: FieldsInfo): FieldType | null => info.system.find((s) => s.id === id)?.type ?? info.fields.find((f) => f.id === id)?.type ?? null;
const complete = (c: Cond) => {
  if (NO_VALUE.has(c.op)) return true;
  const list = Array.isArray(c.value) ? c.value.filter((v) => v !== '') : c.value === undefined || c.value === '' ? [] : [c.value];
  return c.op === 'between' ? list.length === 2 : list.length > 0;
};

function FilterBuilder({ info, projects, conditions, match, onApply, onClose }: { info: FieldsInfo; projects: string[]; conditions: Cond[]; match: 'all' | 'any'; onApply: (c: Cond[], m: 'all' | 'any') => void; onClose: () => void }) {
  const filters = info.fields.filter((f) => f.filter);
  const first = filters[0]?.id ?? '@status';
  const blank = (): Cond => {
    const t = typeOf(first, info) ?? 'text';
    return { field: first, op: info.operators[t][0]! };
  };
  const [rows, setRows] = useState<Cond[]>(conditions.length ? conditions : [blank()]);
  const [m, setM] = useState(match);
  const [tried, setTried] = useState(false);
  const set = (i: number, c: Cond) => setRows(rows.map((r, j) => (j === i ? c : r)));
  const apply = () => {
    setTried(true);
    if (rows.some((r) => !complete(r))) return;
    onApply(rows, m);
  };
  return (
    <Modal
      title="Advanced filters"
      wide
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn primary" onClick={apply}>Apply filters</button>
        </>
      }
    >
      <p className="small muted mb">
        Show people whose applications match{' '}
        <select className="inp sm inline" value={m} onChange={(e) => setM(e.target.value as 'all' | 'any')} aria-label="Match">
          <option value="all">all (AND)</option>
          <option value="any">any (OR)</option>
        </select>{' '}
        of these conditions. The project, search and quick filters above the list always apply as well.
      </p>
      <ol className="cond-list">
        {rows.map((c, i) => {
          const t = typeOf(c.field, info) ?? 'text';
          const missing = tried && !complete(c);
          return (
            <li key={i} className={`cond-row ${missing ? 'invalid' : ''}`}>
              <span className="cond-join small muted">{i === 0 ? 'Where' : m === 'all' ? 'and' : 'or'}</span>
              <select className="inp" value={c.field} aria-label={`Condition ${i + 1}: field`} onChange={(e) => {
                const nt = typeOf(e.target.value, info) ?? 'text';
                set(i, { field: e.target.value, op: info.operators[nt].includes(c.op) && nt === t ? c.op : info.operators[nt][0]! });
              }}>
                <optgroup label="Application">
                  {info.system.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </optgroup>
                <optgroup label="Applicant fields">
                  {filters.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                </optgroup>
              </select>
              <select className="inp" value={c.op} aria-label={`Condition ${i + 1}: condition`} onChange={(e) => set(i, { field: c.field, op: e.target.value, value: e.target.value === 'between' || c.op === 'between' || e.target.value === 'anyOf' || c.op === 'anyOf' ? undefined : c.value })}>
                {info.operators[t].map((op) => <option key={op} value={op}>{OP_LABELS[op] ?? op}</option>)}
              </select>
              <span className="cond-value">
                <ValueInput cond={c} type={t} info={info} projects={projects} onChange={(v) => set(i, { ...c, value: v })} />
              </span>
              <button type="button" className="btn ghost sm" aria-label={`Remove condition ${i + 1}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}>Remove</button>
              {missing ? <span className="err cond-err">Enter a value</span> : null}
            </li>
          );
        })}
      </ol>
      {!rows.length ? <p className="small muted">No conditions: every applicant is shown.</p> : null}
      <div className="row mt">
        <button type="button" className="btn sm" onClick={() => setRows([...rows, blank()])}>+ Add condition</button>
        {rows.length ? <button type="button" className="btn ghost sm" onClick={() => setRows([])}>Clear all</button> : null}
      </div>
    </Modal>
  );
}

/* --------------------------------------------------------------------------------------------------- quick bar */

function QuickFilter({ f, value, projects, onChange }: { f: PeopleField; value: string | [string, string] | undefined; projects: string[]; onChange: (v: string | [string, string] | undefined) => void }) {
  const opts = useValues(f.type === 'choice' || f.type === 'text' ? f.id : null, projects);
  if (f.type === 'boolean')
    return (
      <select className="inp" style={{ width: 150 }} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value || undefined)} aria-label={f.label}>
        <option value="">{f.label}: any</option>
        <option value="yes">{f.label}: Yes</option>
        <option value="no">{f.label}: No</option>
      </select>
    );
  if (f.type === 'number' || f.type === 'date') {
    const [a, b] = Array.isArray(value) ? value : ['', ''];
    const t = f.type === 'number' ? 'number' : 'date';
    return (
      <span className="row nowrap small muted" style={{ gap: 6 }}>
        {f.label}
        <input className="inp" style={{ width: t === 'date' ? 150 : 90 }} type={t} value={a} onChange={(e) => onChange([e.target.value, b])} aria-label={`${f.label} from`} />
        –
        <input className="inp" style={{ width: t === 'date' ? 150 : 90 }} type={t} value={b} onChange={(e) => onChange([a, e.target.value])} aria-label={`${f.label} to`} />
      </span>
    );
  }
  const v = typeof value === 'string' ? value : '';
  return (
    <select className="inp" style={{ width: 170 }} value={v} onChange={(e) => onChange(e.target.value || undefined)} aria-label={f.label}>
      <option value="">Any {f.label.toLowerCase()}</option>
      {v && !opts.data?.some((o) => o.value === v) ? <option value={v}>{v}</option> : null}
      {opts.data?.map((o) => <option key={o.value} value={o.value}>{o.label} ({o.count})</option>)}
    </select>
  );
}

/* Projects: all, or the ones ticked. */
function ProjectPick({ projects, value, onChange }: { projects: ProjectRef[]; value: string[]; onChange: (v: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const names = value.map((id) => projects.find((p) => p.id === id)?.name ?? id);
  const shown = projects.filter((p) => !q || `${p.name} ${p.code ?? ''}`.toLowerCase().includes(q.toLowerCase()));
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const outside = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('.project-pick')) setOpen(false); };
    document.addEventListener('keydown', esc);
    document.addEventListener('mousedown', outside);
    return () => { document.removeEventListener('keydown', esc); document.removeEventListener('mousedown', outside); };
  }, [open]);
  return (
    <div className="multi-filter project-pick">
      <button type="button" className="inp multi-filter-toggle" style={{ width: 220 }} aria-haspopup="true" aria-expanded={open} aria-label={`Projects: ${value.length ? names.join(', ') : 'All projects'}`} onClick={() => setOpen(!open)}>
        <span className="grow">{!value.length ? 'All projects' : value.length === 1 ? names[0] : `${value.length} projects`}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open ? (
        <div className="multi-filter-menu" role="group" aria-label="Projects">
          {projects.length > 8 ? <input className="inp sm" type="search" placeholder="Find a project" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a project" /> : null}
          <label className="check small"><input type="checkbox" checked={!value.length} onChange={() => onChange([])} /> <strong>All projects</strong></label>
          {shown.map((p) => (
            <label key={p.id} className="check small">
              <input type="checkbox" checked={value.includes(p.id)} onChange={(e) => onChange(e.target.checked ? [...value, p.id] : value.filter((x) => x !== p.id))} />
              <span className="grow">{p.name}</span> <span className="muted">{p.code}</span>
            </label>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------- columns, export */

function ColumnsDialog({ fields, value, onSave, onClose }: { fields: PeopleField[]; value: string[]; onSave: (v: string[] | null) => void; onClose: () => void }) {
  const [shown, setShown] = useState(value);
  const order = columnOrder(fields);
  return (
    <Modal
      title="Columns"
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn ghost" onClick={() => onSave(null)}>Default columns</button>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn primary" disabled={!shown.length} onClick={() => onSave(order.filter((id) => shown.includes(id)))}>Show these columns</button>
        </>
      }
    >
      <p className="small muted mb">The People fields and their order are set in People settings.</p>
      <div className="column-pick">
        {order.map((id) => (
          <label key={id} className="check small">
            <input type="checkbox" checked={shown.includes(id)} onChange={(e) => setShown(e.target.checked ? [...shown, id] : shown.filter((x) => x !== id))} /> {columnLabel(id, fields)}
          </label>
        ))}
      </div>
    </Modal>
  );
}

function ExportDialog({ fields, columns, total, rows, run, onClose }: { fields: PeopleField[]; columns: string[]; total: number; rows: 'people' | 'applications'; run: (format: 'XLSX' | 'CSV', columns: string[]) => Promise<void>; onClose: () => void }) {
  const [format, setFormat] = useState<'XLSX' | 'CSV'>('XLSX');
  const [chosen, setChosen] = useState(columns);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const order = columnOrder(fields);
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      await run(format, order.filter((id) => chosen.includes(id)));
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title="Export people"
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn primary" disabled={busy || !chosen.length || !total} onClick={go}>{busy ? 'Exporting…' : `Export ${total} ${rows === 'people' ? (total === 1 ? 'person' : 'people') : total === 1 ? 'application' : 'applications'}`}</button>
        </>
      }
    >
      <p className="small muted mb">Only the {rows === 'people' ? 'people' : 'applications'} that match the current filters, sorted as the list is.</p>
      <div className="seg mb" role="group" aria-label="File format">
        <button type="button" className={format === 'XLSX' ? 'active' : ''} aria-pressed={format === 'XLSX'} onClick={() => setFormat('XLSX')}>Excel (.xlsx)</button>
        <button type="button" className={format === 'CSV' ? 'active' : ''} aria-pressed={format === 'CSV'} onClick={() => setFormat('CSV')}>CSV</button>
      </div>
      <div className="label small mb">Columns</div>
      <div className="column-pick">
        {order.map((id) => (
          <label key={id} className="check small">
            <input type="checkbox" checked={chosen.includes(id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, id] : chosen.filter((x) => x !== id))} /> {columnLabel(id, fields)}
          </label>
        ))}
      </div>
      <ErrorBox error={error} />
    </Modal>
  );
}

/* ------------------------------------------------------------------------------------------------- saved views */

function ViewDialog({ view, onSave, onClose }: { view: { name: string; description: string | null } | null; onSave: (name: string, description: string) => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState(view?.name ?? '');
  const [description, setDescription] = useState(view?.description ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await onSave(name.trim(), description.trim());
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={view ? 'Edit saved view' : 'Save this view'}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn primary" disabled={busy || !name.trim()} onClick={save}>{busy ? 'Saving…' : 'Save view'}</button>
        </>
      }
    >
      {view ? null : <p className="small muted mb">Saves the projects, search, filters, columns and sorting shown now. Every Super Admin can apply it.</p>}
      <Field label="Name" required>
        <input className="inp" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="e.g. Nashik applicants" />
      </Field>
      <DescriptionField label="Description" max={300} value={description} onChange={setDescription} placeholder="Optional" />
      <ErrorBox error={error} />
    </Modal>
  );
}

/* --------------------------------------------------------------------------------------------------------- list */

export function PlatformPeople() {
  const navigate = useNavigate();
  const toast = useToast();
  const [ask, confirmDialog] = useConfirm();
  const [s, setState] = useState<ListState>(load);
  const [dialog, setDialog] = useState<null | 'filters' | 'columns' | 'export' | 'save' | 'edit-view'>(null);
  const [searchText, setSearchText] = useState(s.search);
  const info = useAsync(async () => (await papi<FieldsInfo>('/platform/people/fields')).data, []);
  const views = useAsync(async () => (await papi<SavedView[]>('/platform/people/views')).data, []);
  useEffect(() => sessionStorage.setItem(STORE, JSON.stringify(s)), [s]);
  /* The search waits for typing to pause. */
  useEffect(() => {
    if (searchText === s.search) return;
    const t = setTimeout(() => setState((x) => ({ ...x, search: searchText, page: 1 })), 350);
    return () => clearTimeout(t);
  }, [searchText, s.search]);
  const update = (changes: Partial<ListState>, keepPage = false) => setState((x) => ({ ...x, ...changes, ...(keepPage ? {} : { page: 1 }) }));

  const fields = info.data?.fields ?? [];
  const known = new Set(columnOrder(fields));
  const columns = (s.columns ?? defaultColumns(fields)).filter((id) => known.has(id));
  const body = info.data
    ? { ...criteriaOf(s, info.data), page: s.page, limit: s.limit, sortBy: s.sortBy, sortOrder: s.sortOrder, columns: columns.filter((c) => !c.startsWith('@')) }
    : null;
  const key = JSON.stringify(body);
  const list = useAsync(async () => (body ? await papi<Row[]>('/platform/people/search', { method: 'POST', body }) : null), [key]);
  const meta = list.data?.meta as ListMeta | undefined;
  /* Earlier applications are still being added: look again shortly. */
  useEffect(() => {
    if (!meta?.pending) return;
    const t = setTimeout(list.reload, 4000);
    return () => clearTimeout(t);
  }, [list.data, meta?.pending, list.reload]);

  const quickFields = fields.filter((f) => f.quick && f.filter);
  const filtered = !!(s.projects.length || s.search || s.status || s.from || s.to || s.conditions.length || s.duplicates || Object.values(s.quick).some((v) => (Array.isArray(v) ? v.some(Boolean) : !!v)));
  const clear = () => {
    setSearchText('');
    setState((x) => ({ ...BLANK, columns: x.columns, sortBy: x.sortBy, sortOrder: x.sortOrder, limit: x.limit, rows: x.rows }));
  };
  const current = views.data?.find((v) => v.id === s.viewId) ?? null;
  const sortBy = (id: string) => update({ sortBy: id, sortOrder: s.sortBy === id && s.sortOrder === 'DESC' ? 'ASC' : 'DESC' }, false);

  if (!info.data) return info.error ? <ErrorBox error={info.error} /> : <Spinner />;
  const i = info.data;
  const statusValues = <StatusOptions projects={s.projects} value={s.status} onChange={(v) => update({ status: v })} />;

  const saveView = async (name: string, description: string, id?: string) => {
    const payload = { name, description: description || null, state: toView(s, i) };
    const r = id ? await papi<SavedView>(`/platform/people/views/${id}`, { method: 'PUT', body: payload }) : await papi<SavedView>('/platform/people/views', { method: 'POST', body: payload });
    toast(r.message);
    views.reload();
    update({ viewId: r.data.id }, true);
  };
  const viewItems = [
    ...(views.data ?? []).map((v) => ({ label: v.id === s.viewId ? `✓ ${v.name}` : v.name, onClick: () => { const next = fromView(v, i); setSearchText(next.search); setState(next); } })),
    { label: 'Save current view as new…', onClick: () => setDialog('save') },
    { label: `Update “${current?.name ?? ''}” with these filters`, hidden: !current, onClick: () => current && void saveView(current.name, current.description ?? '', current.id).catch((e: Error) => toast(e.message)) },
    { label: `Rename “${current?.name ?? ''}”…`, hidden: !current, onClick: () => setDialog('edit-view') },
    {
      label: `Delete “${current?.name ?? ''}”`,
      danger: true,
      hidden: !current,
      onClick: () =>
        current &&
        ask({
          title: 'Delete saved view',
          body: <>Delete the saved view <strong>{current.name}</strong> for every Super Admin? The people are not affected.</>,
          confirmLabel: 'Delete view',
          danger: true,
          run: async () => {
            const r = await papi(`/platform/people/views/${current.id}`, { method: 'DELETE' });
            toast(r.message);
            update({ viewId: null }, true);
            views.reload();
          },
        }),
    },
  ];
  const chips: { text: string; remove: () => void }[] = [
    ...s.conditions.map((c, n) => ({ text: describe(c, i), remove: () => update({ conditions: s.conditions.filter((_, j) => j !== n) }) })),
  ];
  const counts = meta?.counts;
  const totals = meta?.totals;
  const unit = s.rows === 'people' ? 'people' : 'applications';

  return (
    <>
      <PageHead
        title="People"
        sub="Every applicant of every project in one place: one person, all their applications."
        actions={
          <>
            <Link className="btn" to="/super-admin/people/settings">People settings</Link>
            <button type="button" className="btn primary" onClick={() => setDialog('export')} disabled={!meta?.total}>Export</button>
          </>
        }
      />
      {meta?.pending ? (
        <div className="mb">
          <Notice tone="info">Adding earlier applications to People: {meta.pending} still to go. The list updates as they are added.</Notice>
        </div>
      ) : null}
      {totals ? (
        <div className="stats mb">
          <Stat label="People" value={totals.people} onClick={clear} active={!filtered} />
          <Stat label="Applications" value={totals.applications} />
          <Stat label="Projects with applicants" value={totals.projects} />
          {filtered && counts ? <Stat label={`Matching ${unit}`} value={s.rows === 'people' ? counts.people : counts.applications} tone="green" /> : null}
          <Stat label="Possible duplicates" value={totals.duplicates} onClick={() => update({ duplicates: !s.duplicates })} active={s.duplicates} tone={totals.duplicates ? 'amber' : undefined} />
        </div>
      ) : null}
      <div className="card mb people-toolbar">
        <div className="row filters">
          <input className="inp" style={{ width: 260 }} type="search" placeholder="Search name, mobile, e-mail, Person ID…" value={searchText} onChange={(e) => setSearchText(e.target.value)} aria-label="Search people" />
          <ProjectPick projects={i.projects} value={s.projects} onChange={(v) => update({ projects: v })} />
          {statusValues}
          <span className="row nowrap small muted" style={{ gap: 6 }}>
            Applied
            <input className="inp" style={{ width: 150 }} type="date" value={s.from} max={s.to || undefined} onChange={(e) => update({ from: e.target.value })} aria-label="Applied from" />
            –
            <input className="inp" style={{ width: 150 }} type="date" value={s.to} min={s.from || undefined} onChange={(e) => update({ to: e.target.value })} aria-label="Applied to" />
          </span>
          {quickFields.map((f) => (
            <QuickFilter key={f.id} f={f} projects={s.projects} value={s.quick[f.id]} onChange={(v) => { const q = { ...s.quick }; if (v === undefined) delete q[f.id]; else q[f.id] = v; update({ quick: q }); }} />
          ))}
        </div>
        <div className="row mt people-actions">
          <button type="button" className={`btn sm ${s.conditions.length ? 'primary' : ''}`} onClick={() => setDialog('filters')}>
            Advanced filters{s.conditions.length ? ` (${s.conditions.length})` : ''}
          </button>
          <ActionMenu label={current ? `View: ${current.name}` : 'Saved views'} items={viewItems} />
          <button type="button" className="btn sm" onClick={() => setDialog('columns')}>Columns</button>
          <div className="seg" role="group" aria-label="Rows">
            <button type="button" className={s.rows === 'people' ? 'active' : ''} aria-pressed={s.rows === 'people'} onClick={() => update({ rows: 'people' })}>One row per person</button>
            <button type="button" className={s.rows === 'applications' ? 'active' : ''} aria-pressed={s.rows === 'applications'} onClick={() => update({ rows: 'applications' })}>Every application</button>
          </div>
          {filtered ? <button type="button" className="btn ghost sm" onClick={clear}>Clear all filters</button> : null}
        </div>
        {chips.length || s.duplicates ? (
          <div className="chips mt" aria-label="Conditions">
            {chips.length > 1 ? <span className="small muted">Match {s.match === 'all' ? 'all' : 'any'}:</span> : null}
            {chips.map((c) => (
              <span key={c.text} className="badge indigo">
                {c.text}
                <button type="button" className="chip-x" aria-label={`Remove filter: ${c.text}`} onClick={c.remove}>×</button>
              </span>
            ))}
            {s.duplicates ? (
              <span className="badge amber">
                Possible duplicates only
                <button type="button" className="chip-x" aria-label="Remove filter: possible duplicates" onClick={() => update({ duplicates: false })}>×</button>
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
      <ErrorBox error={list.error} />
      {!list.data ? (list.error ? null : <Spinner />) : !list.data.data.length ? (
        <div className="card">
          {filtered ? (
            <Empty title={`No ${unit} match these filters`}><button type="button" className="btn sm" onClick={clear}>Clear all filters</button></Empty>
          ) : meta?.pending ? (
            <Empty title="Adding applicants…">Earlier applications are being added to People.</Empty>
          ) : (
            <Empty title="No applicants yet">Everyone who submits an application in any project appears here.</Empty>
          )}
        </div>
      ) : (
        <div className="card flush">
          <div className="table-wrap">
            <table className="table people-table">
              <thead>
                <tr>
                  {columns.map((id) => {
                    const sortable = SYSTEM_COLUMNS.find((c) => c.id === id)?.sortable ?? true;
                    const label = columnLabel(id, fields);
                    return (
                      <th key={id} aria-sort={s.sortBy === id ? (s.sortOrder === 'ASC' ? 'ascending' : 'descending') : undefined}>
                        {sortable ? <button type="button" className="th-sort" onClick={() => sortBy(id)}>{label}{s.sortBy === id ? (s.sortOrder === 'ASC' ? ' ▲' : ' ▼') : ''}</button> : label}
                      </th>
                    );
                  })}
                  <th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {list.data.data.map((r) => (
                  <tr key={r.applicationId}>
                    {columns.map((id) => <td key={id}>{cell(id, r, fields, s.rows)}</td>)}
                    <td className="right"><button type="button" className="btn sm" onClick={() => navigate(`/super-admin/people/${r.personId}`)}>View details</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {meta ? <Pager meta={meta} onPage={(p) => update({ page: p }, true)} onLimit={(n) => update({ limit: n })} /> : null}
        </div>
      )}
      {dialog === 'filters' ? (
        <FilterBuilder info={i} projects={s.projects} conditions={s.conditions} match={s.match} onClose={() => setDialog(null)} onApply={(c, m) => { update({ conditions: c, match: m }); setDialog(null); }} />
      ) : null}
      {dialog === 'columns' ? <ColumnsDialog fields={fields} value={columns} onClose={() => setDialog(null)} onSave={(c) => { update({ columns: c }, true); setDialog(null); }} /> : null}
      {dialog === 'export' && body ? (
        <ExportDialog
          fields={fields}
          columns={columns}
          rows={s.rows}
          total={meta?.total ?? 0}
          onClose={() => setDialog(null)}
          run={async (format, cols) => {
            await downloadFile('/platform/people/export', { auth: keys.platform, method: 'POST', body: { ...criteriaOf(s, i), sortBy: s.sortBy, sortOrder: s.sortOrder, format, columns: cols } });
            toast('Export downloaded');
          }}
        />
      ) : null}
      {dialog === 'save' ? <ViewDialog view={null} onClose={() => setDialog(null)} onSave={(n, d) => saveView(n, d)} /> : null}
      {dialog === 'edit-view' && current ? (
        <ViewDialog
          view={current}
          onClose={() => setDialog(null)}
          onSave={async (n, d) => {
            const r = await papi<SavedView>(`/platform/people/views/${current.id}`, { method: 'PUT', body: { name: n, description: d || null, state: current.state } });
            toast(r.message);
            views.reload();
          }}
        />
      ) : null}
      {confirmDialog}
    </>
  );
}

function StatusOptions({ projects, value, onChange }: { projects: string[]; value: string; onChange: (v: string) => void }) {
  const opts = useValues('@status', projects);
  return (
    <select className="inp" style={{ width: 170 }} value={value} onChange={(e) => onChange(e.target.value)} aria-label="Application status">
      <option value="">Any status</option>
      {value && !opts.data?.some((o) => o.value === value) ? <option value={value}>{value}</option> : null}
      {opts.data?.map((o) => <option key={o.value} value={o.value}>{o.label}{o.count ? ` (${o.count})` : ''}</option>)}
    </select>
  );
}

function cell(id: string, r: Row, fields: PeopleField[], rows: 'people' | 'applications'): ReactNode {
  switch (id) {
    case '@code':
      return <Link className="mono" to={`/super-admin/people/${r.personId}`}>{r.code}</Link>;
    case '@project':
      return (
        <>
          {r.project.name}
          {r.project.code ? <span className="small muted"> · {r.project.code}</span> : null}
          {rows === 'people' && r.applications > 1 ? <div className="small muted">{r.applications} applications in all</div> : null}
        </>
      );
    case '@form':
      return r.form.name;
    case '@number':
      return <span className="mono small">{r.applicationNumber}</span>;
    case '@date':
      return <span className="small">{fmtDate(r.submittedAt)}</span>;
    case '@status':
      return <StatusBadge status={r.status} />;
    case '@applications':
      return r.applications;
  }
  const f = fields.find((x) => x.id === id);
  const v = r.values[id];
  const text = f?.type === 'boolean' ? yesNo(v) : v;
  if (text == null || text === '') return <span className="muted">—</span>;
  if (id === 'name') return <Link to={`/super-admin/people/${r.personId}`}><strong>{text}</strong></Link>;
  return <span className="cell-text" title={text.length > 40 ? text : undefined}>{text}</span>;
}

