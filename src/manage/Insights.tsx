import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { openLink } from '../api';
import { BarChart } from '../components/Charts';
import { Badge, Empty, ErrorBox, PageHead, Spinner, fmtDate, useAsync } from '../components/ui';
import { Card } from './Layout';
import { applicationsLink, FILE_FORMATS, FormPicker, sapi, sdownload, useFormParam, useForms, type ListFilter } from './common';
import type { ListField } from './Applications';
import { useStaff } from './session';

/* The progress cards: drafts (not submitted) by how much is answered, and drafts left alone for 48 hours or more. */
export const PROGRESS_BUCKETS: { key: string; label: string; progress?: [number, number] }[] = [
  { key: 'p0', label: 'Nothing answered', progress: [0, 0] },
  { key: 'p1_49', label: '1–49 %', progress: [1, 49] },
  { key: 'p50_99', label: '50–99 %', progress: [50, 99] },
  { key: 'p100', label: 'Complete, not submitted', progress: [100, 100] },
  { key: 'inactive_48h', label: 'Inactive for 48 h+' },
];

/* The drafts a progress card counted, in the applications list (as the server counts them). */
export function bucketLink(formId: string, key: string, now = Date.now()): string {
  const b = PROGRESS_BUCKETS.find((x) => x.key === key);
  const filters: ListFilter[] = b?.progress
    ? [{ key: '@progress', op: 'gte', value: b.progress[0] }, { key: '@progress', op: 'lte', value: b.progress[1] }]
    : [{ key: '@updated', op: 'lte', value: new Date(now - 48 * 3_600_000).toISOString() }];
  return applicationsLink(formId, { stage: 'DRAFT', filters });
}

