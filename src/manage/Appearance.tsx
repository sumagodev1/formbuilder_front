import { useEffect, useRef, useState } from 'react';
import { assetUrl } from '../api';
import { FONT_NAMES } from '../components/fonts';
import { Field } from '../components/ui';
import type { Answers, FormSchema } from '../engine';
import { FormRenderer } from '../forms/FormRenderer';
import { heroImage, lookClass, lookOf, lookStyle, LOOK_DEFAULTS, type Branding } from '../public/look';
import { Icon } from '../website/Icon';

/*
 * The appearance of public forms: one editor for the project's branding and for a form's own overrides ("inherit":
 * every choice can be left to the project), and a live preview drawn with the real public-form styles.
 */
type Values = Record<string, unknown>;

/* The appearance settings a form may override. */
export const APPEARANCE_KEYS = ['font', 'layout', 'headerStyle', 'pattern', 'fieldStyle', 'choiceStyle', 'buttonShape', 'radius', 'stepStyle', 'showProgress', 'showHighlights', 'estimatedMinutes', 'helpText', 'successTitle', 'headerTextColor', 'textColor'] as const;

const CHOICES: { key: keyof Branding; label: string; options: [string, string][] }[] = [
  { key: 'layout', label: 'Layout', options: [['card', 'Centred card'], ['wide', 'Wide card'], ['split', 'Side panel (steps, help, dates)']] },
  { key: 'headerStyle', label: 'Header', options: [['gradient', 'Colour gradient'], ['solid', 'Solid colour'], ['image', 'Banner picture'], ['minimal', 'Minimal (light)']] },
  { key: 'pattern', label: 'Header pattern', options: [['dots', 'Dots'], ['grid', 'Grid'], ['waves', 'Wave edge'], ['none', 'None']] },
  { key: 'fieldStyle', label: 'Input fields', options: [['outlined', 'Outlined'], ['filled', 'Filled'], ['underlined', 'Underlined']] },
  { key: 'choiceStyle', label: 'Choices (radio / checkboxes)', options: [['cards', 'Cards'], ['classic', 'Classic list']] },
  { key: 'buttonShape', label: 'Buttons', options: [['rounded', 'Rounded'], ['pill', 'Pill'], ['square', 'Square']] },
  { key: 'stepStyle', label: 'Steps', options: [['numbered', 'Numbered stepper'], ['chips', 'Compact chips'], ['bar', 'Progress bar only']] },
];
const TOGGLES: { key: keyof Branding; label: string }[] = [
  { key: 'showProgress', label: 'Show the progress bar' },
  { key: 'showHighlights', label: 'Show highlights under the title (closing date, steps, time)' },
];

