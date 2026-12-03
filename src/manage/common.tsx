import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, keys, type Options } from '../api';
import { useAsync } from '../components/ui';

/* Calls of the workspace carry the staff token of the active project. */
export const sapi = <T,>(path: string, opts: Omit<Options, 'auth'> = {}) => api<T>(path, { ...opts, auth: keys.staff });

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
