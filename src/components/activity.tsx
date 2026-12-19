import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Badge, fmtDate } from './ui';

/*
 * What the two activity pages (the project's and the platform's) share: a record worded as a sentence, shown by day with
 * who did it and from where, and filters kept in the page address.
 */

export type Tone = 'green' | 'amber' | 'red' | 'blue' | 'indigo' | undefined;

/* A record in words. */
export interface Described {
  /* A short kind, shown as a tag. */
  tag: string;
  tone: Tone;
  /* What happened, as a sentence without its subject (the "Who" column is the subject). */
  text: ReactNode;
  /* The details that matter, one line each. */
  notes: ReactNode[];
}

export interface ActivityBase {
  id: number;
  created_at: string;
  ip: string | null;
  user_agent: string | null;
}

export const B = ({ children }: { children: ReactNode }) => <strong>{children}</strong>;

/* "fieldName" or "form.slug_changed" → "Field name", "Form slug changed". */
export const humanize = (s: string) =>
  s
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[._]+/g, ' ')
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());

/* The names of fields, as the forms name them; an unknown one in words. */
export const fieldNames = (fields: string[], names: Record<string, string>) => [...new Set(fields.map((f) => names[f] ?? humanize(f)))].join(', ');
export const textOf = (v: unknown) => (typeof v === 'string' && v ? v : null);
export const listOf = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/* The details of a record this page does not know yet, in words (never as code). */
export const detailLines = (d: Record<string, unknown>) =>
  Object.entries(d)
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]) => `${humanize(k)}: ${Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v)}`);

/* "Platform Admin <admin@example.com> (platform)" → its name and e-mail address. */
export function personOf(label: string | null): { name: string; email: string | null } | null {
  if (!label) return null;
  const m = /^(.*?)\s*<([^>]+)>/.exec(label);
  return m ? { name: m[1] || m[2]!, email: m[2]! } : { name: label.replace(/\s*\(platform\)$/, ''), email: null };
}

/* "Chrome on Windows", from the browser's user agent; null when it cannot tell. */
export function browserOf(ua: string | null): string | null {
  if (!ua) return null;
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : null;
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : null;
  return browser && os ? `${browser} on ${os}` : browser ?? os;
}

export const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

/* The heading of a day: "Today · Tuesday, 15 Dec 2026", "Yesterday · …" or the date. */
export function dayOf(iso: string, now = new Date()): string {
  const day = new Date(iso);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const full = day.toLocaleDateString('en-IN', { weekday: 'long', day: '2-digit', month: 'short', year: 'numeric' });
  if (day.toDateString() === now.toDateString()) return `Today · ${full}`;
  if (day.toDateString() === yesterday.toDateString()) return `Yesterday · ${full}`;
  return full;
}

/* A day (yyyy-mm-dd) of a date input. */
export const DAY = /^\d{4}-\d{2}-\d{2}$/;
/* The start of a day in this browser's time zone, as a moment; plus days after it ("to" a day includes all of it). */
export const dayStart = (day: string, plus = 0) => {
  const d = new Date(`${day}T00:00:00`);
  d.setDate(d.getDate() + plus);
  return d.toISOString();
};
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/*
 * Filters and the page kept in the address: going back returns to the same list, and a link can open it filtered. A value
 * the page does not know is ignored. Changing a filter goes back to the first page; typing adds no history entry per letter.
 */
export function useAddressFilters<K extends string>() {
  const [params, setParams] = useSearchParams();
  const pick = (key: K, ok: (v: string) => boolean = () => true) => {
    const v = params.get(key);
    return v && ok(v) ? v : '';
  };
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1);
  const update = (changes: Partial<Record<K | 'page', string>>) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [key, value] of Object.entries(changes) as [string, string | undefined][]) if (value) next.set(key, value); else next.delete(key);
      if (!('page' in changes)) next.delete('page');
      return next;
    }, { replace: true });
  const clear = () => setParams(new URLSearchParams(), { replace: true });
  return { pick, page, update, clear, setPage: (n: number) => update({ page: n > 1 ? String(n) : '' } as Partial<Record<K | 'page', string>>) };
}

/* From and to dates of a list. */
export function DateRange({ from, to, onChange }: { from: string; to: string; onChange: (key: 'from' | 'to', value: string) => void }) {
  return (
    <span className="row date-range" style={{ gap: 8, flexWrap: 'nowrap' }}>
      <label className="row small muted" style={{ gap: 6 }}>
        From <input className="inp" style={{ width: 150 }} type="date" value={from} max={to || undefined} onChange={(e) => onChange('from', e.target.value)} aria-label="From date" />
      </label>
      <label className="row small muted" style={{ gap: 6 }}>
        to <input className="inp" style={{ width: 150 }} type="date" value={to} min={from || undefined} onChange={(e) => onChange('to', e.target.value)} aria-label="To date" />
      </label>
    </span>
  );
}

/* Who did it: a name (and "you"), with an e-mail address or a role under it. */
export function Who({ name, sub, you }: { name: ReactNode; sub?: ReactNode; you?: boolean }) {
  return (
    <>
      <strong>{name}</strong>
      {you ? <span className="muted"> (you)</span> : null}
      {sub ? <div className="muted">{sub}</div> : null}
    </>
  );
}

/* The records by day, newest first as they come: time, who, kind and what happened. */
export function ActivityTable<R extends ActivityBase>({ rows, describe, who }: { rows: R[]; describe: (r: R) => Described; who: (r: R) => ReactNode }) {
  const days: { key: string; rows: R[] }[] = [];
  for (const r of rows) {
    const key = new Date(r.created_at).toDateString();
    const last = days[days.length - 1];
    if (last?.key === key) last.rows.push(r);
    else days.push({ key, rows: [r] });
  }
  return (
    <table className="table">
      <thead>
        <tr><th style={{ width: 90 }}>Time</th><th style={{ width: 240 }}>Who</th><th style={{ width: 140 }}>Kind</th><th>What happened</th></tr>
      </thead>
      {days.map((day) => (
        <tbody key={day.key}>
          <tr><th colSpan={4} scope="colgroup">{dayOf(day.rows[0]!.created_at)}</th></tr>
          {day.rows.map((r) => {
            const what = describe(r);
            const from = [r.ip, browserOf(r.user_agent)].filter(Boolean).join(' · ');
            return (
              <tr key={r.id}>
                <td className="small" style={{ whiteSpace: 'nowrap' }} title={fmtDate(r.created_at)}>{timeOf(r.created_at)}</td>
                <td className="small">
                  {who(r)}
                  {from ? <div className="muted" title="Where the request came from">{from}</div> : null}
                </td>
                <td><Badge tone={what.tone}>{what.tag}</Badge></td>
                <td>
                  {what.text}
                  {what.notes.length ? <div className="small muted" style={{ marginTop: 3 }}>{what.notes.map((n, i) => <div key={i}>{n}</div>)}</div> : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      ))}
    </table>
  );
}
