import { createContext, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { assetUrl } from '../api';
import { loadFont } from '../components/fonts';
import { richPlainText, safeLink, videoOf, type SiteButton, type SiteConfig, type SiteSection, type SiteTheme, type TextStyle } from '../engine';
import { Icon } from './Icon';
import { RichText as Rich } from './rich';
import siteCss from './site.css?inline';

/*
 * Renders a project website from its configuration (the published copy for visitors, the draft in the builder's
 * preview). Everything shown is text, a chosen icon, a validated colour/font/size or a picture of the project; rich
 * texts from the text editor are cleaned again before they are shown (website/rich.tsx), older Markdown texts are
 * rendered without HTML. Buttons are resolved here: to the project's own forms (marked closed when a form is not
 * open), to a section of the page, or to a checked https / mailto / tel address.
 */

export interface SiteForm {
  slug: string;
  name: string;
  authMode: string;
  open: boolean;
  state?: string | null;
  published?: boolean;
  opensAt?: string | null;
  closesAt?: string | null;
  /* Only for forms whose live numbers the website shows. */
  submitted?: number;
  cap?: number | null;
  target?: number | null;
}
export interface SiteContext {
  projectSlug: string;
  projectName: string;
  defaultForm: string | null;
  forms: SiteForm[];
  contact?: { email?: string | null; phone?: string | null; address?: string | null } | null;
}
interface Preview {
  selected: string | null;
  onSelect: (id: string) => void;
}

interface Env {
  ctx: SiteContext;
  anchors: Set<string>;
  doc: Document | null;
  preview: Preview | null;
}
const EnvCtx = createContext<Env | null>(null);
const useEnv = () => useContext(EnvCtx)!;

/* ------------------------------------------------------------------------------------------------- helpers */

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
/* A rich text with words in it (an editor left with only spaces is empty). */
const filled = (v: unknown): boolean => richPlainText(str(v)).trim() !== '';
const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export { Icon };

const rgb = (hex: string): [number, number, number] => {
  const h = /^#([0-9a-f]{6})$/i.exec(hex)?.[1] ?? '000000';
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};
const toHex = (c: number[]) => `#${c.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('')}`;
/* `a` mixed with `b`: t = share of b. */
export const mix = (a: string, b: string, t: number) => {
  const x = rgb(a);
  const y = rgb(b);
  return toHex(x.map((v, i) => v * (1 - t) + y[i]! * t));
};
const rgba = (hex: string, a: number) => `rgba(${rgb(hex).join(', ')}, ${a})`;
export const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};

export function themeVars(t: SiteTheme, doc: Document | null): CSSProperties {
  const darkDeep = mix(t.dark, '#000000', 0.42);
  return {
    '--ws-primary': t.primary,
    '--ws-primary-dark': mix(t.primary, '#000000', 0.24),
    '--ws-primary-shadow': rgba(t.primary, 0.65),
    '--ws-accent': t.accent,
    '--ws-accent-glow': rgba(t.accent, 0.24),
    '--ws-accent-glow-strong': rgba(t.accent, 0.45),
    '--ws-glow': mix(t.accent, '#ffffff', 0.32),
    '--ws-dark': t.dark,
    '--ws-dark-deep': darkDeep,
    '--ws-heading': t.heading,
    '--ws-text': t.text,
    '--ws-muted': t.muted,
    '--ws-bg': t.background,
    '--ws-card': luminance(t.background) > 0.5 ? '#ffffff' : mix(t.background, '#ffffff', 0.06),
    '--ws-soft': t.soft,
    '--ws-line': t.border,
    '--ws-line-strong': mix(t.border, t.dark, 0.15),
    '--ws-tint': mix(t.accent, '#ffffff', 0.86),
    '--ws-tint-strong': mix(t.accent, '#ffffff', 0.7),
    '--ws-dot': rgba(t.dark, 0.12),
    '--ws-on-dark': mix(t.accent, '#ffffff', 0.86),
    '--ws-footer-bg': darkDeep,
    /* Montserrat on every website (a font chosen earlier in the theme is no longer applied). */
    '--ws-font-body': loadFont(doc),
    '--ws-font-heading': loadFont(doc),
    '--ws-base': `${t.baseSize}px`,
    '--ws-radius': `${t.radius}px`,
    '--ws-btn-radius': t.buttonShape === 'pill' ? '999px' : t.buttonShape === 'square' ? '3px' : `${Math.min(t.radius, 12)}px`,
    '--ws-btn-case': t.buttonUppercase ? 'uppercase' : 'none',
    '--ws-btn-spacing': t.buttonUppercase ? '0.05em' : '0',
  } as CSSProperties;
}

const SIZES: Record<string, string> = {
  xs: '0.78rem',
  sm: '0.9rem',
  md: '1rem',
  lg: '1.2rem',
  xl: '1.45rem',
  '2xl': 'clamp(1.5rem, 1.2rem + 1.2vw, 1.95rem)',
  '3xl': 'clamp(1.8rem, 1.2rem + 2.2vw, 2.7rem)',
  '4xl': 'clamp(2.1rem, 1.1rem + 3.8vw, 3.75rem)',
};
const WEIGHTS: Record<string, number> = { normal: 400, medium: 500, semibold: 600, bold: 700, extrabold: 800 };

function textCss(s: TextStyle | undefined, _doc: Document | null): CSSProperties {
  if (!s) return {};
  const out: CSSProperties = {};
  if (s.color) out.color = s.color;
  if (s.size) out.fontSize = SIZES[s.size];
  if (s.weight) out.fontWeight = WEIGHTS[s.weight];
  if (s.italic) out.fontStyle = 'italic';
  if (s.uppercase) out.textTransform = 'uppercase';
  return out;
}

/* ------------------------------------------------------------------------------------------------- buttons */

