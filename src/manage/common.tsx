import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, downloadFile, keys, type Options } from '../api';
import { useAsync } from '../components/ui';

/* Calls of the workspace carry the staff token of the active project. */
export const sapi = <T,>(path: string, opts: Omit<Options, 'auth'> = {}) => api<T>(path, { ...opts, auth: keys.staff });
export const sdownload = (path: string, query?: Options['query']) => downloadFile(path, { query, auth: keys.staff });
/* The names of the file formats of exports and reports. */
export const FILE_FORMATS: Record<string, string> = { XLSX: 'Excel', PDF: 'PDF', CSV: 'CSV' };

export interface FormSummary {
  id: string;
  name: string;
  slug: string;
  state: string;
  lifecycle: string;
  auth_mode: string;
  submitted_count: number;
  drafts: number;
  target_count: number | null;
  hard_cap: number | null;
  is_default: boolean;
  public_url: string;
  form_url: string;
  has_draft: boolean;
  published_no: number | null;
  opens_at: string | null;
  closes_at: string | null;
  opens_local: string | null;
  closes_local: string | null;
  timezone: string;
}

export function useForms() {
  return useAsync(async () => (await sapi<FormSummary[]>('/manage/forms')).data, []);
}

/* A filter of the applications list, as its address carries it (?filters=[…]). */
export interface ListFilter {
  key: string;
  op: string;
  value?: string | number | (string | number)[];
}

/* The applications list of a form, narrowed as a dashboard card or chart counted them. */
export function applicationsLink(formId: string, narrow: { stage?: string; filters?: ListFilter[] } = {}): string {
  const q = new URLSearchParams({ form: formId });
  if (narrow.stage) q.set('stage', narrow.stage);
  if (narrow.filters?.length) q.set('filters', JSON.stringify(narrow.filters));
  return `/manage/applications?${q.toString()}`;
}

/* The form a page is about, kept in the address (?form=…) so a refresh or a shared link shows the same. */
export function useFormParam(forms: FormSummary[] | null): [string | null, (id: string) => void] {
  const [params, setParams] = useSearchParams();
  const id = params.get('form');
  const valid = forms?.some((f) => f.id === id) ? id : null;
  const fallback = forms?.find((f) => f.state !== 'ARCHIVED' && f.published_no) ?? forms?.find((f) => f.state !== 'ARCHIVED') ?? forms?.[0] ?? null;
  useEffect(() => {
    if (forms && !valid && fallback) setParams((p) => { p.set('form', fallback.id); return p; }, { replace: true });
  }, [forms, valid, fallback, setParams]);
  return [valid ?? fallback?.id ?? null, (v: string) => setParams((p) => { p.set('form', v); p.delete('page'); return p; })];
}

export function FormPicker({ forms, value, onChange }: { forms: FormSummary[]; value: string | null; onChange: (id: string) => void }) {
  return (
    <label className="row small" style={{ gap: 6 }}>
      <span className="muted">Form</span>
      <select className="inp" style={{ width: 260 }} value={value ?? ''} onChange={(e) => onChange(e.target.value)} aria-label="Form">
        {forms.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
            {f.state === 'ARCHIVED' ? ' (archived)' : ''}
          </option>
        ))}
      </select>
    </label>
  );
}

export const PERMISSION_GROUPS: Record<string, string> = {
  dashboard: 'Dashboard',
  forms: 'Forms',
  applications: 'Applications',
  documents: 'Documents',
  progress: 'Form progress',
  masters: 'Master data',
  branding: 'Branding',
  users: 'Users',
  roles: 'Roles',
  dashboard_settings: 'Dashboard settings',
  reports: 'Reports',
  notifications: 'Notifications',
  audit: 'Activity log',
  settings: 'Settings',
};
