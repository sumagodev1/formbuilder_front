import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { openLink } from '../api';
import { Badge, ErrorBox, fmtBytes, fmtDate, Notice, PageHead, Spinner, useAsync, useConfirm, useToast } from '../components/ui';
import { ActionMenu, papi, Stat } from './admin-shared';
import { StatusBadge, type FieldType } from './People';

/* One applicant: who they are, what they answered in every application, their documents and the history of each. */

interface Doc {
  id: string;
  fieldKey: string;
  name: string;
  mimeType: string;
  size: number;
  uploadedAt: string;
}
interface Answer {
  key: string;
  label: string;
  type: string;
  value: string | null;
  sensitive: boolean;
  documents: Doc[];
}
interface Application {
  id: string;
  number: string;
  submittedAt: string;
  status: string | null;
  matchedBy: 'NEW' | 'EMAIL' | 'MOBILE' | 'BOTH' | 'MANUAL';
  linkedAt: string;
  project: { id: string; name: string; code: string | null; status: string };
  form: { id: string; name: string; version: number };
  pages: { title: string; sections: { title: string | null; fields: Answer[] }[] }[];
  documents: Doc[];
  history: { kind: string; changes: unknown; actorKind: string; actor: string | null; at: string }[];
}
interface Profile {
  person: { id: string; code: string; name: string | null; email: string | null; mobile: string | null; firstAppliedAt: string | null; lastAppliedAt: string | null; createdAt: string; projects: number };
  details: { id: string; label: string; type: FieldType; core: string | null; value: string; applicationId: string }[];
  applications: Application[];
  duplicates: { id: string; code: string; name: string | null; email: string | null; mobile: string | null; applications: number; lastAppliedAt: string | null; reasons: ('email' | 'mobile')[] }[];
}

const MATCHED: Record<Application['matchedBy'], string> = {
  NEW: 'First application of this person',
  EMAIL: 'Matched by e-mail',
  MOBILE: 'Matched by mobile number',
  BOTH: 'Matched by e-mail and mobile number',
  MANUAL: 'Linked by a Super Admin',
};
const HISTORY: Record<string, string> = {
  SUBMITTED: 'Submitted',
  EDITED: 'Answers changed',
  STATUS: 'Status changed',
  DELETED: 'Moved to the trash',
  RESTORED: 'Restored',
  ASSIGNED: 'Assigned to reviewers',
};
const yesNo = (v: string) => (['true', 'yes', 'y', '1'].includes(v.toLowerCase()) ? 'Yes' : 'No');

function historyNote(h: Application['history'][number]): string | null {
  const c = h.changes as { from?: string | null; to?: string | null; key?: string }[] | { from?: string | null; to?: string | null } | null;
  if (h.kind === 'STATUS' && c && !Array.isArray(c)) return `${c.from ?? 'New'} → ${c.to ?? 'New'}`;
  if (h.kind === 'STATUS' && Array.isArray(c) && c[0] && ('to' in c[0] || 'from' in c[0])) return `${c[0].from ?? 'New'} → ${c[0].to ?? 'New'}`;
  if (h.kind === 'EDITED' && Array.isArray(c) && c.length) return `${c.length} answer${c.length === 1 ? '' : 's'} changed`;
  return null;
}

function Documents({ personId, docs }: { personId: string; docs: Doc[] }) {
  const toast = useToast();
  return (
    <ul className="doc-list">
      {docs.map((d) => (
        <li key={d.id} className="row">
          <span className="grow">
            {d.name} <span className="small muted">· {fmtBytes(d.size)}</span>
          </span>
          <button
            type="button"
            className="btn sm"
            onClick={() => void openLink(async () => (await papi<{ url: string }>(`/platform/people/${personId}/documents/${d.id}`)).data.url).catch((e: Error) => toast(e.message, 'error'))}
          >
            Open
          </button>
        </li>
      ))}
    </ul>
  );
}