function targetOf(b: SiteButton, env: Env): { href: string; external?: boolean } | { closed: true } | null {
  const { ctx, anchors } = env;
  if (b.action === 'section') return b.section && anchors.has(b.section) ? { href: `#${b.section}` } : null;
  if (b.action === 'url') return b.url && safeLink(b.url) ? { href: b.url.trim(), external: /^https?:/i.test(b.url.trim()) } : null;
  const usable = ctx.forms.filter((f) => f.published !== false);
  const slug = b.form || ctx.defaultForm || usable.find((f) => f.open)?.slug || usable[0]?.slug;
  const form = usable.find((f) => f.slug === slug);
  if (!form) return env.preview ? { href: '#' } : null;
  const account = form.authMode === 'ACCOUNT';
  if (b.action === 'login') return { href: `/${ctx.projectSlug}/${form.slug}${account ? '#login' : ''}` };
  if (!form.open) return { closed: true };
  return { href: `/${ctx.projectSlug}/${form.slug}${b.action === 'register' && account ? '#register' : ''}` };
}

function Btn({ b, small, block }: { b: SiteButton; small?: boolean; block?: boolean }) {
  const env = useEnv();
  const t = targetOf(b, env);
  if (!t || !b.label) return null;
  const cls = `ws-btn ${small ? 'ws-btn-sm' : ''} ${block ? 'ws-btn-block' : ''}`;
  if ('closed' in t)
    return (
      <span className={`${cls} ws-btn-closed`} aria-disabled="true" title="Applications are closed at the moment">
        <Icon name="lock" />
        {b.label}
      </span>
    );
  return (
    <a className={`${cls} ws-btn-${b.variant}`} href={t.href} {...(t.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
      {b.action === 'login' ? <Icon name="login" /> : null}
      {b.label}
      {b.variant === 'primary' && b.action !== 'login' && !small ? <Icon name="arrow" /> : null}
    </a>
  );
}

function Buttons({ list, className, small, block }: { list: unknown; className?: string; small?: boolean; block?: boolean }) {
  const items = arr<SiteButton>(list);
  if (!items.length) return null;
  return (
    <div className={`ws-actions ${className ?? ''}`}>
      {items.map((b, i) => (
        <Btn key={i} b={b} small={small} block={block} />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------------------------------------- sections */

const Md = ({ text, style, className }: { text: unknown; style?: CSSProperties; className?: string }) => <Rich text={text} style={style} className={className} />;

function Head({ c, s, center }: { c: Record<string, unknown>; s: SiteSection; center?: boolean }) {
  const { doc } = useEnv();
  if (!str(c.eyebrow) && !str(c.title) && !str(c.subtitle)) return null;
  return (
    <header className="ws-head" style={center === false ? { textAlign: 'left', marginLeft: 0 } : undefined}>
      {str(c.eyebrow) ? (
        <p className="ws-eyebrow" style={textCss(s.style.eyebrow, doc)}>
          {str(c.eyebrow)}
        </p>
      ) : null}
      {str(c.title) ? <h2 style={textCss(s.style.title, doc)}>{str(c.title)}</h2> : null}
      {str(c.subtitle) ? <Md text={c.subtitle} className="ws-sub" style={textCss(s.style.body, doc)} /> : null}
    </header>
  );
}

function Note({ c }: { c: Record<string, unknown> }) {
  if (!str(c.noteTitle) && !str(c.noteText)) return null;
  return (
    <div className="ws-callout">
      <span className="ws-c-ico">
        <Icon name="info" />
      </span>
      <div>
        {str(c.noteTitle) ? <strong>{str(c.noteTitle)} </strong> : null}
        <Rich text={c.noteText} />
      </div>
    </div>
  );
}

function InlineCta({ v }: { v: unknown }) {
  const c = obj(v);
  if (!c.enabled) return null;
  return (
    <div className="ws-cta-inline">
      <div className="ws-cta-inline-text">
        {str(c.title) ? <p className="ws-cta-inline-title">{str(c.title)}</p> : null}
        <Md text={c.text} className="ws-cta-inline-sub" />
      </div>
      <Buttons list={c.buttons} />
    </div>
  );
}

const pic = (id: unknown, alt = '') => (str(id) ? <img src={assetUrl(str(id))!} alt={alt} loading="lazy" /> : null);

function Hero({ s }: { s: SiteSection }) {
  const { doc } = useEnv();
  const c = s.content;
  const card = obj(c.card);
  const side = str(c.side) || 'card';
  const hasSide = (side === 'card' && (str(card.title) || arr(card.items).length)) || (side === 'image' && str(c.image));
  const stats = arr<{ icon: string; value: string; label: string }>(c.stats);
  return (
    <>
      <div className="ws-hero-bg" aria-hidden="true" />
      <div className="ws-container">
        <div className={`ws-hero-grid ${hasSide ? '' : 'solo'}`}>
          <div>
            {str(c.badgeTag) || str(c.badgeText) ? (
              <p className="ws-pill">
                {str(c.badgeTag) ? <span className="tag">{str(c.badgeTag)}</span> : null}
                {str(c.badgeText)}
              </p>
            ) : null}
            <h1 className="ws-hero-title" style={textCss(s.style.title, doc)}>
              {str(c.titleLine1)}
              {str(c.titleLine2) ? <span className="accent">{str(c.titleLine2)}</span> : null}
            </h1>
            {filled(c.tagline) ? (
              <div className="ws-tagline" style={textCss(s.style.eyebrow, doc)}>
                <Md text={c.tagline} />
              </div>
            ) : null}
            <Md text={c.body} className="ws-desc" style={textCss(s.style.body, doc)} />
            <Buttons list={c.buttons} />
            {filled(c.note) ? (
              <div className="ws-hero-note">
                <Icon name="info" />
                <Md text={c.note} />
              </div>
            ) : null}
          </div>
          {hasSide && side === 'card' ? (
            <aside className="ws-snapshot" aria-label={str(card.title) || 'Highlights'}>
              <div className="ws-snap-head">
                <span className="ws-ico">
                  <Icon name={str(card.icon) || 'cap'} />
                </span>
                <div>
                  {str(card.kicker) ? <p className="ws-kicker">{str(card.kicker)}</p> : null}
                  <p className="ws-snap-title">{str(card.title)}</p>
                </div>
              </div>
              <ul className="ws-snap-list">
                {arr<{ icon: string; text: string }>(card.items).map((x, i) => (
                  <li key={i}>
                    <span className="i">
                      <Icon name={x.icon || 'check'} />
                    </span>
                    <Md text={x.text} />
                  </li>
                ))}
              </ul>
              {arr<string>(card.chips).length ? (
                <ul className="ws-snap-foot">
                  {arr<string>(card.chips).map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              ) : null}
            </aside>
          ) : null}
          {hasSide && side === 'image' ? <div className="ws-pic">{pic(c.image, str(c.titleLine1))}</div> : null}
        </div>
        {stats.length ? (
          <ul className="ws-stats">
            {stats.map((x, i) => (
              <li key={i} className="ws-stat">
                <span className="ws-ico">
                  <Icon name={x.icon} />
                </span>
                <span className="ws-stat-val">{x.value}</span>
                <span className="ws-stat-lbl">{x.label}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </>
  );
}

function About({ s }: { s: SiteSection }) {
  const { doc } = useEnv();
  const c = s.content;
  const items = arr<{ icon: string; title: string; text: string }>(c.items);
  const side = str(c.image) ? <div className="ws-pic">{pic(c.image, str(c.title))}</div> : items.length ? (
    <ul className="ws-pillars">
      {items.map((x, i) => (
        <li key={i} className="ws-card ws-pillar">
          <span className="ws-ico">
            <Icon name={x.icon} />
          </span>
          <span className="ws-pillar-num" aria-hidden="true">
            {String(i + 1).padStart(2, '0')}
          </span>
          <div>
            <h3>{x.title}</h3>
            <Md text={x.text} />
          </div>
        </li>
      ))}
    </ul>
  ) : null;
  return (
    <div className="ws-container">
      <div className={`ws-split ${side ? '' : 'solo'} ${str(c.layout) === 'right' ? 'ws-flip' : ''}`}>
        <div className="ws-about-text">
          <Head c={c} s={s} center={false} />
          <Md text={c.lead} className="ws-lead" style={textCss(s.style.body, doc)} />
          <Md text={c.body} style={textCss(s.style.body, doc)} />
          {arr<string>(c.chips).length ? (
            <ul className="ws-chips">
              {arr<string>(c.chips).map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          ) : null}
        </div>
        {side}
      </div>
    </div>
  );
}

function Cards({ s }: { s: SiteSection }) {
  const c = s.content;
  return (
    <div className="ws-container">
      <Head c={c} s={s} />
      <div className={`ws-cardgrid c${str(c.columns) || '3'}`}>
        {arr<{ icon: string; badge: string; title: string; text: string; tags: string[]; buttons: SiteButton[] }>(c.items).map((x, i) => (
          <article key={i} className="ws-card ws-course">
            <div className="ws-course-top">
              <span className="ws-ico">
                <Icon name={x.icon} />
              </span>
              {x.badge ? <span className="ws-badge">{x.badge}</span> : null}
            </div>
            <h3>{x.title}</h3>
            <Md text={x.text} />
            {arr<string>(x.tags).length ? (
              <ul className="ws-tags">
                {x.tags.map((g, j) => (
                  <li key={j}>
                    <Icon name="check" />
                    {g}
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="ws-course-foot">
              <Buttons list={x.buttons} block />
            </div>
          </article>
        ))}
      </div>
      {str(c.note) ? <Md text={c.note} className="ws-note" /> : null}
    </div>
  );
}

function Features({ s }: { s: SiteSection }) {
  const c = s.content;
  return (
    <div className="ws-container">
      <Head c={c} s={s} />
      <ul className={`ws-grid ws-features ws-cols-${str(c.columns) || '4'}`}>
        {arr<{ icon: string; title: string; text: string }>(c.items).map((x, i) => (
          <li key={i} className="ws-card ws-feature">
            {c.numbered ? <span className="ws-num">{String(i + 1).padStart(2, '0')}</span> : null}
            <span className="ws-ico">
              <Icon name={x.icon} />
            </span>
            <h3>{x.title}</h3>
            <Md text={x.text} />
          </li>
        ))}
      </ul>
      <Note c={c} />
    </div>
  );
}

function Facts({ s }: { s: SiteSection }) {
  const c = s.content;
  const split = obj(c.split);
  const left = Math.max(0, Math.min(100, Number(split.leftPercent ?? 50)));
  const facts = arr<{ icon: string; label: string; value: string }>(c.facts);
  const stages = arr<{ title: string; text: string }>(c.stages);
  const first = facts.length || split.enabled || str(c.highlightTitle) || str(c.highlightText);
  return (
    <div className="ws-container">
      <Head c={c} s={s} />
      <div className={`ws-split ws-split-start ${first && stages.length ? '' : 'solo'}`}>
        {first ? (
          <div>
            {facts.length ? (
              <dl className="ws-facts">
                {facts.map((x, i) => (
                  <div key={i} className="ws-fact">
                    <dt>
                      <Icon name={x.icon} />
                      {x.label}
                    </dt>
                    <dd>{x.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {split.enabled ? (
              <div className="ws-mix">
                <div className="ws-mix-labels">
                  <span>
                    {str(split.leftLabel)} <b>{left}%</b>
                  </span>
                  <span>
                    {str(split.rightLabel)} <b>{100 - left}%</b>
                  </span>
                </div>
                <div className="ws-mix-bar" role="img" aria-label={`${str(split.leftLabel)} ${left}%, ${str(split.rightLabel)} ${100 - left}%`}>
                  <span style={{ width: `${left}%` }} />
                  <span style={{ width: `${100 - left}%` }} />
                </div>
              </div>
            ) : null}
            {str(c.highlightTitle) || str(c.highlightText) ? (
              <div className="ws-callout ws-callout-accent" style={{ marginTop: 0 }}>
                <span className="ws-c-ico">
                  <Icon name="box" />
                </span>
                <div>
                  {str(c.highlightTitle) ? <strong>{str(c.highlightTitle)} </strong> : null}
                  <Rich text={c.highlightText} />
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
        {stages.length ? (
          <div className="ws-stages">
            {str(c.stagesTitle) ? <h3>{str(c.stagesTitle)}</h3> : null}
            <ol className="ws-stage-list">
              {stages.map((x, i) => (
                <li key={i} className="ws-stage">
                  <div>
                    <h4>{x.title}</h4>
                    <Md text={x.text} />
                  </div>
                </li>
              ))}
            </ol>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Timeline({ s }: { s: SiteSection }) {
  const c = s.content;
  const items = arr<{ label: string; title: string; points: string[] }>(c.items);
  return (
    <div className="ws-container">
      <Head c={c} s={s} />
      <ol className="ws-track" style={{ '--n': Math.max(1, items.length) } as CSSProperties}>
        {items.map((x, i) => (
          <li key={i} className="ws-phase">
            <div className="ws-phase-dot">{i + 1}</div>
            <div className="ws-phase-card">
              <span className="ws-phase-label">{x.label}</span>
              <h4>{x.title}</h4>
              {arr<string>(x.points).length ? (
                <ul>
                  {x.points.map((p, j) => (
                    <li key={j}>{p}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
      <Md text={c.note} className="ws-note" />
    </div>
  );
}

function Checklist({ s }: { s: SiteSection }) {
  const c = s.content;
  const sum = obj(c.summary);
  const rows = arr<{ label: string; value: string }>(sum.rows);
  return (
    <div className="ws-container">
      <Head c={c} s={s} />
      <div className={`ws-split ws-split-start ws-split-wide-left ${sum.enabled ? '' : 'solo'}`}>
        <div>
          <ul className="ws-check-list">
            {arr<{ icon: string; title: string; text: string; chips: string[] }>(c.items).map((x, i) => (
              <li key={i} className="ws-card ws-check">
                <span className="ws-ico">
                  <Icon name={x.icon} />
                  <span className="tick">
                    <Icon name="check" />
                  </span>
                </span>
                <div>
                  <h3>{x.title}</h3>
                  <Md text={x.text} />
                  {arr<string>(x.chips).length ? (
                    <ul className="ws-chips">
                      {x.chips.map((g, j) => (
                        <li key={j}>{g}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          {str(c.finePrint) ? <Md text={c.finePrint} className="ws-fine" style={{ marginTop: 14 }} /> : null}
        </div>
        {sum.enabled ? (
          <aside className="ws-summary">
            {str(sum.kicker) ? <p className="ws-kicker">{str(sum.kicker)}</p> : null}
            <h3>{str(sum.title)}</h3>
            {rows.length ? (
              <dl className="ws-glance">
                {rows.map((r, i) => (
                  <div key={i}>
                    <dt>{r.label}</dt>
                    <dd>{r.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {filled(sum.note) ? (
              <div className="ws-summary-note">
                <Icon name="shield" />
                <Md text={sum.note} />
              </div>
            ) : null}
            <Buttons list={sum.buttons} />
          </aside>
        ) : null}
      </div>
    </div>
  );
}

function IconList({ s }: { s: SiteSection }) {
  const c = s.content;
  return (
    <div className="ws-container">
      <Head c={c} s={s} />
      <ul className={`ws-grid ws-docs ws-cols-${str(c.columns) || '4'}`}>
        {arr<{ icon: string; text: string }>(c.items).map((x, i) => (
          <li key={i} className="ws-card ws-doc">
            <span className="ws-ico">
              <Icon name={x.icon} />
            </span>
            <div>
              {c.numbered ? <span className="ws-doc-num">{String(i + 1).padStart(2, '0')}</span> : null}
              <Md text={x.text} />
            </div>
          </li>
        ))}
      </ul>
      <Note c={c} />
      <InlineCta v={c.cta} />
    </div>
  );
}

function Steps({ s }: { s: SiteSection }) {
  const c = s.content;
  return (
    <div className="ws-container">
      <Head c={c} s={s} />
      <ol className="ws-steps">
        {arr<{ icon: string; title: string; text: string }>(c.items).map((x, i) => (
          <li key={i} className="ws-step">
            <span className="ws-step-marker">
              <Icon name={x.icon} />
              <span className="ws-step-num">{i + 1}</span>
            </span>
            <div className="ws-step-body">
              <h3>{x.title}</h3>
              <Md text={x.text} />
            </div>
          </li>
        ))}
      </ol>
      <Note c={c} />
      <InlineCta v={c.cta} />
    </div>
  );
}

function Highlights({ s }: { s: SiteSection }) {
  const { doc } = useEnv();
  const c = s.content;
  const items = arr<{ icon: string; label: string }>(c.items);
  return (
    <div className="ws-container">
      <div className={`ws-split ${items.length ? '' : 'solo'}`}>
        <div>
          <Head c={c} s={s} center={false} />
          <Md text={c.lead} className="ws-lead" style={textCss(s.style.body, doc)} />
          <Note c={c} />
          <Buttons list={c.buttons} className="" />
        </div>
        {items.length ? (
          <ul className="ws-support">
            {items.map((x, i) => (
              <li key={i}>
                <span className="i">
                  <Icon name={x.icon} />
                </span>
                <Md text={x.label} />
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

function Faq({ s }: { s: SiteSection }) {
  const c = s.content;
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="ws-container">
      <Head c={c} s={s} />
      <div className="ws-faq">
        {arr<{ question: string; answer: string }>(c.items).map((x, i) => (
          <div key={i} className={`ws-faq-item ${open === i ? 'open' : ''}`}>
            <h3 style={{ margin: 0, fontSize: '1rem' }}>
              <button type="button" className="ws-faq-q" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                {x.question}
                <span className="ws-faq-icon" aria-hidden="true" />
              </button>
            </h3>
            {open === i ? (
              <div className="ws-faq-a">
                <Rich text={x.answer} />
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function Cta({ s }: { s: SiteSection }) {
  const { doc } = useEnv();
  const c = s.content;
  return (
    <div className="ws-container">
      <div className="ws-cta-card">
        <div>
          <h2 style={textCss(s.style.title, doc)}>{str(c.title)}</h2>
          <Md text={c.text} style={textCss(s.style.body, doc)} />
          {arr<string>(c.points).length ? (
            <ul className="ws-cta-points">
              {arr<string>(c.points).map((p, i) => (
                <li key={i}>
                  <Icon name="check" />
                  {p}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <Buttons list={c.buttons} />
      </div>
    </div>
  );
}

function RichText({ s }: { s: SiteSection }) {
  const { doc } = useEnv();
  const c = s.content;
  const position = str(c.imagePosition) || 'right';
  const image = str(c.image) ? <div className="ws-pic">{pic(c.image, str(c.title))}</div> : null;
  const text = (
    <div>
      <Md text={c.body} style={textCss(s.style.body, doc)} />
      <Buttons list={c.buttons} />
    </div>
  );
  return (
    <div className="ws-container">
      <Head c={c} s={s} />
      <div className={`ws-rich ${image && (position === 'left' || position === 'right') ? `side ${position}` : ''}`}>
        {image && position === 'top' ? image : null}
        {text}
        {image && (position === 'left' || position === 'right' || position === 'bottom') ? image : null}
      </div>
    </div>
  );
}

/* A section designed in the text editor: one or two columns of rich text, and buttons. */
function CustomContent({ s }: { s: SiteSection }) {
  const { doc } = useEnv();
  const c = s.content;
  const layout = str(c.layout) || 'one';
  const two = layout !== 'one' && !!str(c.body2).trim();
  return (
    <div className="ws-container">
      <Head c={c} s={s} />
      <div className={`ws-custom ${two ? `ws-custom-${layout}` : ''}`}>
        <Md text={c.body} style={textCss(s.style.body, doc)} />
        {two ? <Md text={c.body2} style={textCss(s.style.body, doc)} /> : null}
      </div>
      <Buttons list={c.buttons} className="ws-custom-actions" />
    </div>
  );
}

function Gallery({ s }: { s: SiteSection }) {
  const c = s.content;
  return (
    <div className="ws-container">
      <Head c={c} s={s} />
      <div className={`ws-grid ws-gallery ws-cols-${str(c.columns) || '3'}`}>
        {arr<{ image: string; caption: string }>(c.items)
          .filter((x) => x.image)
          .map((x, i) => (
            <figure key={i}>
              {pic(x.image, richPlainText(str(x.caption)))}
              {filled(x.caption) ? (
                <figcaption>
                  <Md text={x.caption} />
                </figcaption>
              ) : null}
            </figure>
          ))}
      </div>
    </div>
  );
}

function Contact({ s }: { s: SiteSection }) {
  const c = s.content;
  return (
    <div className="ws-container">
      <Head c={c} s={s} />
      <ul className="ws-grid ws-cols-3">
        {arr<{ icon: string; label: string; value: string; link: string }>(c.items).map((x, i) => (
          <li key={i} className="ws-card ws-contact">
            <span className="ws-ico">
              <Icon name={x.icon} />
            </span>
            <div>
              <div className="lbl">{x.label}</div>
              {x.link && safeLink(x.link) ? (
                <a className="val" href={x.link} {...(/^https?:/i.test(x.link) ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                  {x.value}
                </a>
              ) : (
                <div className="val">{x.value}</div>
              )}
            </div>
          </li>
        ))}
      </ul>
      <Buttons list={c.buttons} className="ws-center-ok" />
    </div>
  );
}

/* ------------------------------------------------------------------------------------------- newer sections */

const fmtDay = (d: string) => {
  const t = Date.parse(`${d}T00:00:00Z`);
  return Number.isNaN(t) ? '' : new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(t);
};
const formFor = (ctx: SiteContext, slug: unknown) => {
  const want = str(slug) || ctx.defaultForm || '';
  return ctx.forms.find((f) => f.slug === want) ?? (str(slug) ? undefined : ctx.forms.find((f) => f.open) ?? ctx.forms[0]);
};

function Notices({ s }: { s: SiteSection }) {
  const c = s.content;
  const limit = typeof c.limit === 'number' ? c.limit : 6;
  const list = arr<{ date: string; badge: string; title: string; text: string; document: string | null; link: string; linkLabel: string }>(c.items)
    .map((x, i) => ({ ...x, i }))
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.i - b.i)
    .slice(0, limit);
  return (
    <div className="ws-container">
      <Head c={c} s={s} />
      <ol className="ws-notices">
        {list.map((x) => (
          <li key={x.i} className="ws-card ws-notice">
            {x.date ? (
              <span className="ws-notice-date">
                <Icon name="calendar" />
                {fmtDay(x.date)}
              </span>
            ) : null}
            <div className="ws-notice-body">
              <h3>
                {x.badge ? <span className="ws-badge">{x.badge}</span> : null}
                {x.title}
              </h3>
              <Md text={x.text} />
              {x.document || (x.link && safeLink(x.link)) ? (
                <div className="ws-notice-links">
                  {x.document ? (
                    <a href={assetUrl(x.document)!} download>
                      <Icon name="file" />
                      Download PDF
                    </a>
                  ) : null}
                  {x.link && safeLink(x.link) ? (
                    <a href={x.link} {...(/^https?:/i.test(x.link) ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                      <Icon name="globe" />
                      {x.linkLabel || 'Read more'}
                    </a>
                  ) : null}
                </div>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Downloads({ s }: { s: SiteSection }) {
  const c = s.content;
  return (
    <div className="ws-container">
      <Head c={c} s={s} />
      <ul className={`ws-grid ws-cols-${str(c.columns) || '3'}`}>
        {arr<{ icon: string; title: string; text: string; document: string | null; buttonLabel: string }>(c.items).map((x, i) => (
          <li key={i} className="ws-card ws-download">
            <span className="ws-ico soft">
              <Icon name={x.icon || 'file'} />
            </span>
            <h3>{x.title}</h3>
            <Md text={x.text} />
            {x.document ? (
              <a className="ws-btn ws-btn-outline ws-btn-sm" href={assetUrl(x.document)!} download>
                <Icon name="file" />
                {x.buttonLabel || 'Download'}
              </a>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Testimonials({ s }: { s: SiteSection }) {
  const c = s.content;
  return (
    <div className="ws-container">
      <Head c={c} s={s} />
      <ul className={`ws-grid ws-cols-${str(c.columns) || '3'}`}>
        {arr<{ quote: string; name: string; role: string; photo: string | null }>(c.items).map((x, i) => (
          <li key={i} className="ws-card ws-quote">
            <span className="ws-quote-mark" aria-hidden="true">
              “
            </span>
            <Md text={x.quote} />
            <div className="ws-quote-who">
              {x.photo ? <img src={assetUrl(x.photo)!} alt="" loading="lazy" /> : <span className="ws-avatar">{(x.name || '?').trim().charAt(0).toUpperCase()}</span>}
              <span>
                <strong>{x.name}</strong>
                {x.role ? <span>{x.role}</span> : null}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Logos({ s }: { s: SiteSection }) {
  const c = s.content;
  return (
    <div className="ws-container">
      <Head c={c} s={s} />
      <ul className={`ws-logos ws-logos-${str(c.size) || 'md'} ${c.grayscale ? 'grey' : ''}`}>
        {arr<{ image: string | null; name: string; link: string }>(c.items)
          .filter((x) => x.image)
          .map((x, i) => {
            const img = <img src={assetUrl(x.image)!} alt={x.name || ''} loading="lazy" />;
            return <li key={i}>{x.link && safeLink(x.link) ? <a href={x.link} target="_blank" rel="noopener noreferrer" title={x.name}>{img}</a> : img}</li>;
          })}
      </ul>
    </div>
  );
}

function Video({ s }: { s: SiteSection }) {
  const { doc } = useEnv();
  const c = s.content;
  const v = videoOf(str(c.url));
  const [playing, setPlaying] = useState(false);
  const layout = str(c.layout) || 'center';
  /* The caption is a rich text; the player's title and label take its words only. */
  const caption = richPlainText(str(c.caption));
  const player = v ? (
    <figure className="ws-video">
      <div className="ws-video-frame">
        {playing ? (
          <iframe
            src={v.provider === 'youtube' ? `https://www.youtube-nocookie.com/embed/${v.id}?autoplay=1&rel=0` : `https://player.vimeo.com/video/${v.id}?autoplay=1&dnt=1`}
            title={caption || str(c.title) || 'Video'}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : (
          <button type="button" className="ws-video-play" onClick={(e) => { e.stopPropagation(); setPlaying(true); }} aria-label={`Play the video${caption ? `: ${caption}` : ''}`} style={v.provider === 'youtube' ? { backgroundImage: `url(https://i.ytimg.com/vi/${v.id}/hqdefault.jpg)` } : undefined}>
            <span className="ws-play-icon" aria-hidden="true" />
          </button>
        )}
      </div>
      {caption ? (
        <figcaption>
          <Md text={c.caption} />
        </figcaption>
      ) : null}
    </figure>
  ) : (
    <p className="ws-note">Add a YouTube or Vimeo address to show the video.</p>
  );
  return (
    <div className="ws-container">
      <Head c={c} s={s} />
      {layout === 'center' || !str(c.body) ? (
        <div className="ws-video-solo">{player}</div>
      ) : (
        <div className={`ws-split ${layout === 'right' ? '' : 'ws-flip'}`}>
          <Md text={c.body} style={textCss(s.style.body, doc)} />
          {player}
        </div>
      )}
    </div>
  );
}

function useNow(stepMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), stepMs);
    return () => window.clearInterval(t);
  }, [stepMs]);
  return now;
}

function Countdown({ s }: { s: SiteSection }) {
  const { ctx } = useEnv();
  const c = s.content;
  const now = useNow(1000);
  const form = formFor(ctx, c.form);
  const at = str(c.target) === 'opens' ? form?.opensAt : form?.closesAt;
  const end = at ? Date.parse(at) : NaN;
  const left = end - now;
  const parts = [
    ['Days', Math.floor(left / 86_400_000)],
    ['Hours', Math.floor(left / 3_600_000) % 24],
    ['Minutes', Math.floor(left / 60_000) % 60],
    ['Seconds', Math.floor(left / 1000) % 60],
  ] as const;
  return (
    <div className="ws-container">
      <Head c={c} s={s} />
      {Number.isNaN(end) ? (
        <Md text={c.noDateText} className="ws-count-text" />
      ) : left <= 0 ? (
        <Md text={c.endedText} className="ws-count-text" />
      ) : (
        <div className="ws-count" role="timer" aria-label={`${parts[0][1]} days, ${parts[1][1]} hours, ${parts[2][1]} minutes left`}>
          {parts.map(([l, n]) => (
            <div key={l} className="ws-count-box">
              <strong>{String(n).padStart(2, '0')}</strong>
              <span>{l}</span>
            </div>
          ))}
        </div>
      )}
      <Buttons list={c.buttons} className="ws-center-ok ws-count-actions" />
    </div>
  );
}

function LiveStats({ s }: { s: SiteSection }) {
  const { ctx } = useEnv();
  const c = s.content;
  const now = useNow(60_000);
  const value = (metric: string, slug: unknown): string | null => {
    const f = formFor(ctx, slug);
    if (!f) return null;
    const n = (x: number) => x.toLocaleString('en-IN');
    if (metric === 'submitted') return typeof f.submitted === 'number' ? n(f.submitted) : null;
    if (metric === 'target') return f.target ? n(f.target) : null;
    if (metric === 'seatsLeft') return f.cap && typeof f.submitted === 'number' ? n(Math.max(0, f.cap - f.submitted)) : null;
    if (metric === 'daysLeft') return f.closesAt ? n(Math.max(0, Math.ceil((Date.parse(f.closesAt) - now) / 86_400_000))) : null;
    return null;
  };
  const items = arr<{ icon: string; metric: string; form: string; label: string }>(c.items)
    .map((x) => ({ ...x, v: value(x.metric, x.form) }))
    .filter((x) => x.v !== null);
  return (
    <div className="ws-container">
      <Head c={c} s={s} />
      <ul className="ws-stats ws-live">
        {items.map((x, i) => (
          <li key={i} className="ws-stat">
            <span className="ws-ico">
              <Icon name={x.icon} />
            </span>
            <span className="ws-stat-val">{x.v}</span>
            <span className="ws-stat-lbl">{x.label}</span>
          </li>
        ))}
      </ul>
      <Md text={c.note} className="ws-note" />
    </div>
  );
}

function Announcement({ site, projectSlug }: { site: SiteConfig; projectSlug: string }) {
  const env = useEnv();
  const a = site.announcement;
  const key = `ws-dismissed-${projectSlug}`;
  const [closed, setClosed] = useState(() => {
    try {
      return !env.preview && sessionStorage.getItem(key) === (a?.text ?? '');
    } catch {
      return false;
    }
  });
  if (!a?.enabled || !a.text || closed) return null;
  return (
    <div className="ws-announce" role="region" aria-label="Announcement" style={{ ...(a.background ? { background: a.background } : {}), ...(a.color ? { color: a.color } : {}) }}>
      <div className="ws-container ws-announce-inner">
        <Icon name="info" />
        <Rich text={a.text} className="ws-announce-text" />
        <Buttons list={a.buttons} small />
        {a.dismissible ? (
          <button
            type="button"
            className="ws-announce-close"
            aria-label="Close the announcement"
            onClick={(e) => {
              e.stopPropagation();
              setClosed(true);
              try {
                sessionStorage.setItem(key, a.text);
              } catch {
                /* closing works for this page view only */
              }
            }}
          >
            <Icon name="x" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

const RENDER: Record<string, (p: { s: SiteSection }) => JSX.Element> = {
  hero: Hero,
  about: About,
  cards: Cards,
  features: Features,
  facts: Facts,
  timeline: Timeline,
  checklist: Checklist,
  iconList: IconList,
  steps: Steps,
  highlights: Highlights,
  faq: Faq,
  cta: Cta,
  richText: RichText,
  gallery: Gallery,
  contact: Contact,
  notices: Notices,
  downloads: Downloads,
  testimonials: Testimonials,
  logos: Logos,
  video: Video,
  countdown: Countdown,
  liveStats: LiveStats,
  customContent: CustomContent,
};

function Section({ s }: { s: SiteSection }) {
  const env = useEnv();
  const Body = RENDER[s.type];
  if (!Body) return null;
  const st = s.style;
  const vars: Record<string, string> = {};
  let dark = st.background === 'dark' || st.background === 'brand';
  const style: CSSProperties = {};
  if (st.background === 'custom' && st.backgroundColor) {
    style.background = st.backgroundColor;
    dark = luminance(st.backgroundColor) < 0.33;
    vars['--ws-section-bg'] = st.backgroundColor;
  }
  if (st.background === 'image' && st.backgroundImage) {
    const o = Math.max(0, Math.min(90, st.overlay ?? 45)) / 100;
    style.backgroundImage = `linear-gradient(rgba(0,0,0,${o}), rgba(0,0,0,${o})), url(${assetUrl(st.backgroundImage)})`;
    dark = o >= 0.3;
  }
  if (st.textColor) {
    vars['--ws-text'] = st.textColor;
    vars['--ws-muted'] = st.textColor;
    vars['--ws-on-dark'] = st.textColor;
  }
  const bg = st.background === 'image' && !st.backgroundImage ? 'white' : st.background;
  const cls = ['ws-section', `ws-bg-${bg}`, `ws-pad-${st.padding ?? 'lg'}`, `ws-w-${st.width ?? 'normal'}`, `ws-align-${st.align ?? 'center'}`, s.type === 'hero' ? 'ws-hero' : '', dark ? 'ws-dark-on' : ''];
  const preview = env.preview;
  return (
    <section
      id={s.anchor}
      className={`${cls.join(' ')} ${preview?.selected === s.id ? 'ws-selected' : ''}`}
      style={{ ...style, ...vars } as CSSProperties}
      aria-label={str(s.content.title) || str(s.content.titleLine1) || s.nav.label || undefined}
      {...(preview ? { 'data-ws-section': s.id, onClick: () => preview.onSelect(s.id) } : {})}
    >
      <Body s={s} />
    </section>
  );
}

/* ------------------------------------------------------------------------------------------- header, footer */

function Brand({ site }: { site: SiteConfig }) {
  const h = site.header;
  const logo = assetUrl(h.logo);
  const text = h.showTitle || !logo;
  return (
    <a className="ws-brand" href="#top" aria-label={`${h.titleLine1 || site.seo.title} – home`}>
      {logo ? <img className="ws-brand-logo" src={logo} alt="" /> : <span className="ws-brand-mark">{<Icon name="cap" />}</span>}
      {text ? (
        <span className="ws-brand-text">
          <span className="l1">{h.titleLine1 || site.seo.title}</span>
          {h.titleLine2 ? <span className="l2">{h.titleLine2}</span> : null}
        </span>
      ) : null}
    </a>
  );
}

function Header({ site, nav, active }: { site: SiteConfig; nav: { anchor: string; label: string }[]; active: string | null }) {
  const env = useEnv();
  const [open, setOpen] = useState(false);
  const h = site.header;
  const hasButtons = h.buttons.length > 0;
  return (
    <header
      className={`ws-header ws-header-${site.theme.headerStyle} ${h.sticky ? 'ws-sticky' : ''} ${env.preview?.selected === 'header' ? 'ws-selected' : ''}`}
      {...(env.preview ? { 'data-ws-section': 'header', onClick: () => env.preview!.onSelect('header') } : {})}
    >
      <div className="ws-container ws-header-inner">
        <Brand site={site} />
        {h.showNav && nav.length ? (
          <nav className="ws-nav" aria-label="Primary">
            <ul>
              {nav.map((n) => (
                <li key={n.anchor}>
                  <a href={`#${n.anchor}`} className={active === n.anchor ? 'active' : ''} aria-current={active === n.anchor ? 'true' : undefined}>
                    {n.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        {hasButtons ? <Buttons list={h.buttons} small className="ws-header-cta" /> : null}
        {(h.showNav && nav.length) || hasButtons ? (
          <button type="button" className="ws-nav-toggle" aria-expanded={open} aria-label={open ? 'Close menu' : 'Open menu'} onClick={(e) => { e.stopPropagation(); setOpen(!open); }}>
            <Icon name={open ? 'x' : 'menu'} />
          </button>
        ) : null}
      </div>
      {open ? (
        <div className="ws-mobile-menu" onClick={() => setOpen(false)}>
          {h.showNav ? (
            <ul>
              {nav.map((n) => (
                <li key={n.anchor}>
                  <a href={`#${n.anchor}`}>{n.label}</a>
                </li>
              ))}
            </ul>
          ) : null}
          <Buttons list={h.buttons} />
        </div>
      ) : null}
    </header>
  );
}

function Footer({ site, nav }: { site: SiteConfig; nav: { anchor: string; label: string }[] }) {
  const env = useEnv();
  const f = site.footer;
  if (!f.enabled) return null;
  const contact = env.ctx.contact ?? {};
  const email = f.email || contact.email || '';
  const phone = f.phone || contact.phone || '';
  const address = filled(f.address) ? f.address : contact.address || '';
  const showContact = f.showContact && (email || phone || address);
  const showCta = f.ctaTitle || filled(f.ctaText) || f.buttons.length;
  const cols = 1 + (f.showQuickLinks && nav.length ? 1 : 0) + (showContact ? 1 : 0) + (showCta ? 1 : 0);
  return (
    <footer
      className={`ws-footer ws-dark-on ${env.preview?.selected === 'footer' ? 'ws-selected' : ''}`}
      {...(env.preview ? { 'data-ws-section': 'footer', onClick: () => env.preview!.onSelect('footer') } : {})}
    >
      <div className="ws-container">
        <div className="ws-footer-grid" style={{ '--cols': cols } as CSSProperties}>
          <div>
            <Brand site={site} />
            <Md text={f.description} />
          </div>
          {f.showQuickLinks && nav.length ? (
            <nav aria-label="Footer">
              <h3>{f.quickLinksTitle}</h3>
              <ul>
                {nav.map((n) => (
                  <li key={n.anchor}>
                    <a href={`#${n.anchor}`}>{n.label}</a>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
          {showContact ? (
            <div>
              <h3>{f.contactTitle}</h3>
              <ul>
                {email ? (
                  <li className="ws-footer-line">
                    <Icon name="mail" />
                    <a href={`mailto:${email}`}>{email}</a>
                  </li>
                ) : null}
                {phone ? (
                  <li className="ws-footer-line">
                    <Icon name="phone" />
                    <a href={`tel:${phone.replace(/[^0-9+]/g, '')}`}>{phone}</a>
                  </li>
                ) : null}
                {address ? (
                  <li className="ws-footer-line">
                    <Icon name="pin" />
                    <Md text={address} />
                  </li>
                ) : null}
              </ul>
            </div>
          ) : null}
          {showCta ? (
            <div>
              {f.ctaTitle ? <h3>{f.ctaTitle}</h3> : null}
              <Md text={f.ctaText} className="ws-footer-cta-text" />
              <Buttons list={f.buttons} />
            </div>
          ) : null}
        </div>
        <div className="ws-footer-bottom">
          <p>
            © {new Date().getFullYear()} {f.copyright}
          </p>
          <Md text={f.note} className="ws-footer-note" />
        </div>
      </div>
    </footer>
  );
}

/* ----------------------------------------------------------------------------------------------------- page */

export function Site({ site, ctx, preview = null, doc = null }: { site: SiteConfig; ctx: SiteContext; preview?: Preview | null; doc?: Document | null }) {
  const root = useRef<HTMLDivElement>(null);
  const sections = site.sections.filter((s) => s.enabled);
  const anchors = useMemo(() => new Set(sections.map((s) => s.anchor)), [sections]);
  const nav = sections.filter((s) => s.nav.show && s.nav.label).map((s) => ({ anchor: s.anchor, label: s.nav.label }));
  const env = useMemo<Env>(() => ({ ctx, anchors, doc: doc ?? (typeof document === 'undefined' ? null : document), preview }), [ctx, anchors, doc, preview]);
  const [active, setActive] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const navKey = nav.map((n) => n.anchor).join(',');

  /* Which section is on screen (menu highlight) and the back-to-top button. */
  useEffect(() => {
    const win = root.current?.ownerDocument.defaultView;
    if (!win) return;
    const onScroll = () => {
      setScrolled(win.scrollY > 600);
      let current: string | null = null;
      for (const a of navKey.split(',').filter(Boolean)) {
        const el = win.document.getElementById(a);
        if (el && el.getBoundingClientRect().top <= 120) current = a;
      }
      setActive(current);
    };
    onScroll();
    win.addEventListener('scroll', onScroll, { passive: true });
    return () => win.removeEventListener('scroll', onScroll);
  }, [navKey]);

  /* In the builder, links do not leave the preview; links to sections scroll inside it. */
  const onClickCapture = (e: MouseEvent) => {
    if (!preview) return;
    const a = (e.target as HTMLElement).closest('a');
    if (!a) return;
    e.preventDefault();
    const href = a.getAttribute('href') ?? '';
    const win = a.ownerDocument.defaultView;
    const target = href.startsWith('#') && href.length > 1 ? a.ownerDocument.getElementById(href.slice(1)) : null;
    if (target && win) win.scrollTo({ top: target.getBoundingClientRect().top + win.scrollY - 70, behavior: 'smooth' });
    else if (href === '#top') a.ownerDocument.defaultView?.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const bar = site.header.mobileBar && site.header.buttons.length > 0;
  return (
    <EnvCtx.Provider value={env}>
      <style>{siteCss}</style>
      <div ref={root} id="top" className={`ws ${preview ? 'ws-edit' : ''} ${bar ? 'has-bar' : ''}`} style={themeVars(site.theme, env.doc)} onClickCapture={onClickCapture}>
        <Announcement site={site} projectSlug={ctx.projectSlug} />
        <Header site={site} nav={nav} active={active} />
        <main>
          {sections.map((s) => (
            <Section key={s.id} s={s} />
          ))}
        </main>
        <Footer site={site} nav={nav} />
        {bar ? <Buttons list={site.header.buttons} className="ws-mobile-bar on" /> : null}
        {site.backToTop && scrolled ? (
          <button type="button" className="ws-to-top" aria-label="Back to top" onClick={() => root.current?.ownerDocument.defaultView?.scrollTo({ top: 0, behavior: 'smooth' })}>
            <Icon name="up" />
          </button>
        ) : null}
      </div>
    </EnvCtx.Provider>
  );
}
