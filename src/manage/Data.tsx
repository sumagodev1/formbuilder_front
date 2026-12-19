import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { assetUrl } from '../api';
import { DragGrip, moved, useDragSort } from '../components/DragSort';
import { Badge, Confirm, CopyButton, Empty, ErrorBox, Field, Modal, Notice, PageHead, Pager, Spinner, fmtDate, useAsync, useConfirm, useToast, timeZones } from '../components/ui';
import { FONT_NAME } from '../components/fonts';
import type { Branding } from '../public/look';
import { AppearanceEditor, FormLookPreview } from './Appearance';
import { CARD_INFO } from './Dashboard';
import { Card } from './Layout';
import { FormPicker, sapi, useFormParam, useForms } from './common';
import type { DashConfig, ListField } from './Applications';
import { FilterEditor, filterCandidates, normalizeFilters } from './FilterSettings';
import { useStaff } from './session';
import { Description } from '../components/Description';
import { DescriptionField } from '../components/DescriptionField';

/* ------------------------------------------------------------------------------------------------ master data */

interface MasterList {
  id: string;
  name: string;
  description: string | null;
  parent_list_id: string | null;
  parent_list_name: string | null;
  is_active: boolean;
  items: number;
  active_items: number;
}

export function MastersPage() {
  const s = useStaff();
  const lists = useAsync(async () => (await sapi<MasterList[]>('/manage/masters')).data, []);
  const [editing, setEditing] = useState<MasterList | 'new' | null>(null);
  const [del, setDel] = useState<MasterList | null>(null);
  const [ask, askDialog] = useConfirm();
  const toggle = (l: MasterList) =>
    ask({
      title: l.is_active ? 'Deactivate list' : 'Activate list',
      confirmLabel: l.is_active ? 'Deactivate' : 'Activate',
      danger: l.is_active,
      body: l.is_active
        ? `Fields that take their choices from “${l.name}” stop offering any of its items to new answers. Answers already given keep their labels.`
        : `Fields that take their choices from “${l.name}” offer its active items again.`,
      run: async () => {
        await sapi(`/manage/masters/${l.id}`, { method: 'PATCH', body: { isActive: !l.is_active } });
        lists.reload();
      },
    });
  return (
    <>
      <PageHead title="Master data" sub="Lists that forms take their choices from: technologies, qualifications, colleges, locations, documents… Lists can have a parent list (State → District)." actions={s.can('masters.create') ? <button className="btn primary" onClick={() => setEditing('new')}>New list</button> : null} />
      <ErrorBox error={lists.error} />
      {!lists.data ? <Spinner /> : !lists.data.length ? <div className="card"><Empty title="No master lists yet" /></div> : (
        <div className="card flush table-wrap">
          <table className="table">
            <thead><tr><th>List</th><th>Parent list</th><th>Items</th><th>Status</th><th /></tr></thead>
            <tbody>
              {lists.data.map((l) => (
                <tr key={l.id}>
                  <td><Link to={`/manage/masters/${l.id}`}><strong>{l.name}</strong></Link><Description text={l.description} className="small muted" compact /></td>
                  <td>{l.parent_list_name ?? '—'}</td>
                  <td>{l.active_items} active / {l.items}</td>
                  <td><Badge tone={l.is_active ? 'green' : undefined}>{l.is_active ? 'Active' : 'Inactive'}</Badge></td>
                  <td>
                    <div className="row">
                      {s.can('masters.edit') ? <button className="btn sm" onClick={() => setEditing(l)}>Edit</button> : null}
                      {s.can('masters.edit') ? <button className="btn sm" onClick={() => toggle(l)}>{l.is_active ? 'Deactivate' : 'Activate'}</button> : null}
                      {s.can('masters.delete') ? <button className="btn sm danger" onClick={() => setDel(l)}>Delete</button> : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing ? <ListDialog list={editing === 'new' ? null : editing} lists={lists.data ?? []} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); lists.reload(); }} /> : null}
      {del ? <Confirm title="Delete list" danger confirmLabel="Delete" onClose={() => setDel(null)} onConfirm={async () => { await sapi(`/manage/masters/${del.id}`, { method: 'DELETE' }); lists.reload(); }}>Delete “{del.name}”? A list that has items, child lists or form fields using it cannot be deleted — deactivate it instead.</Confirm> : null}
      {askDialog}
    </>
  );
}

function ListDialog({ list, lists, onClose, onSaved }: { list: MasterList | null; lists: MasterList[]; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(list?.name ?? '');
  const [description, setDescription] = useState(list?.description ?? '');
  const [parent, setParent] = useState(list?.parent_list_id ?? '');
  const [error, setError] = useState<unknown>(null);
  return (
    <Modal title={list ? 'Edit list' : 'New list'} onClose={onClose} actions={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={async () => { try { if (list) await sapi(`/manage/masters/${list.id}`, { method: 'PATCH', body: { name, description: description || null } }); else await sapi('/manage/masters', { method: 'POST', body: { name, description: description || null, parentListId: parent || null } }); onSaved(); } catch (e) { setError(e); } }}>Save</button></>}>
      <div className="stack">
        <Field label="Name" required><input className="inp" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <DescriptionField label="Description" max={500} value={description} onChange={setDescription} />
        {!list ? (
          <Field label="Parent list" hint="Items of this list will belong to an item of the parent list">
            <select className="inp" value={parent} onChange={(e) => setParent(e.target.value)}><option value="">None</option>{lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
          </Field>
        ) : null}
        <ErrorBox error={error} />
      </div>
    </Modal>
  );
}

interface Item {
  id: string;
  code: string;
  label: string;
  sort_order: number;
  is_active: boolean;
  parent_item_id: string | null;
  parent_label: string | null;
  parent_code: string | null;
}

export function MasterListPage() {
  const { id = '' } = useParams();
  const s = useStaff();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const lists = useAsync(async () => (await sapi<MasterList[]>('/manage/masters')).data, []);
  const items = useAsync(async () => await sapi<Item[]>(`/manage/masters/${id}/items`, { query: { page, limit: 50, search: search || undefined, sortBy: 'sort_order', sortOrder: 'ASC' } }), [id, page, search]);
  const list = lists.data?.find((l) => l.id === id);
  const parentItems = useAsync(async () => (list?.parent_list_id ? (await sapi<Item[]>(`/manage/masters/${list.parent_list_id}/items`, { query: { limit: 100, sortBy: 'label', sortOrder: 'ASC' } })).data : []), [list?.parent_list_id]);
  const [adding, setAdding] = useState(false);
  const [bulk, setBulk] = useState(false);
  const [del, setDel] = useState<Item | null>(null);
  const [edit, setEdit] = useState<Item | null>(null);
  const [moveError, setMoveError] = useState<unknown>(null);
  const [ask, askDialog] = useConfirm();
  const toggle = (it: Item) =>
    ask({
      title: it.is_active ? 'Deactivate item' : 'Activate item',
      confirmLabel: it.is_active ? 'Deactivate' : 'Activate',
      danger: it.is_active,
      body: it.is_active
        ? `“${it.label}” is no longer offered as a choice for new answers. Answers that already use it keep showing its label.`
        : `“${it.label}” is offered as a choice again.`,
      run: async () => {
        await sapi(`/manage/masters/${id}/items/${it.id}`, { method: 'PATCH', body: { isActive: !it.is_active } });
        items.reload();
      },
    });
  /* Drag and drop puts an item just before or after another; the server renumbers the list (search and pages included). */
  const canOrder = s.can('masters.edit');
  const itemDrag = useDragSort((from, to) => {
    if (!items.data) return;
    const shown = items.data.data;
    const target = shown[to]!;
    items.setData({ ...items.data, data: moved(shown, from, to) });
    setMoveError(null);
    sapi(`/manage/masters/${id}/items/${shown[from]!.id}/move`, { method: 'POST', body: { targetId: target.id, place: to > from ? 'after' : 'before' } })
      .then(() => toast('Order saved'), setMoveError)
      .finally(items.reload);
  }, canOrder);
  if (!list) return lists.loading ? <Spinner /> : <ErrorBox error={new Error('List not found')} />;
  return (
    <>
      <PageHead title={list.name} sub={<><Link to="/manage/masters">Master data</Link>{list.parent_list_name ? ` · items belong to ${list.parent_list_name}` : ''}</>} actions={s.can('masters.create') ? <><button className="btn" onClick={() => setBulk(true)}>Import many</button><button className="btn primary" onClick={() => setAdding(true)}>Add item</button></> : null} />
      <div className="card mb"><input className="inp" style={{ maxWidth: 320 }} type="search" placeholder="Search label or code" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></div>
      <ErrorBox error={items.error} />
      <ErrorBox error={moveError} />
      {!items.data ? <Spinner /> : (
        <div className="card flush">
          <div className="table-wrap">
            <table className="table">
              <thead><tr>{canOrder ? <th style={{ width: 28 }} aria-label="Drag to reorder" /> : null}<th>Label</th><th>Code (stored value)</th>{list.parent_list_id ? <th>Parent</th> : null}<th>Order</th><th>Status</th><th /></tr></thead>
              <tbody>
                {items.data.data.map((it, i) => (
                  <tr key={it.id} className={itemDrag.cls(i)} {...itemDrag.row(i)} {...itemDrag.handle(i)}>
                    {canOrder ? <td><DragGrip /></td> : null}
                    <td>{it.label}</td>
                    <td className="mono">{it.code}</td>
                    {list.parent_list_id ? <td>{it.parent_label ?? '—'}</td> : null}
                    <td>{it.sort_order}</td>
                    <td><Badge tone={it.is_active ? 'green' : undefined}>{it.is_active ? 'Active' : 'Inactive'}</Badge></td>
                    <td>
                      <div className="row">
                        {s.can('masters.edit') ? <button className="btn sm" onClick={() => setEdit(it)}>Edit</button> : null}
                        {s.can('masters.edit') ? <button className="btn sm" onClick={() => toggle(it)}>{it.is_active ? 'Deactivate' : 'Activate'}</button> : null}
                        {s.can('masters.delete') ? <button className="btn sm danger" onClick={() => setDel(it)}>Delete</button> : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {items.data.meta ? <Pager meta={items.data.meta} onPage={setPage} /> : null}
        </div>
      )}
      {adding || edit ? <ItemDialog listId={id} item={edit} parents={parentItems.data ?? []} hasParent={!!list.parent_list_id} onClose={() => { setAdding(false); setEdit(null); }} onSaved={() => { setAdding(false); setEdit(null); items.reload(); lists.reload(); }} /> : null}
      {bulk ? <BulkDialog listId={id} hasParent={!!list.parent_list_id} onClose={() => setBulk(false)} onDone={(n) => { setBulk(false); toast(`${n} item(s) added`); items.reload(); lists.reload(); }} /> : null}
      {del ? <Confirm title="Delete item" danger confirmLabel="Delete" onClose={() => setDel(null)} onConfirm={async () => { await sapi(`/manage/masters/${id}/items/${del.id}`, { method: 'DELETE' }); items.reload(); lists.reload(); }}>Delete “{del.label}”? An item that applications, conditional rules or child items refer to cannot be deleted — deactivate it instead: it stays readable in earlier answers.</Confirm> : null}
      {askDialog}
    </>
  );
}

function ItemDialog({ listId, item, parents, hasParent, onClose, onSaved }: { listId: string; item: Item | null; parents: Item[]; hasParent: boolean; onClose: () => void; onSaved: () => void }) {
  const [code, setCode] = useState(item?.code ?? '');
  const [label, setLabel] = useState(item?.label ?? '');
  const [order, setOrder] = useState(item ? String(item.sort_order) : '');
  const [parent, setParent] = useState(item?.parent_item_id ?? '');
  const [error, setError] = useState<unknown>(null);
  return (
    <Modal title={item ? 'Edit item' : 'Add item'} onClose={onClose} actions={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={async () => { try { if (item) await sapi(`/manage/masters/${listId}/items/${item.id}`, { method: 'PATCH', body: { label, sortOrder: Number(order) || 0, ...(hasParent ? { parentItemId: parent || null } : {}) } }); else await sapi(`/manage/masters/${listId}/items`, { method: 'POST', body: { code, label, ...(order.trim() ? { sortOrder: Number(order) || 0 } : {}), parentItemId: parent || null } }); onSaved(); } catch (e) { setError(e); } }}>Save</button></>}>
      <div className="stack">
        <Field label="Label" required><input className="inp" value={label} onChange={(e) => { setLabel(e.target.value); if (!item && !code) setCode(''); }} /></Field>
        <Field label="Code" required hint={item ? 'The stored value never changes' : 'Stored in answers; cannot be changed later'}><input className="inp mono" value={code || (!item ? label.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) : '')} disabled={!!item} onChange={(e) => setCode(e.target.value)} /></Field>
        {hasParent ? <Field label="Parent"><select className="inp" value={parent} onChange={(e) => setParent(e.target.value)}><option value="">—</option>{parents.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></Field> : null}
        <Field label="Order" hint={item ? 'Or drag the rows of the list' : 'Leave empty to add it at the end; you can also drag the rows of the list'}><input className="inp" type="number" min={0} value={order} onChange={(e) => setOrder(e.target.value)} /></Field>
        <ErrorBox error={error} />
      </div>
    </Modal>
  );
}

function BulkDialog({ listId, hasParent, onClose, onDone }: { listId: string; hasParent: boolean; onClose: () => void; onDone: (n: number) => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<unknown>(null);
  return (
    <Modal title="Import many items" onClose={onClose} actions={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={async () => {
      try {
        const items = text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const [code, label, parentCode] = l.split(',').map((x) => x.trim()); return { code: code!, label: label || code!, ...(parentCode ? { parentCode } : {}) }; });
        const r = await sapi<{ added: number }>(`/manage/masters/${listId}/items/bulk`, { method: 'POST', body: { items } });
        onDone(r.data.added);
      } catch (e) { setError(e); }
    }}>Import</button></>}>
      <p className="small muted">One item per line: <code>code,label{hasParent ? ',parent code' : ''}</code>. Codes that exist already are skipped.</p>
      <textarea className="inp mono" style={{ minHeight: 220 }} value={text} onChange={(e) => setText(e.target.value)} placeholder={hasParent ? 'PUNE,Pune,MH' : 'JAVA,Java'} />
      <ErrorBox error={error} />
    </Modal>
  );
}

/* --------------------------------------------------------------------------------------------------- branding */

interface Settings {
  id: string;
  code: string;
  name: string;
  slug: string;
  description: string | null;
  timezone: string;
  default_form_id: string | null;
  settings: { branding?: Record<string, string>; contact?: Record<string, string> };
  statuses: string[];
  aliases: { slug: string; is_primary: boolean }[];
  assets: { id: string; kind: string }[];
  fonts: string[];
  max_submissions: number | null;
  max_users: number | null;
  max_storage_mb: number | null;
  max_forms: number | null;
  storage_bytes: number;
  expires_at: string | null;
  plan_id: string | null;
  plan_name: string | null;
}

const BRAND_TEXT = [
  ['title', 'Browser title'],
  ['headline', 'Headline'],
  ['subheadline', 'Sub-headline'],
  ['description', 'Description'],
  ['instructions', 'Instructions'],
  ['footer', 'Footer'],
  ['terms', 'Terms'],
  ['privacy', 'Privacy notice'],
  ['successMessage', 'Success message'],
] as const;
const COLORS = [
  ['primaryColor', 'Primary'],
  ['secondaryColor', 'Secondary'],
  ['backgroundColor', 'Background'],
  ['buttonColor', 'Buttons'],
] as const;

export function BrandingPage() {
  const s = useStaff();
  const toast = useToast();
  const data = useAsync(async () => (await sapi<Settings>('/manage/settings')).data, []);
  const [b, setB] = useState<Record<string, unknown>>({});
  /* A text setting of the branding (colours, texts, picture ids). */
  const bs = (k: string) => (typeof b[k] === 'string' ? (b[k] as string) : '');
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (data.data) setB({ ...(data.data.settings.branding ?? {}) });
  }, [data.data]);
  if (!data.data) return data.error ? <ErrorBox error={data.error} /> : <Spinner />;
  const editable = s.can('branding.edit');
  const upload = async (kind: 'LOGO' | 'FAVICON' | 'BANNER', file: File) => {
    const fd = new FormData();
    fd.append('kind', kind);
    fd.append('file', file);
    try {
      const r = await sapi<{ id: string }>('/manage/branding/assets', { method: 'POST', body: fd });
      /* A banner is drawn only by the "Banner picture" header: a new banner switches the default header to it. */
      const showBanner = kind === 'BANNER' && (!b.headerStyle || b.headerStyle === 'gradient');
      setB((x) => ({ ...x, [`${kind.toLowerCase()}AssetId`]: r.data.id, ...(showBanner ? { headerStyle: 'image' } : {}) }));
      toast(showBanner ? 'Banner uploaded and shown in the header — save to use it' : 'Image uploaded — save to use it');
    } catch (e) {
      setError(e);
    }
  };
  return (
    <>
      <PageHead title="Form branding" sub="How the project's public forms look: colours, pictures, texts and the whole appearance. A form can override these in its settings." actions={editable ? <button className="btn primary" onClick={async () => { setError(null); try { await sapi('/manage/branding', { method: 'PUT', body: Object.fromEntries(Object.entries(b).filter(([, v]) => v !== '' && v !== null && v !== undefined)) }); toast('Branding saved'); data.reload(); } catch (e) { setError(e); } }}>Save branding</button> : null} />
      <ErrorBox error={error} />
      <div className="grid" style={{ alignItems: 'start' }}>
        <div className="stack" style={{ gridColumn: 'span 3' }}>
          <Card title="Images">
            <div className="grid3">
              {(['LOGO', 'FAVICON', 'BANNER'] as const).map((k) => {
                const id = bs(`${k.toLowerCase()}AssetId`);
                return (
                  <div key={k} className="stack tight">
                    <span className="label">{k.charAt(0) + k.slice(1).toLowerCase()}</span>
                    {id ? <img src={assetUrl(id)!} alt="" style={{ maxWidth: '100%', maxHeight: 90, objectFit: 'contain', border: '1px solid var(--border)', borderRadius: 8 }} /> : <span className="small muted">None</span>}
                    {editable ? (
                      <div className="row">
                        <label className="btn sm">Upload<input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(k, f); }} /></label>
                        {id ? <button className="btn sm" onClick={() => setB((x) => { const n = { ...x }; delete n[`${k.toLowerCase()}AssetId`]; return n; })}>Remove</button> : null}
                      </div>
                    ) : null}
                    {k === 'BANNER' && id && b.headerStyle !== 'image' ? (
                      <p className="hint" role="note">
                        Not shown: the banner appears only when <b>Header</b> (below) is “Banner picture”.{' '}
                        {editable ? (
                          <button type="button" className="link" onClick={() => setB((x) => ({ ...x, headerStyle: 'image' }))}>
                            Show it in the header
                          </button>
                        ) : null}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
            <p className="hint mt">PNG, JPEG or WEBP, up to 2 MB. SVG is not accepted.</p>
          </Card>
          <Card title="Colours and font">
            <div className="grid3">
              {COLORS.map(([k, l]) => (
                <Field key={k} label={l}><div className="row"><input type="color" value={bs(k) || '#4f46e5'} disabled={!editable} onChange={(e) => setB({ ...b, [k]: e.target.value })} aria-label={`${l} colour`} /><input className="inp mono" style={{ flex: '1 1 80px', minWidth: 0, maxWidth: 130 }} value={bs(k)} disabled={!editable} onChange={(e) => setB({ ...b, [k]: e.target.value })} placeholder="#rrggbb" /></div></Field>
              ))}
              <Field label="Font" hint="The same on every page of the platform"><input className="inp" value={FONT_NAME} readOnly disabled aria-readonly="true" /></Field>
            </div>
          </Card>
          <Card title="Appearance of the form">
            <AppearanceEditor value={b} onChange={setB} disabled={!editable} />
          </Card>
          <Card title="Texts">
            <p className="small muted mb">Simple formatting: **bold**, *italic*, - lists, [link](https://…). No HTML.</p>
            <div className="grid2">
              {BRAND_TEXT.map(([k, l]) => (
                k === 'description' ? <DescriptionField key={k} label={l} max={5000} disabled={!editable} value={bs(k)} onChange={(x) => setB((o) => ({ ...o, [k]: x }))} /> : <Field key={k} label={l}>{['title', 'headline', 'subheadline'].includes(k) ? <input className="inp" disabled={!editable} value={bs(k)} onChange={(e) => setB({ ...b, [k]: e.target.value })} /> : <textarea className="inp" disabled={!editable} value={bs(k)} onChange={(e) => setB({ ...b, [k]: e.target.value })} />}</Field>
              ))}
            </div>
          </Card>
        </div>
        <div style={{ gridColumn: 'span 3', position: 'sticky', top: 70, maxHeight: 'calc(100vh - 90px)', overflowY: 'auto' }}>
          <Card title="Live preview">
            <FormLookPreview branding={b as Branding} projectName={data.data.name} formName={bs('headline') || 'Registration form'} />
          </Card>
        </div>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------------------------------ dashboard settings */

export function DashboardSettingsPage() {
  const s = useStaff();
  const toast = useToast();
  const forms = useForms();
  const [formId, setFormId] = useFormParam(forms.data);
  const canProject = s.can('dashboard_settings.manage');
  const [scope, setScope] = useState<'project' | 'user'>(canProject ? 'project' : 'user');
  const data = useAsync(async () => (formId ? (await sapi<{ config: DashConfig; source: string; projectConfig: DashConfig; fields: ListField[]; systemColumns: { key: string; label: string }[] }>('/manage/dashboard-config', { query: { formId } })).data : null), [formId]);
  const [c, setC] = useState<DashConfig | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [ask, askDialog] = useConfirm();
  const columnDrag = useDragSort((from, to) => setC((x) => x && { ...x, columns: moved(x.columns, from, to) }));
  useEffect(() => {
    if (!data.data) return;
    const base = scope === 'project' ? data.data.projectConfig : data.data.config;
    setC({ ...base, filters: normalizeFilters(base.filters, filterCandidates(data.data.fields, data.data.systemColumns)) });
  }, [data.data, scope]);
  if (forms.loading) return <Spinner />;
  if (!forms.data?.length) return <><PageHead title="Dashboard settings" /><div className="card"><Empty title="No forms yet" /></div></>;
  if (!data.data || !c) return data.error ? <ErrorBox error={data.error} /> : <Spinner />;
  const all = [...data.data.systemColumns.map((x) => ({ key: x.key, label: x.label, type: 'system' })), ...data.data.fields.filter((f) => f.listable).map((f) => ({ key: f.key, label: `${f.label}${f.current ? '' : ' (earlier versions)'}`, type: f.type }))];
  const inColumns = (k: string) => c.columns.some((x) => x.key === k);
  const move = (i: number, d: -1 | 1) => setC({ ...c, columns: moved(c.columns, i, i + d) });
  const labelOf = (k: string) => all.find((x) => x.key === k)?.label ?? k;
  return (
    <>
      <PageHead
        title="Dashboard settings"
        sub="Columns, sorting, search, filters, cards and charts of the listing. You only ever see fields your role allows."
        actions={
          <>
            <FormPicker forms={forms.data} value={formId} onChange={setFormId} />
            <select className="inp" style={{ width: 200 }} value={scope} onChange={(e) => setScope(e.target.value as 'project' | 'user')} aria-label="Whose settings">
              {canProject ? <option value="project">Project default (everyone)</option> : null}
              <option value="user">My own view</option>
            </select>
            {scope === 'user' && data.data.source === 'user' ? (
              <button
                className="btn"
                onClick={() =>
                  ask({
                    title: 'Reset my view',
                    confirmLabel: 'Reset',
                    danger: true,
                    body: 'Your own columns, sorting, filters, cards and charts for this form are removed, and you see the project default again.',
                    run: async () => {
                      await sapi('/manage/dashboard-config', { method: 'PUT', body: { formId, scope: 'user', config: null } });
                      toast('Back to the project default');
                      data.reload();
                    },
                  })
                }
              >
                Reset mine
              </button>
            ) : null}
            <button className="btn primary" onClick={async () => { setError(null); try { await sapi('/manage/dashboard-config', { method: 'PUT', body: { formId, scope, config: c } }); toast('Saved'); data.reload(); } catch (e) { setError(e); } }}>Save</button>
          </>
        }
      />
      <ErrorBox error={error} />
      <div className="grid2" style={{ alignItems: 'start' }}>
        <Card title="Columns (order and visibility)">
          <div className="stack tight">
            {c.columns.map((col, i) => (
              <div key={col.key} className={`field-item ${columnDrag.cls(i)}`} {...columnDrag.row(i)} {...columnDrag.handle(i)}>
                <DragGrip />
                <label className="check grow"><input type="checkbox" checked={col.visible} onChange={(e) => setC({ ...c, columns: c.columns.map((x, j) => (j === i ? { ...x, visible: e.target.checked } : x)) })} /> {labelOf(col.key)}</label>
                <button className="btn icon" aria-label="Up" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                <button className="btn icon" aria-label="Down" disabled={i === c.columns.length - 1} onClick={() => move(i, 1)}>↓</button>
                <button className="btn icon danger" aria-label="Remove" onClick={() => setC({ ...c, columns: c.columns.filter((_, j) => j !== i) })}>✕</button>
              </div>
            ))}
            <select className="inp" value="" onChange={(e) => e.target.value && setC({ ...c, columns: [...c.columns, { key: e.target.value, visible: true }] })} aria-label="Add a column">
              <option value="">+ Add a column…</option>
              {all.filter((x) => !inColumns(x.key)).map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
            </select>
          </div>
        </Card>
        <div className="stack">
          <Card title="Listing">
            <div className="grid2">
              <Field label="Default sort"><select className="inp" value={c.sort.key} onChange={(e) => setC({ ...c, sort: { ...c.sort, key: e.target.value } })}>{all.filter((x) => x.key !== '@candidate').map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select></Field>
              <Field label="Order"><select className="inp" value={c.sort.dir} onChange={(e) => setC({ ...c, sort: { ...c.sort, dir: e.target.value as 'ASC' | 'DESC' } })}><option value="DESC">Descending</option><option value="ASC">Ascending</option></select></Field>
              <Field label="Rows per page"><select className="inp" value={c.pageSize} onChange={(e) => setC({ ...c, pageSize: Number(e.target.value) })}>{[10, 25, 50, 100, 200].map((n) => <option key={n}>{n}</option>)}</select></Field>
              <Field label="Layout"><select className="inp" value={c.layout} onChange={(e) => setC({ ...c, layout: e.target.value as 'table' | 'cards' })}><option value="table">Table</option><option value="cards">Cards</option></select></Field>
            </div>
          </Card>
          <Card title="Search fields">
            <div className="chips">
              {data.data.fields.filter((f) => f.searchable !== false && ['text', 'textarea', 'email', 'phone', 'url', 'number'].includes(f.type)).map((f) => (
                <label key={f.key} className="check small"><input type="checkbox" checked={c.searchFields.includes(f.key)} onChange={(e) => setC({ ...c, searchFields: e.target.checked ? [...c.searchFields, f.key] : c.searchFields.filter((x) => x !== f.key) })} /> {f.label}</label>
              ))}
            </div>
          </Card>
          <Card title="Summary cards">
            <div className="chips">
              {Object.entries(CARD_INFO).map(([k, info]) => (
                <label key={k} className="check small"><input type="checkbox" checked={c.cards.includes(k)} onChange={(e) => setC({ ...c, cards: e.target.checked ? [...c.cards, k] : c.cards.filter((x) => x !== k) })} /> {info.label}</label>
              ))}
            </div>
          </Card>
          <Card title="Charts">
            <div className="chips">
              {data.data.fields.filter((f) => ['select', 'radio', 'checkboxes', 'multiselect', 'checkbox', 'rating'].includes(f.type)).map((f) => (
                <label key={f.key} className="check small"><input type="checkbox" checked={c.charts.some((x) => x.key === f.key)} onChange={(e) => setC({ ...c, charts: e.target.checked ? [...c.charts, { key: f.key, type: 'bar' }] : c.charts.filter((x) => x.key !== f.key) })} /> {f.label}</label>
              ))}
            </div>
          </Card>
        </div>
      </div>
      <div className="mt">
        <Card title="Filters">
          <p className="small muted mb">The filters above the applications list, and how each appears. The status filter is always shown.</p>
          <FilterEditor value={c.filters} onChange={(filters) => setC({ ...c, filters })} candidates={filterCandidates(data.data.fields, data.data.systemColumns)} />
        </Card>
      </div>
      {askDialog}
    </>
  );
}

/* ----------------------------------------------------------------------------------------------- notifications */

interface Template {
  id: string;
  form_id: string | null;
  form_name: string | null;
  event: string;
  name: string;
  subject: string;
  body: string;
  enabled: boolean;
  recipients: { candidate: boolean; emails?: string[]; roleIds?: string[] };
}

/* Security e-mails: the wording is the project's, the recipient (the person concerned) and the link or code are the platform's. */
const SECURITY_EVENTS = ['USER_INVITATION', 'PASSWORD_RESET'];

export function NotificationsPage() {
  const s = useStaff();
  const toast = useToast();
  const data = useAsync(async () => (await sapi<{ templates: Template[]; events: { event: string; label: string; when: string }[]; variables: { name: string; description: string }[] }>('/manage/notifications')).data, []);
  const roles = useAsync(async () => (s.can('roles.view') ? (await sapi<{ id: string; name: string }[]>('/manage/roles')).data : []), []);
  const [tab, setTab] = useState<'templates' | 'log'>('templates');
  const [edit, setEdit] = useState<Template | null>(null);
  const [page, setPage] = useState(1);
  const log = useAsync(async () => (tab === 'log' ? await sapi<{ id: string; event: string; recipient: string; subject: string; status: string; attempts: number; last_error: string | null; created_at: string }[]>('/manage/notifications/log', { query: { page, limit: 50 } }) : null), [tab, page]);
  if (!data.data) return data.error ? <ErrorBox error={data.error} /> : <Spinner />;
  return (
    <>
      <PageHead title="Notifications" sub="E-mails sent on events of this project. Invitation and password-reset wording can be adjusted; their secure link or code is always added by the platform. Sign-in verification codes are fixed." />
      <nav className="tabs"><button className={tab === 'templates' ? 'active' : ''} onClick={() => setTab('templates')}>Templates</button><button className={tab === 'log' ? 'active' : ''} onClick={() => setTab('log')}>Delivery log</button></nav>
      {tab === 'templates' ? (
        <div className="card flush table-wrap">
          <table className="table">
            <thead><tr><th>Event</th><th>Template</th><th>Recipients</th><th>Status</th><th /></tr></thead>
            <tbody>
              {data.data.templates.map((t) => {
                const ev = data.data!.events.find((e) => e.event === t.event);
                return (
                  <tr key={t.id}>
                    <td><strong>{ev?.label ?? t.event}</strong><div className="small muted">{ev?.when}</div></td>
                    <td>{t.name}{t.form_name ? <div className="small muted">Only for {t.form_name}</div> : null}</td>
                    <td className="small">{SECURITY_EVENTS.includes(t.event) ? 'The person concerned' : [t.recipients.candidate ? 'Candidate' : null, ...(t.recipients.emails ?? []), ...(t.recipients.roleIds ?? []).map((r) => roles.data?.find((x) => x.id === r)?.name ?? 'Role')].filter(Boolean).join(', ') || '—'}</td>
                    <td><Badge tone={t.enabled ? 'green' : undefined}>{t.enabled ? 'On' : 'Off'}</Badge></td>
                    <td>{s.can('notifications.manage') ? <button className="btn sm" onClick={() => setEdit(t)}>Edit</button> : null}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : !log.data ? <Spinner /> : (
        <div className="card flush">
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>When</th><th>Event</th><th>To</th><th>Subject</th><th>Status</th><th /></tr></thead>
              <tbody>
                {log.data.data.map((l) => (
                  <tr key={l.id}>
                    <td className="small">{fmtDate(l.created_at)}</td>
                    <td className="small">{l.event}</td>
                    <td className="small">{l.recipient}</td>
                    <td className="small">{l.subject}</td>
                    <td><Badge tone={l.status === 'SENT' ? 'green' : l.status === 'FAILED' ? 'red' : 'amber'}>{l.status.toLowerCase()}</Badge>{l.last_error ? <div className="small err">{l.last_error}</div> : null}</td>
                    <td>{l.status === 'FAILED' && s.can('notifications.manage') ? <button className="btn sm" onClick={async () => { await sapi(`/manage/notifications/log/${l.id}/retry`, { method: 'POST' }); log.reload(); }}>Retry</button> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {log.data.meta ? <Pager meta={log.data.meta} onPage={setPage} /> : null}
        </div>
      )}
      {edit ? <TemplateDialog t={edit} variables={data.data.variables} roles={roles.data ?? []} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); toast('Template saved'); data.reload(); }} /> : null}
    </>
  );
}

function TemplateDialog({ t, variables, roles, onClose, onSaved }: { t: Template; variables: { name: string; description: string }[]; roles: { id: string; name: string }[]; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState({ name: t.name, subject: t.subject, body: t.body, enabled: t.enabled, candidate: t.recipients.candidate, emails: (t.recipients.emails ?? []).join(', '), roleIds: t.recipients.roleIds ?? [] });
  const [error, setError] = useState<unknown>(null);
  const security = SECURITY_EVENTS.includes(t.event);
  /* Security e-mails may only use the variables the platform fills for them. */
  const shown = security ? variables.filter((x) => x.name.startsWith('project.') || (t.event === 'USER_INVITATION' && x.name === 'member.name')) : variables;
  return (
    <Modal title="Edit template" wide onClose={onClose} actions={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={async () => { try { await sapi(`/manage/notifications/${t.id}`, { method: 'PUT', body: { name: v.name, subject: v.subject, body: v.body, enabled: v.enabled, recipients: { candidate: v.candidate, emails: v.emails.split(',').map((x) => x.trim()).filter(Boolean), roleIds: v.roleIds } } }); onSaved(); } catch (e) { setError(e); } }}>Save</button></>}>
      <div className="grid" style={{ alignItems: 'start' }}>
        <div className="stack" style={{ gridColumn: 'span 4' }}>
          <label className="check"><input type="checkbox" checked={v.enabled} onChange={(e) => setV({ ...v, enabled: e.target.checked })} /> {security ? 'Use this wording' : 'Send this e-mail'}</label>
          <Field label="Name"><input className="inp" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
          <Field label="Subject"><input className="inp" value={v.subject} onChange={(e) => setV({ ...v, subject: e.target.value })} /></Field>
          <Field label="Body"><textarea className="inp" style={{ minHeight: 200 }} value={v.body} onChange={(e) => setV({ ...v, body: e.target.value })} /></Field>
          {security ? (
            <Notice tone="info">This e-mail goes only to the person concerned. The platform adds the one-time {t.event === 'USER_INVITATION' ? 'invitation link' : 'reset code'} below your text. When it is switched off, the platform's standard wording is used instead, so the {t.event === 'USER_INVITATION' ? 'invitation' : 'reset code'} is still delivered.</Notice>
          ) : (
            <>
              <label className="check"><input type="checkbox" checked={v.candidate} onChange={(e) => setV({ ...v, candidate: e.target.checked })} /> The candidate</label>
              <Field label="Also to (e-mails, comma-separated)"><input className="inp" value={v.emails} onChange={(e) => setV({ ...v, emails: e.target.value })} /></Field>
              {roles.length ? <div className="chips">{roles.map((r) => <label key={r.id} className="check small"><input type="checkbox" checked={v.roleIds.includes(r.id)} onChange={(e) => setV({ ...v, roleIds: e.target.checked ? [...v.roleIds, r.id] : v.roleIds.filter((x) => x !== r.id) })} /> Members with role {r.name}</label>)}</div> : null}
            </>
          )}
          <ErrorBox error={error} />
        </div>
        <div style={{ gridColumn: 'span 2' }}>
          <strong className="small">Variables</strong>
          <ul className="small" style={{ paddingLeft: 16 }}>{shown.map((x) => <li key={x.name}><code>{`{{${x.name}}}`}</code> — {x.description}</li>)}</ul>
          <Notice tone="info">Values are escaped: text from candidates can never inject HTML.</Notice>
        </div>
      </div>
    </Modal>
  );
}

/* --------------------------------------------------------------------------------------------- project settings */

export function SettingsPage() {
  const s = useStaff();
  const toast = useToast();
  const data = useAsync(async () => (await sapi<Settings>('/manage/settings')).data, []);
  const forms = useForms();
  const [v, setV] = useState<{ name: string; description: string; timezone: string; slug: string; statuses: string; email: string; phone: string; address: string; website: string } | null>(null);
  const [qr, setQr] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [ask, askDialog] = useConfirm();
  useEffect(() => {
    if (data.data)
      setV({
        name: data.data.name,
        description: data.data.description ?? '',
        timezone: data.data.timezone,
        slug: data.data.slug,
        statuses: data.data.statuses.join('\n'),
        email: data.data.settings.contact?.email ?? '',
        phone: data.data.settings.contact?.phone ?? '',
        address: data.data.settings.contact?.address ?? '',
        website: data.data.settings.contact?.website ?? '',
      });
  }, [data.data]);
  const url = data.data ? `${window.location.origin}/${data.data.slug}` : '';
  useEffect(() => {
    if (url) void QRCode.toDataURL(url, { margin: 1, width: 200 }).then(setQr);
  }, [url]);
  if (!data.data || !v) return data.error ? <ErrorBox error={data.error} /> : <Spinner />;
  const editable = s.can('settings.edit');
  return (
    <>
      <PageHead title="Settings" sub={`${data.data.name} · ${data.data.code}`} actions={editable ? <button className="btn primary" onClick={async () => { setError(null); try { await sapi('/manage/settings', { method: 'PATCH', body: { name: v.name, description: v.description || null, timezone: v.timezone, slug: v.slug, statuses: v.statuses.split('\n').map((x) => x.trim()).filter(Boolean), contact: { email: v.email || null, phone: v.phone || null, address: v.address || null, website: v.website || null } } }); toast('Settings saved'); data.reload(); void s.refresh(); } catch (e) { setError(e); } }}>Save</button> : null} />
      <ErrorBox error={error} />
      <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0 }} className="stack">
        <div className="grid2" style={{ alignItems: 'start' }}>
          <Card title="Project">
            <div className="stack">
              <Field label="Name"><input className="inp" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
              <DescriptionField label="Description" max={2000} value={v.description} onChange={(x) => setV({ ...v, description: x })} />
              <Field label="Time zone"><select className="inp" value={v.timezone} onChange={(e) => setV({ ...v, timezone: e.target.value })}>{timeZones(v.timezone).map((z) => <option key={z}>{z}</option>)}</select></Field>
              <Field label="Default form (shown at the project's own address)">
                <select
                  className="inp"
                  value={data.data.default_form_id ?? ''}
                  onChange={(e) => {
                    const next = forms.data?.find((f) => f.id === e.target.value);
                    if (!next) return;
                    const current = forms.data?.find((f) => f.id === data.data!.default_form_id);
                    /* The select shows the saved default until this is confirmed. */
                    ask({
                      title: 'Change the default form',
                      confirmLabel: 'Make it the default',
                      body: `The project's own address /${data.data!.slug} will open “${next.name}”${current ? ` instead of “${current.name}”` : ''}. When the project website is switched on, visitors see the website there first.`,
                      run: async () => {
                        await sapi(`/manage/forms/${next.id}/default`, { method: 'POST' });
                        toast('Default form changed');
                        data.reload();
                      },
                    });
                  }}
                >
                  <option value="">—</option>
                  {forms.data?.filter((f) => f.state !== 'ARCHIVED').map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
              </Field>
            </div>
          </Card>
          <Card title="Public address">
            <div className="stack">
              <div className="row"><code className="mono grow">{url}</code><CopyButton text={url} /></div>
              <Field label="Project path" hint="Changing it keeps the old one as a redirect, never given to another project."><input className="inp mono" value={v.slug} onChange={(e) => setV({ ...v, slug: e.target.value.toLowerCase() })} /></Field>
              {data.data.aliases.filter((a) => !a.is_primary).length ? <p className="small muted">Old paths: {data.data.aliases.filter((a) => !a.is_primary).map((a) => a.slug).join(', ')}</p> : null}
              {qr ? <div className="row"><img src={qr} alt={`QR code for ${url}`} width={120} height={120} /><a className="btn sm" href={qr} download={`${data.data.slug}-qr.png`}>Download QR</a></div> : null}
            </div>
          </Card>
          <Card title="Review statuses" actions={<span className="small muted">One per line</span>}>
            <textarea className="inp" style={{ minHeight: 140 }} value={v.statuses} onChange={(e) => setV({ ...v, statuses: e.target.value })} />
            <p className="hint mt">The statuses staff can give submitted applications (e.g. Under review, Shortlisted).</p>
          </Card>
          <Card title="Contact shown on public forms">
            <div className="grid2">
              <Field label="E-mail"><input className="inp" type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></Field>
              <Field label="Phone"><input className="inp" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} /></Field>
              <Field label="Website"><input className="inp" value={v.website} onChange={(e) => setV({ ...v, website: e.target.value })} placeholder="https://…" /></Field>
              <Field label="Address"><input className="inp" value={v.address} onChange={(e) => setV({ ...v, address: e.target.value })} /></Field>
            </div>
          </Card>
        </div>
      </fieldset>
      {askDialog}
    </>
  );
}
