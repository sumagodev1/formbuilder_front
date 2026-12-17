import { useMemo } from 'react';
import { isRichHtml, richPlainText } from '../engine';
import { cleanRichHtml } from '../website/rich';
import { linkifyElement } from './linkify';
import { Markdown } from './Markdown';
import './description.css';

/*
 * Shows a description: formatted text from the description editor (cleaned once more here, with the vocabulary the server
 * already applied), or an older plain or Markdown text. Addresses written as plain text become links, and links to other
 * sites open in a new tab. `compact` tightens the spacing for table cells and lists.
 */
export function Description({ text, className, compact }: { text: string | null | undefined; className?: string; compact?: boolean }) {
  const v = typeof text === 'string' ? text : '';
  const html = useMemo(() => {
    if (!v.trim() || !isRichHtml(v)) return null;
    const box = document.createElement('div');
    box.innerHTML = cleanRichHtml(v);
    linkifyElement(box);
    return box.innerHTML;
  }, [v]);
  if (!v.trim()) return null;
  const cls = `rich-desc${compact ? ' is-compact' : ''}${className ? ` ${className}` : ''}`;
  if (html === null) return <Markdown text={v} className={cls} />;
  return <div className={`md ${cls}`} dangerouslySetInnerHTML={{ __html: html }} />;
}

/* A description as one line of plain text (option labels, tooltips, narrow places). */
export const descriptionText = (text: string | null | undefined) => richPlainText(text ?? '').replace(/\s+/g, ' ').trim();
