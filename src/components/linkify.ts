/*
 * Finds web addresses and e-mail addresses in plain text so they can be shown as links: https://…, www.…, and bare
 * domains of common endings (example.com, college.edu.in, sumago.ai…). A link to another site opens in a new tab.
 */
const TLDS = 'com|in|org|net|ai|io|co|edu|gov|info|biz|app|dev|me|uk|us|tech|online|site|store|xyz|academy|ac|res';
const TRAIL = `[^\\s<>"'.,;:!?)\\]]`;
export const LINK_RE = new RegExp(
  [
    /* an e-mail address */
    `([a-z0-9._%+-]+@[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.[a-z]{2,24})`,
    /* https://… or www.… */
    `((?:https?:\\/\\/|www\\.)[^\\s<>"']*${TRAIL})`,
    /* a bare domain with a known ending, maybe with a path (not part of a longer name: the character before is kept) */
    `(^|[^@\\w.\\/-])((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+(?:${TLDS})(?![\\w-])(?:\\/[^\\s<>"']*${TRAIL})?)`,
  ].join('|'),
  'gi',
);

export interface Piece {
  text: string;
  href?: string;
}

/* Text split into plain pieces and links (href set). */
export function linkPieces(text: string): Piece[] {
  const out: Piece[] = [];
  let last = 0;
  for (const m of text.matchAll(LINK_RE)) {
    const [whole, email, web, before = '', bare] = m;
    /* The character before a bare domain belongs to the text. */
    const at = (m.index ?? 0) + (bare ? before.length : 0);
    const link = email ?? web ?? bare!;
    if (at > last) out.push({ text: text.slice(last, at) });
    const href = email ? `mailto:${email}` : web ? (/^https?:\/\//i.test(web) ? web : `https://${web}`) : `https://${bare}`;
    out.push({ text: link, href });
    last = at + link.length;
    void whole;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

/* Turns the addresses in the text nodes of an element into links (not inside an existing link). */
export function linkifyElement(root: Element): void {
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  const nodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (!(n.parentElement && n.parentElement.closest('a'))) nodes.push(n as Text);
  for (const node of nodes) {
    const pieces = linkPieces(node.data);
    if (pieces.length === 1 && !pieces[0]!.href) continue;
    const frag = doc.createDocumentFragment();
    for (const p of pieces) {
      if (!p.href) frag.appendChild(doc.createTextNode(p.text));
      else {
        const a = doc.createElement('a');
        a.setAttribute('href', p.href);
        if (!p.href.startsWith('mailto:')) {
          a.setAttribute('target', '_blank');
          a.setAttribute('rel', 'noopener noreferrer');
        }
        a.textContent = p.text;
        frag.appendChild(a);
      }
    }
    node.replaceWith(frag);
  }
}
