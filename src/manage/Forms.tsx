import QRCode from 'qrcode';
import { APPEARANCE_KEYS, AppearanceEditor } from './Appearance';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Badge, Confirm, CopyButton, Empty, ErrorBox, Field, LifecycleBadge, Modal, Notice, PageHead, Spinner, fmtDate, useAsync, useConfirm, useToast, timeZones } from '../components/ui';
import type { FormSchema } from '../engine';
import { Builder } from './Builder';
import { Card } from './Layout';
import { sapi, useForms, type FormSummary } from './common';
import { useStaff } from './session';
import { DescriptionField } from '../components/DescriptionField';

const AUTH_MODES: Record<string, string> = {
  ANONYMOUS: 'Public — no sign-in (resume link)',
  ACCOUNT: 'Candidate account (e-mail + password)',
  OTP_EMAIL: 'One-time code by e-mail',
  OTP_MOBILE: 'One-time code by SMS',
};

export default function FormsPage() {
  const s = useStaff();
  const forms = useForms<FormSummary>();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  return (
    <>
      <PageHead title="Forms" sub="Each form has its own public address, schedule, versions and settings." actions={s.can('forms.create') ? <button className="btn primary" onClick={() => setCreating(true)}>New form</button> : null} />
      <ErrorBox error={forms.error} />
      {forms.loading ? <Spinner /> : !forms.data?.length ? (
        <div className="card"><Empty title="No forms yet">{s.can('forms.create') ? <button className="btn primary" onClick={() => setCreating(true)}>Create a form</button> : null}</Empty></div>
      ) : (
        <div className="card flush table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Form</th>
                <th>Status</th>
                <th>Public address</th>
                <th>Version</th>
                <th>Submitted</th>
                <th>Drafts</th>
                <th>Target / cap</th>
              </tr>
            </thead>
            <tbody>
              {forms.data.map((f) => (
                <tr key={f.id} className="clickable" onClick={() => navigate(`/manage/forms/${f.id}`)}>
                  <td>
                    <Link to={`/manage/forms/${f.id}`} onClick={(e) => e.stopPropagation()}><strong>{f.name}</strong></Link>
                    {f.is_default ? <> <Badge tone="indigo">Default</Badge></> : null}
                    {f.has_draft && f.published_no ? <> <Badge tone="amber">Unpublished changes</Badge></> : null}
                    <div className="small muted">{AUTH_MODES[f.auth_mode]}</div>
                  </td>
                  <td><LifecycleBadge lifecycle={f.lifecycle} /></td>
                  <td className="small mono">{new URL(f.public_url).pathname}</td>
                  <td>{f.published_no ? `v${f.published_no}` : '—'}</td>
                  <td>{f.submitted_count}</td>
                  <td>{f.drafts}</td>
                  <td>{f.target_count ?? '—'} / {f.hard_cap ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {creating ? <CreateForm onClose={() => setCreating(false)} onCreated={(id) => navigate(`/manage/forms/${id}`)} /> : null}
    </>
  );
}

function CreateForm({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [touched, setTouched] = useState(false);
  const [authMode, setAuthMode] = useState('ANONYMOUS');
  const [error, setError] = useState<unknown>(null);
  const suggestion = name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return (
    <Modal
      title="New form"
      onClose={onClose}
      actions={
        <>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button
            className="btn primary"
            onClick={async () => {
              setError(null);
              try {
                const r = await sapi<{ id: string }>('/manage/forms', { method: 'POST', body: { name, slug: (touched ? slug : suggestion) || undefined, authMode } });
                onCreated(r.data.id);
              } catch (e) {
                setError(e);
              }
            }}
          >
            Create
          </button>
        </>
      }
    >
      <div className="stack">
        <Field label="Name" required>
          <input className="inp" value={name} onChange={(e) => setName(e.target.value)} data-autofocus />
        </Field>
        <Field label="Public path" hint="Lower-case letters, digits and hyphens. The form is at /project/path.">
          <input className="inp mono" value={touched ? slug : suggestion} onChange={(e) => { setTouched(true); setSlug(e.target.value.toLowerCase()); }} />
        </Field>
        <Field label="How candidates access it">
          <select className="inp" value={authMode} onChange={(e) => setAuthMode(e.target.value)}>
            {Object.entries(AUTH_MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <ErrorBox error={error} />
      </div>
    </Modal>
  );
}

/* ----------------------------------------------------------------------------------------------- detail */

export interface FormDetail {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  state: string;
  lifecycle: string;
  availability: { state: string | null; message: string | null; reason: string | null };
  auth_mode: string;
  timezone: string;
  opens_local: string | null;
  closes_local: string | null;
  target_count: number | null;
  hard_cap: number | null;
  submitted_count: number;
  grace_minutes: number;
  allow_draft_view_after_close: boolean;
  allow_edit_after_submit: boolean;
  allow_multiple: boolean;
  application_prefix: string;
  messages: Record<string, string>;
  branding: Record<string, string>;
  public_url: string;
  form_url: string;
  is_default: boolean;
  draft: { id: string; version_no: number; revision: number; schema: FormSchema; updated_at: string } | null;
  published: { id: string; version_no: number; published_at: string; schema: FormSchema } | null;
  issues: { path: string; message: string }[];
  aliases: { slug: string; is_primary: boolean }[];
  counts: { drafts: number; submitted: number; trashed: number };
}

export function FormDetailPage() {
  const { id = '', tab = 'builder' } = useParams();
  const s = useStaff();
  const navigate = useNavigate();
  const toast = useToast();
  const detail = useAsync(async () => (await sapi<FormDetail>(`/manage/forms/${id}`)).data, [id]);
  const [confirm, setConfirm] = useState<null | { title: string; body: string; label: string; danger?: boolean; run: () => Promise<void> }>(null);
  const f = detail.data;
  if (detail.error) return <ErrorBox error={detail.error} />;
  if (!f) return <Spinner />;
  const action = (name: string, title: string, body: string, danger?: boolean) =>
    setConfirm({
      title,
      body,
      label: title,
      danger,
      run: async () => {
        const r = await sapi<FormDetail>(`/manage/forms/${f.id}/state`, { method: 'POST', body: { action: name } });
        detail.setData(r.data);
        toast('Saved');
      },
    });
  const tabs = [
    ['builder', 'Builder'],
    ['settings', 'Settings & schedule'],
    ['share', 'Share'],
    ['versions', 'Versions'],
  ];
  return (
    <>
      <PageHead
        title={<span className="row">{f.name} <LifecycleBadge lifecycle={f.lifecycle} /></span>}
        sub={<span className="mono small">{new URL(f.public_url).pathname}</span>}
        actions={
          <>
            <a className="btn" href={f.form_url} target="_blank" rel="noreferrer">Open public page</a>
            {s.can('forms.activate') ? (
              <>
                {f.state === 'PUBLISHED' ? <button className="btn" onClick={() => action('pause', 'Pause', 'Candidates see the maintenance message until you resume. The schedule is ignored while paused.')}>Pause</button> : null}
                {f.state === 'PAUSED' ? <button className="btn" onClick={() => action('resume', 'Resume', 'The form follows its schedule again.')}>Resume</button> : null}
                {['PUBLISHED', 'PAUSED'].includes(f.state) ? <button className="btn" onClick={() => action('close', 'Close', 'No new applications or submissions until you reopen it.')}>Close</button> : null}
                {f.state === 'CLOSED' ? <button className="btn" onClick={() => action('reopen', 'Reopen', 'The form follows its schedule again.')}>Reopen</button> : null}
                {['PUBLISHED', 'PAUSED', 'CLOSED'].includes(f.state) ? <button className="btn" onClick={() => action('unpublish', 'Unpublish', 'The public address stops showing the form. Applications are kept.')}>Unpublish</button> : null}
                {f.state === 'DRAFT' && f.published ? <button className="btn" onClick={() => action('publish', 'Publish again', 'The published version becomes public again.')}>Make public</button> : null}
                {f.state !== 'ARCHIVED' ? <button className="btn" onClick={() => action('archive', 'Archive', 'An archived form is not public and cannot be edited. Its applications stay.')}>Archive</button> : <button className="btn" onClick={() => action('unarchive', 'Unarchive', 'The form comes back as closed.')}>Unarchive</button>}
              </>
            ) : null}
            {s.can('forms.create') ? <DuplicateButton form={f} onDone={(nid) => navigate(`/manage/forms/${nid}`)} /> : null}
            {s.can('forms.delete') ? (
              <button className="btn danger" onClick={() => setConfirm({ title: 'Delete form', body: `Delete "${f.name}" permanently? Only forms that were never published and have no applications can be deleted.`, label: 'Delete', danger: true, run: async () => { await sapi(`/manage/forms/${f.id}`, { method: 'DELETE' }); navigate('/manage/forms'); } })}>Delete</button>
            ) : null}
          </>
        }
      />
      {f.availability.message && f.lifecycle !== 'OPEN' ? <div className="mb"><Notice tone="warn">Candidates see: “{f.availability.message}”</Notice></div> : null}
      <nav className="tabs" aria-label="Form sections">
        {tabs.map(([k, label]) => (
          <Link key={k} to={`/manage/forms/${f.id}/${k}`} className={tab === k ? 'active' : ''}>{label}</Link>
        ))}
      </nav>
      {tab === 'builder' ? <Builder form={f} onChanged={detail.reload} /> : null}
      {tab === 'settings' ? <SettingsTab form={f} onSaved={detail.setData} /> : null}
      {tab === 'share' ? <ShareTab form={f} onChanged={detail.setData} /> : null}
      {tab === 'versions' ? <VersionsTab form={f} onChanged={detail.reload} /> : null}
      {confirm ? (
        <Confirm title={confirm.title} confirmLabel={confirm.label} danger={confirm.danger} onConfirm={confirm.run} onClose={() => setConfirm(null)}>
          {confirm.body}
        </Confirm>
      ) : null}
    </>
  );
}

function DuplicateButton({ form, onDone }: { form: FormDetail; onDone: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(`${form.name} (copy)`);
  const [error, setError] = useState<unknown>(null);
  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}>Duplicate</button>
      {open ? (
        <Modal title="Duplicate form" onClose={() => setOpen(false)} actions={<><button className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn primary" onClick={async () => { try { const r = await sapi<{ id: string }>(`/manage/forms/${form.id}/duplicate`, { method: 'POST', body: { name } }); setOpen(false); onDone(r.data.id); } catch (e) { setError(e); } }}>Duplicate</button></>}>
          <Field label="Name of the copy" required><input className="inp" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <p className="small muted mt">The copy gets the current schema as a draft and the same settings, without schedule or applications.</p>
          <ErrorBox error={error} />
        </Modal>
      ) : null}
    </>
  );
}

function SettingsTab({ form, onSaved }: { form: FormDetail; onSaved: (f: FormDetail) => void }) {
  const s = useStaff();
  const toast = useToast();
  const editable = s.can('forms.edit');
  /* Modules of the project's plan: without them the dates and this form's branding stay as they are. */
  const schedulable = s.inPlan('scheduling');
  const brandable = s.inPlan('branding');
  const notInPlan = (module: string) => `${module} is not included in your plan (${s.context?.plan?.name})`;
  const [v, setV] = useState({
    name: form.name,
    description: form.description ?? '',
    authMode: form.auth_mode,
    timezone: form.timezone,
    opensLocal: form.opens_local ?? '',
    closesLocal: form.closes_local ?? '',
    targetCount: form.target_count?.toString() ?? '',
    hardCap: form.hard_cap?.toString() ?? '',
    graceMinutes: String(form.grace_minutes),
    allowDraftViewAfterClose: form.allow_draft_view_after_close,
    allowEditAfterSubmit: form.allow_edit_after_submit,
    allowMultiple: form.allow_multiple,
    applicationPrefix: form.application_prefix,
    messages: { comingSoon: '', closed: '', paused: '', capReached: '', success: '', instructions: '', terms: '', privacy: '', ...form.messages },
    branding: { headline: '', subheadline: '', primaryColor: '', ...form.branding },
  });
  /* The appearance this form overrides (everything else comes from the project's branding). */
  const [look, setLook] = useState<Record<string, unknown>>(() => Object.fromEntries(APPEARANCE_KEYS.filter((k) => (form.branding as Record<string, unknown>)[k] !== undefined).map((k) => [k, (form.branding as Record<string, unknown>)[k]])));
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof v>(k: K, x: (typeof v)[K]) => setV((o) => ({ ...o, [k]: x }));
  const num = (x: string) => (x.trim() === '' ? null : Number(x));
  const fields = error instanceof Error && 'fields' in error ? (error as { fields: () => Record<string, string> }).fields() : {};
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          const r = await sapi<FormDetail>(`/manage/forms/${form.id}/settings`, {
            method: 'PATCH',
            body: {
              name: v.name,
              description: v.description || null,
              authMode: v.authMode,
              timezone: v.timezone,
              opensLocal: v.opensLocal || null,
              closesLocal: v.closesLocal || null,
              targetCount: num(v.targetCount),
              hardCap: num(v.hardCap),
              graceMinutes: Number(v.graceMinutes || 0),
              allowDraftViewAfterClose: v.allowDraftViewAfterClose,
              allowEditAfterSubmit: v.allowEditAfterSubmit,
              allowMultiple: v.allowMultiple,
              applicationPrefix: v.applicationPrefix,
              messages: Object.fromEntries(Object.entries(v.messages).map(([k, x]) => [k, x || null])),
              branding: { headline: v.branding.headline || null, subheadline: v.branding.subheadline || null, primaryColor: v.branding.primaryColor || null, ...Object.fromEntries(APPEARANCE_KEYS.map((k) => [k, look[k] ?? null])) },
            },
          });
          onSaved(r.data);
          toast('Settings saved');
        } catch (err) {
          setError(err);
        } finally {
          setBusy(false);
        }
      }}
    >
      <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0 }} className="stack">
        <Card title="General">
          <div className="grid2">
            <Field label="Name" required error={fields.name}><input className="inp" value={v.name} onChange={(e) => set('name', e.target.value)} /></Field>
            <Field label="Candidate access"><select className="inp" value={v.authMode} onChange={(e) => set('authMode', e.target.value)}>{Object.entries(AUTH_MODES).map(([k, x]) => <option key={k} value={k}>{x}</option>)}</select></Field>
            <DescriptionField label="Description" className="w-full" max={2000} value={v.description} onChange={(x) => set('description', x)} />
            <Field label="Application number prefix" error={fields.applicationPrefix} hint="e.g. INT → INT-000123"><input className="inp mono" value={v.applicationPrefix} onChange={(e) => set('applicationPrefix', e.target.value.toUpperCase())} /></Field>
          </div>
          <div className="stack mt">
            <label className="check"><input type="checkbox" checked={v.allowMultiple} onChange={(e) => set('allowMultiple', e.target.checked)} /> A candidate may submit several applications (signed-in forms)</label>
            <label className="check"><input type="checkbox" checked={v.allowEditAfterSubmit} onChange={(e) => set('allowEditAfterSubmit', e.target.checked)} /> Candidates may change a submitted application while the form is open (changes are kept in the history)</label>
          </div>
        </Card>
        <Card title="Schedule and limits">
          <div className="grid3">
            <Field label="Time zone"><select className="inp" value={v.timezone} onChange={(e) => set('timezone', e.target.value)}>{timeZones(v.timezone).map((z) => <option key={z}>{z}</option>)}</select></Field>
            <Field label="Opens" hint={schedulable ? 'Empty = as soon as published' : notInPlan('Scheduling')} error={fields.opensLocal}><input className="inp" type="datetime-local" value={v.opensLocal} disabled={!schedulable} onChange={(e) => set('opensLocal', e.target.value)} /></Field>
            <Field label="Closes" hint={schedulable ? 'Empty = no end' : notInPlan('Scheduling')} error={fields.closesLocal}><input className="inp" type="datetime-local" value={v.closesLocal} disabled={!schedulable} onChange={(e) => set('closesLocal', e.target.value)} /></Field>
            <Field label="Target (dashboard goal)" hint="Never closes the form" error={fields.targetCount}><input className="inp" type="number" min={0} value={v.targetCount} onChange={(e) => set('targetCount', e.target.value)} /></Field>
            <Field label="Hard cap" hint="No submission beyond it" error={fields.hardCap}><input className="inp" type="number" min={1} value={v.hardCap} onChange={(e) => set('hardCap', e.target.value)} /></Field>
            <Field label="Grace period (minutes)" hint="Drafts started before the close may still be submitted"><input className="inp" type="number" min={0} max={1440} value={v.graceMinutes} onChange={(e) => set('graceMinutes', e.target.value)} /></Field>
          </div>
          <label className="check mt"><input type="checkbox" checked={v.allowDraftViewAfterClose} onChange={(e) => set('allowDraftViewAfterClose', e.target.checked)} /> Candidates can still view (not change) their draft after the close</label>
          <p className="small muted mt">Submitted so far: {form.submitted_count}. Availability is checked by the server when the form is read, at every save and at submission.</p>
        </Card>
        <Card title="Messages">
          <div className="grid2">
            <Field label="Coming soon message"><textarea className="inp" value={v.messages.comingSoon} onChange={(e) => set('messages', { ...v.messages, comingSoon: e.target.value })} /></Field>
            <Field label="Closed message"><textarea className="inp" value={v.messages.closed} onChange={(e) => set('messages', { ...v.messages, closed: e.target.value })} /></Field>
            <Field label="Maintenance (paused) message"><textarea className="inp" value={v.messages.paused} onChange={(e) => set('messages', { ...v.messages, paused: e.target.value })} /></Field>
            <Field label="Cap reached message"><textarea className="inp" value={v.messages.capReached} onChange={(e) => set('messages', { ...v.messages, capReached: e.target.value })} /></Field>
            <Field label="Instructions" hint="Shown above the form. Simple formatting: **bold**, *italic*, - lists, [link](https://…)"><textarea className="inp" value={v.messages.instructions} onChange={(e) => set('messages', { ...v.messages, instructions: e.target.value })} /></Field>
            <Field label="Success message"><textarea className="inp" value={v.messages.success} onChange={(e) => set('messages', { ...v.messages, success: e.target.value })} /></Field>
            <Field label="Terms (must be accepted before submitting)"><textarea className="inp" value={v.messages.terms} onChange={(e) => set('messages', { ...v.messages, terms: e.target.value })} /></Field>
            <Field label="Privacy notice"><textarea className="inp" value={v.messages.privacy} onChange={(e) => set('messages', { ...v.messages, privacy: e.target.value })} /></Field>
          </div>
        </Card>
        <Card title="Branding of this form" actions={<span className="small muted">{brandable ? "Empty = the project's branding" : notInPlan('Form branding')}</span>}>
          <fieldset disabled={!brandable} className="stack" style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <div className="grid3">
            <Field label="Headline"><input className="inp" value={v.branding.headline} onChange={(e) => set('branding', { ...v.branding, headline: e.target.value })} /></Field>
            <Field label="Sub-headline"><input className="inp" value={v.branding.subheadline} onChange={(e) => set('branding', { ...v.branding, subheadline: e.target.value })} /></Field>
            <Field label="Primary colour"><input className="inp" type="color" value={v.branding.primaryColor || '#4f46e5'} onChange={(e) => set('branding', { ...v.branding, primaryColor: e.target.value })} /></Field>
          </div>
          <h3 className="mt mb">Appearance</h3>
          <p className="small muted mb">Leave a setting on "Project default" to use the project's form branding.</p>
          <AppearanceEditor value={look} onChange={setLook} inherit disabled={!brandable} />
          </fieldset>
        </Card>
      </fieldset>
      <ErrorBox error={error} />
      {editable ? <div className="row end"><button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button></div> : null}
    </form>
  );
}

function ShareTab({ form, onChanged }: { form: FormDetail; onChanged: (f: FormDetail) => void }) {
  const s = useStaff();
  const toast = useToast();
  const [qr, setQr] = useState('');
  const [slug, setSlug] = useState(form.slug);
  const [error, setError] = useState<unknown>(null);
  const [ask, askDialog] = useConfirm();
  useEffect(() => {
    void QRCode.toDataURL(form.public_url, { margin: 1, width: 240 }).then(setQr);
  }, [form.public_url]);
  return (
    <div className="grid2">
      <Card title="Public address">
        <div className="stack">
          <div className="row"><code className="mono grow">{form.public_url}</code><CopyButton text={form.public_url} /></div>
          {form.is_default ? <p className="small muted">This is the project's default form: it is also at {form.form_url}.</p> : null}
          {s.can('settings.edit') && !form.is_default ? (
            <button
              className="btn sm"
              style={{ alignSelf: 'flex-start' }}
              onClick={() =>
                ask({
                  title: 'Change the default form',
                  confirmLabel: 'Make it the default',
                  body: `The project's own address /${s.context?.project.slug ?? ''} will open “${form.name}” instead of the current default form. When the project website is switched on, visitors see the website there first.`,
                  run: async () => {
                    await sapi(`/manage/forms/${form.id}/default`, { method: 'POST' });
                    toast('This form is now the default form of the project');
                    onChanged({ ...form, is_default: true });
                  },
                })
              }
            >
              Make it the project's default form
            </button>
          ) : null}
          {s.can('forms.edit') ? (
            <form className="row" onSubmit={async (e) => { e.preventDefault(); setError(null); try { const r = await sapi<FormDetail>(`/manage/forms/${form.id}/slug`, { method: 'PATCH', body: { slug } }); onChanged(r.data); toast('Path changed; the old one redirects'); } catch (err) { setError(err); } }}>
              <Field label="Form path" className="grow" hint="The old path keeps working as a redirect and is never given to another form.">
                <input className="inp mono" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} />
              </Field>
              <button className="btn" style={{ alignSelf: 'center', marginTop: 6 }}>Change</button>
            </form>
          ) : null}
          <ErrorBox error={error} />
          {form.aliases.filter((a) => !a.is_primary).length ? (
            <p className="small muted">Old paths (redirect here): {form.aliases.filter((a) => !a.is_primary).map((a) => a.slug).join(', ')}</p>
          ) : null}
        </div>
      </Card>
      <Card title="QR code">
        {qr ? (
          <div className="stack" style={{ alignItems: 'flex-start' }}>
            <img src={qr} alt={`QR code for ${form.public_url}`} width={200} height={200} />
            <a className="btn sm" href={qr} download={`${form.slug}-qr.png`}>Download PNG</a>
          </div>
        ) : <Spinner />}
      </Card>
      {askDialog}
    </div>
  );
}

function VersionsTab({ form, onChanged }: { form: FormDetail; onChanged: () => void }) {
  const s = useStaff();
  const toast = useToast();
  const list = useAsync(async () => (await sapi<{ id: string; version_no: number; status: string; notes: string | null; published_at: string | null; published_by_name: string | null; applications: number; fields: number; created_at: string }[]>(`/manage/forms/${form.id}/versions`)).data, [form.id]);
  const [confirm, setConfirm] = useState<{ id: string; no: number } | null>(null);
  return (
    <Card title="Version history" flush>
      {list.loading ? <Spinner /> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Version</th><th>Status</th><th>Published</th><th>Fields</th><th>Applications</th><th>Notes</th><th /></tr></thead>
            <tbody>
              {list.data?.map((v) => (
                <tr key={v.id}>
                  <td>v{v.version_no}</td>
                  <td><Badge tone={v.status === 'PUBLISHED' ? 'green' : v.status === 'DRAFT' ? 'amber' : undefined}>{v.status.toLowerCase()}</Badge></td>
                  <td className="small">{v.published_at ? `${fmtDate(v.published_at)} · ${v.published_by_name ?? ''}` : '—'}</td>
                  <td>{v.fields}</td>
                  <td>{v.applications}</td>
                  <td className="small">{v.notes ?? ''}</td>
                  <td>{v.status === 'SUPERSEDED' && s.can('forms.publish') && s.can('forms.edit') ? <button className="btn sm" onClick={() => setConfirm({ id: v.id, no: v.version_no })}>Publish again</button> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="small muted" style={{ padding: '0 18px 14px' }}>Published versions never change. Applications stay on the version they were started on; new applicants get the published version.</p>
      {confirm ? (
        <Confirm title={`Publish version ${confirm.no} again`} confirmLabel="Publish" onClose={() => setConfirm(null)} onConfirm={async () => { await sapi(`/manage/forms/${form.id}/versions/${confirm.id}/republish`, { method: 'POST' }); toast('Published'); list.reload(); onChanged(); }}>
          Its schema becomes a new version and is published now. A current draft is discarded.
        </Confirm>
      ) : null}
    </Card>
  );
}
