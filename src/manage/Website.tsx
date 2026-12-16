import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ApiError } from '../api';
import { DragGrip, moved, shifted, useDragSort } from '../components/DragSort';
import { FONT_NAME } from '../components/fonts';
import { Badge, ErrorBox, Field, Modal, Notice, PageHead, Spinner, fmtBytes, fmtDate, useConfirm, useToast } from '../components/ui';
import {
  ANNOUNCEMENT_LEVEL,
  BACKGROUNDS,
  checkSite,
  EDITOR_TOOLS,
  FOOTER_DESCRIPTION_LEVEL,
  richPlainText,
  toolsFor,
  type EditorTool,
  type RichLevel,
  DEFAULT_THEME,
  safeLink,
  fieldsOf,
  FONT_WEIGHTS,
  newSection,
  SECTION_SPECS,
  SECTION_TYPES,
  SITE_ICONS,
  TEXT_SIZES,
  videoOf,
  type SectionStyle,
  type SectionType,
  type SiteButton,
  type SiteConfig,
  type SiteField,
  type SiteIssue,
  type SiteSchedule,
  type SiteSection,
  type SiteTheme,
  type TextStyle,
} from '../engine';
import { Icon, Site, type SiteContext, type SiteForm } from '../website/Site';
import { sapi } from './common';
import { useStaff } from './session';

/* The text editor (CKEditor 5) is loaded only when the builder shows a rich text. */
const RichEditor = lazy(() => import('../components/RichEditor'));

/*
 * The website builder (/manage/website): what visitors of /{projectSlug} see before the forms. Sections from a catalogue,
 * each with its content and design; theme colours and fonts; header, footer and page settings. The live preview is the
 * real renderer in a frame (true phone and tablet widths); clicking a part of it opens that part here. Drafts are saved
 * with a revision and published explicitly; the switch decides whether visitors see the website or go straight to the form.
 */

interface Loaded {
  enabled: boolean;
  draft: SiteConfig;
  saved: boolean;
  published: boolean;
  publishedAt: string | null;
  changed: boolean;
  revision: number;
  updatedAt: string | null;
  project: { name: string; slug: string; contact: SiteContext['contact'] };
  defaultForm: string | null;
  forms: SiteForm[];
}
interface Img {
  id: string;
  kind: string;
  url: string;
  size_bytes: number;
  created_at: string;
  file_name?: string | null;
  mime_type?: string;
}
interface Version {
  id: string;
  version_no: number;
  published_at: string;
  published_by: string | null;
  sections: number;
}
type Obj = Record<string, unknown>;
type Device = 'desktop' | 'tablet' | 'phone';

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const ACTIONS: [SiteButton['action'], string][] = [
  ['apply', 'Apply (open the form)'],
  ['register', 'Register (account forms)'],
  ['login', 'Login (account forms)'],
  ['section', 'Go to a section'],
  ['url', 'Web address, e-mail or phone'],
];
const VARIANTS: [SiteButton['variant'], string][] = [
  ['primary', 'Filled'],
  ['secondary', 'White with border'],
  ['outline', 'Outline'],
  ['light', 'Light (for dark backgrounds)'],
];
const BG_NAMES: Record<string, string> = { white: 'Page background', soft: 'Soft tint', dark: 'Dark band', brand: 'Main colour', custom: 'Custom colour', image: 'Picture' };
const THEME_COLOURS: [keyof SiteTheme, string][] = [
  ['primary', 'Main colour (buttons, accents)'],
  ['accent', 'Highlight colour'],
  ['dark', 'Dark colour (bands, footer)'],
  ['heading', 'Headings'],
  ['text', 'Text'],
  ['muted', 'Secondary text'],
  ['background', 'Page background'],
  ['soft', 'Soft background'],
  ['border', 'Lines and borders'],
];
const PRESETS: { name: string; theme: Partial<SiteTheme> }[] = [
  { name: 'Saffron', theme: { primary: '#b5551c', accent: '#e88c2c', dark: '#5c2a0d', heading: '#3f1b06', text: '#3a2a1d', muted: '#6b5647', background: '#ffffff', soft: '#fef8f1', border: '#f0dcc6' } },
  { name: 'Ocean', theme: { primary: '#0369a1', accent: '#0ea5e9', dark: '#0c4a6e', heading: '#082f49', text: '#1e293b', muted: '#475569', background: '#ffffff', soft: '#f0f9ff', border: '#dbeafe' } },
  { name: 'Forest', theme: { primary: '#15803d', accent: '#65a30d', dark: '#14532d', heading: '#052e16', text: '#1f2937', muted: '#4b5563', background: '#ffffff', soft: '#f0fdf4', border: '#d1fae5' } },
  { name: 'Royal', theme: { primary: '#6d28d9', accent: '#a855f7', dark: '#3b0764', heading: '#2e1065', text: '#1f2937', muted: '#4b5563', background: '#ffffff', soft: '#faf5ff', border: '#ede9fe' } },
  { name: 'Crimson', theme: { primary: '#be123c', accent: '#f43f5e', dark: '#4c0519', heading: '#3f0a17', text: '#292524', muted: '#57534e', background: '#ffffff', soft: '#fff1f2', border: '#fde2e7' } },
  { name: 'Slate', theme: { primary: '#334155', accent: '#f59e0b', dark: '#0f172a', heading: '#0f172a', text: '#1e293b', muted: '#64748b', background: '#ffffff', soft: '#f8fafc', border: '#e2e8f0' } },
];

/* -------------------------------------------------------------------------------------------- page */

