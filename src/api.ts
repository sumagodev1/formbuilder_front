/*
 * The API client. Three separate bearer realms, each with its own key in this browser: the Super Admin console, the staff
 * workspace (/manage) and, per project, a candidate. Anonymous drafts use a resume token per form. A token only names a
 * server-side session: the server checks the session, membership, project and permissions on every request.
 */
export const BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api/v1').replace(/\/$/, '');

function store(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
export const keys = {
  platform: 'forms.platform',
  staff: 'forms.staff',
  candidate: (projectSlug: string) => `forms.candidate.${projectSlug}`,
  resume: (projectSlug: string, formSlug: string) => `forms.resume.${projectSlug}.${formSlug}`,
};
export const saved = {
  get: (key: string) => store()?.getItem(key) ?? null,
  set: (key: string, value: string) => store()?.setItem(key, value),
  clear: (key: string) => store()?.removeItem(key),
};

export interface FieldError {
  field?: string;
  message: string;
}
export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  [k: string]: unknown;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
    public readonly details: FieldError[] = [],
    public readonly info?: unknown,
  ) {
    super(message);
  }
  /* Field errors by their bare name: body.email → email, answers.full_name → full_name. */
  fields(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const d of this.details) {
      if (!d.field) continue;
      out[fieldKey(d.field)] ??= d.message;
    }
    return out;
  }
}

/* The bare name of a field error: body.admin.email → admin.email. */
export const fieldKey = (field: string) => field.replace(/^(body|query|answers|schema)\./, '');

/* Called on a 401 of a realm: its token is gone. */
const unauthorized = new Map<string, () => void>();
export const onUnauthorized = (key: string, fn: (() => void) | null) => {
  if (fn) unauthorized.set(key, fn);
  else unauthorized.delete(key);
};

export interface Options {
  method?: string;
  body?: unknown;
  /* The storage key of the bearer token to send (keys.staff …). */
  auth?: string;
  headers?: Record<string, string>;
  query?: Record<string, string | number | boolean | undefined | null>;
}

export async function api<T>(path: string, opts: Options = {}): Promise<{ data: T; meta?: PageMeta; message: string }> {
  const headers: Record<string, string> = { Accept: 'application/json', ...(opts.headers ?? {}) };
  const token = opts.auth ? saved.get(opts.auth) : null;
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: BodyInit | undefined;
  if (opts.body instanceof FormData) body = opts.body;
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  const qs = opts.query
    ? new URLSearchParams(
        Object.entries(opts.query)
          .filter(([, v]) => v !== undefined && v !== null && v !== '')
          .map(([k, v]) => [k, String(v)]),
      ).toString()
    : '';
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}${qs ? `?${qs}` : ''}`, { method: opts.method ?? 'GET', headers, body });
  } catch {
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0, 'NETWORK');
  }
  const json = (await res.json().catch(() => null)) as {
    message?: string;
    data?: T;
    meta?: PageMeta;
    error?: { code?: string; details?: FieldError[]; info?: unknown };
  } | null;
  if (!res.ok) {
    if (res.status === 401 && opts.auth && token) {
      saved.clear(opts.auth);
      unauthorized.get(opts.auth)?.();
    }
    throw new ApiError(json?.message ?? `Request failed (${res.status})`, res.status, json?.error?.code, json?.error?.details ?? [], json?.error?.info);
  }
  return { data: json?.data as T, meta: json?.meta, message: json?.message ?? '' };
}

/* Downloads a file the API answers directly (an authenticated GET, or a POST with a JSON body), under the name the server gives it. */
export async function downloadFile(path: string, opts: Pick<Options, 'auth' | 'query' | 'method' | 'body'> = {}): Promise<void> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const token = opts.auth ? saved.get(opts.auth) : null;
  if (token) headers.Authorization = `Bearer ${token}`;
  const qs = opts.query
    ? new URLSearchParams(
        Object.entries(opts.query)
          .filter(([, v]) => v !== undefined && v !== null && v !== '')
          .map(([k, v]) => [k, String(v)]),
      ).toString()
    : '';
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}${qs ? `?${qs}` : ''}`, { method: opts.method ?? 'GET', headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
  } catch {
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0, 'NETWORK');
  }
  if (!res.ok) {
    const json = (await res.json().catch(() => null)) as { message?: string; error?: { code?: string; details?: FieldError[] } } | null;
    if (res.status === 401 && opts.auth && token) {
      saved.clear(opts.auth);
      unauthorized.get(opts.auth)?.();
    }
    throw new ApiError(json?.message ?? `Request failed (${res.status})`, res.status, json?.error?.code, json?.error?.details ?? []);
  }
  const blob = await res.blob();
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? 'download';
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 30_000);
}

/* Opens a short-lived file link (the API answers { url }) in a new tab; the tab is opened at once (popup rules). */
export async function openLink(getUrl: () => Promise<string>): Promise<void> {
  const tab = window.open('', '_blank');
  try {
    const url = await getUrl();
    const full = new URL(url, /^https?:\/\//.test(BASE) ? BASE : window.location.origin).href;
    if (tab) tab.location.replace(full);
    else window.location.assign(full);
  } catch (e) {
    tab?.close();
    throw e;
  }
}

export const assetUrl = (id: string | null | undefined) => (id ? `${BASE}/assets/${id}` : null);
export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
