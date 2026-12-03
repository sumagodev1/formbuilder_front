import DOMPurify from 'dompurify';
import type { CSSProperties } from 'react';
import { BASE } from '../api';
import { Markdown } from '../components/Markdown';
import { isRichHtml, richClasses, richExternal, richHref, richSrc, richStyle, RICH_ASSET_PATH, RICH_ATTRIBUTES, RICH_STYLES, RICH_TAGS } from '../engine';

/*
 * Rich texts of the website (HTML from the text editor, see engine/rich.ts). The server has already cleaned them; they
 * are cleaned here once more with the same vocabulary before they reach the page, so even a stored text that somehow
 * bypassed the server could not run anything. Older Markdown texts are shown with the Markdown renderer as before.
 */

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const CANONICAL_SRC = new RegExp(`(<img\\b[^>]*?\\ssrc=["'])${escapeRe(RICH_ASSET_PATH)}(${UUID})(["'])`, 'gi');
const EDITOR_SRC = new RegExp(`(<img\\b[^>]*?\\ssrc=["'])${escapeRe(`${BASE}/assets/`)}(${UUID})(["'])`, 'gi');

/* Stored pictures (/api/v1/assets/<id>) → the address the browser loads them from (the API may be elsewhere). */
export const assetsForBrowser = (html: string): string => (`${BASE}/assets/` === RICH_ASSET_PATH ? html : html.replace(CANONICAL_SRC, (_m, a: string, id: string, b: string) => `${a}${BASE}/assets/${id}${b}`));
/* And back: what the editor shows → how it is stored. */
export const assetsForStorage = (html: string): string => (`${BASE}/assets/` === RICH_ASSET_PATH ? html : html.replace(EDITOR_SRC, (_m, a: string, id: string, b: string) => `${a}${RICH_ASSET_PATH}${id}${b}`));

const ATTRS = [...new Set([...Object.values(RICH_ATTRIBUTES).flat(), 'class', 'style'])];
let purifier: ReturnType<typeof DOMPurify> | null = null;

function getPurifier() {
  if (purifier) return purifier;
  const p = DOMPurify(window);
  p.addHook('uponSanitizeAttribute', (node, data) => {
    const tag = node.nodeName.toLowerCase();
    const name = data.attrName;
    const value = data.attrValue ?? '';
    if (name === 'class') {
      data.attrValue = richClasses(tag, value);
      if (!data.attrValue) data.keepAttr = false;
      return;
    }
    if (name === 'style') {
      data.attrValue = RICH_STYLES[tag] ? richStyle(tag, value) : '';
      if (!data.attrValue) data.keepAttr = false;
      return;
    }
    if (!(RICH_ATTRIBUTES[tag] ?? []).includes(name)) data.keepAttr = false;
    else if (tag === 'a' && name === 'href' && !richHref(value)) data.keepAttr = false;
    else if (tag === 'img' && name === 'src' && !richSrc(value)) data.keepAttr = false;
    else if (['width', 'height', 'colspan', 'rowspan', 'start'].includes(name) && !/^\d{1,5}$/.test(value)) data.keepAttr = false;
    else if (tag === 'a' && (name === 'target' || name === 'rel')) data.keepAttr = false;
  });
  p.addHook('afterSanitizeAttributes', (node) => {
    const el = node as Element;
    if (el.nodeName === 'A') {
      const href = el.getAttribute('href');
      if (href && richExternal(href)) {
        el.setAttribute('target', '_blank');
        el.setAttribute('rel', 'noopener noreferrer');
      }
    }
  });
  purifier = p;
  return p;
}

/* A rich text cleaned for the page (pictures pointing at the API). */
export function cleanRichHtml(html: string): string {
  const clean = getPurifier().sanitize(html, {
    ALLOWED_TAGS: [...RICH_TAGS],
    ALLOWED_ATTR: ATTRS,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|tel:|#|\/api\/v1\/assets\/)/i,
    /* Numbers only (checked in the hook); otherwise DOMPurify would test them against the address pattern above. */
    ADD_URI_SAFE_ATTR: ['width', 'height', 'colspan', 'rowspan', 'start'],
  });
  /* Pictures that lost their address are dropped. */
  return assetsForBrowser(clean.replace(/<img(?![^>]*\ssrc=)[^>]*>/gi, ''));
}

/* Shows a rich text: editor HTML (cleaned) or an older Markdown text. */
export function RichText({ text, className, style }: { text: unknown; className?: string; style?: CSSProperties }) {
  const v = typeof text === 'string' ? text : '';
  if (!v.trim()) return null;
  if (!isRichHtml(v)) {
    const md = <Markdown text={v} className={`ws-md ${className ?? ''}`} />;
    return style && Object.keys(style).length ? <div style={style}>{md}</div> : md;
  }
  return <div style={style} className={`md ws-md ws-html ${className ?? ''}`} dangerouslySetInnerHTML={{ __html: cleanRichHtml(v) }} />;
}

