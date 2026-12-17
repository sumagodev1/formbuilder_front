import { Fragment, type ReactNode } from 'react';
import { linkPieces } from './linkify';

/*
 * The rich texts of branding and forms (instructions, terms, privacy notice, descriptions) are a safe Markdown subset,
 * rendered as React elements: no HTML is ever interpreted, so nothing an administrator types can run in a candidate's
 * browser. Supported: paragraphs, line breaks, "### " headings, "- " / "1. " lists, **bold**, *italic*, [text](https://…).
 * Addresses typed as plain text (www.…, example.com, https://…, an e-mail) become links too; other sites open in a new tab.
 */

/* Plain text with its addresses as links. */
function linked(text: string, key: string): ReactNode[] {
  return linkPieces(text).map((p, i) =>
    p.href ? (
      <a key={`${key}-l${i}`} href={p.href} {...(p.href.startsWith('mailto:') ? {} : { target: '_blank', rel: 'noopener noreferrer' })}>
        {p.text}
      </a>
    ) : (
      p.text
    ),
  );
}
function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\((?:https?:\/\/|mailto:)[^)\s]+\))/g;
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(re)) {
    if (m.index! > last) out.push(...linked(text.slice(last, m.index), `${key}-${i++}`));
    const t = m[0];
    if (t.startsWith('**')) out.push(<strong key={`${key}-${i++}`}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith('*')) out.push(<em key={`${key}-${i++}`}>{t.slice(1, -1)}</em>);
    else {
      const [, label, href] = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(t)!;
      out.push(
        <a key={`${key}-${i++}`} href={href} target="_blank" rel="noopener noreferrer">
          {label}
        </a>,
      );
    }
    last = m.index! + t.length;
  }
  if (last < text.length) out.push(...linked(text.slice(last), `${key}-${i++}`));
  return out;
}

export function Markdown({ text, className }: { text: string | null | undefined; className?: string }) {
  if (!text) return null;
  const blocks = text.replace(/\r\n/g, '\n').split(/\n{2,}/);
  return (
    <div className={`md ${className ?? ''}`}>
      {blocks.map((b, bi) => {
        const lines = b.split('\n');
        if (lines.every((l) => /^\s*[-*] /.test(l)))
          return (
            <ul key={bi}>
              {lines.map((l, li) => (
                <li key={li}>{inline(l.replace(/^\s*[-*] /, ''), `${bi}-${li}`)}</li>
              ))}
            </ul>
          );
        if (lines.every((l) => /^\s*\d+[.)] /.test(l)))
          return (
            <ol key={bi}>
              {lines.map((l, li) => (
                <li key={li}>{inline(l.replace(/^\s*\d+[.)] /, ''), `${bi}-${li}`)}</li>
              ))}
            </ol>
          );
        if (/^#{1,4} /.test(b)) return <h3 key={bi}>{inline(b.replace(/^#{1,4} /, ''), `${bi}`)}</h3>;
        return (
          <p key={bi}>
            {lines.map((l, li) => (
              <Fragment key={li}>
                {li ? <br /> : null}
                {inline(l, `${bi}-${li}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