/* Form progress: incomplete applications by page, and the drafts to follow up. */
export function ProgressPage() {
  const s = useStaff();
  const forms = useForms();
  const navigate = useNavigate();
  const [formId, setFormId] = useFormParam(forms.data);
  const data = useAsync(async () => (formId ? (await sapi<{ pages: { id: string; title: string; complete: number; in_progress: number; not_started: number }[]; buckets: Record<string, number>; fields?: { key: string; label: string; answered: number; total: number }[] }>('/manage/progress', { query: { formId } })).data : null), [formId]);
  const drafts = useAsync(async () => (formId ? await sapi<{ id: string; number: string | null; progressPercent: number; updatedAt: string; candidate: { name: string | null; email: string | null; mobile: string | null } | null; stage: string }[]>('/manage/applications', { query: { formId, stage: 'IN_PROGRESS', sortBy: '@updated', sortOrder: 'ASC', limit: 25 } }).catch(() => null) : null), [formId]);
  if (forms.loading) return <Spinner />;
  if (!forms.data?.length) return <><PageHead title="Form progress" /><div className="card"><Empty title="No forms yet" /></div></>;
  const b = data.data?.buckets;
  return (
    <>
      <PageHead title="Form progress" sub="Drafts that are not submitted yet: where candidates stopped." actions={<FormPicker forms={forms.data} value={formId} onChange={setFormId} />} />
      <ErrorBox error={data.error} />
      {!data.data ? <Spinner /> : (
        <div className="stack" style={{ gap: 16 }}>
          <div className="stats">
            {PROGRESS_BUCKETS.map((x) => {
              const body = <><div className="label">{x.label}</div><div className="value">{b?.[x.key] ?? 0}</div></>;
              return formId && s.can('applications.view') ? <Link key={x.key} className="stat" to={bucketLink(formId, x.key)}>{body}</Link> : <div key={x.key} className="stat">{body}</div>;
            })}
          </div>
          <Card title="By page" flush>
            {!data.data.pages.length ? <div className="empty">No drafts.</div> : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Page</th><th>Complete</th><th>In progress</th><th>Not started</th></tr></thead>
                  <tbody>{data.data.pages.map((p) => <tr key={p.id}><td>{p.title}</td><td>{p.complete}</td><td>{p.in_progress}</td><td>{p.not_started}</td></tr>)}</tbody>
                </table>
              </div>
            )}
          </Card>
          <Card title="By field" flush>
            {!data.data.fields?.length || !data.data.fields[0].total ? <div className="empty">No drafts.</div> : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Field</th><th>Answered</th><th>Not answered</th><th style={{ width: '35%' }}>Share answered</th></tr></thead>
                  <tbody>
                    {data.data.fields.map((f) => {
                      const pct = f.total ? Math.round((f.answered / f.total) * 100) : 0;
                      return (
                        <tr key={f.key}>
                          <td>{f.label} <span className="small muted mono">{f.key}</span></td>
                          <td>{f.answered}</td>
                          <td>{f.total - f.answered}</td>
                          <td><div className="row" style={{ gap: 8 }}><div className="progress" role="progressbar" aria-label={`${f.label} answered`} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} style={{ flex: 1 }}><span style={{ width: `${pct}%` }} /></div><span className="small">{pct}%</span></div></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          {drafts.data ? (
            <Card title="Longest without activity" flush>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Candidate</th><th>Progress</th><th>Last activity</th></tr></thead>
                  <tbody>
                    {drafts.data.data.map((r) => (
                      <tr key={r.id} className="clickable" onClick={() => navigate(`/manage/applications/${r.id}`)}>
                        <td>{r.candidate ? [r.candidate.name, r.candidate.email, r.candidate.mobile].filter(Boolean).join(' · ') : 'Anonymous draft'}</td>
                        <td>{r.progressPercent}%</td>
                        <td>{fmtDate(r.updatedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : null}
        </div>
      )}
    </>
  );
}

/* Reports: counts grouped by any configured field (no field name is hard-coded). */
export function ReportsPage() {
  const forms = useForms();
  const [formId, setFormId] = useFormParam(forms.data);
  const [key, setKey] = useState('');
  const [stage, setStage] = useState('SUBMITTED');
  const [downloading, setDownloading] = useState('');
  const [downloadError, setDownloadError] = useState<unknown>(null);
  const fields = useAsync(async () => (formId ? (await sapi<{ fields: ListField[] }>('/manage/dashboard-config', { query: { formId } })).data.fields : []), [formId]);
  const groupable = (fields.data ?? []).filter((f) => ['view', 'edit'].includes(f.level) && f.listable && ['select', 'radio', 'checkboxes', 'multiselect', 'checkbox', 'rating', 'location', 'text', 'number', 'calculated'].includes(f.type));
  const chosen = key || groupable[0]?.key || '';
  const report = useAsync(async () => (formId && chosen ? (await sapi<{ field: { label: string }; data: { value: string | null; label: string; count: number }[]; total: number }>('/manage/reports/group', { query: { formId, key: chosen, stage: stage || undefined } })).data : null), [formId, chosen, stage]);
  if (forms.loading) return <Spinner />;
  if (!forms.data?.length) return <><PageHead title="Reports" /><div className="card"><Empty title="No forms yet" /></div></>;
  /* The report as a file, made by the server (the same counts, with a title and a total in the PDF). */
  const download = async (format: string) => {
    if (!formId || !chosen) return;
    setDownloading(format);
    setDownloadError(null);
    try {
      await sdownload('/manage/reports/group/download', { formId, key: chosen, stage: stage || undefined, format });
    } catch (e) {
      setDownloadError(e);
    } finally {
      setDownloading('');
    }
  };
  return (
    <>
      <PageHead title="Reports & analytics" actions={<FormPicker forms={forms.data} value={formId} onChange={(id) => { setFormId(id); setKey(''); }} />} />
      <div className="card mb row">
        <label className="row small">Group by
          <select className="inp" style={{ width: 240 }} value={chosen} onChange={(e) => setKey(e.target.value)}>
            {groupable.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
          </select>
        </label>
        <label className="row small">Applications
          <select className="inp" style={{ width: 170 }} value={stage} onChange={(e) => setStage(e.target.value)}>
            <option value="SUBMITTED">Submitted</option>
            <option value="DRAFT">Drafts</option>
            <option value="">All</option>
          </select>
        </label>
        <div className="row" role="group" aria-label="Download the report" style={{ gap: 6, marginLeft: 'auto' }}>
          <span className="small muted">Download</span>
          {['XLSX', 'PDF', 'CSV'].map((f) => (
            <button key={f} className="btn sm" onClick={() => void download(f)} disabled={!report.data || !!downloading} aria-label={`Download the report as ${FILE_FORMATS[f]}`}>
              {downloading === f ? 'Preparing…' : FILE_FORMATS[f]}
            </button>
          ))}
        </div>
      </div>
      <ErrorBox error={downloadError} />
      <ErrorBox error={report.error} />
      {!groupable.length ? <div className="card"><Empty title="No field can be grouped by">Fields marked “offered for dashboard” that you may view appear here.</Empty></div> : !report.data ? <Spinner /> : (
        <Card title={`${report.data.field.label} — ${report.data.total} answer(s)`}>
          <BarChart data={report.data.data} />
        </Card>
      )}
    </>
  );
}

export function ExportsPage() {
  const list = useAsync(async () => (await sapi<{ id: string; form_name: string; format: string; status: string; row_count: number | null; error: string | null; created_at: string; expired: boolean }[]>('/manage/exports')).data, []);
  return (
    <>
      <PageHead title="My exports" sub="Files you exported in the last days. A file can be downloaded only by you, until it expires." actions={<button className="btn" onClick={list.reload}>Refresh</button>} />
      <ErrorBox error={list.error} />
      {!list.data ? <Spinner /> : !list.data.length ? <div className="card"><Empty title="No exports yet">Start one from the Applications page.</Empty></div> : (
        <div className="card flush table-wrap">
          <table className="table">
            <thead><tr><th>Requested</th><th>Form</th><th>Format</th><th>Status</th><th>Rows</th><th /></tr></thead>
            <tbody>
              {list.data.map((e) => (
                <tr key={e.id}>
                  <td>{fmtDate(e.created_at)}</td>
                  <td>{e.form_name}</td>
                  <td>{FILE_FORMATS[e.format] ?? e.format}</td>
                  <td><Badge tone={e.status === 'DONE' ? 'green' : e.status === 'FAILED' ? 'red' : 'amber'}>{e.expired ? 'expired' : e.status.toLowerCase()}</Badge>{e.error ? <div className="small err">{e.error}</div> : null}</td>
                  <td>{e.row_count ?? '—'}</td>
                  <td>{e.status === 'DONE' && !e.expired ? <button className="btn sm" onClick={() => void openLink(async () => (await sapi<{ url: string }>(`/manage/exports/${e.id}?download=true`)).data.url)}>Download</button> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