export function AppearanceEditor({ value, onChange, inherit, disabled }: { value: Values; onChange: (v: Values) => void; inherit?: boolean; disabled?: boolean }) {
  const set = (k: string, v: unknown) => {
    const next = { ...value };
    if (v === '' || v === null || v === undefined) delete next[k];
    else next[k] = v;
    onChange(next);
  };
  const str = (k: string) => (typeof value[k] === 'string' ? (value[k] as string) : '');
  return (
    <fieldset className="stack" disabled={disabled} style={{ border: 0, padding: 0, margin: 0 }}>
      <div className="grid3">
        {CHOICES.map((c) => (
          <Field key={c.key} label={c.label}>
            <select className="inp" value={str(c.key)} onChange={(e) => set(c.key, e.target.value)}>
              {inherit ? <option value="">Project default</option> : <option value="">Default ({c.options.find((o) => o[0] === (LOOK_DEFAULTS as unknown as Record<string, unknown>)[c.key])?.[1] ?? '—'})</option>}
              {c.options.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
        ))}
        {inherit ? (
          <Field label="Font">
            <select className="inp" value={str('font')} onChange={(e) => set('font', e.target.value)}>
              <option value="">Project default</option>
              {Object.entries(FONT_NAMES).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <Field label={`Corner rounding: ${typeof value.radius === 'number' ? value.radius : `${LOOK_DEFAULTS.radius} (default)`}`}>
          <input type="range" min={0} max={24} value={typeof value.radius === 'number' ? value.radius : LOOK_DEFAULTS.radius} onChange={(e) => set('radius', Number(e.target.value))} />
        </Field>
        <Field label="Time needed (minutes)" hint="Shown to candidates; empty = not shown">
          <input className="inp" type="number" min={1} max={240} value={typeof value.estimatedMinutes === 'number' ? value.estimatedMinutes : ''} onChange={(e) => set('estimatedMinutes', e.target.value ? Math.max(1, Math.min(240, Number(e.target.value))) : null)} />
        </Field>
      </div>
      <div className="grid2">
        {TOGGLES.map((t) =>
          inherit ? (
            <Field key={t.key} label={t.label}>
              <select className="inp" value={value[t.key] === true ? 'yes' : value[t.key] === false ? 'no' : ''} onChange={(e) => set(t.key, e.target.value === 'yes' ? true : e.target.value === 'no' ? false : null)}>
                <option value="">Project default</option>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </Field>
          ) : (
            <label key={t.key} className="check">
              <input type="checkbox" checked={value[t.key] !== false} onChange={(e) => set(t.key, e.target.checked)} /> {t.label}
            </label>
          ),
        )}
      </div>
      <div className="grid2">
        {(
          [
            ['headerTextColor', 'Header text colour'],
            ['textColor', 'Form text colour'],
          ] as const
        ).map(([k, l]) => (
          <Field key={k} label={l}>
            <div className="row">
              <input type="color" value={str(k) || (k === 'headerTextColor' ? '#ffffff' : '#3a2a1d')} onChange={(e) => set(k, e.target.value)} aria-label={l} />
              <input className="inp mono" style={{ width: 110 }} value={str(k)} placeholder="default" maxLength={7} onChange={(e) => (/^#[0-9a-fA-F]{6}$/.test(e.target.value) || !e.target.value ? set(k, e.target.value) : undefined)} />
            </div>
          </Field>
        ))}
      </div>
      <Field label="Success title" hint={`Shown after submission. Default: "${LOOK_DEFAULTS.successTitle}"`}>
        <input className="inp" value={str('successTitle')} maxLength={120} onChange={(e) => set('successTitle', e.target.value)} />
      </Field>
      <Field label="Help text of the side panel" hint="Shown with the contact details when the layout has a side panel. **bold**, - lists, [link](https://…).">
        <textarea className="inp" rows={3} value={str('helpText')} maxLength={2000} onChange={(e) => set('helpText', e.target.value)} />
      </Field>
    </fieldset>
  );
}

const DEMO: FormSchema = {
  schemaVersion: 1,
  pages: [
    {
      id: 'p1',
      title: 'Personal details',
      sections: [
        {
          id: 's1',
          title: 'About you',
          fields: [
            { id: 'a', key: 'name', type: 'text', label: 'Full name', required: true, width: 'half' },
            { id: 'b', key: 'email', type: 'email', label: 'E-mail address', required: true, width: 'half', help: 'We send your acknowledgement here.' },
            { id: 'c', key: 'course', type: 'select', label: 'Course', required: true, options: [{ value: 'java', label: 'Full Stack Java' }, { value: 'py', label: 'Python & Data Science' }] },
            { id: 'd', key: 'mode', type: 'radio', label: 'Preferred batch', options: [{ value: 'am', label: 'Morning' }, { value: 'pm', label: 'Evening' }, { value: 'we', label: 'Weekend' }] },
            { id: 'e', key: 'cv', type: 'file', label: 'Resume', validation: { fileTypes: ['pdf'], maxSizeMb: 5 } },
          ],
        },
      ],
    },
    { id: 'p2', title: 'Education', sections: [{ id: 's2', fields: [] }] },
    { id: 'p3', title: 'Documents', sections: [{ id: 's3', fields: [] }] },
  ],
};

const WIDTH = 900;

/* The public form as candidates will see it, with sample questions (nothing is saved). */
export function FormLookPreview({ branding, projectName, formName }: { branding: Branding; projectName: string; formName: string }) {
  const look = lookOf(branding);
  const [answers, setAnswers] = useState<Answers>({ name: 'Asha Rao', mode: 'am' });
  /* Drawn at desktop width and scaled to the column, so the preview looks like the real page. */
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ scale: 1, height: 600 });
  useEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    const measure = () => {
      const scale = Math.min(1, o.clientWidth / WIDTH);
      setBox({ scale, height: i.offsetHeight * scale });
    };
    const ro = new ResizeObserver(measure);
    ro.observe(o);
    ro.observe(i);
    measure();
    return () => ro.disconnect();
  }, []);
  const logo = assetUrl(branding.logoAssetId);
  const steps = DEMO.pages.map((p, i) => (
    <button key={p.id} type="button" className={i === 0 ? 'current' : ''}>
      <span className="n">{i + 1}</span>
      {p.title}
    </button>
  ));
  const progress = (
    <>
      <div className="progress">
        <span style={{ width: '35%' }} />
      </div>
      <div className="pub-pct">35% complete</div>
    </>
  );
  return (
    <div ref={outer} className="look-preview" aria-label="Preview of a public form" style={{ height: box.height }}>
      <div ref={inner} className={lookClass(look)} style={{ ...lookStyle(branding, look), width: WIDTH, transform: `scale(${box.scale})`, transformOrigin: '0 0' }}>
        <header className="pub-hero" style={heroImage(branding, look)}>
          <div className="pub-hero-bg" aria-hidden="true" />
          <div className="pub-hero-inner">
            <div className="pub-hero-top">
              <span>{projectName}</span>
            </div>
            <div className="pub-hero-main">
              {logo ? <img className="pub-logo" src={logo} alt="" /> : null}
              <div>
                <h1>{branding.headline || formName}</h1>
                {branding.subheadline ? <p className="pub-sub">{branding.subheadline}</p> : null}
                {look.showHighlights ? (
                  <ul className="pub-chips">
                    <li>
                      <Icon name="calendar" />
                      Closes 30 Dec, 5:00 pm
                    </li>
                    <li>
                      <Icon name="layers" />3 steps
                    </li>
                    {look.estimatedMinutes ? (
                      <li>
                        <Icon name="clock" />
                        About {look.estimatedMinutes} min
                      </li>
                    ) : null}
                  </ul>
                ) : null}
              </div>
            </div>
          </div>
        </header>
        <div className="pub-main">
          {look.layout === 'split' ? (
            <aside className="pub-side">
              <div className="pub-side-card">
                <h3>Your progress</h3>
                <nav className="steps">{steps}</nav>
                {look.showProgress ? progress : null}
              </div>
              {look.helpText ? (
                <div className="pub-side-card">
                  <h3>Need help?</h3>
                  <p className="small">{look.helpText.slice(0, 160)}</p>
                </div>
              ) : null}
            </aside>
          ) : null}
          <div className="card">
            <div className="pub-form-top">
              <span className="pub-step-label">Step 1 of 3{look.stepStyle === 'bar' ? ' · Personal details' : ''}</span>
              <span className="save-pill">Saved automatically</span>
            </div>
            {look.showProgress && look.layout !== 'split' ? progress : null}
            {look.layout !== 'split' ? <nav className="steps">{steps}</nav> : <div style={{ height: 14 }} />}
            <div className="stack" style={{ gap: 18 }}>
              <div className="pub-page-head">
                <h2>Personal details</h2>
              </div>
              <FormRenderer schema={DEMO} masters={{}} answers={answers} errors={{}} today="2026-01-01" pageId="p1" onChange={(k, v) => setAnswers((a) => ({ ...a, [k]: v as never }))} />
              <div className="pub-actions">
                <button type="button" className="btn" disabled>
                  ← Back
                </button>
                <button type="button" className="btn primary">
                  Save &amp; continue →
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