function ApplicationCard({ a, personId, canSeparate, onSeparate }: { a: Application; personId: string; canSeparate: boolean; onSeparate: () => void }) {
  const [open, setOpen] = useState(false);
  const answered = a.pages.reduce((n, p) => n + p.sections.reduce((m, s) => m + s.fields.length, 0), 0);
  return (
    <section className="card mb application-card" aria-label={`Application ${a.number}`}>
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div className="grow">
          <h3 className="section-title" style={{ margin: 0 }}>
            {a.project.name} {a.project.code ? <span className="small muted">· {a.project.code}</span> : null}
          </h3>
          <div className="small muted">
            {a.form.name} · <span className="mono">{a.number}</span> · submitted {fmtDate(a.submittedAt)}
          </div>
          <div className="small muted">{MATCHED[a.matchedBy]}</div>
        </div>
        <StatusBadge status={a.status} />
        {a.project.status !== 'ACTIVE' ? <Badge tone="amber">Project {a.project.status.toLowerCase()}</Badge> : null}
        <ActionMenu
          name={a.number}
          items={[
            { label: open ? 'Hide answers' : 'Show answers', onClick: () => setOpen(!open) },
            { label: 'Not this person: move to a new person', hidden: !canSeparate, danger: true, onClick: onSeparate },
          ]}
        />
      </div>
      <div className="mt">
        <button type="button" className="btn ghost sm" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Hide' : 'Show'} the {answered} answers{a.documents.length ? ` and ${a.documents.length} document${a.documents.length === 1 ? '' : 's'}` : ''}
        </button>
      </div>
      {open ? (
        <div className="mt">
          {a.pages.map((p) => (
            <div key={p.title} className="mb">
              <h4 className="small" style={{ margin: '8px 0' }}>{p.title}</h4>
              {p.sections.map((s, si) => (
                <div key={si}>
                  {s.title ? <div className="small muted mb">{s.title}</div> : null}
                  <dl className="kv compact">
                    {s.fields.map((f) => (
                      <div key={f.key} style={{ display: 'contents' }}>
                        <dt>{f.label}{f.sensitive ? <span className="small muted"> (sensitive)</span> : null}</dt>
                        <dd>
                          {f.documents.length ? <Documents personId={personId} docs={f.documents} /> : f.type === 'checkbox' && f.value ? yesNo(f.value) : <span className="pre-wrap">{f.value}</span>}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </div>
          ))}
          {a.history.length ? (
            <>
              <h4 className="small" style={{ margin: '8px 0' }}>History</h4>
              <ul className="timeline">
                {a.history.map((h, i) => (
                  <li key={i}>
                    <span className="small muted">{fmtDate(h.at)}</span>
                    <span>
                      <strong>{HISTORY[h.kind] ?? h.kind}</strong>
                      {historyNote(h) ? <span className="muted"> · {historyNote(h)}</span> : null}
                      {h.actor ? <div className="small muted">by {h.actorKind === 'CANDIDATE' ? 'the applicant' : h.actor}</div> : null}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

export function PlatformPerson() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [ask, confirmDialog] = useConfirm();
  const d = useAsync(async () => (await papi<Profile>(`/platform/people/${id}`)).data, [id]);
  if (!d.data) return d.error ? <><p className="mb small"><Link to="/super-admin/people">← People</Link></p><ErrorBox error={d.error} /></> : <Spinner />;
  const { person: p, details, applications, duplicates } = d.data;
  const run = async (path: string, body: unknown, then?: (data: { id?: string }) => void) => {
    const r = await papi<{ id?: string }>(path, { method: 'POST', body });
    toast(r.message);
    if (then) then(r.data ?? {});
    else d.reload();
  };
  const contact = details.filter((x) => x.core);
  const other = details.filter((x) => !x.core);
  const allDocs = applications.flatMap((a) => a.documents.map((doc) => ({ ...doc, app: a })));
  return (
    <>
      <p className="mb small"><Link to="/super-admin/people">← People</Link></p>
      <PageHead
        title={<span className="row" style={{ gap: 10 }}>{p.name ?? 'Name not given'} <Badge tone="indigo">{p.code}</Badge></span>}
        sub={[p.email, p.mobile].filter(Boolean).join(' · ') || 'No e-mail or mobile number'}
      />
      {duplicates.length ? (
        <div className="mb">
          <Notice tone="warn">
            {duplicates.length === 1 ? 'Another person shares' : `${duplicates.length} other people share`} this person’s e-mail or mobile number. They may be the same person: merge them, or say they are different people.
          </Notice>
        </div>
      ) : null}
      <div className="stats compact mb">
        <Stat label="Applications" value={applications.length} />
        <Stat label="Projects" value={p.projects} />
        <Stat label="First applied" value={p.firstAppliedAt ? fmtDate(p.firstAppliedAt, false) : '—'} />
        <Stat label="Last applied" value={p.lastAppliedAt ? fmtDate(p.lastAppliedAt, false) : '—'} />
      </div>
      <div className="grid2 mb" style={{ alignItems: 'start' }}>
        <div className="card">
          <div className="card-head"><h2 className="section-title">Contact and address</h2></div>
          <dl className="kv compact">
            <dt>Person ID</dt>
            <dd className="mono">{p.code}</dd>
            {contact.map((x) => (
              <div key={x.id} style={{ display: 'contents' }}>
                <dt>{x.label}</dt>
                <dd>{x.value}</dd>
              </div>
            ))}
            <dt>In People since</dt>
            <dd>{fmtDate(p.createdAt)}</dd>
          </dl>
        </div>
        <div className="card">
          <div className="card-head"><h2 className="section-title">Details</h2></div>
          {other.length ? (
            <dl className="kv compact">
              {other.map((x) => (
                <div key={x.id} style={{ display: 'contents' }}>
                  <dt>{x.label}</dt>
                  <dd className="pre-wrap">{x.type === 'boolean' ? yesNo(x.value) : x.value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="small muted">No other details. The fields shown here are chosen in <Link to="/super-admin/people/settings">People settings</Link>.</p>
          )}
          <p className="small muted mt">From the newest application that answers each one.</p>
        </div>
      </div>
      {duplicates.length ? (
        <div className="card flush mb">
          <div className="card-head pad"><h2 className="section-title">Possible duplicates</h2></div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Person</th><th>E-mail</th><th>Mobile</th><th>Shares</th><th>Applications</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {duplicates.map((o) => (
                  <tr key={o.id}>
                    <td><Link to={`/super-admin/people/${o.id}`}><strong>{o.name ?? o.code}</strong></Link><div className="small muted mono">{o.code}</div></td>
                    <td>{o.email ?? <span className="muted">—</span>}</td>
                    <td>{o.mobile ?? <span className="muted">—</span>}</td>
                    <td>{o.reasons.map((r) => (r === 'email' ? 'E-mail' : 'Mobile')).join(' and ')}</td>
                    <td>{o.applications}</td>
                    <td className="right">
                      <ActionMenu
                        name={o.code}
                        items={[
                          {
                            label: 'Merge into this person',
                            onClick: () =>
                              ask({
                                title: 'Merge people',
                                body: <>The {o.applications} application{o.applications === 1 ? '' : 's'} of <strong>{o.name ?? o.code}</strong> ({o.code}) move to <strong>{p.name ?? p.code}</strong> ({p.code}), and {o.code} is removed. The applications themselves do not change.</>,
                                confirmLabel: 'Merge',
                                run: () => run(`/platform/people/${p.id}/merge`, { personId: o.id }),
                              }),
                          },
                          {
                            label: 'Not the same person',
                            onClick: () =>
                              ask({
                                title: 'Different people',
                                body: <><strong>{o.name ?? o.code}</strong> ({o.code}) will no longer be shown as a possible duplicate of {p.code}.</>,
                                confirmLabel: 'They are different people',
                                run: () => run(`/platform/people/${p.id}/distinct`, { personId: o.id }),
                              }),
                          },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
      <h2 className="section-title mb">Applications</h2>
      {!applications.length ? <div className="card mb"><p className="small muted">No applications to show: they may be in a project’s trash.</p></div> : null}
      {applications.map((a) => (
        <ApplicationCard
          key={a.id}
          a={a}
          personId={p.id}
          canSeparate={applications.length > 1}
          onSeparate={() =>
            ask({
              title: 'Move to a new person',
              body: <>Application <strong>{a.number}</strong> ({a.project.name}) was not made by {p.name ?? p.code}? It moves to a new person, who is kept apart from {p.code}.</>,
              confirmLabel: 'Move to a new person',
              danger: true,
              run: () => run(`/platform/people/${p.id}/separate`, { applicationId: a.id }, (r) => (r.id ? navigate(`/super-admin/people/${r.id}`) : d.reload())),
            })
          }
        />
      ))}
      {allDocs.length ? (
        <div className="card mb">
          <div className="card-head"><h2 className="section-title">All uploaded documents</h2></div>
          <ul className="doc-list">
            {allDocs.map((doc) => (
              <li key={doc.id} className="row">
                <span className="grow">{doc.name} <span className="small muted">· {doc.app.project.name} · {doc.app.number} · {fmtBytes(doc.size)}</span></span>
                <DocButton personId={p.id} docId={doc.id} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {confirmDialog}
    </>
  );
}

function DocButton({ personId, docId }: { personId: string; docId: string }) {
  const toast = useToast();
  return (
    <button type="button" className="btn sm" onClick={() => void openLink(async () => (await papi<{ url: string }>(`/platform/people/${personId}/documents/${docId}`)).data.url).catch((e: Error) => toast(e.message, 'error'))}>
      Open
    </button>
  );
}