export default function WebsitePage() {
  const s = useStaff();
  const toast = useToast();
  const canEdit = s.can('branding.edit');
  const [data, setData] = useState<Loaded | null>(null);
  const [site, setSite] = useState<SiteConfig | null>(null);
  const [savedJson, setSavedJson] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [issues, setIssues] = useState<SiteIssue[]>([]);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'sections' | 'theme' | 'header' | 'page'>('sections');
  const [selected, setSelected] = useState<string | null>(null);
  const [device, setDevice] = useState<Device>('desktop');
  const [full, setFull] = useState(false);
  const [adding, setAdding] = useState(false);
  const [images, setImages] = useState<Img[]>([]);
  const history = useRef<{ past: SiteConfig[]; future: SiteConfig[]; at: number }>({ past: [], future: [], at: 0 });
  const [, bump] = useState(0);
  const [ask, askDialog] = useConfirm();

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = (await sapi<Loaded>('/manage/website')).data;
      setData(r);
      setSite(r.draft);
      setSavedJson(r.saved ? JSON.stringify(r.draft) : '');
      history.current = { past: [], future: [], at: 0 };
    } catch (e) {
      setError(e);
    }
  }, []);
  const loadImages = useCallback(async () => {
    try {
      setImages((await sapi<Img[]>('/manage/website/images')).data);
    } catch {
      /* the pickers show none */
    }
  }, []);
  useEffect(() => {
    void load();
    void loadImages();
  }, [load, loadImages]);

  const dirty = !!site && JSON.stringify(site) !== savedJson;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  /* Every change goes through here: one undo step per burst of typing. */
  const update = useCallback(
    (fn: (d: SiteConfig) => void) => {
      setSite((cur) => {
        if (!cur) return cur;
        const next = clone(cur);
        fn(next);
        const h = history.current;
        if (Date.now() - h.at > 900) {
          h.past.push(cur);
          if (h.past.length > 80) h.past.shift();
        }
        h.at = Date.now();
        h.future = [];
        return next;
      });
      setIssues([]);
    },
    [setSite],
  );
  const undo = () => {
    const h = history.current;
    const prev = h.past.pop();
    if (!prev || !site) return;
    h.future.push(site);
    h.at = 0;
    setSite(prev);
    bump((n) => n + 1);
  };
  const redo = () => {
    const h = history.current;
    const next = h.future.pop();
    if (!next || !site) return;
    h.past.push(site);
    h.at = 0;
    setSite(next);
    bump((n) => n + 1);
  };

  const save = async (): Promise<number | null> => {
    if (!site || !data) return null;
    const found = checkSite(site);
    setIssues(found);
    if (found.length) {
      toast('Fix the highlighted settings first');
      return null;
    }
    setBusy(true);
    setError(null);
    try {
      const r = (await sapi<{ revision: number; updatedAt: string; changed: boolean; draft?: SiteConfig }>('/manage/website', { method: 'PUT', body: { site, revision: data.revision } })).data;
      setData({ ...data, revision: r.revision, updatedAt: r.updatedAt, saved: true, changed: r.changed });
      /*
       * The server stores rich texts cleaned (r.draft); the preview here already shows them cleaned the same way, so the
       * editors keep their text (replacing it would move the cursor of someone still typing).
       */
      setSavedJson(JSON.stringify(site));
      toast('Draft saved');
      return r.revision;
    } catch (e) {
      setError(e);
      return null;
    } finally {
      setBusy(false);
    }
  };
  const publish = async () => {
    if (!data) return;
    const rev = dirty || !data.saved ? await save() : data.revision;
    if (rev === null) return;
    setBusy(true);
    try {
      const r = (await sapi<{ publishedAt: string }>('/manage/website/publish', { method: 'POST', body: { revision: rev } })).data;
      setData((d) => (d ? { ...d, revision: rev, published: true, publishedAt: r.publishedAt, changed: false, saved: true } : d));
      toast('Website published');
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  /* Publishing makes the draft public: confirmed first. Errors (and the settings that need attention) show on the page. */
  const confirmPublish = () => {
    if (!data) return;
    const path = `/${data.project.slug}`;
    ask({
      title: 'Publish the website',
      confirmLabel: 'Publish',
      body: (
        <>
          <p>{data.enabled ? `Visitors of ${path} see this version at once.` : `This version becomes the published website. Visitors see it at ${path} once “Show this website first” is on.`}</p>
          <p className="small muted mt">{dirty || !data.saved ? 'Your unsaved changes are saved first. ' : ''}Earlier publications stay under Page → Published versions.</p>
        </>
      ),
      run: publish,
    });
  };
  /* The switch shows the saved setting until the change is confirmed; a refusal (nothing published yet) stays in the dialog. */
  const setEnabled = (enabled: boolean) => {
    if (!data) return;
    const path = `/${data.project.slug}`;
    ask({
      title: enabled ? 'Show the website first' : 'Open the form directly',
      confirmLabel: enabled ? 'Show the website' : 'Open the form directly',
      body: enabled
        ? `Visitors of ${path} see the published website, whose buttons lead to your forms.`
        : `${path} opens the default form directly. The website stays published, and you can switch it back on at any time.`,
      run: async () => {
        setError(null);
        const r = await sapi<{ enabled: boolean }>('/manage/website/settings', { method: 'PATCH', body: { enabled } });
        setData((d) => (d ? { ...d, enabled: r.data.enabled } : d));
        toast(r.message);
      },
    });
  };
  const restore = (v: Version) => {
    if (!data) return;
    ask({
      title: `Restore version ${v.version_no}`,
      confirmLabel: 'Replace the draft',
      danger: true,
      body: `Your draft${dirty ? ', with its unsaved changes,' : ''} is replaced by version ${v.version_no} (published ${fmtDate(v.published_at)}). The published website stays as it is until you publish.`,
      run: async () => {
        const r = (await sapi<{ draft: SiteConfig; revision: number }>(`/manage/website/versions/${v.id}/restore`, { method: 'POST', body: { revision: data.revision } })).data;
        setSite(r.draft);
        setSavedJson(JSON.stringify(r.draft));
        setData((d) => (d ? { ...d, revision: r.revision, saved: true, changed: true } : d));
        setSelected(null);
        toast(`Version ${v.version_no} is in the draft`);
      },
    });
  };
  const reset = (template: 'programme' | 'blank') => {
    if (!data) return;
    ask({
      title: template === 'blank' ? 'Start again' : 'Use the programme template',
      confirmLabel: 'Replace the draft',
      danger: true,
      body: `Your draft${dirty ? ', with its unsaved changes,' : ''} is replaced by ${template === 'blank' ? 'a page with only a hero section' : 'the complete programme template'}. The published website stays as it is until you publish again.`,
      run: async () => {
        const r = (await sapi<{ draft: SiteConfig; revision: number }>('/manage/website/reset', { method: 'POST', body: { template, revision: data.revision } })).data;
        setSite(r.draft);
        setSavedJson(JSON.stringify(r.draft));
        setData((d) => (d ? { ...d, revision: r.revision, saved: true, changed: true } : d));
        setSelected(null);
        toast('Draft replaced');
      },
    });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (canEdit && dirty) void save();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const ctx = useMemo<SiteContext | null>(
    () => (data ? { projectSlug: data.project.slug, projectName: data.project.name, defaultForm: data.defaultForm, forms: data.forms.filter((f) => f.published), contact: data.project.contact } : null),
    [data],
  );
  const onSelect = useCallback((id: string) => {
    if (id === 'header' || id === 'footer') {
      setTab('header');
      setSelected(null);
    } else {
      setTab('sections');
      setSelected(id);
    }
  }, []);

  if (!site || !data || !ctx) return error ? <ErrorBox error={error} /> : <Spinner />;
  const index = site.sections.findIndex((x) => x.id === selected);
  const section = index >= 0 ? site.sections[index]! : null;
  const anchors = site.sections.map((x) => ({ anchor: x.anchor, label: x.nav.label || SECTION_SPECS[x.type].label }));
  const t = site.theme;
  const colours = [
    { color: t.primary, label: 'Main colour' },
    { color: t.accent, label: 'Highlight colour' },
    { color: t.dark, label: 'Dark colour' },
    { color: t.heading, label: 'Headings' },
    { color: t.text, label: 'Text' },
    { color: t.muted, label: 'Secondary text' },
    { color: '#ffffff', label: 'White' },
    { color: '#000000', label: 'Black' },
    { color: '#dc2626', label: 'Red' },
    { color: '#16a34a', label: 'Green' },
    { color: '#2563eb', label: 'Blue' },
    { color: '#ca8a04', label: 'Amber' },
  ];
  const env: EditorEnv = { forms: data.forms, defaultForm: data.defaultForm, anchors, images, reloadImages: loadImages, canEdit, tools: site.editor?.tools ?? null, colours };
  const publicUrl = `${window.location.origin}/${data.project.slug}`;

  return (
    <EditorCtx.Provider value={env}>
      <PageHead
        title="Website"
        sub={
          <>
            The public page at{' '}
            <a href={publicUrl} target="_blank" rel="noreferrer">
              /{data.project.slug}
            </a>{' '}
            before visitors open a form.
          </>
        }
        actions={
          canEdit ? (
            <>
              <button className="btn" onClick={undo} disabled={!history.current.past.length} title="Undo">
                ↶ Undo
              </button>
              <button className="btn" onClick={redo} disabled={!history.current.future.length} title="Redo">
                ↷ Redo
              </button>
              <button className="btn" onClick={() => void save()} disabled={busy || !dirty}>
                {dirty ? 'Save draft' : 'Saved'}
              </button>
              <button className="btn primary" onClick={confirmPublish} disabled={busy || (!dirty && data.published && !data.changed)}>
                Publish
              </button>
            </>
          ) : null
        }
      />
      <div className="card wb-status">
        <div className="row wrap" style={{ gap: 16, alignItems: 'center' }}>
          <label className="wb-switch">
            <input type="checkbox" checked={data.enabled} disabled={!canEdit} onChange={(e) => setEnabled(e.target.checked)} />
            <span className="wb-switch-ui" aria-hidden="true" />
            <span>
              <strong>Show this website first</strong>
              <span className="small muted block">
                {data.enabled ? `Visitors of /${data.project.slug} see the website; its buttons lead to the forms.` : `Off: /${data.project.slug} opens the default form directly.`}
              </span>
            </span>
          </label>
          <span className="row wrap" style={{ gap: 6, marginLeft: 'auto' }}>
            {data.published ? <Badge tone="green">Published {fmtDate(data.publishedAt)}</Badge> : <Badge tone="amber">Not published yet</Badge>}
            {!data.saved ? <Badge tone="amber">Template, not saved yet</Badge> : dirty ? <Badge tone="amber">Unsaved changes</Badge> : data.changed && data.published ? <Badge tone="blue">Draft differs from the published website</Badge> : null}
            {data.published ? (
              <a className="btn sm" href={publicUrl} target="_blank" rel="noreferrer">
                Open public page ↗
              </a>
            ) : null}
          </span>
        </div>
      </div>
      <ErrorBox error={error} />
      {issues.length ? (
        <Notice tone="error">
          <strong>These settings need attention:</strong>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
            {issues.slice(0, 10).map((i, n) => (
              <li key={n}>
                {describePath(i.path, site)}: {i.message}
              </li>
            ))}
          </ul>
        </Notice>
      ) : null}

      <div className={`wb ${full ? 'wb-full' : ''}`}>
        <aside className="wb-panel">
          <nav className="tabs wb-tabs">
            {(
              [
                ['sections', 'Sections'],
                ['theme', 'Theme'],
                ['header', 'Header & footer'],
                ['page', 'Page'],
              ] as const
            ).map(([k, l]) => (
              <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>
                {l}
              </button>
            ))}
          </nav>
          <fieldset className="wb-scroll" disabled={!canEdit}>
            {tab === 'sections' ? (
              section ? (
                <SectionInspector
                  key={section.id}
                  s={section}
                  onBack={() => setSelected(null)}
                  onChange={(next) => update((d) => void (d.sections[index] = next))}
                  onDuplicate={() => {
                    const copy = clone(section);
                    const fresh = newSection(section.type, { ids: site.sections.map((x) => x.id), anchors: site.sections.map((x) => x.anchor) }, copy.content);
                    update((d) => void d.sections.splice(index + 1, 0, { ...copy, id: fresh.id, anchor: fresh.anchor, nav: { ...copy.nav, show: false } }));
                    setSelected(fresh.id);
                  }}
                  onDelete={() =>
                    ask({
                      title: 'Delete section',
                      confirmLabel: 'Delete',
                      danger: true,
                      body: `The section “${SECTION_SPECS[section.type].label}” and its content are removed from the draft. Undo brings it back.`,
                      run: () => {
                        update((d) => void d.sections.splice(index, 1));
                        setSelected(null);
                      },
                    })
                  }
                />
              ) : (
                <SectionList site={site} update={update} onEdit={setSelected} onAdd={() => setAdding(true)} />
              )
            ) : tab === 'theme' ? (
              <ThemeEditor theme={site.theme} onChange={(t) => update((d) => void (d.theme = t))} />
            ) : tab === 'header' ? (
              <HeaderFooterEditor site={site} update={update} contact={data.project.contact} />
            ) : (
              <PageEditor site={site} update={update} onReset={reset} onRestore={restore} publishedAt={data.publishedAt} />
            )}
          </fieldset>
        </aside>
        <div className="wb-stage">
          <div className="wb-stage-bar">
            <div className="seg" role="group" aria-label="Preview width">
              {(['desktop', 'tablet', 'phone'] as const).map((d) => (
                <button key={d} className={device === d ? 'active' : ''} onClick={() => setDevice(d)} aria-pressed={device === d}>
                  {d === 'desktop' ? 'Desktop' : d === 'tablet' ? 'Tablet' : 'Phone'}
                </button>
              ))}
            </div>
            <span className="small muted">Click a part of the preview to edit it.</span>
            <button className="btn sm" onClick={() => setFull(!full)}>
              {full ? 'Exit full screen' : 'Full screen'}
            </button>
          </div>
          <SitePreview site={site} ctx={ctx} device={device} selected={tab === 'sections' ? selected : null} onSelect={onSelect} />
        </div>
      </div>

      {adding ? (
        <SectionLibrary
          onClose={() => setAdding(false)}
          onPick={(type) => {
            const fresh = newSection(type, { ids: site.sections.map((x) => x.id), anchors: site.sections.map((x) => x.anchor) });
            update((d) => void d.sections.splice(index >= 0 ? index + 1 : d.sections.length, 0, fresh));
            setAdding(false);
            setTab('sections');
            setSelected(fresh.id);
          }}
        />
      ) : null}
      {askDialog}
    </EditorCtx.Provider>
  );
}

function describePath(path: string, site: SiteConfig): string {
  const parts = path.split('.');
  if (parts[0] === 'sections' && parts[1] !== undefined) {
    const sec = site.sections[Number(parts[1])];
    const name = sec ? `${SECTION_SPECS[sec.type]?.label ?? 'Section'} (${Number(parts[1]) + 1})` : 'Section';
    return [name, ...parts.slice(2).map((p) => (/^\d+$/.test(p) ? `#${Number(p) + 1}` : p))].join(' › ');
  }
  return parts.map((p) => (/^\d+$/.test(p) ? `#${Number(p) + 1}` : p)).join(' › ');
}

/* ------------------------------------------------------------------------------------------ preview */

const WIDTHS: Record<Device, number> = { desktop: 1280, tablet: 820, phone: 390 };

function SitePreview({ site, ctx, device, selected, onSelect }: { site: SiteConfig; ctx: SiteContext; device: Device; selected: string | null; onSelect: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState<HTMLIFrameElement | null>(null);
  const [mount, setMount] = useState<HTMLElement | null>(null);
  const [size, setSize] = useState({ w: 900, h: 700 });

  useEffect(() => {
    if (!frame) return;
    const doc = frame.contentDocument;
    if (!doc) return;
    doc.open();
    doc.write('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body{margin:0}</style></head><body><div id="site"></div></body></html>');
    doc.close();
    setMount(doc.getElementById('site'));
  }, [frame]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* Bring the selected section into view. */
  useEffect(() => {
    if (!selected || !mount) return;
    /* Scroll the frame only (scrollIntoView would also scroll this page). */
    const doc = mount.ownerDocument;
    const el = doc.querySelector<HTMLElement>(`[data-ws-section="${CSS.escape(selected)}"]`);
    const win = doc.defaultView;
    if (el && win) win.scrollTo({ top: el.getBoundingClientRect().top + win.scrollY - 8, behavior: 'smooth' });
  }, [selected, mount]);

  const width = WIDTHS[device];
  const scale = Math.min(1, (size.w - 2) / width);
  const preview = useMemo(() => ({ selected, onSelect }), [selected, onSelect]);
  return (
    <div ref={box} className="wb-frame-box">
      <iframe
        ref={setFrame}
        title="Website preview"
        className="wb-frame"
        style={{ width, height: Math.max(400, (size.h - 2) / scale), transform: `scale(${scale})`, left: Math.max(0, (size.w - width * scale) / 2) }}
      />
      {mount ? createPortal(<Site site={site} ctx={ctx} preview={preview} doc={mount.ownerDocument} />, mount) : null}
    </div>
  );
}

/* ------------------------------------------------------------------------------------- sections list */

function SectionList({ site, update, onEdit, onAdd }: { site: SiteConfig; update: (fn: (d: SiteConfig) => void) => void; onEdit: (id: string) => void; onAdd: () => void }) {
  const move = (i: number, to: number) =>
    update((d) => {
      d.sections = moved(d.sections, i, to);
    });
  const drag = useDragSort(move);
  return (
    <div className="stack" style={{ gap: 8 }}>
      <p className="small muted">The page from top to bottom. Switch a section off to hide it without losing it.</p>
      <ol className="wb-list">
        {site.sections.map((s, i) => (
          <li key={s.id} className={`${s.enabled ? '' : 'off'} ${drag.cls(i)}`} {...drag.row(i)} {...drag.handle(i)}>
            <DragGrip />
            <span className="wb-ic">
              <Icon name={SECTION_SPECS[s.type].icon} />
            </span>
            <button className="wb-name" onClick={() => onEdit(s.id)}>
              <strong>{str(s.content.title) || str(s.content.titleLine1) || s.nav.label || SECTION_SPECS[s.type].label}</strong>
              <span className="small muted">
                {SECTION_SPECS[s.type].label}
                {s.nav.show ? ` · menu: ${s.nav.label}` : ''}
                {s.schedule?.from || s.schedule?.until ? ' · timed' : ''}
              </span>
            </button>
            <span className="wb-row-actions">
              <button className="btn sm ghost" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label="Move up">
                ↑
              </button>
              <button className="btn sm ghost" disabled={i === site.sections.length - 1} onClick={() => move(i, i + 1)} aria-label="Move down">
                ↓
              </button>
              <label className="check small" title={s.enabled ? 'Shown' : 'Hidden'}>
                <input type="checkbox" checked={s.enabled} onChange={(e) => update((d) => void (d.sections[i]!.enabled = e.target.checked))} aria-label={`Show ${SECTION_SPECS[s.type].label}`} />
              </label>
            </span>
          </li>
        ))}
      </ol>
      <button className="btn primary" onClick={onAdd} disabled={site.sections.length >= 30}>
        + Add section
      </button>
    </div>
  );
}

function SectionLibrary({ onClose, onPick }: { onClose: () => void; onPick: (t: SectionType) => void }) {
  return (
    <Modal title="Add a section" wide onClose={onClose}>
      <div className="wb-library">
        {SECTION_TYPES.map((t) => (
          <button key={t} className="wb-lib-item" onClick={() => onPick(t)}>
            <span className="wb-ic big">
              <Icon name={SECTION_SPECS[t].icon} />
            </span>
            <strong>{SECTION_SPECS[t].label}</strong>
            <span className="small muted">{SECTION_SPECS[t].description}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

function SectionInspector({ s, onBack, onChange, onDuplicate, onDelete }: { s: SiteSection; onBack: () => void; onChange: (s: SiteSection) => void; onDuplicate: () => void; onDelete: () => void }) {
  const [tab, setTab] = useState<'content' | 'design' | 'menu'>('content');
  const spec = SECTION_SPECS[s.type];
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="row between">
        <button className="btn sm ghost" onClick={onBack}>
          ← All sections
        </button>
        <span className="row" style={{ gap: 6 }}>
          <button className="btn sm" onClick={onDuplicate}>
            Duplicate
          </button>
          <button className="btn sm danger" onClick={onDelete}>
            Delete
          </button>
        </span>
      </div>
      <div className="row" style={{ gap: 10 }}>
        <span className="wb-ic big">
          <Icon name={spec.icon} />
        </span>
        <div>
          <strong>{spec.label}</strong>
          <div className="small muted">{spec.description}</div>
        </div>
      </div>
      <label className="check">
        <input type="checkbox" checked={s.enabled} onChange={(e) => onChange({ ...s, enabled: e.target.checked })} /> Show this section
      </label>
      <nav className="seg">
        {(
          [
            ['content', 'Content'],
            ['design', 'Design'],
            ['menu', 'Menu, address, timing'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>
            {l}
          </button>
        ))}
      </nav>
      {tab === 'content' ? <FieldEditor fields={fieldsOf(s.type)} value={s.content} onChange={(content) => onChange({ ...s, content })} /> : null}
      {tab === 'design' ? <DesignEditor type={s.type} style={s.style} onChange={(style) => onChange({ ...s, style })} /> : null}
      {tab === 'menu' ? (
        <div className="stack">
          <label className="check">
            <input type="checkbox" checked={s.nav.show} onChange={(e) => onChange({ ...s, nav: { ...s.nav, show: e.target.checked } })} /> Show in the menu
          </label>
          <Field label="Menu label">
            <input className="inp" value={s.nav.label} maxLength={40} onChange={(e) => onChange({ ...s, nav: { ...s.nav, label: e.target.value } })} />
          </Field>
          <ScheduleFields label="Show this section only" value={s.schedule} onChange={(schedule) => onChange({ ...s, schedule })} />
          <Field label="Address on the page" hint={`Links to this section end in #${s.anchor}. Lower-case letters, digits and hyphens.`}>
            <input
              className="inp mono"
              value={s.anchor}
              maxLength={40}
              onChange={(e) =>
                onChange({
                  ...s,
                  anchor: e.target.value
                    .toLowerCase()
                    .replace(/[^a-z0-9-]+/g, '-')
                    .replace(/^[^a-z]+/, ''),
                })
              }
            />
          </Field>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------------------------------- design */

function DesignEditor({ type, style, onChange }: { type: SectionType; style: SectionStyle; onChange: (s: SectionStyle) => void }) {
  const set = <K extends keyof SectionStyle>(k: K, v: SectionStyle[K]) => onChange({ ...style, [k]: v });
  const titleLabel = type === 'hero' ? 'Title' : 'Section title';
  const eyebrowLabel = type === 'hero' ? 'Tagline' : 'Small heading';
  return (
    <div className="stack">
      <Field label="Background">
        <select className="inp" value={style.background} onChange={(e) => set('background', e.target.value as SectionStyle['background'])}>
          {BACKGROUNDS.map((b) => (
            <option key={b} value={b}>
              {BG_NAMES[b]}
            </option>
          ))}
        </select>
      </Field>
      {style.background === 'custom' ? <ColorField label="Background colour" value={style.backgroundColor ?? null} onChange={(v) => set('backgroundColor', v)} /> : null}
      {style.background === 'image' ? (
        <>
          <ImagePicker label="Background picture" value={style.backgroundImage ?? null} onChange={(v) => set('backgroundImage', v)} />
          <Field label={`Darken the picture: ${style.overlay ?? 45}%`}>
            <input type="range" min={0} max={90} step={5} value={style.overlay ?? 45} onChange={(e) => set('overlay', Number(e.target.value))} />
          </Field>
        </>
      ) : null}
      <ColorField label="Text colour" optional value={style.textColor ?? null} onChange={(v) => set('textColor', v)} />
      <div className="grid3">
        <Field label="Alignment">
          <select className="inp" value={style.align ?? 'center'} onChange={(e) => set('align', e.target.value as 'left' | 'center')}>
            <option value="center">Centred</option>
            <option value="left">Left</option>
          </select>
        </Field>
        <Field label="Spacing">
          <select className="inp" value={style.padding ?? 'lg'} onChange={(e) => set('padding', e.target.value as SectionStyle['padding'])}>
            <option value="sm">Small</option>
            <option value="md">Medium</option>
            <option value="lg">Large</option>
            <option value="xl">Extra large</option>
          </select>
        </Field>
        <Field label="Width">
          <select className="inp" value={style.width ?? 'normal'} onChange={(e) => set('width', e.target.value as SectionStyle['width'])}>
            <option value="narrow">Narrow</option>
            <option value="normal">Normal</option>
            <option value="wide">Wide</option>
          </select>
        </Field>
      </div>
      <TextStyleEditor label={titleLabel} value={style.title} onChange={(v) => set('title', v)} />
      <TextStyleEditor label={eyebrowLabel} value={style.eyebrow} onChange={(v) => set('eyebrow', v)} />
      <TextStyleEditor label="Body text" value={style.body} onChange={(v) => set('body', v)} />
    </div>
  );
}

function TextStyleEditor({ label, value, onChange }: { label: string; value: TextStyle | undefined; onChange: (v: TextStyle | undefined) => void }) {
  const v = value ?? {};
  const set = <K extends keyof TextStyle>(k: K, x: TextStyle[K]) => {
    const next: TextStyle = { ...v, [k]: x };
    for (const key of Object.keys(next) as (keyof TextStyle)[]) if (next[key] === null || next[key] === undefined || next[key] === false || next[key] === '') delete next[key];
    onChange(Object.keys(next).length ? next : undefined);
  };
  const custom = Object.keys(v).length > 0;
  return (
    <details className="wb-group" open={custom}>
      <summary>
        {label}
        {custom ? <Badge tone="blue">custom</Badge> : <span className="small muted"> default</span>}
      </summary>
      <div className="stack" style={{ gap: 8 }}>
        <ColorField label="Colour" optional value={v.color ?? null} onChange={(x) => set('color', x)} />
        <div className="grid2">
          <Field label="Size">
            <select className="inp" value={v.size ?? ''} onChange={(e) => set('size', (e.target.value || null) as TextStyle['size'])}>
              <option value="">Default</option>
              {TEXT_SIZES.map((x) => (
                <option key={x} value={x}>
                  {x.toUpperCase()}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Weight">
            <select className="inp" value={v.weight ?? ''} onChange={(e) => set('weight', (e.target.value || null) as TextStyle['weight'])}>
              <option value="">Default</option>
              {FONT_WEIGHTS.map((x) => (
                <option key={x} value={x}>
                  {x === 'semibold' ? 'Semi-bold' : x === 'extrabold' ? 'Extra bold' : x[0]!.toUpperCase() + x.slice(1)}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="row" style={{ gap: 14 }}>
          <label className="check small">
            <input type="checkbox" checked={!!v.italic} onChange={(e) => set('italic', e.target.checked)} /> Italic
          </label>
          <label className="check small">
            <input type="checkbox" checked={!!v.uppercase} onChange={(e) => set('uppercase', e.target.checked)} /> Capitals
          </label>
          {custom ? (
            <button type="button" className="link small" onClick={() => onChange(undefined)}>
              Reset
            </button>
          ) : null}
        </div>
      </div>
    </details>
  );
}

function ThemeEditor({ theme, onChange }: { theme: SiteTheme; onChange: (t: SiteTheme) => void }) {
  const set = <K extends keyof SiteTheme>(k: K, v: SiteTheme[K]) => onChange({ ...theme, [k]: v });
  return (
    <div className="stack">
      <div>
        <strong className="small">Colour presets</strong>
        <div className="wb-presets">
          {PRESETS.map((p) => (
            <button key={p.name} type="button" className="wb-preset" onClick={() => onChange({ ...theme, ...p.theme })} title={`Use the ${p.name} colours`}>
              <span style={{ background: `linear-gradient(135deg, ${p.theme.dark} 0 33%, ${p.theme.primary} 33% 66%, ${p.theme.accent} 66%)` }} />
              {p.name}
            </button>
          ))}
        </div>
      </div>
      <div className="grid2">
        {THEME_COLOURS.map(([k, l]) => (
          <ColorField key={k} label={l} value={theme[k] as string} onChange={(v) => set(k, (v ?? DEFAULT_THEME[k]) as never)} />
        ))}
      </div>
      <Field label="Font" hint="Headings and text use the platform's font, the same on every page">
        <input className="inp" value={FONT_NAME} readOnly disabled aria-readonly="true" />
      </Field>
      <Field label={`Text size: ${theme.baseSize}px`}>
        <input type="range" min={13} max={20} value={theme.baseSize} onChange={(e) => set('baseSize', Number(e.target.value))} />
      </Field>
      <Field label={`Corner rounding: ${theme.radius}px`}>
        <input type="range" min={0} max={28} value={theme.radius} onChange={(e) => set('radius', Number(e.target.value))} />
      </Field>
      <div className="grid2">
        <Field label="Button shape">
          <select className="inp" value={theme.buttonShape} onChange={(e) => set('buttonShape', e.target.value as SiteTheme['buttonShape'])}>
            <option value="rounded">Rounded</option>
            <option value="pill">Pill</option>
            <option value="square">Square</option>
          </select>
        </Field>
        <Field label="Header">
          <select className="inp" value={theme.headerStyle} onChange={(e) => set('headerStyle', e.target.value as SiteTheme['headerStyle'])}>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
            <option value="brand">Main colour</option>
          </select>
        </Field>
      </div>
      <label className="check">
        <input type="checkbox" checked={theme.buttonUppercase} onChange={(e) => set('buttonUppercase', e.target.checked)} /> Button text in capitals
      </label>
    </div>
  );
}

function HeaderFooterEditor({ site, update, contact }: { site: SiteConfig; update: (fn: (d: SiteConfig) => void) => void; contact: SiteContext['contact'] }) {
  const h = site.header;
  const f = site.footer;
  const setH = <K extends keyof SiteConfig['header']>(k: K, v: SiteConfig['header'][K]) => update((d) => void (d.header[k] = v));
  const setF = <K extends keyof SiteConfig['footer']>(k: K, v: SiteConfig['footer'][K]) => update((d) => void (d.footer[k] = v));
  const a = site.announcement ?? { enabled: false, text: '', buttons: [], background: null, color: null, dismissible: true };
  const setA = (patch: Partial<NonNullable<SiteConfig['announcement']>>) => update((d) => void (d.announcement = { ...a, ...patch }));
  return (
    <div className="stack">
      <h3 className="wb-h">Announcement bar</h3>
      <label className="check">
        <input type="checkbox" checked={a.enabled} onChange={(e) => setA({ enabled: e.target.checked })} /> Show a bar above the header
      </label>
      {a.enabled ? (
        <>
          <RichField label="Text" hint="For example: Last date to apply is 30 December." level={ANNOUNCEMENT_LEVEL} max={300} value={a.text} onChange={(v) => setA({ text: v })} />
          <ButtonsEditor label="Button" max={1} value={a.buttons} onChange={(v) => setA({ buttons: v })} />
          <div className="grid2">
            <ColorField label="Bar colour" optional value={a.background ?? null} onChange={(v) => setA({ background: v })} />
            <ColorField label="Text colour" optional value={a.color ?? null} onChange={(v) => setA({ color: v })} />
          </div>
          <label className="check">
            <input type="checkbox" checked={a.dismissible} onChange={(e) => setA({ dismissible: e.target.checked })} /> Visitors may close it
          </label>
          <ScheduleFields label="Show the bar only" value={a.schedule} onChange={(schedule) => setA({ schedule })} />
        </>
      ) : null}
      <h3 className="wb-h">Header</h3>
      <ImagePicker label="Logo" value={h.logo} onChange={(v) => setH('logo', v)} />
      <Field label="Title, first line">
        <input className="inp" value={h.titleLine1} maxLength={80} onChange={(e) => setH('titleLine1', e.target.value)} />
      </Field>
      <Field label="Title, second line">
        <input className="inp" value={h.titleLine2} maxLength={80} onChange={(e) => setH('titleLine2', e.target.value)} />
      </Field>
      <label className="check">
        <input type="checkbox" checked={h.showTitle} onChange={(e) => setH('showTitle', e.target.checked)} /> Show the title next to the logo
      </label>
      <label className="check">
        <input type="checkbox" checked={h.showNav} onChange={(e) => setH('showNav', e.target.checked)} /> Show the menu (sections marked "show in the menu")
      </label>
      <label className="check">
        <input type="checkbox" checked={h.sticky} onChange={(e) => setH('sticky', e.target.checked)} /> Keep the header visible while scrolling
      </label>
      <label className="check">
        <input type="checkbox" checked={h.mobileBar} onChange={(e) => setH('mobileBar', e.target.checked)} /> On phones, keep the header buttons at the bottom of the screen
      </label>
      <ButtonsEditor label="Header buttons" max={2} value={h.buttons} onChange={(v) => setH('buttons', v)} />

      <h3 className="wb-h">Footer</h3>
      <label className="check">
        <input type="checkbox" checked={f.enabled} onChange={(e) => setF('enabled', e.target.checked)} /> Show the footer
      </label>
      {f.enabled ? (
        <>
          <RichField label="Description" level={FOOTER_DESCRIPTION_LEVEL} max={600} value={f.description} onChange={(v) => setF('description', v)} />
          <label className="check">
            <input type="checkbox" checked={f.showQuickLinks} onChange={(e) => setF('showQuickLinks', e.target.checked)} /> Quick links (the menu)
          </label>
          {f.showQuickLinks ? (
            <Field label="Quick links heading">
              <input className="inp" value={f.quickLinksTitle} maxLength={60} onChange={(e) => setF('quickLinksTitle', e.target.value)} />
            </Field>
          ) : null}
          <label className="check">
            <input type="checkbox" checked={f.showContact} onChange={(e) => setF('showContact', e.target.checked)} /> Contact details
          </label>
          {f.showContact ? (
            <>
              <Field label="Contact heading">
                <input className="inp" value={f.contactTitle} maxLength={60} onChange={(e) => setF('contactTitle', e.target.value)} />
              </Field>
              <Field label="E-mail" hint={contact?.email ? `Empty: the project's ${contact.email}` : undefined}>
                <input className="inp" type="email" value={f.email} maxLength={254} onChange={(e) => setF('email', e.target.value)} />
              </Field>
              <Field label="Phone" hint={contact?.phone ? `Empty: the project's ${contact.phone}` : undefined}>
                <input className="inp" value={f.phone} maxLength={40} onChange={(e) => setF('phone', e.target.value)} />
              </Field>
              <Field label="Address">
                <textarea className="inp" rows={2} value={f.address} maxLength={300} onChange={(e) => setF('address', e.target.value)} />
              </Field>
            </>
          ) : null}
          <Field label="Call to action: heading">
            <input className="inp" value={f.ctaTitle} maxLength={60} onChange={(e) => setF('ctaTitle', e.target.value)} />
          </Field>
          <Field label="Call to action: text">
            <textarea className="inp" rows={2} value={f.ctaText} maxLength={300} onChange={(e) => setF('ctaText', e.target.value)} />
          </Field>
          <ButtonsEditor label="Footer buttons" max={2} value={f.buttons} onChange={(v) => setF('buttons', v)} />
          <Field label="Copyright line" hint="The year is added in front.">
            <input className="inp" value={f.copyright} maxLength={200} onChange={(e) => setF('copyright', e.target.value)} />
          </Field>
          <Field label="Small note">
            <input className="inp" value={f.note} maxLength={300} onChange={(e) => setF('note', e.target.value)} />
          </Field>
        </>
      ) : null}
    </div>
  );
}

function PageEditor({ site, update, onReset, onRestore, publishedAt }: { site: SiteConfig; update: (fn: (d: SiteConfig) => void) => void; onReset: (t: 'programme' | 'blank') => void; onRestore: (v: Version) => void; publishedAt: string | null }) {
  const env = useEditor();
  const [versions, setVersions] = useState<Version[] | null>(null);
  useEffect(() => {
    let live = true;
    sapi<Version[]>('/manage/website/versions')
      .then((r) => live && setVersions(r.data))
      .catch(() => live && setVersions([]));
    return () => {
      live = false;
    };
  }, [publishedAt]);
  return (
    <div className="stack">
      <h3 className="wb-h">Published versions</h3>
      {!versions ? (
        <p className="small muted">Loading…</p>
      ) : !versions.length ? (
        <p className="small muted">Nothing published yet. Every publication is kept here (the newest 30).</p>
      ) : (
        <ol className="wb-versions">
          {versions.map((v, i) => (
            <li key={v.id}>
              <span>
                <strong>Version {v.version_no}</strong>
                {i === 0 ? <Badge tone="green">live</Badge> : null}
                <span className="small muted block">
                  {fmtDate(v.published_at)}
                  {v.published_by ? ` · ${v.published_by}` : ''} · {v.sections} sections
                </span>
              </span>
              {env.canEdit ? (
                <button type="button" className="btn sm" onClick={() => onRestore(v)}>
                  Restore
                </button>
              ) : null}
            </li>
          ))}
        </ol>
      )}
      <EditorToolsEditor site={site} update={update} />
      <h3 className="wb-h">Search engines and browser tab</h3>
      <Field label="Page title" hint="Shown in the browser tab and in search results.">
        <input className="inp" value={site.seo.title} maxLength={120} onChange={(e) => update((d) => void (d.seo.title = e.target.value))} />
      </Field>
      <Field label="Description" hint="One or two sentences for search results.">
        <textarea className="inp" rows={3} value={site.seo.description} maxLength={300} onChange={(e) => update((d) => void (d.seo.description = e.target.value))} />
      </Field>
      <ImagePicker label="Tab icon (favicon)" value={site.seo.favicon} onChange={(v) => update((d) => void (d.seo.favicon = v))} />
      <label className="check">
        <input type="checkbox" checked={site.backToTop} onChange={(e) => update((d) => void (d.backToTop = e.target.checked))} /> "Back to top" button
      </label>
      <h3 className="wb-h">Start again</h3>
      <p className="small muted">Replaces the draft only. Visitors keep seeing the published website until you publish again.</p>
      <div className="row wrap" style={{ gap: 8 }}>
        <button type="button" className="btn" onClick={() => onReset('programme')}>
          Complete programme template
        </button>
        <button type="button" className="btn" onClick={() => onReset('blank')}>
          Blank page
        </button>
      </div>
    </div>
  );
}

/* Which tools the text editor offers in this website's builder (stored with the website; none chosen = all). */
function EditorToolsEditor({ site, update }: { site: SiteConfig; update: (fn: (d: SiteConfig) => void) => void }) {
  const chosen = site.editor?.tools ?? null;
  const on = (t: EditorTool) => !chosen || chosen.includes(t);
  const set = (t: EditorTool, value: boolean) =>
    update((d) => {
      const cur = d.editor?.tools ?? EDITOR_TOOLS.map((x) => x[0]);
      const next = EDITOR_TOOLS.map((x) => x[0]).filter((x) => (x === t ? value : cur.includes(x)));
      d.editor = { tools: next };
    });
  return (
    <>
      <h3 className="wb-h">Text editor</h3>
      <p className="small muted">
        The tools of the text editor in every text of this website. Bold and italic are always there; short texts never get headings, tables or pictures. Switching a tool off removes its formatting from a text the next time that
        text is edited.
      </p>
      <div className="wb-tools">
        {EDITOR_TOOLS.map(([k, l]) => (
          <label key={k} className="check small">
            <input type="checkbox" checked={on(k)} onChange={(e) => set(k, e.target.checked)} /> {l}
          </label>
        ))}
      </div>
      {chosen ? (
        <button type="button" className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => update((d) => void delete d.editor)}>
          Use all tools
        </button>
      ) : null}
    </>
  );
}

/* -------------------------------------------------------------------------------------- field editors */

interface EditorEnv {
  forms: SiteForm[];
  defaultForm: string | null;
  anchors: { anchor: string; label: string }[];
  images: Img[];
  reloadImages: () => Promise<void>;
  canEdit: boolean;
  /* The project's choice of text editor tools (null = all). */
  tools: EditorTool[] | null;
  /* Text colours the editor offers first. */
  colours: { color: string; label: string }[];
}
const EditorCtx = createContext<EditorEnv | null>(null);
const useEditor = () => useContext(EditorCtx)!;

function emptyOf(f: SiteField): unknown {
  switch (f.kind) {
    case 'text':
    case 'rich':
      return '';
    case 'icon':
      return 'check';
    case 'image':
      return null;
    case 'toggle':
      return false;
    case 'number':
      return f.min;
    case 'select':
      return f.options[0]?.[0] ?? '';
    case 'strings':
    case 'buttons':
    case 'items':
      return [];
    case 'group':
      return Object.fromEntries(f.fields.map((x) => [x.key, emptyOf(x)]));
    case 'document':
      return null;
    case 'date':
    case 'form':
    case 'link':
    case 'video':
      return '';
  }
}

function FieldEditor({ fields, value, onChange }: { fields: SiteField[]; value: Obj; onChange: (v: Obj) => void }) {
  return (
    <div className="stack" style={{ gap: 10 }}>
      {fields.map((f) => (
        <FieldControl key={f.key} f={f} value={value[f.key]} onChange={(v) => onChange({ ...value, [f.key]: v })} />
      ))}
    </div>
  );
}

function FieldControl({ f, value, onChange }: { f: SiteField; value: unknown; onChange: (v: unknown) => void }) {
  switch (f.kind) {
    case 'text':
      return (
        <Field label={f.label} hint={f.hint}>
          <input className="inp" value={str(value)} maxLength={f.max} onChange={(e) => onChange(e.target.value)} />
        </Field>
      );
    case 'rich':
      return <RichField label={f.label} hint={f.hint} level={f.level} max={f.max} value={str(value)} onChange={onChange} />;
    case 'icon':
      return <IconPicker label={f.label} value={str(value) || 'check'} onChange={onChange} />;
    case 'image':
      return <ImagePicker label={f.label} value={typeof value === 'string' ? value : null} onChange={onChange} />;
    case 'toggle':
      return (
        <label className="check">
          <input type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} /> {f.label}
        </label>
      );
    case 'number':
      return (
        <Field label={`${f.label}: ${typeof value === 'number' ? value : f.min}`}>
          <input type="range" min={f.min} max={f.max} value={typeof value === 'number' ? value : f.min} onChange={(e) => onChange(Number(e.target.value))} />
        </Field>
      );
    case 'select':
      return (
        <Field label={f.label}>
          <select className="inp" value={str(value) || f.options[0]?.[0]} onChange={(e) => onChange(e.target.value)}>
            {f.options.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
      );
    case 'strings':
      return <LinesField label={f.label} max={f.max} itemMax={f.itemMax} value={Array.isArray(value) ? (value as string[]) : []} onChange={onChange} />;
    case 'buttons':
      return <ButtonsEditor label={f.label} max={f.max} value={Array.isArray(value) ? (value as SiteButton[]) : []} onChange={onChange} />;
    case 'items':
      return <ItemsEditor f={f} value={Array.isArray(value) ? (value as Obj[]) : []} onChange={onChange} />;
    case 'group':
      return (
        <fieldset className="wb-fieldset">
          <legend>{f.label}</legend>
          <FieldEditor fields={f.fields} value={value && typeof value === 'object' ? (value as Obj) : (emptyOf(f) as Obj)} onChange={onChange} />
        </fieldset>
      );
    case 'document':
      return <DocumentPicker label={f.label} value={typeof value === 'string' ? value : null} onChange={onChange} />;
    case 'date':
      return (
        <Field label={f.label}>
          <input className="inp" type="date" value={str(value)} onChange={(e) => onChange(e.target.value)} />
        </Field>
      );
    case 'form':
      return <FormSelect label={f.label} value={str(value)} onChange={onChange} />;
    case 'link': {
      const v = str(value);
      return (
        <Field label={f.label} error={v && !safeLink(v) ? 'Use an https://, mailto: or tel: address' : null}>
          <input className="inp" value={v} maxLength={500} placeholder="https://…" onChange={(e) => onChange(e.target.value)} />
        </Field>
      );
    }
    case 'video': {
      const v = str(value);
      const found = v ? videoOf(v) : null;
      return (
        <Field label={f.label} error={v && !found ? 'Paste a YouTube or Vimeo address' : null} hint={found ? `${found.provider === 'youtube' ? 'YouTube' : 'Vimeo'} video ${found.id}: loads only when the visitor presses play` : 'For example https://www.youtube.com/watch?v=…'}>
          <input className="inp" value={v} maxLength={300} onChange={(e) => onChange(e.target.value)} />
        </Field>
      );
    }
  }
}

/*
 * A rich text in the text editor. The toolbar follows the field's level and the project's choice of tools; pictures
 * are uploaded to or chosen from the project's files.
 */
function RichField({ label, hint, level, max, value, onChange }: { label: string; hint?: string; level: RichLevel; max: number; value: string; onChange: (v: string) => void }) {
  const env = useEditor();
  const tools = toolsFor(level, env.tools);
  const [choosing, setChoosing] = useState(false);
  const pending = useRef<((id: string | null) => void) | null>(null);
  const length = richPlainText(value).length;
  const answer = (id: string | null) => {
    setChoosing(false);
    pending.current?.(id);
    pending.current = null;
  };
  return (
    <div className="field wb-rich-field">
      <span className="wb-label">{label}</span>
      <Suspense fallback={<div className="wb-editor-loading">Loading the text editor…</div>}>
        <RichEditor
          key={`${tools.join(',')}|${env.colours.map((c) => c.color).join(',')}`}
          label={label}
          value={value}
          onChange={onChange}
          level={level}
          tools={tools}
          colours={env.colours}
          disabled={!env.canEdit}
          uploadPicture={async (file) => {
            const fd = new FormData();
            fd.append('file', file);
            const r = await sapi<Img>('/manage/website/images', { method: 'POST', body: fd });
            await env.reloadImages();
            return r.data.id;
          }}
          pickPicture={() =>
            new Promise<string | null>((resolve) => {
              pending.current = resolve;
              setChoosing(true);
            })
          }
        />
      </Suspense>
      <span className={`hint ${length > max ? 'danger-text' : ''}`}>
        {hint ? `${hint} ` : ''}
        {length}/{max} characters
      </span>
      {choosing ? <ImagesModal onClose={() => answer(null)} onPick={(id) => answer(id)} /> : null}
    </div>
  );
}

/* One of the project's forms ('' = the default form). */
function FormSelect({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const env = useEditor();
  return (
    <Field label={label}>
      <select className="inp" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Default form{env.defaultForm ? ` (${env.forms.find((f) => f.slug === env.defaultForm)?.name ?? env.defaultForm})` : ''}</option>
        {env.forms
          .filter((f) => f.published !== false)
          .map((f) => (
            <option key={f.slug} value={f.slug}>
              {f.name}
              {f.open ? '' : ' (not open)'}
            </option>
          ))}
      </select>
    </Field>
  );
}

/* From / until in the browser's time zone, stored in UTC. */
const toLocalInput = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
function ScheduleFields({ label, value, onChange }: { label: string; value: SiteSchedule | undefined; onChange: (v: SiteSchedule | undefined) => void }) {
  const set = (k: 'from' | 'until', local: string) => {
    const next: SiteSchedule = { ...(value ?? {}), [k]: local ? new Date(local).toISOString() : null };
    onChange(next.from || next.until ? next : undefined);
  };
  return (
    <fieldset className="wb-fieldset">
      <legend>{label}</legend>
      <div className="grid2">
        <Field label="From">
          <input className="inp" type="datetime-local" value={toLocalInput(value?.from)} onChange={(e) => set('from', e.target.value)} />
        </Field>
        <Field label="Until">
          <input className="inp" type="datetime-local" value={toLocalInput(value?.until)} onChange={(e) => set('until', e.target.value)} />
        </Field>
      </div>
      <span className="small muted">Empty = always. Times in this browser's time zone ({Intl.DateTimeFormat().resolvedOptions().timeZone}).</span>
    </fieldset>
  );
}

function DocumentPicker({ label, value, onChange }: { label: string; value: string | null; onChange: (v: string | null) => void }) {
  const env = useEditor();
  const [choosing, setChoosing] = useState(false);
  const current = env.images.find((i) => i.id === value);
  return (
    <div className="field">
      <span className="wb-label">{label}</span>
      <div className="row" style={{ gap: 8 }}>
        {value ? (
          <span className="wb-doc">
            <Icon name="file" />
            {current?.file_name ?? 'Document'}
          </span>
        ) : (
          <span className="small muted">None</span>
        )}
        <button type="button" className="btn sm" onClick={() => setChoosing(true)}>
          {value ? 'Change…' : 'Choose…'}
        </button>
        {value ? (
          <button type="button" className="link small" onClick={() => onChange(null)}>
            Remove
          </button>
        ) : null}
      </div>
      {choosing ? (
        <DocumentsModal
          onClose={() => setChoosing(false)}
          onPick={(id) => {
            onChange(id);
            setChoosing(false);
          }}
        />
      ) : null}
    </div>
  );
}

function DocumentsModal({ onClose, onPick }: { onClose: () => void; onPick: (id: string) => void }) {
  const env = useEditor();
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const docs = env.images.filter((i) => i.kind === 'DOCUMENT');
  const upload = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const r = await sapi<Img>('/manage/website/documents', { method: 'POST', body: fd });
      await env.reloadImages();
      onPick(r.data.id);
    } catch (e) {
      setError(e instanceof ApiError ? e : new Error('The upload failed'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Documents" wide onClose={onClose}>
      <div className="stack">
        {env.canEdit ? (
          <label className="btn" style={{ alignSelf: 'flex-start' }}>
            {busy ? 'Uploading…' : 'Upload a PDF (up to 10 MB)'}
            <input type="file" accept="application/pdf,.pdf" hidden disabled={busy} onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
          </label>
        ) : null}
        <ErrorBox error={error} />
        {!docs.length ? <p className="muted">No documents yet.</p> : null}
        <ul className="wb-doc-list">
          {docs.map((d) => (
            <li key={d.id}>
              <button type="button" onClick={() => onPick(d.id)}>
                <Icon name="file" />
                <span>{d.file_name ?? 'Document'}</span>
                <span className="small muted">
                  {fmtBytes(d.size_bytes)} · {fmtDate(d.created_at, false)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}

/* A list of short texts, one per line. */
function LinesField({ label, max, itemMax, value, onChange }: { label: string; max: number; itemMax: number; value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(value.join('\n'));
  useEffect(() => {
    if (text.split('\n').map((x) => x.trim()).filter(Boolean).join('\n') !== value.join('\n')) setText(value.join('\n'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.join('\n')]);
  return (
    <Field label={label} hint={`One per line (up to ${max}).`}>
      <textarea
        className="inp"
        rows={Math.min(6, Math.max(2, value.length + 1))}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          onChange(
            e.target.value
              .split('\n')
              .map((x) => x.trim().slice(0, itemMax))
              .filter(Boolean)
              .slice(0, max),
          );
        }}
      />
    </Field>
  );
}

function ItemsEditor({ f, value, onChange }: { f: Extract<SiteField, { kind: 'items' }>; value: Obj[]; onChange: (v: Obj[]) => void }) {
  const [open, setOpen] = useState<number | null>(null);
  const set = (i: number, v: Obj) => onChange(value.map((x, j) => (j === i ? v : x)));
  const move = (i: number, to: number) => {
    onChange(moved(value, i, to));
    setOpen(to);
  };
  /* Dragging keeps the open item open, wherever it moves to. */
  const drag = useDragSort((from, to) => {
    onChange(moved(value, from, to));
    setOpen((o) => (o === null ? null : shifted(o, from, to)));
  });
  const summary = (x: Obj, i: number) => {
    const first = f.fields.find((k) => k.kind === 'text' || k.kind === 'rich');
    const text = first ? (first.kind === 'rich' ? richPlainText(str(x[first.key])).split('\n')[0]!.slice(0, 80) : str(x[first.key])) : '';
    return text || `${f.itemLabel} ${i + 1}`;
  };
  const iconField = f.fields.find((k) => k.kind === 'icon');
  return (
    <fieldset className="wb-fieldset">
      <legend>
        {f.label} <span className="small muted">({value.length}/{f.max})</span>
      </legend>
      <ol className="wb-items">
        {value.map((x, i) => (
          <li key={i} className={`${open === i ? 'open' : ''} ${drag.cls(i)}`} {...drag.row(i)}>
            <div className="wb-item-head" {...(value.length > 1 ? drag.handle(i) : {})}>
              {value.length > 1 ? <DragGrip /> : null}
              <button type="button" className="wb-item-name" onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i}>
                {iconField ? <Icon name={str(x[iconField.key]) || 'check'} /> : <span className="small muted">{i + 1}.</span>}
                <span>{summary(x, i)}</span>
              </button>
              <span className="wb-row-actions">
                <button type="button" className="btn sm ghost" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label="Move up">
                  ↑
                </button>
                <button type="button" className="btn sm ghost" disabled={i === value.length - 1} onClick={() => move(i, i + 1)} aria-label="Move down">
                  ↓
                </button>
                <button type="button" className="btn sm ghost" disabled={value.length >= f.max} onClick={() => onChange([...value.slice(0, i + 1), clone(x), ...value.slice(i + 1)])} aria-label="Duplicate">
                  ⧉
                </button>
                <button type="button" className="btn sm ghost danger" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label="Remove">
                  ✕
                </button>
              </span>
            </div>
            {open === i ? (
              <div className="wb-item-body">
                <FieldEditor fields={f.fields} value={x} onChange={(v) => set(i, v)} />
              </div>
            ) : null}
          </li>
        ))}
      </ol>
      <button
        type="button"
        className="btn sm"
        disabled={value.length >= f.max}
        onClick={() => {
          onChange([...value, Object.fromEntries(f.fields.map((k) => [k.key, emptyOf(k)]))]);
          setOpen(value.length);
        }}
      >
        + Add {f.itemLabel.toLowerCase()}
      </button>
    </fieldset>
  );
}

function ButtonsEditor({ label, max, value, onChange }: { label: string; max: number; value: SiteButton[]; onChange: (v: SiteButton[]) => void }) {
  const env = useEditor();
  const set = (i: number, patch: Partial<SiteButton>) => onChange(value.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  const formOptions = env.forms.filter((f) => f.published !== false);
  return (
    <fieldset className="wb-fieldset">
      <legend>{label}</legend>
      {value.map((b, i) => (
        <div key={i} className="wb-button">
          <div className="grid2">
            <Field label="Text">
              <input className="inp" value={b.label} maxLength={60} onChange={(e) => set(i, { label: e.target.value })} />
            </Field>
            <Field label="Style">
              <select className="inp" value={b.variant} onChange={(e) => set(i, { variant: e.target.value as SiteButton['variant'] })}>
                {VARIANTS.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="grid2">
            <Field label="Leads to">
              <select className="inp" value={b.action} onChange={(e) => set(i, { action: e.target.value as SiteButton['action'], section: e.target.value === 'section' ? (b.section ?? env.anchors[0]?.anchor ?? null) : b.section })}>
                {ACTIONS.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </Field>
            {b.action === 'section' ? (
              <Field label="Section">
                <select className="inp" value={b.section ?? ''} onChange={(e) => set(i, { section: e.target.value })}>
                  {env.anchors.map((a) => (
                    <option key={a.anchor} value={a.anchor}>
                      {a.label} (#{a.anchor})
                    </option>
                  ))}
                </select>
              </Field>
            ) : b.action === 'url' ? (
              <Field label="Address" hint="https://…, mailto:… or tel:…">
                <input className="inp" value={b.url ?? ''} maxLength={500} onChange={(e) => set(i, { url: e.target.value })} />
              </Field>
            ) : (
              <Field label="Form">
                <select className="inp" value={b.form ?? ''} onChange={(e) => set(i, { form: e.target.value || null })}>
                  <option value="">Default form{env.defaultForm ? ` (${env.forms.find((f) => f.slug === env.defaultForm)?.name ?? env.defaultForm})` : ''}</option>
                  {formOptions.map((f) => (
                    <option key={f.slug} value={f.slug}>
                      {f.name}
                      {f.open ? '' : ' (not open)'}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>
          <button type="button" className="link small danger-text" onClick={() => onChange(value.filter((_, j) => j !== i))}>
            Remove button
          </button>
        </div>
      ))}
      {!formOptions.length ? <p className="small muted">No form is published yet: form buttons appear once one is.</p> : null}
      <button type="button" className="btn sm" disabled={value.length >= max} onClick={() => onChange([...value, { label: 'Apply now', action: 'apply', variant: 'primary', form: null, section: null, url: null }])}>
        + Add button
      </button>
    </fieldset>
  );
}

function IconPicker({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="field">
      <span className="wb-label">{label}</span>
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="btn sm wb-icon-btn" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`${label}: ${value}. Change`}>
          <Icon name={value} /> {value}
        </button>
      </div>
      {open ? (
        <div className="wb-icon-grid" role="listbox" aria-label={label}>
          {SITE_ICONS.map((n) => (
            <button
              key={n}
              type="button"
              role="option"
              aria-selected={n === value}
              className={n === value ? 'active' : ''}
              title={n}
              onClick={() => {
                onChange(n);
                setOpen(false);
              }}
            >
              <Icon name={n} />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ColorField({ label, value, onChange, optional }: { label: string; value: string | null; onChange: (v: string | null) => void; optional?: boolean }) {
  const [text, setText] = useState(value ?? '');
  useEffect(() => setText(value ?? ''), [value]);
  return (
    <div className="field">
      <span className="wb-label">{label}</span>
      <div className="row" style={{ gap: 6 }}>
        <input type="color" value={value ?? '#ffffff'} onChange={(e) => onChange(e.target.value)} aria-label={`${label}: colour`} />
        <input
          className="inp mono"
          style={{ width: 100 }}
          value={text}
          placeholder={optional ? 'default' : '#rrggbb'}
          maxLength={7}
          aria-label={`${label}: code`}
          onChange={(e) => {
            setText(e.target.value);
            if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) onChange(e.target.value.toLowerCase());
            else if (!e.target.value && optional) onChange(null);
          }}
        />
        {optional && value ? (
          <button type="button" className="link small" onClick={() => onChange(null)}>
            Default
          </button>
        ) : null}
      </div>
    </div>
  );
}

function ImagePicker({ label, value, onChange }: { label: string; value: string | null; onChange: (v: string | null) => void }) {
  const env = useEditor();
  const [choosing, setChoosing] = useState(false);
  const current = env.images.find((i) => i.id === value);
  return (
    <div className="field">
      <span className="wb-label">{label}</span>
      <div className="row" style={{ gap: 8 }}>
        {value ? <img className="wb-thumb" src={current?.url ?? `/api/v1/assets/${value}`} alt="" /> : <span className="wb-thumb empty">No picture</span>}
        <button type="button" className="btn sm" onClick={() => setChoosing(true)}>
          {value ? 'Change…' : 'Choose…'}
        </button>
        {value ? (
          <button type="button" className="link small" onClick={() => onChange(null)}>
            Remove
          </button>
        ) : null}
      </div>
      {choosing ? (
        <ImagesModal
          onClose={() => setChoosing(false)}
          onPick={(id) => {
            onChange(id);
            setChoosing(false);
          }}
        />
      ) : null}
    </div>
  );
}

function ImagesModal({ onClose, onPick }: { onClose: () => void; onPick: (id: string) => void }) {
  const env = useEditor();
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const upload = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const r = await sapi<Img>('/manage/website/images', { method: 'POST', body: fd });
      await env.reloadImages();
      onPick(r.data.id);
    } catch (e) {
      setError(e instanceof ApiError ? e : new Error('The upload failed'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Pictures" wide onClose={onClose}>
      <div className="stack">
        {env.canEdit ? (
          <label className="btn" style={{ alignSelf: 'flex-start' }}>
            {busy ? 'Uploading…' : 'Upload a picture (PNG, JPEG or WEBP, up to 5 MB)'}
            <input type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={busy} onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
          </label>
        ) : null}
        <ErrorBox error={error} />
        {!env.images.some((i) => i.kind !== 'DOCUMENT') ? <p className="muted">No pictures yet.</p> : null}
        <div className="wb-gallery">
          {env.images.filter((i) => i.kind !== 'DOCUMENT').map((i) => (
            <button key={i.id} type="button" className="wb-gallery-item" onClick={() => onPick(i.id)}>
              <img src={i.url} alt="" loading="lazy" />
              <span className="small muted">
                {i.kind.toLowerCase()} · {fmtBytes(i.size_bytes)}
              </span>
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
