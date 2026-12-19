import { useEffect, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, ApiError, downloadFile, keys, type Options } from '../api';
import { Empty, ErrorBox, useAsync } from '../components/ui';

/* Calls of the workspace carry the staff token of the active project. */
export const sapi = <T,>(path: string, opts: Omit<Options, 'auth'> = {}) => api<T>(path, { ...opts, auth: keys.staff });
export const sdownload = (path: string, query?: Options['query']) => downloadFile(path, { query, auth: keys.staff });
/* The names of the file formats of exports and reports. */
export const FILE_FORMATS: Record<string, string> = { XLSX: 'Excel', PDF: 'PDF', CSV: 'CSV' };

/* A form as everyone who works with its applications gets it: enough to choose it. */
export interface FormName {
  id: string;
  name: string;
  slug: string;
  state: string;
  lifecycle: string;
  published_no: number | null;
  is_default: boolean;
}
/* The rest of it, for members who may see forms (forms.view). */
export interface FormSummary extends FormName {
  auth_mode: string;
  submitted_count: number;
  drafts: number;
  target_count: number | null;
  hard_cap: number | null;
  public_url: string;
  form_url: string;
  has_draft: boolean;
  opens_at: string | null;
  closes_at: string | null;
  opens_local: string | null;
  closes_local: string | null;
  timezone: string;
}

/* The pages that need forms.view read the whole summary: useForms<FormSummary>(). */
export function useForms<T extends FormName = FormName>() {
  return useAsync(async () => (await sapi<T[]>('/manage/forms')).data, []);
}

/* A page about one form that has none to show. A list that was refused or failed is not an empty one: say which it is. */
export function NoForms({ error, children }: { error: unknown; children?: ReactNode }) {
  if (error instanceof ApiError && error.code === 'FORBIDDEN')
    return (
      <div className="card">
        <Empty title="Your role does not show any forms">
          <p>To work with the applications of a form, your role needs the permission “Applications: view”. Ask your project administrator to add it.</p>
        </Empty>
      </div>
    );
  if (error) return <ErrorBox error={error} />;
  return (
    <div className="card">
      <Empty title="No forms yet">{children}</Empty>
    </div>
  );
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
export function useFormParam(forms: FormName[] | null): [string | null, (id: string) => void] {
  const [params, setParams] = useSearchParams();
  const id = params.get('form');
  const valid = forms?.some((f) => f.id === id) ? id : null;
  const fallback = forms?.find((f) => f.state !== 'ARCHIVED' && f.published_no) ?? forms?.find((f) => f.state !== 'ARCHIVED') ?? forms?.[0] ?? null;
  useEffect(() => {
    if (forms && !valid && fallback) setParams((p) => { p.set('form', fallback.id); return p; }, { replace: true });
  }, [forms, valid, fallback, setParams]);
  return [valid ?? fallback?.id ?? null, (v: string) => setParams((p) => { p.set('form', v); p.delete('page'); return p; })];
}

export function FormPicker({ forms, value, onChange }: { forms: FormName[]; value: string | null; onChange: (id: string) => void }) {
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
